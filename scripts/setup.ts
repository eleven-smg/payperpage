#!/usr/bin/env node
/**
 * One-command setup for PayPerPage on Stellar testnet:
 *
 *   1. generate keypairs into `.env` (if missing)
 *   2. fund every account with XLM via Friendbot
 *   3. deploy (or reuse) the demo asset's Stellar Asset Contract
 *   4. open trustlines + issue "Test USDC (TUSD)" to the paying wallets
 *   5. seed the article catalog into the local store
 *
 *   pnpm run setup            # full flow
 *   pnpm run setup --skip-fund  # skip Friendbot (accounts already funded)
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Asset, Keypair } from '@stellar/stellar-sdk';
import {
  DEMO_ASSET,
  FileStore,
  TESTNET,
  getConfig,
  loadArticlesFromDir,
  loadEnv,
} from '@payperpage/core';
import { ensureKeys } from './gen-keys.js';
import { readEnvFile, repoRoot, writeEnv } from './lib/env.js';
import {
  assetBalance,
  ensureSac,
  ensureTrustline,
  fundAccount,
  loadAccount,
  mint,
} from './lib/stellar.js';

/** How much TUSD (standard units) each paying wallet receives: 10 TUSD. */
const MINT_AMOUNT = '10';
/** Trustline limit: 1000 TUSD. */
const TRUSTLINE_LIMIT = '10000000000';
/** Re-mint only when the wallet holds less than this many TUSD. */
const MINT_THRESHOLD = 5;

async function main(): Promise<void> {
  const skipFund = process.argv.includes('--skip-fund');
  const root = repoRoot();

  // 1. Keys (idempotent — reuses existing .env secrets).
  if (!existsSync(path.join(root, '.env'))) {
    console.log('▶ generating testnet keypairs…');
    ensureKeys();
  }
  loadEnv(root);
  const cfg = getConfig(process.env, root);

  const facilitator = Keypair.fromSecret(cfg.facilitatorSecret);
  const publisher = Keypair.fromSecret(cfg.publisherSecret);
  const agent = Keypair.fromSecret(cfg.agentSecret);
  const issuer = Keypair.fromSecret(cfg.assetIssuerSecret);
  const demoWallets = cfg.demoWalletSecrets.map((s) => Keypair.fromSecret(s));

  const accounts: Array<{ label: string; kp: Keypair }> = [
    { label: 'facilitator', kp: facilitator },
    { label: 'publisher', kp: publisher },
    { label: 'agent', kp: agent },
    { label: 'asset issuer', kp: issuer },
    ...demoWallets.map((kp, i) => ({ label: `demo wallet ${i + 1}`, kp })),
  ];

  // 2. Fund with XLM.
  if (!skipFund) {
    console.log('▶ funding accounts with testnet XLM (Friendbot)…');
    for (const { label, kp } of accounts) {
      const res = await fundAccount(kp.publicKey());
      console.log(`  ${res.funded ? 'funded   ' : 'existing '} ${label.padEnd(13)} ${kp.publicKey()}${res.txHash ? ` (tx ${res.txHash.slice(0, 16)}…)` : ''}`);
    }
  } else {
    console.log('▶ skipping funding (--skip-fund); verifying accounts exist…');
    for (const { label, kp } of accounts) {
      await loadAccount(kp.publicKey()); // throws if missing
      console.log(`  ok       ${label.padEnd(13)} ${kp.publicKey()}`);
    }
  }

  // 3. Asset.
  let assetCode = cfg.assetCode;
  let assetIssuerAddress = cfg.assetIssuer;
  let sacContractId = cfg.assetContractId;
  let sacTxHash: string | null = null;

  if (cfg.assetMode === 'demo') {
    console.log(`▶ ensuring ${DEMO_ASSET.name} asset contract on testnet…`);
    const { info, deployed, txHash } = await ensureSac(issuer, DEMO_ASSET.code);
    assetCode = DEMO_ASSET.code;
    assetIssuerAddress = issuer.publicKey();
    sacContractId = info.contractId;
    sacTxHash = txHash;
    console.log(`  SAC ${sacContractId} ${deployed ? `(deployed, tx ${txHash?.slice(0, 16)}…)` : '(already on chain)'}`);

    // Persist asset identity so the rest of the toolchain reads it from .env.
    const env = readEnvFile();
    writeEnv({
      ...env,
      ASSET_MODE: 'demo',
      ASSET_CODE: assetCode,
      ASSET_ISSUER: assetIssuerAddress,
      ASSET_CONTRACT_ID: sacContractId,
    });
  } else {
    console.log(`▶ asset mode = official: using testnet USDC SAC ${TESTNET.officialUsdc.contractId}`);
    assetCode = TESTNET.officialUsdc.code;
    assetIssuerAddress = TESTNET.officialUsdc.issuer;
    sacContractId = TESTNET.officialUsdc.contractId;
    console.log('  NOTE: official testnet USDC cannot be minted by us. Fund the agent/demo wallets');
    console.log('        yourself (Circle faucet) or re-run with ASSET_MODE=demo.');
  }

  const asset = new Asset(assetCode, assetIssuerAddress);

  // 4. Trustlines + TUSD for paying wallets (agent + demo wallets). Publisher
  //    only needs a trustline to be able to receive payments.
  console.log('▶ opening trustlines + issuing Test USDC (TUSD)…');
  const payers = [agent, ...demoWallets];
  const trustlineTargets: Array<{ label: string; kp: Keypair }> = [
    { label: 'publisher', kp: publisher },
    { label: 'agent', kp: agent },
    ...demoWallets.map((kp, i) => ({ label: `demo wallet ${i + 1}`, kp })),
  ];
  for (const { label, kp } of trustlineTargets) {
    const tl = await ensureTrustline(kp, asset, TRUSTLINE_LIMIT);
    console.log(`  trustline ${label.padEnd(14)} ${kp.publicKey()} ${tl ? `(tx ${tl.slice(0, 16)}…)` : '(already open)'}`);
  }

  for (const kp of payers) {
    const current = await assetBalance(kp.publicKey(), asset);
    const currentNum = current === null ? 0 : Number.parseFloat(current);
    if (Number.isFinite(currentNum) && currentNum >= MINT_THRESHOLD) {
      console.log(`  balance  ${kp.publicKey()} already ${current} TUSD — skipping mint`);
      continue;
    }
    const hash = await mint(issuer, asset, kp.publicKey(), MINT_AMOUNT);
    console.log(`  minted   ${MINT_AMOUNT} TUSD → ${kp.publicKey()} (tx ${hash.slice(0, 16)}…)`);
  }

  // 5. Seed articles.
  console.log('▶ seeding article catalog…');
  const store = new FileStore(cfg.storeFile);
  const articles = loadArticlesFromDir(path.join(root, 'content', 'articles'));
  store.setArticles(articles);
  console.log(`  ${articles.length} articles: ${articles.map((a) => a.slug).join(', ')}`);

  // Summary.
  console.log('');
  console.log('  PayPerPage setup complete (Stellar testnet)');
  console.log('  ───────────────────────────────────────────');
  console.log(`  asset          ${assetCode} — ${DEMO_ASSET.name} (demo asset, NOT official USDC)`);
  console.log(`  asset issuer   ${assetIssuerAddress}`);
  console.log(`  asset SAC      ${sacContractId}${sacTxHash ? ` (deploy tx ${sacTxHash})` : ''}`);
  console.log(`  publisher      ${cfg.publisherAddress}`);
  console.log(`  facilitator    ${cfg.facilitatorAddress}`);
  console.log(`  agent wallet   ${cfg.agentAddress}`);
  console.log(`  demo wallets   ${demoWallets.map((w) => w.publicKey()).join(', ')}`);
  console.log(`  store          ${cfg.storeFile}`);
  console.log('');
  console.log('  Next: pnpm run dev   (verifier + demo blog)');
  console.log('        pnpm run e2e   (real testnet 402 → pay → unlock proof)');
}

main().catch((err) => {
  console.error('setup failed:', err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});