import { sumMicro } from './money.js';
import type { ArticleRecord, Receipt, StoreData } from './store.js';

export interface ArticleStats {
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

export interface DashboardStats {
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
  articles: ArticleStats[];
  recent: Receipt[];
  generatedAt: string;
}

/** Pure aggregation over the store: dashboard numbers are always derived, never stored. */
export function computeStats(data: StoreData, opts: { recentLimit?: number; now?: Date } = {}): DashboardStats {
  const recentLimit = opts.recentLimit ?? 25;
  const articles: ArticleStats[] = data.articles.map((a: ArticleRecord) => {
    const receipts = data.receipts.filter((r) => r.articleId === a.id);
    const views = data.views[a.slug] ?? { views: 0, viewsHuman: 0, viewsAgent: 0 };
    return {
      id: a.id,
      slug: a.slug,
      title: a.title,
      priceMicro: a.priceMicro,
      views: views.views,
      viewsHuman: views.viewsHuman,
      viewsAgent: views.viewsAgent,
      payments: receipts.length,
      humanPayments: receipts.filter((r) => r.clientKind === 'human').length,
      agentPayments: receipts.filter((r) => r.clientKind === 'agent').length,
      earningsMicro: sumMicro(receipts.map((r) => r.amountMicro)),
    };
  });

  const views = Object.values(data.views);
  const recent = [...data.receipts]
    .sort((a, b) => (a.settledAt < b.settledAt ? 1 : a.settledAt > b.settledAt ? -1 : 0))
    .slice(0, recentLimit);

  return {
    totals: {
      earningsMicro: sumMicro(data.receipts.map((r) => r.amountMicro)),
      payments: data.receipts.length,
      humanPayments: data.receipts.filter((r) => r.clientKind === 'human').length,
      agentPayments: data.receipts.filter((r) => r.clientKind === 'agent').length,
      views: views.reduce((n, v) => n + v.views, 0),
      humanViews: views.reduce((n, v) => n + v.viewsHuman, 0),
      agentViews: views.reduce((n, v) => n + v.viewsAgent, 0),
      uniquePayers: new Set(data.receipts.map((r) => r.payer)).size,
    },
    articles,
    recent,
    generatedAt: (opts.now ?? new Date()).toISOString(),
  };
}

function csvCell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** RFC-4180 style CSV export of receipts (newest first). */
export function receiptsToCsv(receipts: Receipt[]): string {
  const header = [
    'receipt_id',
    'settled_at',
    'tx_hash',
    'explorer_url',
    'article_slug',
    'article_title',
    'client_kind',
    'payer',
    'pay_to',
    'amount_micro',
    'amount_usd',
    'asset_code',
    'asset_contract',
    'network',
    'ledger',
    'verified_by',
    'user_agent',
  ];
  const rows = [...receipts]
    .sort((a, b) => (a.settledAt < b.settledAt ? 1 : -1))
    .map((r) =>
      [
        r.id,
        r.settledAt,
        r.txHash,
        `https://stellar.expert/explorer/testnet/tx/${r.txHash}`,
        r.slug,
        r.title,
        r.clientKind,
        r.payer,
        r.payTo,
        r.amountMicro,
        (Number(r.amountMicro) / 1e7).toFixed(7),
        r.assetCode,
        r.asset,
        r.network,
        r.ledger ?? '',
        r.verifiedBy,
        r.userAgent ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
  return [header.join(','), ...rows].join('\r\n') + '\r\n';
}
