import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * PayPerPage paywall token — a compact HS256 JWT. Issued after a payment settles
 * so a reader (human or agent) can re-read the same resource until `exp`.
 */

export interface PaywallTokenClaims {
  iss: 'payperpage';
  /** resource key (e.g. article id) */
  sub: string;
  /** payer address that settled the payment */
  addr: string;
  /** receipt id / settlement tx hash */
  jti: string;
  iat: number;
  exp: number;
  scope: 'read';
}

export type VerifyTokenResult =
  | { ok: true; claims: PaywallTokenClaims }
  | { ok: false; reason: 'invalid' | 'expired' | 'malformed' };

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): Buffer {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

function sign(input: string, secret: string): string {
  return b64url(createHmac('sha256', secret).update(input).digest());
}

export const PAYWALL_TOKEN_ISSUER = 'payperpage';

export function signPaywallToken(
  claims: Omit<PaywallTokenClaims, 'iss' | 'scope'> & Partial<Pick<PaywallTokenClaims, 'iss' | 'scope'>>,
  secret: string,
): string {
  if (!secret) throw new Error('paywall token secret is empty');
  const header = { alg: 'HS256', typ: 'JWT' };
  const full: PaywallTokenClaims = {
    iss: PAYWALL_TOKEN_ISSUER,
    scope: 'read',
    ...claims,
  };
  const head = b64url(JSON.stringify(header));
  const body = b64url(JSON.stringify(full));
  const sig = sign(`${head}.${body}`, secret);
  return `${head}.${body}.${sig}`;
}

export function verifyPaywallToken(
  token: string | null | undefined,
  secret: string,
  opts: { now?: number } = {},
): VerifyTokenResult {
  if (!token || typeof token !== 'string') return { ok: false, reason: 'invalid' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed' };
  const [head, body, sig] = parts as [string, string, string];
  if (!secret) return { ok: false, reason: 'invalid' };
  const expected = sign(`${head}.${body}`, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: 'invalid' };

  let claims: PaywallTokenClaims;
  try {
    claims = JSON.parse(b64urlDecode(body).toString('utf8')) as PaywallTokenClaims;
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (claims.iss !== PAYWALL_TOKEN_ISSUER || claims.scope !== 'read' || typeof claims.sub !== 'string') {
    return { ok: false, reason: 'invalid' };
  }
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== 'number' || claims.exp <= now) return { ok: false, reason: 'expired' };
  return { ok: true, claims };
}
