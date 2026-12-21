import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Domain records persisted by the verifier service. */

export type ClientKind = 'human' | 'agent' | 'unknown';

export interface ArticleRecord {
  id: string;
  slug: string;
  title: string;
  dek: string;
  author: string;
  /** Full markdown body (served only after payment). */
  body: string;
  /** Price in atomic units (7 decimals). */
  priceMicro: string;
  tags: string[];
  publishedAt: string;
  /** Number of characters of body shown as a free preview. */
  previewChars: number;
  /** One-paragraph summary exposed to agents in metadata. */
  agentSummary: string;
}

export interface Receipt {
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
  clientKind: ClientKind;
  userAgent: string | null;
  nonce: string | null;
  verifiedBy: string;
  resource: string;
}

export interface ViewStat {
  views: number;
  viewsHuman: number;
  viewsAgent: number;
}

export interface StoreData {
  version: 1;
  articles: ArticleRecord[];
  receipts: Receipt[];
  usedNonces: string[];
  /** sha256 of each settled payment payload's transaction XDR — replay guard. */
  usedPaymentKeys: string[];
  views: Record<string, ViewStat>;
}

export function emptyData(): StoreData {
  return { version: 1, articles: [], receipts: [], usedNonces: [], usedPaymentKeys: [], views: {} };
}

/**
 * Storage interface — FileStore below is the v1 implementation. A Postgres or
 * SQLite store can drop in without touching the services.
 */
export interface Store {
  getData(): StoreData;
  setArticles(articles: ArticleRecord[]): void;
  listArticles(): ArticleRecord[];
  getArticleBySlug(slug: string): ArticleRecord | undefined;
  getArticleById(id: string): ArticleRecord | undefined;
  /** Returns false when a receipt with the same tx hash already exists (idempotent). */
  addReceipt(receipt: Receipt): boolean;
  hasTxHash(txHash: string): boolean;
  markNonce(nonce: string): boolean;
  hasNonce(nonce: string): boolean;
  /** Returns false when this exact payment payload was already settled. */
  markPaymentKey(key: string): boolean;
  hasPaymentKey(key: string): boolean;
  recordView(slug: string, kind: ClientKind): void;
  reset(): void;
}

/** JSON file store with atomic writes (tmp file + rename). Windows-safe, zero native deps. */
export class FileStore implements Store {
  private data: StoreData;
  private readonly file: string;

  constructor(file: string) {
    this.file = path.resolve(file);
    this.data = this.load();
  }

  private load(): StoreData {
    try {
      if (existsSync(this.file)) {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<StoreData>;
        return {
          version: 1,
          articles: parsed.articles ?? [],
          receipts: parsed.receipts ?? [],
          usedNonces: parsed.usedNonces ?? [],
          usedPaymentKeys: parsed.usedPaymentKeys ?? [],
          views: parsed.views ?? {},
        };
      }
    } catch {
      // Corrupt store → start clean rather than crash the demo.
      return emptyData();
    }
    return emptyData();
  }

  private persist(): void {
    mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    renameSync(tmp, this.file);
  }

  getData(): StoreData {
    return this.data;
  }

  setArticles(articles: ArticleRecord[]): void {
    this.data.articles = articles;
    this.persist();
  }

  listArticles(): ArticleRecord[] {
    return this.data.articles;
  }

  getArticleBySlug(slug: string): ArticleRecord | undefined {
    return this.data.articles.find((a) => a.slug === slug);
  }

  getArticleById(id: string): ArticleRecord | undefined {
    return this.data.articles.find((a) => a.id === id);
  }

  addReceipt(receipt: Receipt): boolean {
    if (this.data.receipts.some((r) => r.txHash === receipt.txHash)) return false;
    this.data.receipts.push(receipt);
    if (receipt.nonce && !this.data.usedNonces.includes(receipt.nonce)) {
      this.data.usedNonces.push(receipt.nonce);
    }
    this.persist();
    return true;
  }

  hasTxHash(txHash: string): boolean {
    return this.data.receipts.some((r) => r.txHash === txHash);
  }

  hasNonce(nonce: string): boolean {
    return this.data.usedNonces.includes(nonce);
  }

  /** Returns false when the nonce was already used. */
  markNonce(nonce: string): boolean {
    if (this.data.usedNonces.includes(nonce)) return false;
    this.data.usedNonces.push(nonce);
    this.persist();
    return true;
  }

  hasPaymentKey(key: string): boolean {
    return this.data.usedPaymentKeys.includes(key);
  }

  /** Returns false when the payment payload was already settled (replay). */
  markPaymentKey(key: string): boolean {
    if (this.data.usedPaymentKeys.includes(key)) return false;
    this.data.usedPaymentKeys.push(key);
    this.persist();
    return true;
  }

  recordView(slug: string, kind: ClientKind): void {
    const v = (this.data.views[slug] ??= { views: 0, viewsHuman: 0, viewsAgent: 0 });
    v.views += 1;
    if (kind === 'human') v.viewsHuman += 1;
    if (kind === 'agent') v.viewsAgent += 1;
    this.persist();
  }

  reset(): void {
    this.data = emptyData();
    this.persist();
  }
}
