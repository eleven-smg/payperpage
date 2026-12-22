import { createHash, randomUUID } from 'node:crypto';
import {
  HEADERS,
  buildPaymentRequired,
  classifyClientKind,
  decodeHeader,
  encodeHeader,
  isValidPaymentPayloadShape,
  signPaywallToken,
  verifyPaywallToken,
  type ClientKind,
  type ErrorCode,
  type PaymentPayload,
  type PaymentRequired,
  type PaymentRequirements,
  type PaywallTokenClaims,
  type SettlementResponse,
  type StellarNetwork,
} from '@payperpage/core';

/**
 * Framework-agnostic x402 pay-per-page engine.
 *
 * Emits a spec-shaped 402 (`x402Version: 2` + `accepts[]`), verifies and settles
 * the payment through any x402 facilitator over HTTP, issues a paywall token for
 * free re-reads, and rejects replayed payloads.
 */

export interface HeaderLike {
  get(name: string): string | null | undefined;
}

export interface PaywallRequest {
  url: string;
  headers: HeaderLike;
}

export interface PaywallResource {
  /** Stable resource key, e.g. the article id. Bound into the paywall token. */
  key: string;
  /** Human-friendly slug (used for the cookie name). */
  slug?: string;
  /** Price in atomic units (7 decimals). */
  priceMicro: string;
  description: string;
  mimeType?: string;
  /** Extra fields merged into `accepts[].extra` (e.g. article metadata). */
  extra?: Record<string, unknown>;
}

export interface PaywallReceipt {
  key: string;
  slug: string | null;
  payer: string;
  amountMicro: string;
  txHash: string;
  network: string;
  clientKind: ClientKind;
  userAgent: string | null;
  nonce: string | null;
  resource: string;
  settledAt: string;
}

export interface PaywallOptions {
  /** Base URL of an x402 facilitator (our verifier by default). */
  verifierUrl: string;
  /** Publisher Stellar address that receives payments. */
  payTo: string;
  /** SEP-41 / SAC contract address of the asset. */
  asset: string;
  assetCode?: string;
  network?: StellarNetwork;
  /** HS256 secret for paywall tokens. */
  tokenSecret: string;
  tokenTtlSeconds?: number;
  maxTimeoutSeconds?: number;
  /** Resolve the protected resource for this request, or null → 404. */
  resolve: (req: PaywallRequest) => Promise<PaywallResource | null> | PaywallResource | null;
  /** Absolute URL advertised in the 402 payload. Defaults to the request URL. */
  resourceUrl?: (req: PaywallRequest) => string;
  /** Called after a settlement is recorded (e.g. to bump stats). */
  onSettled?: (receipt: PaywallReceipt) => void | Promise<void>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  nonceFactory?: () => string;
  verifierTimeoutMs?: number;
  cookiePrefix?: string;
}

export type PaywallOutcome =
  | {
      kind: 'payment_required';
      status: 402;
      errorCode: ErrorCode;
      detail?: string;
      body: PaymentRequired;
      headers: Record<string, string>;
      requirement: PaymentRequirements;
    }
  | {
      kind: 'paid';
      status: 200;
      resource: PaywallResource;
      receipt: PaywallReceipt;
      settlement: SettlementResponse;
      token: string;
      headers: Record<string, string>;
    }
  | {
      kind: 'token';
      status: 200;
      resource: PaywallResource;
      claims: PaywallTokenClaims;
      headers: Record<string, string>;
    }
  | { kind: 'not_found'; status: 404; body: { error: 'article_not_found' }; headers: Record<string, string> }
  | { kind: 'unavailable'; status: 503; body: { error: 'verifier_unavailable' }; headers: Record<string, string> }
  | { kind: 'conflict'; status: 409; body: { error: 'payment_already_used' }; headers: Record<string, string> };

function readCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function sha256(v: string): string {
  return createHash('sha256').update(v).digest('hex');
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' } as const;

export class PaywallEngine {
  private readonly opts: Required<Pick<PaywallOptions, 'tokenTtlSeconds' | 'maxTimeoutSeconds' | 'verifierTimeoutMs' | 'cookiePrefix'>> &
    PaywallOptions;
  private readonly settled = new Map<string, SettlementResponse>();
  private readonly inFlight = new Map<string, Promise<SettlementResponse | { error: ErrorCode; detail?: string }>>();

  constructor(options: PaywallOptions) {
    if (!options.verifierUrl) throw new Error('paywall: verifierUrl is required');
    if (!options.payTo) throw new Error('paywall: payTo is required');
    if (!options.asset) throw new Error('paywall: asset is required');
    if (!options.tokenSecret) throw new Error('paywall: tokenSecret is required');
    this.opts = {
      tokenTtlSeconds: 86_400,
      maxTimeoutSeconds: 60,
      verifierTimeoutMs: 30_000,
      cookiePrefix: 'paywall_',
      ...options,
    };
  }

  private nowSeconds(): number {
    return Math.floor((this.opts.now?.() ?? Date.now()) / 1000);
  }

  cookieName(resource: PaywallResource): string {
    return `${this.opts.cookiePrefix}${resource.slug ?? resource.key}`.replace(/[^A-Za-z0-9_-]/g, '_');
  }

  buildRequirement(resource: PaywallResource, resourceUrl: string, nonce: string): PaymentRequirements {
    return {
      scheme: 'exact',
      network: this.opts.network ?? 'stellar:testnet',
      amount: resource.priceMicro,
      asset: this.opts.asset,
      payTo: this.opts.payTo,
      maxTimeoutSeconds: this.opts.maxTimeoutSeconds,
      extra: {
        areFeesSponsored: true,
        nonce,
        articleId: resource.key,
        assetCode: this.opts.assetCode ?? 'USDC',
        ...resource.extra,
      },
    };
  }

  private paymentRequired(
    resource: PaywallResource,
    req: PaywallRequest,
    errorCode: ErrorCode,
    detail?: string,
  ): Extract<PaywallOutcome, { kind: 'payment_required' }> {
    const nonce = this.opts.nonceFactory?.() ?? randomUUID();
    const url = this.opts.resourceUrl?.(req) ?? req.url;
    const requirement = this.buildRequirement(resource, url, nonce);
    const body = buildPaymentRequired({
      resource: {
        url,
        description: resource.description,
        mimeType: resource.mimeType ?? 'text/markdown',
        serviceName: 'PayPerPage',
        tags: ['pay-per-page', 'x402', 'stellar'],
      },
      accepts: [requirement],
      error: errorCode,
    });
    const encoded = encodeHeader(body);
    return {
      kind: 'payment_required',
      status: 402,
      errorCode,
      detail,
      body,
      requirement,
      headers: {
        ...JSON_HEADERS,
        'cache-control': 'no-store',
        [HEADERS.paymentRequired]: encoded,
        [HEADERS.paymentRequiredLegacy]: encoded,
        ...(detail ? { 'x-payperpage-detail': detail.slice(0, 200) } : {}),
      },
    };
  }

  private async callFacilitator<T>(
    path: '/verify' | '/settle',
    payload: PaymentPayload,
    requirements: PaymentRequirements,
    req: PaywallRequest,
  ): Promise<{ ok: true; value: T } | { ok: false; code: ErrorCode; detail?: string }> {
    const fetchImpl = this.opts.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.opts.verifierTimeoutMs);
    try {
      const res = await fetchImpl(`${this.opts.verifierUrl.replace(/\/$/, '')}${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-payperpage-context': encodeHeader({
            userAgent: req.headers.get('user-agent') ?? null,
            clientKind: classifyClientKind(req.headers.get(HEADERS.clientKind), req.headers.get('user-agent')),
            resource: req.url,
          }),
        },
        body: JSON.stringify({ x402Version: 2, paymentPayload: payload, paymentRequirements: requirements }),
        signal: controller.signal,
      });
      const text = await res.text();
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        const obj = (json ?? {}) as Record<string, unknown>;
        const reason = String(obj.errorReason ?? obj.invalidReason ?? obj.error ?? '');
        if (res.status === 409 || reason === 'payment_already_used') {
          return { ok: false, code: 'payment_already_used', detail: reason || undefined };
        }
        if (res.status >= 500) {
          return { ok: false, code: 'verifier_unavailable', detail: reason || `facilitator ${res.status}` };
        }
        if (path === '/verify') {
          return { ok: false, code: 'payment_verification_failed', detail: reason || `facilitator ${res.status}` };
        }
        return { ok: false, code: 'payment_settlement_failed', detail: reason || `facilitator ${res.status}` };
      }
      return { ok: true, value: json as T };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, code: 'verifier_unavailable', detail: msg };
    } finally {
      clearTimeout(timer);
    }
  }

  async handle(req: PaywallRequest): Promise<PaywallOutcome> {
    const resource = await this.opts.resolve(req);
    if (!resource) return { kind: 'not_found', status: 404, body: { error: 'article_not_found' }, headers: { ...JSON_HEADERS, 'cache-control': 'no-store' } };

    const resourceUrl = this.opts.resourceUrl?.(req) ?? req.url;
    const cookieName = this.cookieName(resource);
    const tokenHeader = req.headers.get(HEADERS.paywallToken) ?? readCookie(req.headers.get('cookie'), cookieName);

    // 1. Free re-read with a valid paywall token.
    let tokenError: ErrorCode | null = null;
    if (tokenHeader) {
      const verified = verifyPaywallToken(tokenHeader, this.opts.tokenSecret, { now: this.nowSeconds() });
      if (verified.ok) {
        if (verified.claims.sub !== resource.key) {
          tokenError = 'paywall_token_invalid';
        } else {
          return {
            kind: 'token',
            status: 200,
            resource,
            claims: verified.claims,
            headers: {
              'cache-control': 'private, no-store',
              [HEADERS.paywallToken]: tokenHeader,
            },
          };
        }
      } else {
        tokenError = verified.reason === 'expired' ? 'paywall_token_expired' : 'paywall_token_invalid';
      }
    }

    // 2. No payment proof → 402 with accepts[].
    const signatureHeader = req.headers.get(HEADERS.paymentSignature) ?? req.headers.get(HEADERS.paymentSignatureLegacy);
    if (!signatureHeader) {
      return this.paymentRequired(resource, req, tokenError ?? 'payment_required');
    }

    // 3. Decode and shape-check the payload.
    const payload = decodeHeader<PaymentPayload>(signatureHeader);
    if (!payload || !isValidPaymentPayloadShape(payload)) {
      return this.paymentRequired(resource, req, 'invalid_payment_payload');
    }

    const paymentKey = sha256(payload.payload.transaction);
    if (this.settled.has(paymentKey)) {
      return { kind: 'conflict', status: 409, body: { error: 'payment_already_used' }, headers: { ...JSON_HEADERS, 'cache-control': 'no-store' } };
    }

    const nonce =
      typeof payload.accepted?.extra?.nonce === 'string' ? (payload.accepted.extra.nonce as string) : null;
    const requirement = this.buildRequirement(resource, resourceUrl, nonce ?? randomUUID());

    // 4. Verify (single-flight per payload so a double-click can't double-settle).
    let settlementPromise = this.inFlight.get(paymentKey);
    if (!settlementPromise) {
      settlementPromise = this.verifyAndSettle(payload, requirement, req);
      this.inFlight.set(paymentKey, settlementPromise);
    }
    const result = await settlementPromise;
    this.inFlight.delete(paymentKey);

    if ('error' in result) {
      if (result.error === 'payment_already_used') {
        return { kind: 'conflict', status: 409, body: { error: 'payment_already_used' }, headers: { ...JSON_HEADERS, 'cache-control': 'no-store' } };
      }
      if (result.error === 'verifier_unavailable') {
        return {
          kind: 'unavailable',
          status: 503,
          body: { error: 'verifier_unavailable' },
          headers: {
            ...JSON_HEADERS,
            'cache-control': 'no-store',
            ...(result.detail ? { 'x-payperpage-detail': result.detail.slice(0, 200) } : {}),
          },
        };
      }
      return this.paymentRequired(resource, req, result.error, result.detail);
    }

    this.settled.set(paymentKey, result);
    const settlement = result;
    const clientKind = classifyClientKind(req.headers.get(HEADERS.clientKind), req.headers.get('user-agent'));
    const receipt: PaywallReceipt = {
      key: resource.key,
      slug: resource.slug ?? null,
      payer: settlement.payer ?? 'unknown',
      amountMicro: requirement.amount,
      txHash: settlement.transaction,
      network: settlement.network,
      clientKind,
      userAgent: req.headers.get('user-agent') ?? null,
      nonce,
      resource: resourceUrl,
      settledAt: new Date(this.opts.now?.() ?? Date.now()).toISOString(),
    };

    const token = signPaywallToken(
      {
        sub: resource.key,
        addr: receipt.payer,
        jti: receipt.txHash,
        iat: this.nowSeconds(),
        exp: this.nowSeconds() + this.opts.tokenTtlSeconds,
      },
      this.opts.tokenSecret,
    );

    try {
      await this.opts.onSettled?.(receipt);
    } catch {
      // never fail a paid read because a stats hook threw
    }

    const encodedSettlement = encodeHeader(settlement);
    return {
      kind: 'paid',
      status: 200,
      resource,
      receipt,
      settlement,
      token,
      headers: {
        'cache-control': 'private, no-store',
        [HEADERS.paymentResponse]: encodedSettlement,
        [HEADERS.paymentResponseLegacy]: encodedSettlement,
        [HEADERS.paywallToken]: token,
        'set-cookie': `${cookieName}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${this.opts.tokenTtlSeconds}`,
      },
    };
  }

  private async verifyAndSettle(
    payload: PaymentPayload,
    requirement: PaymentRequirements,
    req: PaywallRequest,
  ): Promise<SettlementResponse | { error: ErrorCode; detail?: string }> {
    const verify = await this.callFacilitator<{ isValid: boolean; invalidReason?: string; invalidMessage?: string; payer?: string }>(
      '/verify',
      payload,
      requirement,
      req,
    );
    if (!verify.ok) return { error: verify.code, detail: verify.detail };
    if (!verify.value?.isValid) {
      return {
        error: 'payment_verification_failed',
        detail: verify.value?.invalidReason ?? verify.value?.invalidMessage ?? 'invalid payment',
      };
    }

    const settle = await this.callFacilitator<SettlementResponse>('/settle', payload, requirement, req);
    if (!settle.ok) return { error: settle.code, detail: settle.detail };
    if (!settle.value?.success) {
      return {
        error: 'payment_settlement_failed',
        detail: settle.value?.errorReason ?? settle.value?.errorMessage ?? 'settlement failed',
      };
    }
    return settle.value;
  }
}
