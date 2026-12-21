import { describe, expect, it } from 'vitest';
import {
  decimalToMicro,
  formatUsd,
  microToDecimal,
  sumMicro,
  buildPaymentRequired,
  encodeHeader,
  decodeHeader,
  isValidPaymentPayloadShape,
  signPaywallToken,
  verifyPaywallToken,
  classifyClientKind,
  parseArticleMarkdown,
  computeStats,
  emptyData,
  receiptsToCsv,
  type Receipt,
} from '../src/index.js';

describe('money', () => {
  it('converts decimal USD to 7-decimal atomic units exactly', () => {
    expect(decimalToMicro('0.02')).toBe('200000');
    expect(decimalToMicro('0.002')).toBe('20000');
    expect(decimalToMicro('1')).toBe('10000000');
    expect(decimalToMicro('0.0000001')).toBe('1');
    expect(decimalToMicro(0.05)).toBe('500000');
  });

  it('rejects invalid amounts', () => {
    expect(() => decimalToMicro('-1')).toThrow();
    expect(() => decimalToMicro('1.12345678')).toThrow();
    expect(() => decimalToMicro('abc')).toThrow();
  });

  it('round-trips', () => {
    for (const v of ['0.01', '0.02', '0.035', '12.5', '1', '0.0000001']) {
      expect(microToDecimal(decimalToMicro(v))).toBe(v);
    }
    expect(microToDecimal('200000')).toBe('0.02');
    expect(microToDecimal(20000n)).toBe('0.002');
  });

  it('formats USD for UI', () => {
    expect(formatUsd('20000')).toBe('$0.002');
    expect(formatUsd('200000')).toBe('$0.02');
    expect(formatUsd('500000')).toBe('$0.05');
  });

  it('sums micro amounts', () => {
    expect(sumMicro(['20000', '30000', 1n])).toBe('50001');
  });
});

describe('x402 http', () => {
  it('builds a v2 PaymentRequired with accepts', () => {
    const body = buildPaymentRequired({
      resource: { url: 'https://example.com/api/content/x', description: 'd', mimeType: 'text/markdown' },
      accepts: [
        {
          scheme: 'exact',
          network: 'stellar:testnet',
          amount: '20000',
          asset: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
          payTo: 'GACID6GQXHUST7R2YPDXSRTSVUZERFOB7LRJX4TXW3NECZZKIT3GHSQE',
          maxTimeoutSeconds: 60,
          extra: { areFeesSponsored: true },
        },
      ],
      error: 'payment_required',
    });
    expect(body.x402Version).toBe(2);
    expect(body.accepts).toHaveLength(1);
    expect(body.accepts[0]!.scheme).toBe('exact');
    expect(body.accepts[0]!.network).toBe('stellar:testnet');
    expect(body.error).toBe('payment_required');
  });

  it('encodes and decodes base64 headers', () => {
    const obj = { x402Version: 2, hello: 'world' };
    expect(decodeHeader(encodeHeader(obj))).toEqual(obj);
    expect(decodeHeader('not-base64!!')).toBeNull();
    expect(decodeHeader(null)).toBeNull();
  });

  it('validates payment payload shape', () => {
    expect(isValidPaymentPayloadShape({ x402Version: 2, payload: { transaction: 'AAAA' } })).toBe(true);
    expect(isValidPaymentPayloadShape({ x402Version: 1, payload: { transaction: 'AAAA' } })).toBe(false);
    expect(isValidPaymentPayloadShape({ x402Version: 2, payload: {} })).toBe(false);
    expect(isValidPaymentPayloadShape(null)).toBe(false);
  });
});

describe('paywall tokens', () => {
  const secret = 'test-secret-0123456789';
  const now = 1_700_000_000;

  it('signs and verifies', () => {
    const token = signPaywallToken(
      { sub: 'article-1', addr: 'GABC', jti: 'tx1', iat: now, exp: now + 60 },
      secret,
    );
    const res = verifyPaywallToken(token, secret, { now });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.claims.sub).toBe('article-1');
      expect(res.claims.scope).toBe('read');
    }
  });

  it('rejects a tampered payload', () => {
    const token = signPaywallToken({ sub: 'a', addr: 'G', jti: 't', iat: now, exp: now + 60 }, secret);
    const [h, , s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ iss: 'payperpage', sub: 'b', scope: 'read', exp: now + 60 }))
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(verifyPaywallToken(`${h}.${forged}.${s}`, secret, { now }).ok).toBe(false);
  });

  it('rejects wrong secret', () => {
    const token = signPaywallToken({ sub: 'a', addr: 'G', jti: 't', iat: now, exp: now + 60 }, secret);
    expect(verifyPaywallToken(token, 'other', { now }).ok).toBe(false);
  });

  it('reports expiry', () => {
    const token = signPaywallToken({ sub: 'a', addr: 'G', jti: 't', iat: now, exp: now - 1 }, secret);
    const res = verifyPaywallToken(token, secret, { now });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('expired');
  });

  it('handles malformed input', () => {
    expect(verifyPaywallToken('a.b', secret).ok).toBe(false);
    expect(verifyPaywallToken('', secret).ok).toBe(false);
  });
});

describe('client kind', () => {
  it('honours explicit header', () => {
    expect(classifyClientKind('agent', 'Mozilla/5.0')).toBe('agent');
    expect(classifyClientKind('HUMAN', 'curl/8')).toBe('human');
  });
  it('falls back to UA heuristics', () => {
    expect(classifyClientKind(null, 'payperpage-agent/1.0 (cli)')).toBe('agent');
    expect(classifyClientKind(null, 'Mozilla/5.0 (Windows NT 10.0) Chrome/120')).toBe('human');
    expect(classifyClientKind(null, null)).toBe('unknown');
  });
});

describe('content parsing', () => {
  it('parses front-matter into an article record', () => {
    const md = `---
title: Hello
dek: A test
author: Ada
price: 0.02
tags: a, b
publishedAt: 2026-12-15
previewChars: 10
agentSummary: Summary here
---
Body text`;
    const a = parseArticleMarkdown(md, 'hello');
    expect(a.slug).toBe('hello');
    expect(a.title).toBe('Hello');
    expect(a.priceMicro).toBe('200000');
    expect(a.tags).toEqual(['a', 'b']);
    expect(a.body).toBe('Body text');
    expect(a.agentSummary).toBe('Summary here');
  });

  it('throws without front-matter', () => {
    expect(() => parseArticleMarkdown('no meta', 'x')).toThrow();
  });
});

describe('stats', () => {
  const receipt = (over: Partial<Receipt>): Receipt => ({
    id: 'r1',
    articleId: 'a1',
    slug: 'a1',
    title: 'A1',
    payer: 'GPAYER',
    payTo: 'GPAYTO',
    amountMicro: '20000',
    asset: 'CASSET',
    assetCode: 'tUSDC',
    network: 'stellar:testnet',
    txHash: 'tx1',
    ledger: 1,
    settledAt: '2026-12-20T00:00:00.000Z',
    clientKind: 'human',
    userAgent: 'Mozilla',
    nonce: 'n1',
    verifiedBy: 'own-facilitator',
    resource: 'http://localhost/api/content/a1',
    ...over,
  });

  it('aggregates earnings and splits', () => {
    const data = emptyData();
    data.articles = [
      {
        id: 'a1',
        slug: 'a1',
        title: 'A1',
        dek: '',
        author: '',
        body: '',
        priceMicro: '20000',
        tags: [],
        publishedAt: '2026-12-15',
        previewChars: 100,
        agentSummary: '',
      },
    ];
    data.receipts = [receipt({}), receipt({ id: 'r2', txHash: 'tx2', clientKind: 'agent', amountMicro: '30000' })];
    data.views = { a1: { views: 5, viewsHuman: 3, viewsAgent: 2 } };
    const s = computeStats(data);
    expect(s.totals.payments).toBe(2);
    expect(s.totals.humanPayments).toBe(1);
    expect(s.totals.agentPayments).toBe(1);
    expect(s.totals.earningsMicro).toBe('50000');
    expect(s.articles[0]!.earningsMicro).toBe('50000');
    expect(s.recent).toHaveLength(2);
  });

  it('exports CSV with header and escaped cells', () => {
    const csv = receiptsToCsv([receipt({ title: 'A, "quoted" title' })]);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toContain('receipt_id');
    expect(lines[1]).toContain('"A, ""quoted"" title"');
  });
});
