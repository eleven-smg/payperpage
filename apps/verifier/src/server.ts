import { Server as RpcServer } from '@stellar/stellar-sdk/rpc';
import { assertVerifierConfig, DEMO_ASSET, FileStore, getConfig, loadEnv } from '@payperpage/core';
import { createVerifierApp } from './app.js';
import { createStellarFacilitator, facilitatorAddress } from './facilitator.js';

loadEnv();
const cfg = getConfig();

try {
  assertVerifierConfig(cfg);
} catch (err) {
  console.error(`\n[verifier] configuration incomplete: ${err instanceof Error ? err.message : String(err)}`);
  console.error('[verifier] run `pnpm run setup` first (it generates keys, funds testnet accounts and seeds articles).\n');
  process.exit(1);
}

const store = new FileStore(cfg.storeFile);
const rpc = new RpcServer(cfg.rpcUrl);

async function fetchLedger(txHash: string): Promise<number | null> {
  try {
    const tx = await rpc.getTransaction(txHash);
    const ledger = (tx as { ledger?: unknown }).ledger;
    return typeof ledger === 'number' ? ledger : null;
  } catch {
    return null;
  }
}

const envMaxFee = Number.parseInt(process.env.PAYPERPAGE_MAX_FEE_STROOPS ?? '', 10);
const facilitator = createStellarFacilitator({
  facilitatorSecret: cfg.facilitatorSecret,
  rpcUrl: cfg.rpcUrl,
  horizonUrl: cfg.horizonUrl,
  ...(Number.isFinite(envMaxFee) && envMaxFee > 0 ? { maxTransactionFeeStroops: envMaxFee } : {}),
});

const app = createVerifierApp({
  config: cfg,
  store,
  facilitator,
  fetchLedger,
  publicWebUrl: cfg.webUrl,
});

const host = process.env.VERIFIER_HOST || '0.0.0.0';
const server = app.listen(cfg.verifierPort, host, () => {
  const facilitatorAddr = facilitatorAddress(cfg.facilitatorSecret);
  console.log('');
  console.log('  PayPerPage verifier + x402 facilitator');
  console.log(`  ───────────────────────────────────────`);
  console.log(`  URL          ${cfg.verifierUrl}`);
  console.log(`  Network      ${cfg.network}`);
  console.log(`  Asset        ${cfg.assetCode} (${cfg.assetMode === 'official' ? 'official testnet USDC' : DEMO_ASSET.name})`);
  console.log(`  Asset SAC    ${cfg.assetContractId}`);
  console.log(`  Publisher    ${cfg.publisherAddress}`);
  console.log(`  Facilitator  ${facilitatorAddr} (fee sponsor)`);
  console.log(`  Store        ${cfg.storeFile}`);
  console.log(`  Articles     ${store.listArticles().length}`);
  console.log('');
});

function shutdown(signal: string): void {
  console.log(`[verifier] ${signal} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
