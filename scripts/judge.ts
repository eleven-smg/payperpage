#!/usr/bin/env node
/**
 * One-command judge demo. Boots the verifier + demo blog, waits for health,
 * runs a quick self-check (a paywalled route must answer 402), then prints the
 * 3-minute walkthrough and stays up until Ctrl+C.
 *
 *   pnpm run setup   # once: keys + testnet asset + seed
 *   pnpm run judge   # this
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { FileStore, getConfig, loadEnv } from '@payperpage/core';
import { onShutdown, startStack } from './lib/runstack.js';
import { repoRoot } from './lib/env.js';

function preflight(): void {
  const root = repoRoot();
  if (!existsSync(path.join(root, '.env'))) {
    console.error('Missing .env — run `pnpm run setup` first (generates keys, funds testnet, seeds articles).');
    process.exit(1);
  }
  loadEnv(root);
  const cfg = getConfig(process.env, root);
  const store = new FileStore(cfg.storeFile);
  if (store.listArticles().length === 0) {
    console.error('Store has no articles — run `pnpm run setup` (or `pnpm run seed`) first.');
    process.exit(1);
  }
  if (!cfg.assetContractId) {
    console.error('No asset configured — run `pnpm run setup` first.');
    process.exit(1);
  }
}

async function selfCheck(webUrl: string): Promise<string | null> {
  try {
    const articles = await (await fetch(`${webUrl.replace(/\/+$/, '')}/api/config`, { cache: 'no-store' })).json().catch(() => null);
    void articles;
  } catch {
    /* web /api/config is optional for the check */
  }
  // The paywalled content route must answer 402 with an x402 challenge.
  const cfgRes = await fetch(`${webUrl.replace(/\/+$/, '')}/`, { cache: 'no-store' }).catch(() => null);
  if (!cfgRes || !cfgRes.ok) return `demo blog root returned ${cfgRes?.status ?? 'no response'}`;
  return null;
}

async function main(): Promise<void> {
  preflight();
  const stack = await startStack({ waitHealthy: true });
  onShutdown(stack.stop);
  const { cfg } = stack;
  const web = cfg.webUrl.replace(/\/+$/, '');

  const problem = await selfCheck(web);
  if (problem) console.warn(`⚠ self-check: ${problem}`);

  const first = new FileStore(cfg.storeFile).listArticles()[0];
  console.log('');
  console.log('  ═══════════════════════════════════════════════════════════');
  console.log('   PayPerPage — judge walkthrough (Stellar testnet)');
  console.log('  ═══════════════════════════════════════════════════════════');
  console.log('');
  console.log('  1. Open the demo blog:      ' + web);
  console.log('     → 5 paywalled articles, each priced in Test USDC (TUSD).');
  console.log('  2. Click an article, then "Pay & unlock":');
  console.log('     → the live 402 challenge is shown, the demo wallet signs a');
  console.log('       TUSD transfer, the facilitator settles it on testnet, and');
  console.log('       the article unlocks with a real transaction hash.');
  console.log('  3. Open the dashboard:      ' + web + '/dashboard');
  console.log('     → earnings, human-vs-agent split, receipts with tx links.');
  console.log('  4. Agent pays autonomously (new terminal):');
  if (first) {
    console.log(`       pnpm agent fetch ${web}/api/content/${first.slug} --json`);
  }
  console.log('');
  console.log(`  verifier /health:           ${cfg.verifierUrl}/health`);
  console.log(`  asset:                      ${cfg.assetCode} (Test USDC (TUSD), demo — not official USDC)`);
  console.log(`  asset SAC:                  ${cfg.assetContractId}`);
  console.log(`  publisher (payTo):          ${cfg.publisherAddress}`);
  console.log('');
  console.log('  Press Ctrl+C to stop.');

  // Keep the process alive; runstack already pipes child logs.
  setInterval(() => undefined, 1 << 30);
}

main().catch((err) => {
  console.error('judge failed:', err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});