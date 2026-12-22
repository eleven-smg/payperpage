import { describe, expect, it } from 'vitest';
import { HEADERS, encodeHeader, type PaymentRequired, type SettlementResponse } from '@payperpage/core';
import { fetchPaid, selectPaymentRequirement, type X402Payer } from '../src/index.js';

/**
 * @payperpage/agent tests: 402 challenge parsing, requirement selection, the
 * spend guard, and the full fetch → 402 → sign → retry → unlock flow with a
 * mocked HTTP layer and a mocked x402 payer (no network, no keys).
 */

const REQUIREMENT = {
  scheme: 'exact' as const,
  network: 'stellar:testnet' as const,
  amount: '200000',
  asset: 'CASSET000000000000000000000000000000000000000000000000000000',
  payTo: 'GPAYTO0000000000000000000000000000000000000000000000000000',
  maxTimeoutSeconds: 60,
  extra: { areFeesSponsored: true, nonce: 'n1', articleId: 'a1', assetCode: 'TUSD' },
};

const CHALLENGE: PaymentRequired = {
  x402Version: 2,
  error: 'payment_required',
  resource: { url: 'http://x/api/content/a1', description: 'A1', mimeType: 'application/json' },
  accepts: [REQUIREMENT],
};

describe('selectPaymentRequirement', () => {
  it('picks the exact / stellar:testnet option', () => {
    const picked = selectPaymentRequirement(CHALLENGE);
    expect(picked).toBe(REQUIREMENT);
  });

  it('returns null when no acceptable option exists', () => {
    expect(selectPaymentRequirement(null)).toBeNull();
    expect(selectPaymentRequirement({ ...CHALLENGE, accepts: [] })).toBeNull();
    expect(
      selectPaymentRequirement({
        ...CHALLENGE,
        accepts: [{ ...REQUIREMENT, network: 'ethereum:mainnet' }] as PaymentRequired['accepts'],
      }),
    ).toBeNull();
  });
});

function fakePayer(address = 'GPAYER'): X402Payer & { calls: number } {
  return {
    address,
    calls: 0,
    async createPayment() {
      this.calls++;
      return { x402Version: 2, payload: { transaction: 'SIGNEDTX' } };
    },
  };
}

function challengeResponse(): Response {
  return new Response(JSON.stringify(CHALLENGE), {
    status: 402,
    headers: { 'content-type': 'application/json', [HEADERS.paymentRequired]: encodeHeader(CHALLENGE) },
  });
}

function unlockedResponse(settlement: SettlementResponse, token = 'JWT.TOKEN.HERE'): Response {
  return new Response(
    JSON.stringify({
      access: 'paid',
      article: { slug: 'a1', title: 'A1', bodyMarkdown: '# Full content' },
      content: '# Full content',
    }),
    {
      status: 200,
      headers: {
        'content-type': 'application/json',
        [HEADERS.paymentResponse]: encodeHeader(settlement),
        [HEADERS.paywallToken]: token,
      },
    },
  );
}

describe('fetchPaid', () => {
  it('returns content directly when the resource is already unlocked (200)', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ article: { slug: 'a1', bodyMarkdown: 'hi' }, content: 'hi' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    const res = await fetchPaid('http://x/api/content/a1', { fetchImpl, loadEnvFile: false });
    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(res.paymentAttempted).toBe(false);
    expect(res.content).toBe('hi');
  });

  it('runs the full 402 → sign → retry → unlock flow', async () => {
    const settlement: SettlementResponse = {
      success: true,
      transaction: 'REALTXHASH',
      network: 'stellar:testnet',
      payer: 'GPAYER',
    };
    let calls = 0;
    const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      calls++;
      const hasPayment = Boolean((init?.headers as Record<string, string>)?.[HEADERS.paymentSignature]);
      return hasPayment ? unlockedResponse(settlement) : challengeResponse();
    }) as typeof fetch;

    const payer = fakePayer();
    const res = await fetchPaid('http://x/api/content/a1', {
      fetchImpl,
      payer,
      loadEnvFile: false,
    });
    expect(res.ok).toBe(true);
    expect(calls).toBe(2);
    expect(payer.calls).toBe(1);
    expect(res.payment?.txHash).toBe('REALTXHASH');
    expect(res.payment?.amountMicro).toBe('200000');
    expect(res.payment?.clientKind).toBe('agent');
    expect(res.paywallToken).toBe('JWT.TOKEN.HERE');
    expect(res.paymentAttempted).toBe(true);
  });

  it('refuses to pay above the spend cap without signing', async () => {
    const fetchImpl = (async () => challengeResponse()) as typeof fetch;
    const payer = fakePayer();
    const res = await fetchPaid('http://x/api/content/a1', {
      fetchImpl,
      payer,
      maxPriceUsd: '0.01', // 100000 atomic < 200000 price
      loadEnvFile: false,
    });
    expect(res.ok).toBe(false);
    expect(res.errorCode).toBe('price_exceeds_limit');
    expect(payer.calls).toBe(0);
    expect(res.paymentAttempted).toBeFalsy();
  });

  it('reports a missing payer secret', async () => {
    const fetchImpl = (async () => challengeResponse()) as typeof fetch;
    const res = await fetchPaid('http://x/api/content/a1', {
      fetchImpl,
      secret: '',
      loadEnvFile: false,
    });
    expect(res.ok).toBe(false);
    expect(res.errorCode).toBe('missing_payer_secret');
  });

  it('surfaces a non-402 error from the server', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: 'article_not_found' }), { status: 404 })) as typeof fetch;
    const res = await fetchPaid('http://x/api/content/nope', { fetchImpl, loadEnvFile: false });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(404);
    expect(res.errorCode).toBe('article_not_found');
  });

  it('reports a rejected paid retry (e.g. verification failed)', async () => {
    const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const hasPayment = Boolean((init?.headers as Record<string, string>)?.[HEADERS.paymentSignature]);
      if (!hasPayment) return challengeResponse();
      return new Response(JSON.stringify({ error: 'payment_verification_failed' }), {
        status: 402,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    const res = await fetchPaid('http://x/api/content/a1', { fetchImpl, payer: fakePayer(), loadEnvFile: false });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(402);
    expect(res.errorCode).toBe('payment_verification_failed');
    expect(res.paymentAttempted).toBe(true);
  });
});