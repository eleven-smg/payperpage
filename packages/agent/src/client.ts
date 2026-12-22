import {
  decimalToMicro,
  decodeHeader,
  encodeHeader,
  formatUsd,
  HEADERS,
  loadEnv,
  microToDecimal,
  type ClientKind,
  type PaymentPayload,
  type PaymentRequired,
  type PaymentRequirements,
  type SettlementResponse,
} from '@payperpage/core';
import { createStellarPayer, type X402Payer } from './payer.js';

export const AGENT_VERSION = '1.0.0';
export const DEFAULT_USER_AGENT = `payperpage-agent/${AGENT_VERSION} (x402; +https://github.com/payperpage)`;
const DEFAULT_MAX_PRICE_USD = '0.25';

export interface PaidArticle {
  id?: string;
  slug?: string;
  title?: string;
  dek?: string;
  author?: string;
  priceMicro?: string;
  tags?: string[];
  publishedAt?: string;
  [key: string]: unknown;
}

export interface PaymentInfo {
  txHash: string;
  network: string;
  payer: string;
  payTo: string;
  amountMicro: string;
  amountUsd: string;
  assetCode: string;
  asset: string;
  explorerUrl: string;
  clientKind: ClientKind;
}

export interface FetchPaidOptions {
  /** Stellar secret key of the paying account. Defaults to `AGENT_SECRET` from env/.env. */
  secret?: string;
  /** Inject a custom payer (tests, future wallet adapters). */
  payer?: X402Payer;
  /** Attribution sent as `X-CLIENT-KIND`; defaults to `agent`. */
  clientKind?: ClientKind;
  userAgent?: string;
  /** Spend guard in atomic units (7 decimals). Default from option/env/0.25 USD. */
  maxPriceMicro?: string;
  /** Spend guard as a USD decimal string, e.g. "0.10". */
  maxPriceUsd?: string;
  rpcUrl?: string;
  horizonUrl?: string;
  explorerBaseUrl?: string;
  fetchImpl?: typeof fetch;
  /** Load `<repoRoot>/.env` before reading secrets (default true). */
  loadEnvFile?: boolean;
}

export interface FetchPaidResult {
  ok: boolean;
  /** Final HTTP status (0 when the network request itself failed). */
  status: number;
  url: string;
  contentType?: string;
  article?: PaidArticle;
  /** Markdown body of the paid content. */
  content?: string;
  access?: 'paid';
  settlement?: SettlementResponse;
  payment?: PaymentInfo;
  /** Token for free re-reads of the same resource. */
  paywallToken?: string;
  /** The decoded x402 402 challenge, if one was served. */
  challenge?: PaymentRequired;
  error?: string;
  errorCode?: string;
  /** Whether a payment was actually signed and submitted. */
  paymentAttempted?: boolean;
  /** Base64 `PAYMENT-SIGNATURE` header used for the paid retry (kept for tests/replay checks). */
  paymentSignatureHeader?: string;
}

export function selectPaymentRequirement(challenge: PaymentRequired | null | undefined): PaymentRequirements | null {
  if (!challenge || !Array.isArray(challenge.accepts)) return null;
  return (
    challenge.accepts.find((a) => a && a.scheme === 'exact' && a.network === 'stellar:testnet') ?? null
  );
}

function parseJson(text: string): unknown {
  try {
    return text ? (JSON.parse(text) as unknown) : null;
  } catch {
    return null;
  }
}

function challengeFromResponse(text: string, headers: Headers): PaymentRequired | null {
  const json = parseJson(text) as Partial<PaymentRequired> | null;
  if (json && Array.isArray(json.accepts)) return json as PaymentRequired;
  return decodeHeader<PaymentRequired>(
    headers.get(HEADERS.paymentRequired) ?? headers.get(HEADERS.paymentRequiredLegacy),
  );
}

function errorFromBody(text: string, status: number): { code: string; message: string } {
  const json = parseJson(text) as Record<string, unknown> | null;
  const code =
    (typeof json?.error === 'string' && json.error) ||
    (typeof json?.errorCode === 'string' && json.errorCode) ||
    `http_${status}`;
  const message =
    (typeof json?.message === 'string' && json.message) ||
    (typeof json?.error === 'string' && json.error) ||
    `request failed with HTTP ${status}`;
  return { code, message };
}

function extractResource(text: string, contentType: string): {
  article?: PaidArticle;
  content?: string;
} {
  const json = parseJson(text) as Record<string, unknown> | null;
  if (json && typeof json === 'object') {
    const article =
      json.article && typeof json.article === 'object' ? (json.article as PaidArticle) : undefined;
    const content =
      (typeof article?.bodyMarkdown === 'string' && article.bodyMarkdown) ||
      (typeof article?.body === 'string' && article.body) ||
      (typeof json.content === 'string' && json.content) ||
      (typeof json.bodyMarkdown === 'string' && json.bodyMarkdown) ||
      undefined;
    if (article || content) return { article, content };
  }
  if (contentType.includes('json')) return {};
  return { content: text };
}

/**
 * GET a URL. If it answers `402 Payment Required`, pay the requested USDC (or
 * demo asset) transfer on Stellar testnet with x402 `exact`, retry with the
 * signed payment payload, and return the unlocked content. Non-interactive.
 */
export async function fetchPaid(url: string, options: FetchPaidOptions = {}): Promise<FetchPaidResult> {
  const doFetch = options.fetchImpl ?? fetch;
  const clientKind: ClientKind = options.clientKind ?? 'agent';
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const explorerBase = (options.explorerBaseUrl ?? process.env.EXPLORER_BASE_URL ?? 'https://stellar.expert/explorer/testnet').replace(/\/+$/, '');
  if (options.loadEnvFile !== false) loadEnv();

  const baseHeaders: Record<string, string> = {
    accept: 'application/json',
    'user-agent': userAgent,
    [HEADERS.clientKind]: clientKind,
  };

  let first: Response;
  try {
    first = await doFetch(url, { method: 'GET', headers: baseHeaders, redirect: 'follow' });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      url,
      error: `network error: ${err instanceof Error ? err.message : String(err)}`,
      errorCode: 'network_error',
    };
  }
  const firstContentType = first.headers.get('content-type') ?? '';
  const firstText = await first.text();

  if (first.status === 200) {
    const extracted = extractResource(firstText, firstContentType);
    return {
      ok: true,
      status: 200,
      url,
      contentType: firstContentType,
      ...extracted,
      access: 'paid',
      paymentAttempted: false,
    };
  }

  if (first.status !== 402) {
    const e = errorFromBody(firstText, first.status);
    return { ok: false, status: first.status, url, error: e.message, errorCode: e.code };
  }

  const challenge = challengeFromResponse(firstText, first.headers);
  const requirement = selectPaymentRequirement(challenge);
  if (!challenge || !requirement) {
    return {
      ok: false,
      status: 402,
      url,
      challenge: challenge ?? undefined,
      error: '402 response did not include an x402 exact / stellar:testnet payment option',
      errorCode: 'unsupported_payment_requirements',
    };
  }

  // Spend guard: never sign for more than the configured cap.
  const capMicro =
    options.maxPriceMicro ??
    (options.maxPriceUsd
      ? decimalToMicro(options.maxPriceUsd)
      : decimalToMicro(process.env.PAYPERPAGE_MAX_PRICE_USD || DEFAULT_MAX_PRICE_USD));
  if (!/^\d+$/.test(requirement.amount) || BigInt(requirement.amount) <= 0n) {
    return {
      ok: false,
      status: 402,
      url,
      challenge,
      error: `invalid price in 402 challenge: ${requirement.amount}`,
      errorCode: 'invalid_payment_requirements',
    };
  }
  if (BigInt(requirement.amount) > BigInt(capMicro)) {
    return {
      ok: false,
      status: 402,
      url,
      challenge,
      error: `price ${microToDecimal(requirement.amount)} exceeds max spend ${microToDecimal(capMicro)}`,
      errorCode: 'price_exceeds_limit',
    };
  }

  let payer = options.payer;
  if (!payer) {
    const secret = options.secret ?? process.env.AGENT_SECRET ?? '';
    if (!secret) {
      return {
        ok: false,
        status: 402,
        url,
        challenge,
        error: 'no paying key: set AGENT_SECRET or pass --secret',
        errorCode: 'missing_payer_secret',
      };
    }
    payer = createStellarPayer(secret, { rpcUrl: options.rpcUrl, horizonUrl: options.horizonUrl });
  }

  let signed: { x402Version: 2; payload: PaymentPayload['payload'] };
  try {
    signed = await payer.createPayment(requirement);
  } catch (err) {
    return {
      ok: false,
      status: 0,
      url,
      challenge,
      paymentAttempted: true,
      error: `failed to sign payment: ${err instanceof Error ? err.message : String(err)}`,
      errorCode: 'payment_signing_failed',
    };
  }

  const paymentPayload: PaymentPayload = {
    x402Version: 2,
    resource: challenge.resource,
    accepted: requirement,
    payload: signed.payload,
  };
  const signatureHeader = encodeHeader(paymentPayload);

  let paid: Response;
  try {
    paid = await doFetch(url, {
      method: 'GET',
      headers: { ...baseHeaders, [HEADERS.paymentSignature]: signatureHeader },
      redirect: 'follow',
    });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      url,
      challenge,
      paymentAttempted: true,
      paymentSignatureHeader: signatureHeader,
      error: `network error after payment: ${err instanceof Error ? err.message : String(err)}`,
      errorCode: 'network_error',
    };
  }

  const paidText = await paid.text();
  const paidContentType = paid.headers.get('content-type') ?? '';
  if (!paid.ok) {
    const e = errorFromBody(paidText, paid.status);
    return {
      ok: false,
      status: paid.status,
      url,
      challenge,
      paymentAttempted: true,
      paymentSignatureHeader: signatureHeader,
      error: e.message,
      errorCode: e.code,
      paywallToken: paid.headers.get(HEADERS.paywallToken) ?? undefined,
    };
  }

  const settlement = decodeHeader<SettlementResponse>(
    paid.headers.get(HEADERS.paymentResponse) ?? paid.headers.get(HEADERS.paymentResponseLegacy),
  );
  const extracted = extractResource(paidText, paidContentType);
  const assetCode = typeof requirement.extra?.assetCode === 'string' ? requirement.extra.assetCode : 'USDC';
  const txHash = settlement?.transaction ?? '';
  const payment: PaymentInfo | undefined = txHash
    ? {
        txHash,
        network: settlement?.network ?? requirement.network,
        payer: settlement?.payer ?? payer.address,
        payTo: requirement.payTo,
        amountMicro: requirement.amount,
        amountUsd: formatUsd(requirement.amount),
        assetCode,
        asset: requirement.asset,
        explorerUrl: `${explorerBase}/tx/${txHash}`,
        clientKind,
      }
    : undefined;

  return {
    ok: true,
    status: paid.status,
    url,
    contentType: paidContentType,
    ...extracted,
    access: 'paid',
    settlement: settlement ?? undefined,
    payment,
    paywallToken: paid.headers.get(HEADERS.paywallToken) ?? undefined,
    challenge,
    paymentAttempted: true,
    paymentSignatureHeader: signatureHeader,
  };
}
