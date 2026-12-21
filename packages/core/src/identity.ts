import type { ClientKind } from './store.js';

/**
 * Best-effort attribution of a request to a human or an autonomous agent.
 * Priority: explicit `X-CLIENT-KIND` header → User-Agent heuristics → unknown.
 * Documented as best-effort in README (see D-008).
 */
export function classifyClientKind(
  explicit: string | null | undefined,
  userAgent: string | null | undefined,
): ClientKind {
  const e = (explicit ?? '').trim().toLowerCase();
  if (e === 'agent' || e === 'human') return e;

  const ua = (userAgent ?? '').toLowerCase();
  if (!ua) return 'unknown';
  if (/(agent|bot|cli|curl|wget|python|node-fetch|undici|go-http|java\/|okhttp|axios|httpx|mcp)/.test(ua)) {
    return 'agent';
  }
  if (/(mozilla|chrome|safari|firefox|edg\/)/.test(ua)) return 'human';
  return 'unknown';
}
