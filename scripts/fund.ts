#!/usr/bin/env node
/**
 * Re-fund every PayPerPage testnet account via Friendbot. Run this after a
 * testnet reset wipes balances (XLM only — asset balances are re-issued by
 * `pnpm run setup`).
 *
 *   pnpm run fund
 */
import { Keypair } from '@stellar/stellar-sdk';
import { getConfig, loadEnv } from '@payperpage/core';
import { fundAccount } from './lib/stellar.js';

async function main(): Promise<void> {
  loadEnv();
  const cfg = getConfig();
  const accounts: Array<{ label: string; address: string }> = [
    { label: 'facilitator  ', address: cfg.facilitatorAddress },
    { label: 'publisher    ', address: cfg.publisherAddress },
    { label: 'agent        ', address: cfg.agentAddress },
    { label: 'asset issuer ', address: cfg.assetIssuer || '' },
    ...cfg.demoWalletSecrets.map((secret, i) => ({
      label: `demo wallet ${i + 1}`,
      address: Keypair.fromSecret(secret).publicKey(),
    })),
  ];

  let funded = 0;
  for (const acct of accounts) {
    if (!acct.address) continue;
    const res = await fundAccount(acct.address);
    if (res.funded) {
      funded++;
      console.log(`  funded ${acct.label} ${acct.address}${res.txHash ? ` (tx ${res.txHash.slice(0, 16)}…)` : ''}`);
    } else {
      console.log(`  already funded ${acct.label} ${acct.address}`);
    }
  }
  console.log(`\nDone. ${funded} account(s) freshly funded via Friendbot.`);
}

main().catch((err) => {
  console.error('fund failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});