import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { FileStore, getConfig, type AppConfig, type PaymentPayload, type PaymentRequirements } from '@payperpage/core';
import { createVerifierApp } from '../src/app.js';
import { buildReceipt, paymentKey, settlementContextFromHeader } from '../src/receipts.js';
import type { FacilitatorScheme } from '../src/facilitator.js';

/**
 * @payperpage/verifier tests: the x402 facilitator HTTP API (/supported, /verify,
 * /settle) with an injected fake facilitator, replay rejection, requirement
 * safety checks, and the receipts/stats/articles/CSV/config read API. No network.
 */

const ASSET = `C${'1'.repeat(55)}`;
const PAYTO = `G${'2'.repeat(55)}`;
const FACILITATOR = `G${'3'.repeat(55)}`;

function testConfig(storeFile: string): AppConfig {
  return getConfig(
    {
      ASSET_MODE: 'demo',
      ASSET_CODE: 'TUSD',
      ASSET_ISSUER: `G${'4'.repeat(55)}`,
      ASSET_CONTRACT_ID: ASSET,
      PUBLISHER_ADDRESS: PAYTO,
      PUBLISHER_SECRET: 'S'.repeat(64),
      FACILITATOR_ADDRESS: FACILITATOR,
      FACILITATOR_SECRET: 'S'.repeat(64),
      AGENT_ADDRESS: `G${'5'.repeat(55)}`,
      AGENT_SECRET: 'S'.repeat(64),
      PAYWALL_JWT_SECRET: 'test-jwt-secret',
      VERIFIER_PORT: '4000',
      WEB_PORT: '3000',
      STORE_FILE: storeFile,
    },
    process.cwd(),
  );
}

function requirements(over: Partial<PaymentRequirements> = {}): PaymentRequirements {
  return {
    scheme: 'exact',
    network: 'stellar:testnet',
    amount: '200000',
    asset: ASSET,
    payTo: PAYTO,
    maxTimeoutSeconds: 60,
    extra: { areFeesSponsored: true, nonce: 'n1', articleId: 'a1', assetCode: 'TUSD' },
    ...over,
  };
}

function payload(transaction = 'VDFACILITATORTX'): PaymentPayload {
  return { x402Version: 2, resource: { url: 'http://x/api/content/a1' }, accepted: requirements(), payload: { transaction } };
}

interface FakeOpts {
  verify?: { isValid: boolean; invalidReason?: string; payer?: string };
  settle?: { success: boolean; transaction?: string; errorReason?: string };
}

function fakeFacilitator(opts: FakeOpts = {}): FacilitatorScheme {
  let n = 0;
  return {
    verify: async () => opts.verify ?? { isValid: true, payer: 'GPAYER' },
    settle: async () => {
      if (opts.settle) return opts.settle as never;
      // Unique tx per settle so receipt dedupe-by-txHash doesn't collapse them.
      n += 1;
      return { success: true, transaction: `SETTLETX_${n}`, network: 'stellar:testnet', payer: 'GPAYER' };
    },
  } as FacilitatorScheme;
}

let dir: string;
let store: FileStore;
let server: Server;
let base: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'payperpage-verifier-'));
  const storeFile = path.join(dir, 'store.json');
  store = new FileStore(storeFile);
  store.setArticles([
    {
      id: 'a1',
      slug: 'a1',
      title: 'Article One',
      dek: 'First',
      author: 'Devine',
      body: '# Body of article one',
      priceMicro: '200000',
      tags: ['x402'],
      publishedAt: '2026-12-20',
      previewChars: 100,
      agentSummary: 'Summary one',
    },
  ]);
  const cfg = testConfig(storeFile);
  const app = createVerifierApp({ config: cfg, store, facilitator: fakeFacilitator() });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe('facilitator API', () => {
  it('GET /supported advertises exact / stellar:testnet', async () => {
    const res = await fetch(`${base}/supported`);
    const body = (await res.json()) as { kinds: Array<{ scheme: string; network: string }> };
    expect(res.status).toBe(200);
    expect(body.kinds[0]?.scheme).toBe('exact');
    expect(body.kinds[0]?.network).toBe('stellar:testnet');
  });

  it('POST /verify returns isValid for a well-formed payload', async () => {
    const res = await fetch(`${base}/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ x402Version: 2, paymentPayload: payload(), paymentRequirements: requirements() }),
    });
    const body = (await res.json()) as { isValid: boolean };
    expect(res.status).toBe(200);
    expect(body.isValid).toBe(true);
  });

  it('POST /verify rejects a requirements/asset mismatch', async () => {
    const res = await fetch(`${base}/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        x402Version: 2,
        paymentPayload: payload('MISMATCH'),
        paymentRequirements: requirements({ asset: `C${'9'.repeat(55)}` }),
      }),
    });
    const body = (await res.json()) as { isValid: boolean; invalidReason?: string };
    expect(body.isValid).toBe(false);
    expect(body.invalidReason).toBe('unsupported_asset');
  });

  it('POST /verify 400s a malformed body', async () => {
    const res = await fetch(`${base}/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ x402Version: 1 }),
    });
    expect(res.status).toBe(400);
  });

  it('POST /settle records a receipt and returns the settlement', async () => {
    const res = await fetch(`${base}/settle`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ x402Version: 2, paymentPayload: payload('SETTLE1'), paymentRequirements: requirements() }),
    });
    const body = (await res.json()) as { success: boolean; transaction: string };
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.transaction).toMatch(/^SETTLETX_/);
    // Receipt persisted for the settled article.
    const receipts = store.getData().receipts;
    expect(receipts.some((r) => r.txHash === body.transaction && r.articleId === 'a1')).toBe(true);
  });

  it('POST /settle rejects a replayed payment payload with 409', async () => {
    const body = JSON.stringify({
      x402Version: 2,
      paymentPayload: payload('REPLAY_SETTLE'),
      paymentRequirements: requirements(),
    });
    const first = await fetch(`${base}/settle`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    expect(first.status).toBe(200);
    const second = await fetch(`${base}/settle`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    expect(second.status).toBe(409);
    const json = (await second.json()) as { errorReason?: string };
    expect(json.errorReason).toBe('payment_already_used');
  });
});

describe('read API', () => {
  it('GET /health reports ok + asset', async () => {
    const body = (await (await fetch(`${base}/health`)).json()) as { ok: boolean; assetCode: string };
    expect(body.ok).toBe(true);
    expect(body.assetCode).toBe('TUSD');
  });

  it('GET /api/config exposes network + x402 routes', async () => {
    const body = (await (await fetch(`${base}/api/config`)).json()) as {
      network: string;
      assetName: string;
      x402: { scheme: string };
    };
    expect(body.network).toBe('stellar:testnet');
    expect(body.assetName).toBe('Test USDC (TUSD)');
    expect(body.x402.scheme).toBe('exact');
  });

  it('GET /api/articles lists the catalog with agent metadata', async () => {
    const body = (await (await fetch(`${base}/api/articles`)).json()) as {
      articles: Array<{ slug: string; agent: { protocol: string } }>;
    };
    expect(body.articles).toHaveLength(1);
    expect(body.articles[0]?.slug).toBe('a1');
    expect(body.articles[0]?.agent.protocol).toBe('x402');
  });

  it('GET /api/stats aggregates earnings + human/agent split', async () => {
    const body = (await (await fetch(`${base}/api/stats`)).json()) as {
      totals: { payments: number; earningsMicro: string };
      payout: { address: string };
    };
    expect(body.totals.payments).toBeGreaterThanOrEqual(2);
    expect(BigInt(body.totals.earningsMicro)).toBeGreaterThan(0n);
    expect(body.payout.address).toBe(PAYTO);
  });

  it('GET /api/export.csv returns a CSV with a header row', async () => {
    const res = await fetch(`${base}/api/export.csv`);
    const csv = await res.text();
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(csv.split('\r\n')[0]).toContain('tx_hash');
  });
});

describe('receipts helpers', () => {
  it('paymentKey is a stable sha256 of the transaction', () => {
    expect(paymentKey(payload('ABC'))).toBe(paymentKey(payload('ABC')));
    expect(paymentKey(payload('ABC'))).not.toBe(paymentKey(payload('XYZ')));
    expect(paymentKey(payload('ABC'))).toMatch(/^[0-9a-f]{64}$/);
  });

  it('settlementContextFromHeader decodes client kind + user agent', () => {
    const header = Buffer.from(JSON.stringify({ userAgent: 'payperpage-agent/1.0', clientKind: 'agent', resource: 'http://x' })).toString('base64');
    const ctx = settlementContextFromHeader(header, null);
    expect(ctx.clientKind).toBe('agent');
    expect(ctx.userAgent).toBe('payperpage-agent/1.0');
  });

  it('buildReceipt maps a settlement into a stored receipt', () => {
    const receipt = buildReceipt({
      store,
      payload: payload('BUILDTX'),
      requirements: requirements(),
      settlement: { success: true, transaction: 'BUILDTX', network: 'stellar:testnet', payer: 'GPAYER' },
      context: { userAgent: 'ua', clientKind: 'human', resource: 'http://x' },
      ledger: 42,
      now: new Date('2026-12-22T00:00:00Z'),
    });
    expect(receipt.txHash).toBe('BUILDTX');
    expect(receipt.articleId).toBe('a1');
    expect(receipt.slug).toBe('a1');
    expect(receipt.clientKind).toBe('human');
    expect(receipt.ledger).toBe(42);
    expect(receipt.amountMicro).toBe('200000');
  });
});