#!/usr/bin/env node
/**
 * End-to-end PROOF on real Stellar testnet:
 *
 *   1. boot the PayPerPage verifier (x402 facilitator + receipts API) in-process
 *   2. HUMAN payment: a demo wallet hits a paywalled article → 402 → signs a TUSD
 *      SAC transfer → facilitator verifies + settles on-chain → content unlocks
 *   3. AGENT payment: `@payperpage/agent` does the same autonomously
 *   4. assert both tx hashes are real on Horizon, appear in /api/receipts + stats
 *   5. prove replay is rejected (409) and a paywall token allows a free re-read
 *
 *   pnpm run e2e
 *
 * Writes evidence/e2e-evidence.json for SUBMISSION.md. Testnet only.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { getConfig, loadEnv, FileStore } from '@payperpage/core';
import { fetchPaid } from '@payperpage/agent';
import { createVerifierApp } from '../apps/verifier/src/app.js';
import { createStellarFacilitator } from '../apps/verifier/src/facilitator.js';
import { repoRoot } from './lib/env.js';
import { horizon } from './lib/stellar.js';

const TEST_PORT = Number.parseInt(process.env.E2E_PORT || '4310', 10);

interface EvidencePayment {
  kind: 'human' | 'agent';
  slug: string;
  title: string;
  payer: string;
  payTo: string;
  amountMicro: string;
  amountTusd: string;
  txHash: string;
  explorerUrl: string;
  onChain: boolean;
  ledger: number | null;
}

function log(step: string, msg: string): void {
  console.log(`  [${step}] ${msg}`);
}

/** Error codes that mean NO settlement happened, so a retry is safe (no double-pay). */
const RETRYABLE = new Set(['payment_verification_failed', 'verifier_unavailable', 'network_error', 'payment_signing_failed']);

type FetchPaidResult = Awaited<ReturnType<typeof fetchPaid>>;

/** Run fetchPaid, retrying transient (non-settling) failures once or twice. */
async function payWithRetry(url: string, options: Parameters<typeof fetchPaid>[1], attempts = 3): Promise<FetchPaidResult> {
  let last: FetchPaidResult | undefined;
  for (let i = 1; i <= attempts; i++) {
    const res = await fetchPaid(url, options);
    if (res.ok) return res;
    last = res;
    const code = res.errorCode ?? '';
    if (!RETRYABLE.has(code) || i === attempts) break;
    log('retry', `attempt ${i} failed (${code}: ${res.error}); retrying in ${i}s — no settlement occurred`);
    await new Promise((r) => setTimeout(r, i * 1000));
  }
  return last!;
}

async function verifyOnChain(txHash: string): Promise<{ ok: boolean; ledger: number | null }> {
  try {
    const res = await fetch(`https://horizon-testnet.stellar.org/transactions/${txHash}`);
    if (!res.ok) return { ok: false, ledger: null };
    const json = (await res.json()) as { successful?: boolean; ledger?: number };
    return { ok: json.successful === true, ledger: typeof json.ledger === 'number' ? json.ledger : null };
  } catch {
    return { ok: false, ledger: null };
  }
}

async function main(): Promise<void> {
  const root = repoRoot();
  loadEnv(root);
  const cfg = getConfig(process.env, root);

  if (!cfg.facilitatorSecret || !cfg.publisherAddress || !cfg.assetContractId) {
    throw new Error('config incomplete — run `pnpm run setup` first');
  }
  const store = new FileStore(cfg.storeFile);
  const articles = store.listArticles();
  if (articles.length === 0) {
    throw new Error('store has no articles — run `pnpm run setup` first');
  }
  if (cfg.demoWalletSecrets.length === 0) {
    throw new Error('no demo wallets configured — run `pnpm run setup` first');
  }

  // Bind the facilitator + verifier to a dedicated test port so the embedded
  // paywall middleware posts back to itself.
  const testCfg = { ...cfg, verifierPort: TEST_PORT, verifierUrl: `http://127.0.0.1:${TEST_PORT}` };
  const facilitator = createStellarFacilitator({
    facilitatorSecret: cfg.facilitatorSecret,
    rpcUrl: cfg.rpcUrl,
    horizonUrl: cfg.horizonUrl,
  });
  const app = createVerifierApp({
    config: testCfg,
    store,
    facilitator,
    publicWebUrl: testCfg.webUrl,
    log: (m) => log('verifier', m),
  });

  const server = app.listen(TEST_PORT, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  log('boot', `verifier listening on ${base} (network ${cfg.network})`);

  // Health.
  const health = await (await fetch(`${base}/health`)).json();
  log('boot', `health ok=${health.ok} asset=${health.assetCode} SAC=${health.assetContractId}`);

  const evidence: EvidencePayment[] = [];
  const humanArticle = articles[0]!;
  const agentArticle = articles[1] ?? articles[0]!;
  const humanSecret = cfg.demoWalletSecrets[0]!;
  const agentSecret = cfg.agentSecret;

  // ── 1. HUMAN payment (demo wallet) ────────────────────────────────────────
  log('human', `paying "${humanArticle.slug}" (${humanArticle.priceMicro} atomic) with demo wallet`);
  const human = await payWithRetry(`${base}/express/content/${humanArticle.slug}`, {
    secret: humanSecret,
    clientKind: 'human',
    userAgent: 'PayPerPage E2E (human; embedded testnet key)',
    rpcUrl: cfg.rpcUrl,
    horizonUrl: cfg.horizonUrl,
    explorerBaseUrl: cfg.explorerBaseUrl,
    loadEnvFile: false,
  });
  if (!human.ok || !human.payment?.txHash) {
    throw new Error(`human payment failed: ${human.errorCode} ${human.error}`);
  }
  const humanChain = await verifyOnChain(human.payment.txHash);
  log('human', `settled tx ${human.payment.txHash} onChain=${humanChain.ok} ledger=${humanChain.ledger}`);
  evidence.push({
    kind: 'human',
    slug: humanArticle.slug,
    title: humanArticle.title,
    payer: human.payment.payer,
    payTo: human.payment.payTo,
    amountMicro: human.payment.amountMicro,
    amountTusd: human.payment.amountUsd,
    txHash: human.payment.txHash,
    explorerUrl: human.payment.explorerUrl,
    onChain: humanChain.ok,
    ledger: humanChain.ledger,
  });

  // ── 2. AGENT payment (@payperpage/agent) ──────────────────────────────────
  log('agent', `paying "${agentArticle.slug}" (${agentArticle.priceMicro} atomic) with agent wallet`);
  const agent = await payWithRetry(`${base}/express/content/${agentArticle.slug}`, {
    secret: agentSecret,
    clientKind: 'agent',
    rpcUrl: cfg.rpcUrl,
    horizonUrl: cfg.horizonUrl,
    explorerBaseUrl: cfg.explorerBaseUrl,
    loadEnvFile: false,
  });
  if (!agent.ok || !agent.payment?.txHash) {
    throw new Error(`agent payment failed: ${agent.errorCode} ${agent.error}`);
  }
  const agentChain = await verifyOnChain(agent.payment.txHash);
  log('agent', `settled tx ${agent.payment.txHash} onChain=${agentChain.ok} ledger=${agentChain.ledger}`);
  evidence.push({
    kind: 'agent',
    slug: agentArticle.slug,
    title: agentArticle.title,
    payer: agent.payment.payer,
    payTo: agent.payment.payTo,
    amountMicro: agent.payment.amountMicro,
    amountTusd: agent.payment.amountUsd,
    txHash: agent.payment.txHash,
    explorerUrl: agent.payment.explorerUrl,
    onChain: agentChain.ok,
    ledger: agentChain.ledger,
  });

  // ── 3. Replay rejected (409) ──────────────────────────────────────────────
  let replayStatus = 0;
  if (human.paymentSignatureHeader) {
    const replay = await fetch(`${base}/express/content/${humanArticle.slug}`, {
      headers: {
        'PAYMENT-SIGNATURE': human.paymentSignatureHeader,
        'X-CLIENT-KIND': 'human',
      },
    });
    replayStatus = replay.status;
    log('replay', `resent identical payment → HTTP ${replay.status} (expect 409)`);
  }

  // ── 4. Paywall token allows a free re-read (200, no new payment) ──────────
  let tokenStatus = 0;
  if (human.paywallToken) {
    const reread = await fetch(`${base}/express/content/${humanArticle.slug}`, {
      headers: { 'X-PAYWALL-TOKEN': human.paywallToken },
    });
    tokenStatus = reread.status;
    const body = (await reread.json()) as { access?: string };
    log('token', `re-read with paywall token → HTTP ${reread.status} access=${body.access} (expect 200/token)`);
  }

  // ── 5. Verifier receipts + stats reflect both payments ────────────────────
  const receipts = (await (await fetch(`${base}/api/receipts`)).json()) as {
    receipts: Array<{ txHash: string; clientKind: string; slug: string }>;
  };
  const stats = (await (await fetch(`${base}/api/stats`)).json()) as {
    totals: { payments: number; humanPayments: number; agentPayments: number; earningsMicro: string };
  };
  const receiptHashes = new Set(receipts.receipts.map((r) => r.txHash));
  const humanInReceipts = receiptHashes.has(human.payment.txHash);
  const agentInReceipts = receiptHashes.has(agent.payment.txHash);
  log('stats', `payments=${stats.totals.payments} human=${stats.totals.humanPayments} agent=${stats.totals.agentPayments} earnings=${stats.totals.earningsMicro} atomic`);
  log('stats', `human receipt recorded=${humanInReceipts} agent receipt recorded=${agentInReceipts}`);

  server.close();

  // ── Summary ───────────────────────────────────────────────────────────────
  const ok =
    humanChain.ok &&
    agentChain.ok &&
    humanInReceipts &&
    agentInReceipts &&
    replayStatus === 409 &&
    tokenStatus === 200;

  console.log('');
  console.log('  PayPerPage e2e — real Stellar testnet settlement');
  console.log('  ─────────────────────────────────────────────────');
  for (const p of evidence) {
    console.log(`  ${p.kind.toUpperCase().padEnd(5)} ${p.slug}`);
    console.log(`        paid ${p.amountTusd} TUSD (${p.amountMicro} atomic) from ${p.payer}`);
    console.log(`        tx   ${p.txHash}`);
    console.log(`        link ${p.explorerUrl}  onChain=${p.onChain}${p.ledger ? ` ledger=${p.ledger}` : ''}`);
  }
  console.log(`  replay rejected (409): ${replayStatus === 409 ? 'YES' : `NO (${replayStatus})`}`);
  console.log(`  token re-read (200):   ${tokenStatus === 200 ? 'YES' : `NO (${tokenStatus})`}`);
  console.log(`  RESULT: ${ok ? 'PASS ✅' : 'FAIL ❌'}`);

  const outDir = path.join(root, 'evidence');
  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'e2e-evidence.json');
  writeFileSync(
    outFile,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        network: cfg.network,
        asset: { code: cfg.assetCode, label: 'Test USDC (TUSD)', sac: cfg.assetContractId, issuer: cfg.assetIssuer },
        payments: evidence,
        checks: {
          humanOnChain: humanChain.ok,
          agentOnChain: agentChain.ok,
          humanReceiptRecorded: humanInReceipts,
          agentReceiptRecorded: agentInReceipts,
          replayRejected: replayStatus === 409,
          tokenReread: tokenStatus === 200,
          totals: stats.totals,
        },
        pass: ok,
      },
      null,
      2,
    ),
    'utf8',
  );
  log('done', `evidence written to ${outFile}`);

  if (!ok) process.exit(1);
}

main().catch((err) => {
  console.error('e2e failed:', err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});