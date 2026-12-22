import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import {
  classifyClientKind,
  computeStats,
  DEMO_ASSET,
  formatUsd,
  HEADERS,
  isValidPaymentPayloadShape,
  microToUsdNumber,
  receiptsToCsv,
  type AppConfig,
  type ArticleRecord,
  type ClientKind,
  type PaymentPayload,
  type PaymentRequirements,
  type Store,
} from '@payperpage/core';
import { getPaywall, paywall } from '@payperpage/middleware';
import type { FacilitatorScheme } from './facilitator.js';
import { buildReceipt, paymentKey, settlementContextFromHeader } from './receipts.js';

export interface VerifierDeps {
  config: AppConfig;
  store: Store;
  facilitator: FacilitatorScheme;
  /** Best-effort ledger lookup for receipts (Soroban RPC). */
  fetchLedger?: (txHash: string) => Promise<number | null>;
  now?: () => Date;
  /** Public URL of the demo blog, used in agent-facing metadata. */
  publicWebUrl?: string;
  log?: (message: string) => void;
}

function isPaymentRequirements(value: unknown): value is PaymentRequirements {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    r.scheme === 'exact' &&
    typeof r.network === 'string' &&
    typeof r.amount === 'string' &&
    /^\d+$/.test(r.amount) &&
    BigInt(r.amount) > 0n &&
    typeof r.asset === 'string' &&
    r.asset.startsWith('C') &&
    r.asset.length === 56 &&
    typeof r.payTo === 'string' &&
    r.payTo.startsWith('G') &&
    r.payTo.length === 56 &&
    typeof r.maxTimeoutSeconds === 'number'
  );
}

interface ParsedFacilitatorBody {
  payload: PaymentPayload;
  requirements: PaymentRequirements;
}

function parseFacilitatorBody(body: unknown): ParsedFacilitatorBody | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'missing_body' };
  const b = body as Record<string, unknown>;
  if (b.x402Version !== 2) return { error: 'invalid_x402_version' };
  if (!isValidPaymentPayloadShape(b.paymentPayload)) return { error: 'invalid_payment_payload' };
  if (!isPaymentRequirements(b.paymentRequirements)) return { error: 'invalid_payment_requirements' };
  const payload = b.paymentPayload;
  if (!payload.accepted || typeof payload.accepted !== 'object') {
    return { error: 'invalid_payment_payload_accepted' };
  }
  return { payload, requirements: b.paymentRequirements };
}

/** Safety: this facilitator only settles its own asset, network and payee. */
function requirementsMismatch(cfg: AppConfig, r: PaymentRequirements): string | null {
  if (r.network !== 'stellar:testnet') return 'unsupported_network';
  if (r.asset !== cfg.assetContractId) return 'unsupported_asset';
  if (r.payTo !== cfg.publisherAddress) return 'unsupported_pay_to';
  return null;
}

function articleMetadata(a: ArticleRecord, cfg: AppConfig, webUrl: string) {
  const base = webUrl.replace(/\/+$/, '');
  const payableUrl = `${base}/api/content/${a.slug}`;
  const expressPayableUrl = `${cfg.verifierUrl.replace(/\/+$/, '')}/express/content/${a.slug}`;
  const words = a.body.split(/\s+/).filter(Boolean).length;
  return {
    id: a.id,
    slug: a.slug,
    title: a.title,
    dek: a.dek,
    author: a.author,
    priceMicro: a.priceMicro,
    priceUsd: formatUsd(a.priceMicro),
    priceUsdNumber: microToUsdNumber(a.priceMicro),
    tags: a.tags,
    publishedAt: a.publishedAt,
    previewChars: a.previewChars,
    wordCount: words,
    readMinutes: Math.max(1, Math.round(words / 220)),
    preview: a.body.slice(0, a.previewChars),
    agent: {
      protocol: 'x402',
      x402Version: 2,
      network: cfg.network,
      payableUrl,
      expressPayableUrl,
      priceMicro: a.priceMicro,
      priceUsd: formatUsd(a.priceMicro),
      asset: cfg.assetContractId,
      assetCode: cfg.assetCode,
      payTo: cfg.publisherAddress,
      summary: a.agentSummary,
      cli: `npx tsx packages/agent/src/cli.ts fetch ${payableUrl}`,
      mcpTool: 'fetch_paid_url',
    },
  };
}

function requestKindFromHeaders(headers: { get(name: string): string | null | undefined }): ClientKind {
  return classifyClientKind(headers.get(HEADERS.clientKind), headers.get('user-agent'));
}

export function createVerifierApp(deps: VerifierDeps): Express {
  const { config: cfg, store, facilitator } = deps;
  const now = deps.now ?? (() => new Date());
  const publicWebUrl = deps.publicWebUrl ?? cfg.webUrl;
  const log = deps.log ?? ((message: string) => console.log(`[verifier] ${message}`));
  const startedAt = Date.now();
  const inFlightSettlements = new Map<string, Promise<Awaited<ReturnType<FacilitatorScheme['settle']>>>>();

  const app = express();
  app.disable('x-powered-by');
  app.use(
    cors({
      origin: true,
      credentials: true,
      exposedHeaders: [
        HEADERS.paymentRequired,
        HEADERS.paymentResponse,
        HEADERS.paywallToken,
        'X-PAYPERPAGE-DETAIL',
      ],
      allowedHeaders: [
        'content-type',
        HEADERS.paymentSignature,
        HEADERS.paymentSignatureLegacy,
        HEADERS.paywallToken,
        HEADERS.clientKind,
        'x-payperpage-context',
        'authorization',
      ],
    }),
  );
  app.use(express.json({ limit: '512kb' }));

  // ── x402 facilitator API ────────────────────────────────────────────────
  app.get('/supported', (_req, res) => {
    res.json({
      kinds: [
        {
          x402Version: 2,
          scheme: 'exact',
          network: cfg.network,
          extra: { areFeesSponsored: true },
        },
      ],
      extensions: [],
      signers: { 'stellar:*': cfg.facilitatorAddress ? [cfg.facilitatorAddress] : [] },
    });
  });

  app.post('/verify', async (req, res) => {
    const parsed = parseFacilitatorBody(req.body);
    if ('error' in parsed) {
      res.status(400).json({ isValid: false, invalidReason: parsed.error });
      return;
    }
    const mismatch = requirementsMismatch(cfg, parsed.requirements);
    if (mismatch) {
      res.json({ isValid: false, invalidReason: mismatch });
      return;
    }
    try {
      const result = await facilitator.verify(parsed.payload, parsed.requirements);
      res.json(result);
    } catch (err) {
      log(`verify error: ${err instanceof Error ? err.message : String(err)}`);
      res.status(502).json({ isValid: false, invalidReason: 'facilitator_error' });
    }
  });

  app.post('/settle', async (req, res) => {
    const parsed = parseFacilitatorBody(req.body);
    if ('error' in parsed) {
      res.status(400).json({
        success: false,
        transaction: '',
        network: cfg.network,
        errorReason: parsed.error,
      });
      return;
    }
    const mismatch = requirementsMismatch(cfg, parsed.requirements);
    if (mismatch) {
      res.status(400).json({ success: false, transaction: '', network: cfg.network, errorReason: mismatch });
      return;
    }

    const key = paymentKey(parsed.payload);
    if (store.hasPaymentKey(key)) {
      res.status(409).json({
        success: false,
        transaction: '',
        network: parsed.requirements.network,
        errorReason: 'payment_already_used',
      });
      return;
    }

    // Idempotency: concurrent identical submissions settle once and share the result.
    let pending = inFlightSettlements.get(key);
    if (!pending) {
      pending = (async () => {
        const settlement = await facilitator.settle(parsed.payload, parsed.requirements);
        if (!settlement.success) {
          log(`settle failed: ${settlement.errorReason ?? 'unknown'} ${settlement.errorMessage ?? ''}`.trim());
          return settlement;
        }
        store.markPaymentKey(key);
        let ledger: number | null = null;
        try {
          ledger = deps.fetchLedger ? await deps.fetchLedger(settlement.transaction) : null;
        } catch {
          ledger = null;
        }
        const context = settlementContextFromHeader(
          req.headers['x-payperpage-context'] as string | undefined,
          req.headers['user-agent'] ?? null,
        );
        const receipt = buildReceipt({
          store,
          payload: parsed.payload,
          requirements: parsed.requirements,
          settlement,
          context,
          ledger,
          now: now(),
        });
        store.addReceipt(receipt);
        log(
          `settled ${receipt.amountMicro} ${receipt.assetCode} for "${receipt.slug}" by ${receipt.clientKind} ${receipt.payer} tx=${receipt.txHash}`,
        );
        return settlement;
      })();
      inFlightSettlements.set(key, pending);
      pending.finally(() => inFlightSettlements.delete(key)).catch(() => undefined);
    }

    try {
      const settlement = await pending;
      res.json(settlement);
    } catch (err) {
      log(`settle error: ${err instanceof Error ? err.message : String(err)}`);
      res.status(502).json({
        success: false,
        transaction: '',
        network: parsed.requirements.network,
        errorReason: 'facilitator_error',
      });
    }
  });

  // ── Public read API (dashboard, catalog, agent metadata) ────────────────
  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'payperpage-verifier',
      version: '1.0.0',
      network: cfg.network,
      assetMode: cfg.assetMode,
      assetCode: cfg.assetCode,
      assetContractId: cfg.assetContractId,
      payTo: cfg.publisherAddress,
      facilitator: cfg.facilitatorAddress,
      receipts: store.getData().receipts.length,
      articles: store.getData().articles.length,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      time: now().toISOString(),
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      network: cfg.network,
      networkPassphrase: cfg.networkPassphrase,
      rpcUrl: cfg.rpcUrl,
      horizonUrl: cfg.horizonUrl,
      explorerBaseUrl: cfg.explorerBaseUrl,
      assetMode: cfg.assetMode,
      assetName: cfg.assetMode === 'official' ? 'USDC (testnet)' : DEMO_ASSET.name,
      assetCode: cfg.assetCode,
      assetIssuer: cfg.assetIssuer,
      assetContractId: cfg.assetContractId,
      payTo: cfg.publisherAddress,
      facilitator: cfg.facilitatorAddress,
      verifierUrl: cfg.verifierUrl,
      webUrl: publicWebUrl,
      x402: {
        version: 2,
        scheme: 'exact',
        network: cfg.network,
        feesSponsored: true,
        facilitator: { verify: '/verify', settle: '/settle', supported: '/supported' },
        contentRoutes: {
          nextjs: `${publicWebUrl.replace(/\/+$/, '')}/api/content/:slug`,
          express: `${cfg.verifierUrl.replace(/\/+$/, '')}/express/content/:slug`,
        },
      },
    });
  });

  app.get('/api/articles', (_req, res) => {
    const articles = store.listArticles().map((a) => articleMetadata(a, cfg, publicWebUrl));
    res.json({ articles, count: articles.length });
  });

  app.get('/api/articles/:slug', (req, res) => {
    const article = store.getArticleBySlug(req.params.slug);
    if (!article) {
      res.status(404).json({ error: 'article_not_found' });
      return;
    }
    res.json({ article: articleMetadata(article, cfg, publicWebUrl) });
  });

  app.get('/api/stats', (_req, res) => {
    const stats = computeStats(store.getData(), { now: now(), recentLimit: 10 });
    res.json({
      ...stats,
      payout: {
        address: cfg.publisherAddress,
        assetCode: cfg.assetCode,
        assetContractId: cfg.assetContractId,
        assetMode: cfg.assetMode,
        assetName: cfg.assetMode === 'official' ? 'USDC (testnet)' : DEMO_ASSET.name,
        network: cfg.network,
      },
      explorerBaseUrl: cfg.explorerBaseUrl,
      webUrl: publicWebUrl,
      verifierUrl: cfg.verifierUrl,
    });
  });

  app.get('/api/receipts', (req, res) => {
    const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit ?? '50'), 10) || 50));
    const kind = String(req.query.kind ?? '');
    let receipts = [...store.getData().receipts].sort((a, b) => (a.settledAt < b.settledAt ? 1 : -1));
    if (kind === 'human' || kind === 'agent') receipts = receipts.filter((r) => r.clientKind === kind);
    res.json({
      receipts: receipts.slice(0, limit).map((r) => ({
        ...r,
        explorerUrl: `${cfg.explorerBaseUrl}/tx/${r.txHash}`,
        amountUsd: (Number(r.amountMicro) / 1e7).toFixed(7),
      })),
      total: receipts.length,
    });
  });

  /** Called by publisher-site route handlers (Next.js) to count reads. */
  app.post('/api/views', (req, res) => {
    const body = (req.body ?? {}) as { slug?: unknown; kind?: unknown };
    if (typeof body.slug !== 'string' || !body.slug) {
      res.status(400).json({ error: 'invalid_request' });
      return;
    }
    const kind: ClientKind =
      body.kind === 'human' || body.kind === 'agent' || body.kind === 'unknown'
        ? body.kind
        : requestKindFromHeaders({
            get: (name) => (req.headers[name.toLowerCase()] as string | undefined) ?? null,
          });
    store.recordView(body.slug, kind);
    res.json({ ok: true });
  });

  app.get('/api/export.csv', (_req, res) => {
    const csv = receiptsToCsv(store.getData().receipts);
    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader('content-disposition', 'attachment; filename="payperpage-receipts.csv"');
    res.send(csv);
  });

  // ── Express adapter demo: same middleware publishers embed ──────────────
  app.get(
    '/express/content/:slug',
    paywall({
      verifierUrl: cfg.verifierUrl,
      payTo: cfg.publisherAddress,
      asset: cfg.assetContractId,
      assetCode: cfg.assetCode,
      network: cfg.network,
      tokenSecret: cfg.paywallJwtSecret,
      tokenTtlSeconds: cfg.paywallTokenTtlSeconds,
      resolve: (req) => {
        const slug = new URL(req.url).pathname.split('/').pop() ?? '';
        const article = store.getArticleBySlug(slug);
        if (!article) return null;
        store.recordView(article.slug, requestKindFromHeaders(req.headers));
        return {
          key: article.id,
          slug: article.slug,
          priceMicro: article.priceMicro,
          description: article.dek || article.title,
          mimeType: 'application/json',
          extra: { articleSlug: article.slug, articleTitle: article.title },
        };
      },
    }),
    (req: Request, res: Response) => {
      const info = getPaywall(res);
      const article = store.getArticleById(info.resource.key);
      res.json({
        access: info.receipt ? 'paid' : 'token',
        article: article
          ? {
              id: article.id,
              slug: article.slug,
              title: article.title,
              dek: article.dek,
              author: article.author,
              priceMicro: article.priceMicro,
              priceUsd: formatUsd(article.priceMicro),
              tags: article.tags,
              publishedAt: article.publishedAt,
              bodyMarkdown: article.body,
            }
          : null,
        payment: info.receipt
          ? {
              txHash: info.receipt.txHash,
              explorerUrl: `${cfg.explorerBaseUrl}/tx/${info.receipt.txHash}`,
              payer: info.receipt.payer,
              amountMicro: info.receipt.amountMicro,
              clientKind: info.receipt.clientKind,
              network: info.receipt.network,
            }
          : null,
        unlockedBy: info.claims ? { address: info.claims.addr, exp: info.claims.exp } : null,
      });
    },
  );

  app.get('/', (_req, res) => {
    res.json({
      service: 'PayPerPage verifier + x402 facilitator',
      version: '1.0.0',
      network: cfg.network,
      asset: { code: cfg.assetCode, contractId: cfg.assetContractId, mode: cfg.assetMode },
      endpoints: [
        'GET /health',
        'GET /supported',
        'POST /verify',
        'POST /settle',
        'GET /api/config',
        'GET /api/articles',
        'GET /api/articles/:slug',
        'GET /api/stats',
        'GET /api/receipts',
        'GET /api/export.csv',
        'GET /express/content/:slug',
      ],
    });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    log(`unhandled error: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
    if (!res.headersSent) res.status(500).json({ error: 'internal_error' });
  });

  return app;
}
