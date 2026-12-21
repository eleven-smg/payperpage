import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { PaywallEngine, type PaywallOptions, type PaywallReceipt, type PaywallResource } from './engine.js';
import type { PaywallTokenClaims, SettlementResponse } from '@payperpage/core';

export interface ExpressPaywallLocals {
  resource: PaywallResource;
  /** Present only when this request settled a payment. */
  receipt: PaywallReceipt | null;
  settlement: SettlementResponse | null;
  /** Present only when access was granted by a paywall token. */
  claims: PaywallTokenClaims | null;
  engine: PaywallEngine;
}

function absoluteUrl(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || 'localhost';
  return `${proto}://${host}${req.originalUrl}`;
}

/**
 * Express middleware. Wrap a protected route:
 *
 * ```ts
 * app.get('/api/content/:slug', paywall({ ...opts }), (req, res) => {
 *   const { resource, receipt } = getPaywall(res);
 *   res.json({ content: loadBody(resource.key), payment: receipt });
 * });
 * ```
 */
export function paywall(options: PaywallOptions): RequestHandler {
  const engine = new PaywallEngine(options);
  return async function paywallHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const outcome = await engine.handle({
        url: absoluteUrl(req),
        headers: { get: (name: string) => (req.headers[name.toLowerCase()] as string | undefined) ?? null },
      });

      if (outcome.status === 200) {
        for (const [k, v] of Object.entries(outcome.headers)) res.setHeader(k, v);
        const locals: ExpressPaywallLocals = {
          resource: outcome.resource,
          receipt: outcome.kind === 'paid' ? outcome.receipt : null,
          settlement: outcome.kind === 'paid' ? outcome.settlement : null,
          claims: outcome.kind === 'token' ? outcome.claims : null,
          engine,
        };
        res.locals.paywall = locals;
        next();
        return;
      }

      res.status(outcome.status);
      for (const [k, v] of Object.entries(outcome.headers ?? {})) res.setHeader(k, v);
      res.json(outcome.body);
    } catch (err) {
      next(err);
    }
  };
}

/** Typed accessor for the locals set by `paywall()`. */
export function getPaywall(res: Response): ExpressPaywallLocals {
  const locals = res.locals.paywall as ExpressPaywallLocals | undefined;
  if (!locals) throw new Error('getPaywall() called on a route without the paywall middleware');
  return locals;
}
