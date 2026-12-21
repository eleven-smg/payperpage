/**
 * x402 v2 wire types (Stellar `exact` scheme) + PayPerPage domain types.
 *
 * Reference: x402-foundation/x402 specs/schemes/exact/scheme_exact_stellar.md
 * "PaymentRequirements for `exact`", "PaymentPayload", "SettlementResponse".
 */

export type StellarNetwork = 'stellar:testnet' | 'stellar:pubnet';

export const SUPPORTED_NETWORK: StellarNetwork = 'stellar:testnet';

/** One accepted payment option inside a 402 response. Matches x402 v2 `PaymentRequirements`. */
export interface PaymentRequirements {
  scheme: 'exact';
  network: StellarNetwork;
  /** Amount in atomic units (7 decimals for Stellar assets). "20000" = 0.002 asset units. */
  amount: string;
  /** SEP-41 / SAC contract address (C...). */
  asset: string;
  /** Publisher's Stellar account (G...) that receives the transfer. */
  payTo: string;
  maxTimeoutSeconds: number;
  extra?: Record<string, unknown>;
}

export interface ResourceInfo {
  url: string;
  description?: string;
  mimeType?: string;
  serviceName?: string;
  tags?: string[];
  iconUrl?: string;
}

/** Body of the HTTP 402 response. Matches x402 v2 `PaymentRequired`. */
export interface PaymentRequired {
  x402Version: 2;
  error?: string;
  resource: ResourceInfo;
  accepts: PaymentRequirements[];
  extensions?: Record<string, unknown>;
}

/** Decoded `PAYMENT-SIGNATURE` header. Matches x402 v2 `PaymentPayload`. */
export interface PaymentPayload {
  x402Version: 2;
  resource?: ResourceInfo | string;
  accepted?: PaymentRequirements;
  payload: {
    /** Base64 XDR of the Soroban transaction carrying signed auth entries. */
    transaction: string;
  };
  extensions?: Record<string, unknown>;
}

/** Response from `POST /verify` on an x402 facilitator. */
export interface VerifyResponse {
  isValid: boolean;
  invalidReason?: string;
  invalidMessage?: string;
  payer?: string;
}

/** Response from `POST /settle` on an x402 facilitator. */
export interface SettlementResponse {
  success: boolean;
  errorReason?: string;
  errorMessage?: string;
  transaction: string;
  network: string;
  payer?: string;
}

/** Payload of `POST /verify` and `POST /settle` (x402 facilitator HTTP API). */
export interface FacilitatorRequest {
  x402Version: number;
  paymentPayload: PaymentPayload;
  paymentRequirements: PaymentRequirements;
}

export interface FacilitatorSupported {
  kinds: Array<{
    x402Version: number;
    scheme: string;
    network: string;
    extra?: Record<string, unknown>;
  }>;
  extensions: string[];
  signers?: Record<string, string[]>;
}

/** Stable, documented PayPerPage error codes (see MAP §6). */
export const ERROR_CODES = {
  payment_required: 402,
  invalid_payment_payload: 402,
  payment_verification_failed: 402,
  payment_settlement_failed: 402,
  payment_already_used: 409,
  paywall_token_expired: 402,
  paywall_token_invalid: 402,
  article_not_found: 404,
  verifier_unavailable: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export function isErrorCode(v: string): v is ErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_CODES, v);
}
