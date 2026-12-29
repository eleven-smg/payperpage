import { createEd25519Signer } from '@x402/stellar';
import { ExactStellarScheme } from '@x402/stellar/exact/facilitator';
import type { PaymentPayload, PaymentRequirements, SettlementResponse, VerifyResponse } from '@payperpage/core';

/**
 * Thin interface over an x402 `exact`/Stellar facilitator implementation.
 * The HTTP layer only depends on this, so tests can inject a fake facilitator.
 */
export interface FacilitatorScheme {
  verify(payload: PaymentPayload, requirements: PaymentRequirements): Promise<VerifyResponse>;
  settle(payload: PaymentPayload, requirements: PaymentRequirements): Promise<SettlementResponse>;
}

export interface RealFacilitatorOptions {
  facilitatorSecret: string;
  rpcUrl?: string;
  horizonUrl?: string;
  /**
   * Safety ceiling for the settlement fee, in stroops. Testnet surge pricing can
   * push the simulated inclusion fee above 50k stroops, so default to 500k
   * (0.05 XLM) and allow an override via PAYPERPAGE_MAX_FEE_STROOPS.
   */
  maxTransactionFeeStroops?: number;
}

/**
 * Build the production facilitator using `@x402/stellar`'s spec implementation:
 * it validates structure/auth entries/amount/payTo/asset/expiry, re-simulates,
 * rebuilds the transaction with our source account, sponsors the fee, signs and
 * submits to Stellar testnet.
 */
/**
 * `@x402/core` types are stricter than our wire types (it never allows a string
 * `resource` on the payload, and `extra` is required on requirements). Normalise
 * before handing anything to the scheme so v1-style payloads keep working and the
 * facilitator never rejects them.
 */
type X402Payload = Parameters<ExactStellarScheme['verify']>[0];
type X402Requirements = Parameters<ExactStellarScheme['verify']>[1];

function toX402Requirements(requirements: PaymentRequirements): X402Requirements {
  return { ...requirements, extra: requirements.extra ?? {} };
}

function toX402Payload(payload: PaymentPayload, requirements: PaymentRequirements): X402Payload {
  const resource =
    typeof payload.resource === 'string'
      ? { url: payload.resource }
      : payload.resource ?? undefined;
  return {
    x402Version: 2,
    resource,
    accepted: toX402Requirements(payload.accepted ?? requirements),
    payload: payload.payload,
  };
}

export function createStellarFacilitator(options: RealFacilitatorOptions): FacilitatorScheme {
  if (!options.facilitatorSecret) throw new Error('facilitator secret is required');
  const signer = createEd25519Signer(options.facilitatorSecret, 'stellar:testnet');
  const scheme = new ExactStellarScheme([signer], {
    rpcConfig: {
      url: options.rpcUrl ?? 'https://soroban-testnet.stellar.org',
      horizonUrl: options.horizonUrl ?? 'https://horizon-testnet.stellar.org',
    },
    areFeesSponsored: true,
    maxTransactionFeeStroops: options.maxTransactionFeeStroops ?? 500_000,
  });
  return {
    verify: (payload, requirements) =>
      scheme.verify(toX402Payload(payload, requirements), toX402Requirements(requirements)),
    settle: (payload, requirements) =>
      scheme.settle(toX402Payload(payload, requirements), toX402Requirements(requirements)),
  };
}

export function facilitatorAddress(secret: string): string {
  return createEd25519Signer(secret, 'stellar:testnet').address;
}
