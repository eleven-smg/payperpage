import { existsSync } from 'node:fs';
import path from 'node:path';
import { config as loadDotenv } from 'dotenv';

/**
 * Single source of truth for configuration. Everything is read from env vars
 * (seeded into `.env` by `pnpm run setup`); nothing secret is hard-coded.
 */

export const TESTNET = {
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  networkPassphrase: 'Test SDF Network ; September 2015',
  network: 'stellar:testnet',
  /** Official Stellar testnet USDC (Circle). */
  officialUsdc: {
    code: 'USDC',
    issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
    contractId: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
  },
} as const;

export const DEMO_ASSET = {
  code: 'TUSD',
  name: 'Test USDC (TUSD)',
} as const;

let envLoaded = false;

/** Walk up from `start` to find the monorepo root (has pnpm-workspace.yaml). */
export function findRepoRoot(start: string = process.cwd()): string {
  let dir = path.resolve(start);
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(start);
}

/** Load `<repoRoot>/.env` into process.env once (existing vars win). */
export function loadEnv(repoRoot?: string): string {
  const root = repoRoot ?? findRepoRoot();
  const envPath = path.join(root, '.env');
  if (!envLoaded) {
    loadDotenv({ path: envPath, quiet: true, override: false });
    envLoaded = true;
  }
  return envPath;
}

export interface AppConfig {
  repoRoot: string;
  network: 'stellar:testnet';
  networkPassphrase: string;
  rpcUrl: string;
  horizonUrl: string;
  explorerBaseUrl: string;

  assetMode: 'demo' | 'official';
  assetCode: string;
  assetIssuer: string;
  assetContractId: string;
  /** Secret of the demo asset issuer (demo mode only; empty in official mode). */
  assetIssuerSecret: string;

  publisherAddress: string;
  publisherSecret: string;

  facilitatorAddress: string;
  facilitatorSecret: string;

  agentAddress: string;
  agentSecret: string;

  demoWalletSecrets: string[];

  paywallJwtSecret: string;
  paywallTokenTtlSeconds: number;

  verifierPort: number;
  verifierUrl: string;
  webPort: number;
  webUrl: string;
  storeFile: string;

  /** Optional override: use a third-party x402 facilitator instead of our own verifier's. */
  externalFacilitatorUrl: string | null;
}

function int(v: string | undefined, fallback: number): number {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getConfig(env: NodeJS.ProcessEnv = process.env, repoRoot?: string): AppConfig {
  const root = repoRoot ?? findRepoRoot();
  const assetMode: 'demo' | 'official' = env.ASSET_MODE === 'official' ? 'official' : 'demo';
  const official = TESTNET.officialUsdc;
  const verifierPort = int(env.VERIFIER_PORT, 4000);
  const webPort = int(env.WEB_PORT, 3000);

  const assetCode = env.ASSET_CODE || (assetMode === 'official' ? official.code : DEMO_ASSET.code);
  const assetIssuer = env.ASSET_ISSUER || (assetMode === 'official' ? official.issuer : '');
  const assetContractId = env.ASSET_CONTRACT_ID || (assetMode === 'official' ? official.contractId : '');

  return {
    repoRoot: root,
    network: 'stellar:testnet',
    networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE || TESTNET.networkPassphrase,
    rpcUrl: env.STELLAR_RPC_URL || TESTNET.rpcUrl,
    horizonUrl: env.STELLAR_HORIZON_URL || TESTNET.horizonUrl,
    explorerBaseUrl: env.EXPLORER_BASE_URL || 'https://stellar.expert/explorer/testnet',

    assetMode,
    assetCode,
    assetIssuer,
    assetContractId,
    assetIssuerSecret: env.ASSET_ISSUER_SECRET || '',

    publisherAddress: env.PUBLISHER_ADDRESS || '',
    publisherSecret: env.PUBLISHER_SECRET || '',

    facilitatorAddress: env.FACILITATOR_ADDRESS || '',
    facilitatorSecret: env.FACILITATOR_SECRET || '',

    agentAddress: env.AGENT_ADDRESS || '',
    agentSecret: env.AGENT_SECRET || '',

    demoWalletSecrets: (env.DEMO_WALLET_SECRETS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),

    paywallJwtSecret: env.PAYWALL_JWT_SECRET || '',
    paywallTokenTtlSeconds: int(env.PAYWALL_TOKEN_TTL_SECONDS, 86400),

    verifierPort,
    verifierUrl: env.VERIFIER_URL || `http://127.0.0.1:${verifierPort}`,
    webPort,
    webUrl: env.WEB_URL || `http://localhost:${webPort}`,
    storeFile: env.STORE_FILE || path.join(root, 'data', 'store.json'),

    externalFacilitatorUrl: env.PAYPERPAGE_FACILITATOR_URL || null,
  };
}

/** Assert the fields required to run the verifier. */
export function assertVerifierConfig(cfg: AppConfig): void {
  const missing: string[] = [];
  if (!cfg.assetContractId) missing.push('ASSET_CONTRACT_ID (run `pnpm run setup`)');
  if (!cfg.publisherAddress) missing.push('PUBLISHER_ADDRESS');
  if (!cfg.facilitatorSecret) missing.push('FACILITATOR_SECRET');
  if (!cfg.paywallJwtSecret) missing.push('PAYWALL_JWT_SECRET');
  if (missing.length) throw new Error(`Missing config: ${missing.join(', ')}`);
}
