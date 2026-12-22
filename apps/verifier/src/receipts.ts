import { createHash } from 'node:crypto';
import {
  classifyClientKind,
  decodeHeader,
  type ClientKind,
  type PaymentPayload,
  type PaymentRequirements,
  type Receipt,
  type SettlementResponse,
  type Store,
} from '@payperpage/core';

export interface SettlementContext {
  userAgent: string | null;
  clientKind: ClientKind;
  resource: string | null;
}

/** Decode the `x-payperpage-context` header sent by `@payperpage/middleware`. */
export function settlementContextFromHeader(
  header: string | null | undefined,
  fallbackUserAgent: string | null,
): SettlementContext {
  const decoded = decodeHeader<{ userAgent?: string | null; clientKind?: string; resource?: string | null }>(header);
  const userAgent = decoded?.userAgent ?? fallbackUserAgent ?? null;
  const kind = decoded?.clientKind;
  const clientKind: ClientKind =
    kind === 'human' || kind === 'agent' || kind === 'unknown'
      ? kind
      : classifyClientKind(null, userAgent);
  return { userAgent, clientKind, resource: decoded?.resource ?? null };
}

/** Stable fingerprint of the signed payment payload — the replay guard key. */
export function paymentKey(payload: PaymentPayload): string {
  return createHash('sha256').update(payload.payload.transaction).digest('hex');
}

/**
 * Build a receipt from a successful settlement. Article metadata comes from the
 * requirement's `extra` (set by the paywall) with the local catalog as fallback.
 */
export function buildReceipt(input: {
  store: Store;
  payload: PaymentPayload;
  requirements: PaymentRequirements;
  settlement: SettlementResponse;
  context: SettlementContext;
  ledger: number | null;
  now?: Date;
}): Receipt {
  const { store, requirements, settlement, context, ledger } = input;
  const extra = requirements.extra ?? {};
  const articleId = typeof extra.articleId === 'string' ? extra.articleId : 'unknown';
  const article = store.getArticleById(articleId);
  const slug =
    article?.slug ??
    (typeof extra.articleSlug === 'string' ? extra.articleSlug : articleId);
  const title =
    article?.title ??
    (typeof extra.articleTitle === 'string' ? extra.articleTitle : slug);
  const settledAt = (input.now ?? new Date()).toISOString();
  return {
    id: `rcpt_${settlement.transaction.slice(0, 16)}`,
    articleId,
    slug,
    title,
    payer: settlement.payer ?? 'unknown',
    payTo: requirements.payTo,
    amountMicro: requirements.amount,
    asset: requirements.asset,
    assetCode: typeof extra.assetCode === 'string' ? extra.assetCode : 'USDC',
    network: requirements.network,
    txHash: settlement.transaction,
    ledger,
    settledAt,
    clientKind: context.clientKind,
    userAgent: context.userAgent,
    nonce: typeof extra.nonce === 'string' ? extra.nonce : null,
    verifiedBy: 'payperpage-facilitator',
    resource: context.resource ?? '',
  };
}
