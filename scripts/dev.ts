#!/usr/bin/env node
/**
 * Boot the full PayPerPage stack for development: the verifier (x402
 * facilitator + receipts API) and the demo blog (Next.js), with prefixed logs.
 * Ctrl+C stops both.
 *
 *   pnpm run dev
 */
import { onShutdown, startStack } from './lib/runstack.js';

async function main(): Promise<void> {
  const stack = await startStack({ waitHealthy: true });
  onShutdown(stack.stop);
  console.log('');
  console.log('  PayPerPage dev stack');
  console.log('  ────────────────────');
  console.log(`  demo blog    ${stack.cfg.webUrl}`);
  console.log(`  verifier     ${stack.cfg.verifierUrl}`);
  console.log(`  network      ${stack.cfg.network} · asset ${stack.cfg.assetCode}`);
  console.log('');
  console.log('  Press Ctrl+C to stop.');
}

main().catch((err) => {
  console.error('dev failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});