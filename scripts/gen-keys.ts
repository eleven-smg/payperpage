#!/usr/bin/env node
/**
 * Generate (or reuse) the Stellar testnet keypairs PayPerPage needs and write
 * them to `.env` (gitignored). Idempotent: existing secrets are preserved so a
 * re-run never orphans already-funded accounts.
 *
 *   pnpm run gen-keys
 */
import { randomBytes } from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import { readEnvFile, writeEnv, type EnvMap } from './lib/env.js';

function pubkey(secret: string): string {
  return Keypair.fromSecret(secret).publicKey();
}

function mask(s: string): string {
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

/** Ensure all required keypairs/secrets exist in `.env`; returns the updated map. */
export function ensureKeys(): EnvMap {
  const existing = readEnvFile();
  const updates: EnvMap = { ...existing };

  const ensure = (secretKey: string, addressKey: string): void => {
    if (!updates[secretKey] || !updates[secretKey]!.startsWith('S')) {
      updates[secretKey] = Keypair.random().secret();
    }
    updates[addressKey] = pubkey(updates[secretKey]!);
  };

  ensure('FACILITATOR_SECRET', 'FACILITATOR_ADDRESS');
  ensure('PUBLISHER_SECRET', 'PUBLISHER_ADDRESS');
  ensure('AGENT_SECRET', 'AGENT_ADDRESS');
  ensure('ASSET_ISSUER_SECRET', 'ASSET_ISSUER_ADDRESS');

  // Demo wallet pool for the browser paywall (D-004). Keep existing ones.
  const existingWallets = (updates.DEMO_WALLET_SECRETS || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.startsWith('S'));
  while (existingWallets.length < 3) {
    existingWallets.push(Keypair.random().secret());
  }
  updates.DEMO_WALLET_SECRETS = existingWallets.join(',');

  if (!updates.PAYWALL_JWT_SECRET) {
    updates.PAYWALL_JWT_SECRET = randomBytes(32).toString('hex');
  }

  // Sensible non-secret defaults.
  updates.ASSET_MODE ||= 'demo';
  updates.VERIFIER_PORT ||= '4000';
  updates.WEB_PORT ||= '3000';
  updates.PAYWALL_TOKEN_TTL_SECONDS ||= '86400';

  writeEnv(updates);
  return updates;
}

function main(): void {
  const updates = ensureKeys();
  console.log('Wrote .env (secrets stay local; .env is gitignored).');
  console.log(`  facilitator  ${updates.FACILITATOR_ADDRESS}  (${mask(updates.FACILITATOR_SECRET!)})`);
  console.log(`  publisher    ${updates.PUBLISHER_ADDRESS}  (${mask(updates.PUBLISHER_SECRET!)})`);
  console.log(`  agent        ${updates.AGENT_ADDRESS}  (${mask(updates.AGENT_SECRET!)})`);
  console.log(`  asset issuer ${updates.ASSET_ISSUER_ADDRESS}  (${mask(updates.ASSET_ISSUER_SECRET!)})`);
  const wallets = (updates.DEMO_WALLET_SECRETS || '').split(',').filter(Boolean);
  console.log(`  demo wallets ${wallets.length} (${wallets.map((w) => mask(w)).join(', ')})`);
}

// Run as CLI only when invoked directly.
if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('gen-keys.ts')) {
  main();
}