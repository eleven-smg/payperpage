import { randomUUID } from 'node:crypto';
import {
  classifyClientKind,
  formatUsd,
  HEADERS,
  type ArticleRecord,
  type PaywallTokenClaims,
  type SettlementResponse,
} from '@payperpage/core';
import { withPaywall, type PaywallOptions, type NextPaywallInfo } from '@payperpage/middleware';
import { getCatalog, getArticleById } from '@/lib/catalog';
import { serverConfig } from '@/lib/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function recordView(slug: string, kind: string, userAgent: string | null): Promise<void> {
  try {
    const cfg = serverConfig();
    await fetch(`${cfg.verifierUrl.replace(/\/+$/, '')}/api/views`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug, kind, userAgent }),
    });
  } catch {
    // view counting must never block content
  }
}

function engineOptions(): PaywallOptions {
  const cfg = serverConfig();
  return {
    verifierUrl: cfg.verifierUrl,
    payTo: cfg.publisherAddress,
    asset: cfg.assetContractId,
    assetCode: cfg.assetCode,
    network: cfg.network,
    tokenSecret: cfg.paywallJwtSecret,
    tokenTtlSeconds: cfg.paywallTokenTtlSeconds,
    maxTimeoutSeconds: 60,
    nonceFactory: () => randomUUID(),
    // Advertise the configured public origin (WEB_URL) in the 402 challenge so
    // agents behind a tunnel/proxy see the URL they can actually reach.
    resourceUrl: (req) => {
      const slug = new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? '';
      return `${cfg.webUrl.replace(/\/+$/, '')}/api/content/${encodeURIComponent(slug)}`;
    },
    resolve: async (req) => {
      const slug = new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? '';
      const article = getCatalog().find((a) => a.slug === slug);
      if (!article) return null;
      const userAgent = req.headers.get('user-agent') ?? null;
      const kind = classifyClientKind(req.headers.get(HEADERS.clientKind), userAgent);
      void recordView(article.slug, kind, userAgent);
      return {
        key: article.id,
        slug: article.slug,
        priceMicro: article.priceMicro,
        description: article.dek || article.title,
        mimeType: 'application/json',
        extra: {
          articleSlug: article.slug,
          articleTitle: article.title,
          assetCode: cfg.assetCode,
          assetMode: cfg.assetMode,
        },
      };
    },
  };
}

function publicArticle(article: ArticleRecord) {
  return {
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
    agentSummary: article.agentSummary,
  };
}

function handler(
  _req: Request,
  _ctx: unknown,
  info: NextPaywallInfo,
): Response {
  const cfg = serverConfig();
  const article = getArticleById(info.resource.key);
  if (!article) {
    return Response.json({ error: 'article_not_found' }, { status: 404 });
  }
  const receipt = info.receipt;
  const claims: PaywallTokenClaims | null = info.claims;
  return Response.json({
    access: receipt ? 'paid' : 'token',
    article: publicArticle(article),
    payment: receipt
      ? {
          txHash: receipt.txHash,
          network: receipt.network,
          payer: receipt.payer,
          payTo: cfg.publisherAddress,
          amountMicro: receipt.amountMicro,
          amountUsd: formatUsd(receipt.amountMicro),
          assetCode: cfg.assetCode,
          clientKind: receipt.clientKind,
          settledAt: receipt.settledAt,
          explorerUrl: `${cfg.explorerBaseUrl}/tx/${receipt.txHash}`,
          settlement: info.settlement as SettlementResponse | null,
        }
      : null,
    unlockedBy: claims ? { address: claims.addr, exp: claims.exp, jti: claims.jti } : null,
  });
}

let route: ((req: Request, ctx: { params: Promise<{ slug: string }> }) => Promise<Response>) | null = null;

function getRoute() {
  route ??= withPaywall<{ params: Promise<{ slug: string }> }>(engineOptions(), handler);
  return route;
}

/**
 * Paywalled content route — uses `@payperpage/middleware`'s Next.js App Router
 * adapter (`withPaywall`). Unpaid requests get a spec-shaped x402 402 challenge;
 * a paid retry is verified and settled through the PayPerPage facilitator.
 */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ slug: string }> },
): Promise<Response> {
  return getRoute()(req, ctx);
}
