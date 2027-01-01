/**
 * Collect every Stellar testnet transaction hash referenced by PayPerPage's
 * store, e2e evidence and historical evidence commits, confirm each one on
 * Horizon, and write the verified list to evidence/tx-hashes.json.
 *
 * Usage: pnpm run verify-evidence
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from './lib/env.js';

const HORIZON = process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org';
const EXPLORER = 'https://stellar.expert/explorer/testnet/tx';
const DEPLOY_TX = '1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285';

type CandidateKind =
  | 'sac_deploy'
  | 'settlement'
  | 'registry_wasm_upload'
  | 'registry_deploy'
  | 'registry_record';

interface Candidate {
  hash: string;
  kind: CandidateKind;
  label: string;
  clientKind?: string;
  slug?: string;
  title?: string;
  amountMicro?: string;
  payer?: string;
  payTo?: string;
  settledAt?: string;
  sources: string[];
}

interface HorizonTx {
  successful: boolean;
  ledger: number;
  created_at: string;
  operation_count: number;
  fee_charged: string;
  memo?: string;
}

const root = repoRoot();
const candidates = new Map<string, Candidate>();

function addCandidate(hash: string | undefined, source: string, extra: Omit<Candidate, 'hash' | 'sources'>) {
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return;
  const h = hash.toLowerCase();
  const existing = candidates.get(h);
  if (existing) {
    if (!existing.sources.includes(source)) existing.sources.push(source);
    return;
  }
  candidates.set(h, { ...extra, hash: h, sources: [source] });
}

addCandidate(DEPLOY_TX, 'SUBMISSION.md asset SAC deploy', {
  kind: 'sac_deploy',
  label: 'Test USDC (TUSD) SAC deploy',
});

const contractsPath = path.join(root, 'evidence', 'contracts.json');
if (existsSync(contractsPath)) {
  const contracts = JSON.parse(readFileSync(contractsPath, 'utf8')) as {
    wasm?: string;
    wasmHash?: string;
    contractId?: string;
    transactions?: Array<{
      hash?: string;
      kind?: CandidateKind;
      label?: string;
    }>;
  };
  if (contracts.wasm && contracts.wasmHash) {
    const wasmPath = path.join(root, contracts.wasm);
    if (!existsSync(wasmPath)) {
      throw new Error(`contracts.json references missing wasm: ${contracts.wasm}`);
    }
    const actualHash = createHash('sha256').update(readFileSync(wasmPath)).digest('hex');
    if (actualHash !== contracts.wasmHash) {
      throw new Error(`wasm hash mismatch: expected ${contracts.wasmHash}, got ${actualHash}`);
    }
  }
  if (contracts.contractId && !/^C[A-Z2-7]{55}$/.test(contracts.contractId)) {
    throw new Error(`invalid registry contract id: ${contracts.contractId}`);
  }
  for (const tx of contracts.transactions || []) {
    const kind = tx.kind || 'registry_record';
    addCandidate(tx.hash, 'evidence/contracts.json', {
      kind,
      label: tx.label || kind,
    });
  }
}

const storePath = path.join(root, 'data', 'store.json');
if (existsSync(storePath)) {
  const store = JSON.parse(readFileSync(storePath, 'utf8')) as {
    receipts?: Array<Record<string, unknown>>;
  };
  for (const r of store.receipts || []) {
    const clientKind = String(r.clientKind || 'unknown');
    addCandidate(String(r.txHash || r.tx || ''), 'data/store.json', {
      kind: 'settlement',
      label: clientKind === 'agent' ? 'Agent autonomous pay' : clientKind === 'human' ? 'Human click-to-pay' : 'Settlement',
      clientKind,
      slug: typeof r.slug === 'string' ? r.slug : undefined,
      title: typeof r.title === 'string' ? r.title : undefined,
      amountMicro: typeof r.amountMicro === 'string' ? r.amountMicro : undefined,
      payer: typeof r.payer === 'string' ? r.payer : undefined,
      payTo: typeof r.payTo === 'string' ? r.payTo : undefined,
      settledAt: typeof r.settledAt === 'string' ? r.settledAt : undefined,
    });
  }
}

try {
  const commits = execFileSync('git', ['log', '--all', '--format=%H', '--', 'evidence/e2e-evidence.json'], {
    cwd: root,
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  for (const commit of commits) {
    try {
      const raw = execFileSync('git', ['show', `${commit}:evidence/e2e-evidence.json`], {
        cwd: root,
        encoding: 'utf8',
      });
      const evidence = JSON.parse(raw) as {
        payments?: Array<{
          kind?: string;
          slug?: string;
          title?: string;
          payer?: string;
          payTo?: string;
          amountMicro?: string;
          txHash?: string;
          ledger?: number;
        }>;
      };
      for (const p of evidence.payments || []) {
        addCandidate(p.txHash, `evidence/e2e-evidence.json@${commit.slice(0, 7)}`, {
          kind: 'settlement',
          label: p.kind === 'agent' ? 'Agent autonomous pay (e2e)' : 'Human click-to-pay (e2e)',
          clientKind: p.kind,
          slug: p.slug,
          title: p.title,
          amountMicro: p.amountMicro,
          payer: p.payer,
          payTo: p.payTo,
        });
      }
    } catch {
      // ignore commits where the evidence file could not be parsed
    }
  }
} catch {
  // not a git checkout; store + deploy tx are still verified
}

interface EvidenceFile {
  payments?: Array<{
    kind?: string;
    slug?: string;
    title?: string;
    payer?: string;
    payTo?: string;
    amountMicro?: string;
    txHash?: string;
  }>;
  runs?: Array<{
    payments?: Array<{
      kind?: string;
      slug?: string;
      title?: string;
      payer?: string;
      payTo?: string;
      amountMicro?: string;
      txHash?: string;
    }>;
  }>;
}

function addEvidencePayments(source: string, evidence: EvidenceFile): void {
  const groups = [evidence.payments || [], ...(evidence.runs || []).map((r) => r.payments || [])];
  for (const group of groups) {
    for (const p of group) {
      addCandidate(p.txHash, source, {
        kind: 'settlement',
        label: p.kind === 'agent' ? 'Agent autonomous pay (e2e)' : 'Human click-to-pay (e2e)',
        clientKind: p.kind,
        slug: p.slug,
        title: p.title,
        amountMicro: p.amountMicro,
        payer: p.payer,
        payTo: p.payTo,
      });
    }
  }
}

const evidencePath = path.join(root, 'evidence', 'e2e-evidence.json');
if (existsSync(evidencePath)) {
  addEvidencePayments('evidence/e2e-evidence.json', JSON.parse(readFileSync(evidencePath, 'utf8')) as EvidenceFile);
}

const historyPath = path.join(root, 'evidence', 'e2e-history.json');
if (existsSync(historyPath)) {
  addEvidencePayments('evidence/e2e-history.json', JSON.parse(readFileSync(historyPath, 'utf8')) as EvidenceFile);
}

async function main() {
  const verified: Array<Candidate & {
    ledger: number;
    createdAt: string;
    successful: boolean;
    operationCount: number;
    feeCharged: string;
    explorerUrl: string;
  }> = [];
  const failed: Array<{ hash: string; status: number | string; sources: string[] }> = [];

  for (const candidate of candidates.values()) {
    const res = await fetch(`${HORIZON}/transactions/${candidate.hash}`);
    if (!res.ok) {
      failed.push({ hash: candidate.hash, status: res.status, sources: candidate.sources });
      continue;
    }
    const tx = (await res.json()) as HorizonTx;
    if (!tx.successful) {
      failed.push({ hash: candidate.hash, status: 'unsuccessful', sources: candidate.sources });
      continue;
    }
    verified.push({
      ...candidate,
      ledger: tx.ledger,
      createdAt: tx.created_at,
      successful: tx.successful,
      operationCount: tx.operation_count,
      feeCharged: tx.fee_charged,
      explorerUrl: `${EXPLORER}/${candidate.hash}`,
    });
  }

  verified.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.hash.localeCompare(b.hash));
  const out = {
    generatedAt: new Date().toISOString(),
    network: 'stellar:testnet',
    horizon: HORIZON,
    summary: {
      uniqueCandidates: candidates.size,
      verifiedOnChain: verified.length,
      successful: verified.filter((v) => v.successful).length,
      settlements: verified.filter((v) => v.kind === 'settlement').length,
      deployTransactions: verified.filter((v) => v.kind === 'sac_deploy').length,
      registryTransactions: verified.filter((v) => v.kind.startsWith('registry_')).length,
    },
    failed,
    transactions: verified,
  };
  const dest = path.join(root, 'evidence', 'tx-hashes.json');
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, JSON.stringify(out, null, 2) + '\n');
  console.log(
    `verified ${out.summary.verifiedOnChain}/${out.summary.uniqueCandidates} unique transactions ` +
      `(${out.summary.settlements} settlements, ${out.summary.deployTransactions} asset deploy, ` +
      `${out.summary.registryTransactions} registry txs) -> ${dest}`,
  );
  if (failed.length) {
    console.warn('unverified candidates:', failed);
    process.exitCode = 1;
  }
}

void main();
