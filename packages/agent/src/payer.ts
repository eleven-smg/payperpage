import { Keypair } from '@stellar/stellar-sdk';
import { createEd25519Signer, ExactStellarScheme } from '@x402/stellar';
import type { PaymentPayload, PaymentRequirements } from '@payperpage/core';

/**
 * Abstraction over the x402 payer so tests can inject a fake signer and future
 * clients (smart accounts, delegated signers) can plug in without touching the
 * HTTP flow.
 */
export interface X402Payer {
  address: string;
  createPayment(requirements: PaymentRequirements): Promise<{
    x402Version: 2;
    payload: PaymentPayload['payload'];
  }>;
}

export interface StellarPayerOptions {
  rpcUrl?: string;
  horizonUrl?: string;
}

/**
 * Real testnet payer: builds the Soroban `transfer(from, to, amount)` call,
 * simulates it, signs the Soroban authorization entries with the payer's
 * Ed25519 key (fee sponsored by the facilitator) and returns the x402 payload.
 */
export function createStellarPayer(secret: string, options: StellarPayerOptions = {}): X402Payer {
  if (!secret) throw new Error('createStellarPayer: secret key is required');
  const keypair = Keypair.fromSecret(secret);
  const signer = createEd25519Signer(secret, 'stellar:testnet');
  const scheme = new ExactStellarScheme(signer, {
    url: options.rpcUrl,
    horizonUrl: options.horizonUrl,
  });
  return {
    address: keypair.publicKey(),
    async createPayment(requirements) {
      // `@x402/core` types require `extra` to be present; our wire type keeps it
      // optional because the 402 builder always sets it. Normalise before signing.
      const x402Requirements = { ...requirements, extra: requirements.extra ?? {} };
      const built = (await scheme.createPaymentPayload(
        2,
        x402Requirements as unknown as Parameters<ExactStellarScheme['createPaymentPayload']>[1],
      )) as unknown as { payload: { transaction: string } };
      return { x402Version: 2, payload: { transaction: built.payload.transaction } };
    },
  };
}
