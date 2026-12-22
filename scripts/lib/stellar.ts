import {
  Asset,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  type Account,
} from '@stellar/stellar-sdk';
import { Server as RpcServer } from '@stellar/stellar-sdk/rpc';

export const RPC_URL = process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
export const HORIZON_URL = process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org';
export const FRIENDBOT_URL = process.env.STELLAR_FRIENDBOT_URL || 'https://friendbot.stellar.org';
export const NETWORK_PASSPHRASE = Networks.TESTNET;

export function rpc(): RpcServer {
  return new RpcServer(RPC_URL, { allowHttp: true });
}

export function horizon(): Horizon.Server {
  return new Horizon.Server(HORIZON_URL, { allowHttp: true });
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Retry a testnet RPC/HTTP call a few times — testnet blips are common. */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 4, label = 'rpc'): Promise<T> {
  let lastError: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Only retry transient network-ish errors.
      if (/fetch failed|ECONNRESET|ETIMEDOUT|socket hang up|network|5\d\d/i.test(msg) && i < attempts) {
        await sleep(700 * i);
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export interface FundResult {
  funded: boolean;
  txHash: string | null;
}

/** Fund an account via Friendbot. Returns whether it was newly funded. */
export async function fundAccount(address: string): Promise<FundResult> {
  return withRetry(async () => {
    const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(address)}`);
    const text = await res.text();
    if (res.status === 400 || res.status === 429) {
      // Already funded (or rate limited) — not an error for us.
      return { funded: false, txHash: null };
    }
    if (!res.ok) throw new Error(`friendbot ${res.status}: ${text.slice(0, 200)}`);
    try {
      const json = JSON.parse(text) as { hash?: string };
      return { funded: true, txHash: json.hash ?? null };
    } catch {
      return { funded: true, txHash: null };
    }
  }, 4, 'friendbot');
}

export async function accountExists(address: string): Promise<boolean> {
  try {
    await horizon().loadAccount(address);
    return true;
  } catch {
    return false;
  }
}

export async function loadAccount(address: string): Promise<Account> {
  return withRetry(() => horizon().loadAccount(address), 4, 'loadAccount');
}

/** Submit a classic (Horizon) transaction signed by the given keypairs. */
export async function submitClassic(
  tx: ReturnType<TransactionBuilder['build']>,
  ...signers: Keypair[]
): Promise<{ hash: string }> {
  for (const s of signers) tx.sign(s);
  return withRetry(async () => {
    const res = await horizon().submitTransaction(tx);
    return { hash: res.hash };
  }, 3, 'submitClassic');
}

/** Build + submit a Soroban (RPC) transaction. */
export async function submitSoroban(
  tx: ReturnType<TransactionBuilder['build']>,
  signer: Keypair,
): Promise<{ hash: string; status: string }> {
  const server = rpc();
  const prepared = await withRetry(() => server.prepareTransaction(tx), 5, 'prepareTransaction');
  prepared.sign(signer);
  const send = await withRetry(() => server.sendTransaction(prepared), 4, 'sendTransaction');
  return { hash: send.hash, status: send.status };
}

export interface SacInfo {
  asset: Asset;
  contractId: string;
}

/** Compute (and, if missing, deploy) the Stellar Asset Contract for an asset. */
export async function ensureSac(issuer: Keypair, code: string): Promise<{ info: SacInfo; deployed: boolean; txHash: string | null }> {
  const asset = new Asset(code, issuer.publicKey());
  const contractId = asset.contractId(NETWORK_PASSPHRASE);
  const server = rpc();

  const exists = await withRetry(async () => {
    try {
      await server.getContractInstance(contractId);
      return true;
    } catch {
      return false;
    }
  }, 3, 'getContractInstance');

  if (exists) return { info: { asset, contractId }, deployed: false, txHash: null };

  const account = await loadAccount(issuer.publicKey());
  const tx = new TransactionBuilder(account, { fee: '100', networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(Operation.createStellarAssetContract({ asset }))
    .setTimeout(120)
    .build();
  const { hash } = await submitSoroban(tx, issuer);

  // Wait for the deployment tx to be included, then confirm the instance exists.
  const settled = await server.pollTransaction(hash, { attempts: 30 });
  if (settled.status !== 'SUCCESS') {
    throw new Error(`SAC deployment tx ${hash} ended with status ${settled.status}`);
  }
  await withRetry(async () => {
    const inst = await server.getContractInstance(contractId);
    if (!inst) throw new Error('instance not visible yet');
    return true;
  }, 6, 'waitForSacInstance');
  return { info: { asset, contractId }, deployed: true, txHash: hash };
}

/** Ensure `holder` has a trustline to `asset` (idempotent). */
export async function ensureTrustline(holder: Keypair, asset: Asset, limit = '100000000'): Promise<string | null> {
  const account = await loadAccount(holder.publicKey());
  const balances = (account.balances ?? []) as Array<{ asset_code?: string; asset_issuer?: string }>;
  const has = balances.some((b) => b.asset_code === asset.code && b.asset_issuer === asset.issuer);
  if (has) return null;
  const tx = new TransactionBuilder(account, { fee: '100', networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(Operation.changeTrust({ asset, limit }))
    .setTimeout(60)
    .build();
  const { hash } = await submitClassic(tx, holder);
  return hash;
}

/** Issue `amount` atomic units of `asset` from the issuer to `to`. */
export async function mint(issuer: Keypair, asset: Asset, to: string, amount: string): Promise<string> {
  const account = await loadAccount(issuer.publicKey());
  const tx = new TransactionBuilder(account, { fee: '100', networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(Operation.payment({ destination: to, asset, amount }))
    .setTimeout(60)
    .build();
  const { hash } = await submitClassic(tx, issuer);
  return hash;
}

/** Read an asset balance for an address from Horizon (atomic units, or null). */
export async function assetBalance(address: string, asset: Asset): Promise<string | null> {
  return withRetry(async () => {
    const account = await horizon().loadAccount(address);
    const balances = (account.balances ?? []) as Array<{
      asset_code?: string;
      asset_issuer?: string;
      balance?: string;
    }>;
    const match = balances.find((b) => b.asset_code === asset.code && b.asset_issuer === asset.issuer);
    return match?.balance ?? null;
  }, 3, 'assetBalance');
}

export { Asset, Keypair, Networks, Operation, TransactionBuilder };