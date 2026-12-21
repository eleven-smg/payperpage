import { PaywallEngine, type PaywallOptions, type PaywallReceipt, type PaywallResource } from './engine.js';
import type { PaywallTokenClaims, SettlementResponse } from '@payperpage/core';

export interface NextPaywallInfo {
  resource: PaywallResource;
  /** Present only when this request settled a payment. */
  receipt: PaywallReceipt | null;
  settlement: SettlementResponse | null;
  /** Present only when access was granted by a paywall token. */
  claims: PaywallTokenClaims | null;
  engine: PaywallEngine;
}

/**
 * Next.js App Router route handler wrapper.
 *
 * ```ts
 * // app/api/content/[slug]/route.ts
 * export const GET = withPaywall(opts, async (req, ctx, { resource, receipt }) => {
 *   return Response.json({ content: load(resource.key), payment: receipt });
 * });
 * ```
 */
export function withPaywall<Ctx = unknown>(
  options: PaywallOptions,
  handler: (req: Request, ctx: Ctx, info: NextPaywallInfo) => Promise<Response> | Response,
): (req: Request, ctx: Ctx) => Promise<Response> {
  const engine = new PaywallEngine(options);
  return async function paywalledRoute(req: Request, ctx: Ctx): Promise<Response> {
    const outcome = await engine.handle({ url: req.url, headers: req.headers });

    if (outcome.status !== 200) {
      return new Response(JSON.stringify(outcome.body), {
        status: outcome.status,
        headers: { ...(outcome.headers ?? {}), 'content-type': 'application/json; charset=utf-8' },
      });
    }

    const info: NextPaywallInfo = {
      resource: outcome.resource,
      receipt: outcome.kind === 'paid' ? outcome.receipt : null,
      settlement: outcome.kind === 'paid' ? outcome.settlement : null,
      claims: outcome.kind === 'token' ? outcome.claims : null,
      engine,
    };

    const res = await handler(req, ctx, info);
    const merged = new Headers(res.headers);
    for (const [k, v] of Object.entries(outcome.headers)) merged.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: merged });
  };
}
