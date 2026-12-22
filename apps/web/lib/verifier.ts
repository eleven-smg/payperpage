import { serverConfig } from './config';

export interface StatsArticle {
  id: string;
  slug: string;
  title: string;
  priceMicro: string;
  views: number;
  viewsHuman: number;
  viewsAgent: number;
  payments: number;
  humanPayments: number;
  agentPayments: number;
  earningsMicro: string;
}

export interface StatsResponse {
  totals: {
    earningsMicro: string;
    payments: number;
    humanPayments: number;
    agentPayments: number;
    views: number;
    humanViews: number;
    agentViews: number;
    uniquePayers: number;
  };
  articles: StatsArticle[];
  recent: ReceiptResponse[];
  generatedAt: string;
  payout: {
    address: string;
    assetCode: string;
    assetContractId: string;
    assetMode: string;
    assetName: string;
    network: string;
  };
  explorerBaseUrl: string;
  webUrl: string;
  verifierUrl: string;
}

export interface ReceiptResponse {
  id: string;
  articleId: string;
  slug: string;
  title: string;
  payer: string;
  payTo: string;
  amountMicro: string;
  asset: string;
  assetCode: string;
  network: string;
  txHash: string;
  ledger: number | null;
  settledAt: string;
  clientKind: 'human' | 'agent' | 'unknown';
  userAgent: string | null;
  nonce: string | null;
  verifiedBy: string;
  explorerUrl?: string;
  amountUsd?: string;
}

export interface ConfigResponse {
  network: string;
  networkPassphrase: string;
  rpcUrl: string;
  horizonUrl: string;
  explorerBaseUrl: string;
  assetMode: string;
  assetName: string;
  assetCode: string;
  assetIssuer: string;
  assetContractId: string;
  payTo: string;
  facilitator: string;
  verifierUrl: string;
  webUrl: string;
  x402: {
    version: number;
    scheme: string;
    network: string;
    feesSponsored: boolean;
  };
}

export function verifierBase(): string {
  return (process.env.VERIFIER_URL || serverConfig().verifierUrl).replace(/\/+$/, '');
}

/** GET JSON from the verifier; returns `fallback` when the verifier is unreachable. */
export async function verifierJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(`${verifierBase()}${path}`, { cache: 'no-store' });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}
