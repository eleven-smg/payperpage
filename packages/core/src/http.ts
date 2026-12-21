import type { PaymentPayload, PaymentRequired, PaymentRequirements, ResourceInfo } from './types.js';

/** Header names — x402 v2 primary names plus v1 compatibility aliases. */
export const HEADERS = {
  /** Client → server: base64 JSON `PaymentPayload`. */
  paymentSignature: 'PAYMENT-SIGNATURE',
  paymentSignatureLegacy: 'X-PAYMENT',
  /** Server → client 402: base64 JSON `PaymentRequired`. */
  paymentRequired: 'PAYMENT-REQUIRED',
  paymentRequiredLegacy: 'X-PAYMENT-REQUIRED',
  /** Server → client 200: base64 JSON `SettlementResponse`. */
  paymentResponse: 'PAYMENT-RESPONSE',
  paymentResponseLegacy: 'X-PAYMENT-RESPONSE',
  /** PayPerPage re-read credential (JWT). */
  paywallToken: 'X-PAYWALL-TOKEN',
  /** Best-effort client attribution: "human" | "agent". */
  clientKind: 'X-CLIENT-KIND',
} as const;

export function encodeHeader(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

export function decodeHeader<T>(header: string | null | undefined): T | null {
  if (!header) return null;
  try {
    const json = Buffer.from(header.trim(), 'base64').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export interface BuildPaymentRequiredInput {
  resource: ResourceInfo;
  accepts: PaymentRequirements[];
  error?: string;
  extensions?: Record<string, unknown>;
}

/** Build a spec-shaped x402 v2 `PaymentRequired` body (the 402 JSON payload). */
export function buildPaymentRequired(input: BuildPaymentRequiredInput): PaymentRequired {
  const body: PaymentRequired = {
    x402Version: 2,
    resource: input.resource,
    accepts: input.accepts,
  };
  if (input.error) body.error = input.error;
  if (input.extensions) body.extensions = input.extensions;
  return body;
}

/** Minimal structural check that a decoded header is a usable x402 v2 PaymentPayload. */
export function isValidPaymentPayloadShape(value: unknown): value is PaymentPayload {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (v.x402Version !== 2) return false;
  const payload = v.payload as Record<string, unknown> | undefined;
  if (!payload || typeof payload !== 'object') return false;
  return typeof payload.transaction === 'string' && payload.transaction.length > 0;
}
