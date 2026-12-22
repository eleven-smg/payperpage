import { describe, expect, it } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import { HEADERS, decodeHeader, encodeHeader, type PaymentPayload } from '@payperpage/core';
import { PaywallEngine, getPaywall, paywall, withPaywall, type PaywallOptions } from '../src/index.js';

/**
 * @payperpage/middleware tests: x402 v2 402 conformance, paid retry, paywall
 * tokens, replay rejection, error codes, and both the Express and Next.js
 * adapters. The facilitator is faked via `fetchImpl` so no network is touched.
 */

const BASE_OPTS = {
  verifierUrl: 'http://verifier.test',
  payTo: 'GPAYTO0000000000000000000000000000000000000000000000000000',
  asset: 'CASSET000000000000000000000000000000000000000000000000000000',
  assetCode: 'TUSD',
  tokenSecret: 'test-secret',
  tokenTtlSeconds: 3600,
  maxTimeoutSeconds: 60,
};

const RESOURCE = {
  key: 'article-1',
  slug: 'article-1',
  priceMicro: '200000',
  description: 'A test article',
  mimeType: 'application/json',
};

function resolveResource() {
  return async () => RESOURCE;
}

/** Build a Response that mimics the facilitator's /verify or /settle output. */
function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

interface FakeFacilitatorOpts {
  verify?: unknown;
  settle?: unknown;
  verifyStatus?: number;
  settleStatus?: number;
  throwOn?: 'verify' | 'settle' | 'both';
}

function fakeFetch(opts: FakeFacilitatorOpts = {}): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (opts.throwOn === 'both' || (opts.throwOn === 'verify' && url.endsWith('/verify'))) {
      throw new Error('network down');
    }
    if (url.endsWith('/verify')) {
      const body = opts.verify ?? { isValid: true, payer: 'GPAYER' };
      return jsonResponse(opts.verifyStatus ?? 200, body);
    }
    if (url.endsWith('/settle')) {
      if (opts.throwOn === 'both' || opts.throwOn === 'settle') throw new Error('network down');
      const body =
        opts.settle ?? { success: true, transaction: 'TXHASH123', network: 'stellar:testnet', payer: 'GPAYER' };
      return jsonResponse(opts.settleStatus ?? 200, body);
    }
    return jsonResponse(404, { error: 'not_found' });
  }) as typeof fetch;
}

function payload(transaction = 'BASE64TX'): PaymentPayload {
  return { x402Version: 2, resource: { url: 'http://x/api/content/article-1' }, payload: { transaction } };
}

function engine(overrides: Partial<PaywallOptions> = {}): PaywallEngine {
  return new PaywallEngine({
    ...BASE_OPTS,
    resolve: resolveResource(),
    ...overrides,
  } as PaywallOptions);
}

function headers(init: Record<string, string> = {}) {
  const map = new Map(Object.entries(init).map(([k, v]) => [k.toLowerCase(), v]));
  return { get: (name: string) => map.get(name.toLowerCase()) ?? null };
}

describe('PaywallEngine — 402 conformance (x402 v2)', () => {
  it('returns a spec-shaped 402 with accepts[] when no payment is presented', async () => {
    const out = await engine().handle({ url: 'http://x/api/content/article-1', headers: headers() });
    expect(out.status).toBe(402);
    expect(out.kind).toBe('payment_required');
    if (out.kind !== 'payment_required') return;
    expect(out.body.x402Version).toBe(2);
    expect(out.body.error).toBe('payment_required');
    expect(out.body.resource.url).toBe('http://x/api/content/article-1');
    const req = out.body.accepts[0]!;
    expect(req.scheme).toBe('exact');
    expect(req.network).toBe('stellar:testnet');
    expect(req.amount).toBe('200000');
    expect(req.asset).toBe(BASE_OPTS.asset);
    expect(req.payTo).toBe(BASE_OPTS.payTo);
    expect(req.maxTimeoutSeconds).toBe(60);
    expect(req.extra?.areFeesSponsored).toBe(true);
    expect(typeof req.extra?.nonce).toBe('string');
    expect(req.extra?.articleId).toBe('article-1');
  });

  it('echoes the 402 body in the PAYMENT-REQUIRED header (base64)', async () => {
    const out = await engine().handle({ url: 'http://x/api/content/article-1', headers: headers() });
    if (out.kind !== 'payment_required') throw new Error('expected 402');
    const headerVal = out.headers[HEADERS.paymentRequired]!;
    const decoded = decodeHeader<typeof out.body>(headerVal);
    expect(decoded).toEqual(out.body);
  });

  it('returns 404 when the resource cannot be resolved', async () => {
    const e = new PaywallEngine({ ...BASE_OPTS, resolve: async () => null } as PaywallOptions);
    const out = await e.handle({ url: 'http://x/api/content/nope', headers: headers() });
    expect(out.status).toBe(404);
    expect(out.kind).toBe('not_found');
  });

  it('rejects a malformed PAYMENT-SIGNATURE with invalid_payment_payload', async () => {
    const out = await engine().handle({
      url: 'http://x/api/content/article-1',
      headers: headers({ [HEADERS.paymentSignature]: 'not-base64-json' }),
    });
    expect(out.status).toBe(402);
    if (out.kind !== 'payment_required') return;
    expect(out.body.error).toBe('invalid_payment_payload');
  });
});

describe('PaywallEngine — paid retry', () => {
  it('settles a valid payment, returns 200 + receipt + token + cookie', async () => {
    const e = engine({ fetchImpl: fakeFetch() });
    const out = await e.handle({
      url: 'http://x/api/content/article-1',
      headers: headers({ [HEADERS.paymentSignature]: encodeHeader(payload()) }),
    });
    expect(out.status).toBe(200);
    expect(out.kind).toBe('paid');
    if (out.kind !== 'paid') return;
    expect(out.receipt.txHash).toBe('TXHASH123');
    expect(out.receipt.amountMicro).toBe('200000');
    expect(out.receipt.payer).toBe('GPAYER');
    expect(out.settlement.transaction).toBe('TXHASH123');
    expect(out.token.split('.')).toHaveLength(3);
    expect(out.headers['set-cookie']).toContain('paywall_article-1=');
    expect(out.headers[HEADERS.paywallToken]).toBe(out.token);
    expect(decodeHeader(out.headers[HEADERS.paymentResponse]!)).toMatchObject({ success: true, transaction: 'TXHASH123' });
  });

  it('allows a free re-read with the issued paywall token', async () => {
    const e = engine({ fetchImpl: fakeFetch() });
    const paid = await e.handle({
      url: 'http://x/api/content/article-1',
      headers: headers({ [HEADERS.paymentSignature]: encodeHeader(payload()) }),
    });
    if (paid.kind !== 'paid') throw new Error('expected paid');
    const reread = await e.handle({
      url: 'http://x/api/content/article-1',
      headers: headers({ [HEADERS.paywallToken]: paid.token }),
    });
    expect(reread.status).toBe(200);
    expect(reread.kind).toBe('token');
  });

  it('rejects a replayed payment payload with 409', async () => {
    const e = engine({ fetchImpl: fakeFetch() });
    const hdr = headers({ [HEADERS.paymentSignature]: encodeHeader(payload('REPLAYME')) });
    const first = await e.handle({ url: 'http://x/api/content/article-1', headers: hdr });
    expect(first.status).toBe(200);
    const second = await e.handle({ url: 'http://x/api/content/article-1', headers: hdr });
    expect(second.status).toBe(409);
    expect(second.kind).toBe('conflict');
  });

  it('maps a failed verification to payment_verification_failed (402)', async () => {
    const e = engine({ fetchImpl: fakeFetch({ verify: { isValid: false, invalidReason: 'wrong_amount' } }) });
    const out = await e.handle({
      url: 'http://x/api/content/article-1',
      headers: headers({ [HEADERS.paymentSignature]: encodeHeader(payload()) }),
    });
    expect(out.status).toBe(402);
    if (out.kind !== 'payment_required') return;
    expect(out.body.error).toBe('payment_verification_failed');
  });

  it('maps a failed settlement to payment_settlement_failed (402)', async () => {
    const e = engine({ fetchImpl: fakeFetch({ settle: { success: false, errorReason: 'submission_failed' } }) });
    const out = await e.handle({
      url: 'http://x/api/content/article-1',
      headers: headers({ [HEADERS.paymentSignature]: encodeHeader(payload()) }),
    });
    expect(out.status).toBe(402);
    if (out.kind !== 'payment_required') return;
    expect(out.body.error).toBe('payment_settlement_failed');
  });

  it('maps an unreachable facilitator to verifier_unavailable (503)', async () => {
    const e = engine({ fetchImpl: fakeFetch({ throwOn: 'both' }) });
    const out = await e.handle({
      url: 'http://x/api/content/article-1',
      headers: headers({ [HEADERS.paymentSignature]: encodeHeader(payload()) }),
    });
    expect(out.status).toBe(503);
    expect(out.kind).toBe('unavailable');
  });

  it('classifies agent vs human from X-CLIENT-KIND on the receipt', async () => {
    const e = engine({ fetchImpl: fakeFetch() });
    const out = await e.handle({
      url: 'http://x/api/content/article-1',
      headers: headers({ [HEADERS.paymentSignature]: encodeHeader(payload('AGENTTX')), [HEADERS.clientKind]: 'agent' }),
    });
    if (out.kind !== 'paid') throw new Error('expected paid');
    expect(out.receipt.clientKind).toBe('agent');
  });
});

describe('Express adapter', () => {
  async function withServer(run: (base: string) => Promise<void>): Promise<void> {
    const app = express();
    app.get(
      '/content/:slug',
      paywall({
        ...BASE_OPTS,
        fetchImpl: fakeFetch(),
        resolve: (req) => {
          const slug = new URL(req.url).pathname.split('/').pop() ?? '';
          return slug === 'article-1' ? RESOURCE : null;
        },
      }),
      (req, res) => {
        const info = getPaywall(res);
        res.json({ key: info.resource.key, paid: Boolean(info.receipt), token: Boolean(info.claims) });
      },
    );
    const server: Server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    const port = (server.address() as { port: number }).port;
    try {
      await run(`http://127.0.0.1:${port}`);
    } finally {
      server.close();
    }
  }

  it('serves a 402 for an unpaid request and 200 after a paid retry', async () => {
    await withServer(async (base) => {
      const unpaid = await fetch(`${base}/content/article-1`);
      expect(unpaid.status).toBe(402);
      const body = (await unpaid.json()) as { x402Version: number };
      expect(body.x402Version).toBe(2);

      const paid = await fetch(`${base}/content/article-1`, {
        headers: { [HEADERS.paymentSignature]: encodeHeader(payload('EXPRESSTX')) },
      });
      expect(paid.status).toBe(200);
      const json = (await paid.json()) as { key: string; paid: boolean };
      expect(json).toEqual({ key: 'article-1', paid: true, token: false });
      expect(paid.headers.get(HEADERS.paywallToken)).toBeTruthy();
    });
  });

  it('404s an unknown slug', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/content/does-not-exist`);
      expect(res.status).toBe(404);
    });
  });
});

describe('Next.js adapter', () => {
  it('returns a 402 Response for an unpaid request', async () => {
    const route = withPaywall<{ params: Promise<{ slug: string }> }>(
      { ...BASE_OPTS, fetchImpl: fakeFetch(), resolve: resolveResource() },
      async (_req, _ctx, info) => Response.json({ key: info.resource.key }),
    );
    const req = new Request('http://x/api/content/article-1');
    const res = await route(req, { params: Promise.resolve({ slug: 'article-1' }) });
    expect(res.status).toBe(402);
    const body = (await res.json()) as { x402Version: number };
    expect(body.x402Version).toBe(2);
  });

  it('settles and returns 200 + token header for a paid request', async () => {
    const route = withPaywall<{ params: Promise<{ slug: string }> }>(
      { ...BASE_OPTS, fetchImpl: fakeFetch(), resolve: resolveResource() },
      async (_req, _ctx, info) => Response.json({ key: info.resource.key, paid: Boolean(info.receipt) }),
    );
    const req = new Request('http://x/api/content/article-1', {
      headers: { [HEADERS.paymentSignature]: encodeHeader(payload('NEXTTXX')) },
    });
    const res = await route(req, { params: Promise.resolve({ slug: 'article-1' }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { key: string; paid: boolean };
    expect(body).toEqual({ key: 'article-1', paid: true });
    expect(res.headers.get(HEADERS.paywallToken)).toBeTruthy();
  });
});