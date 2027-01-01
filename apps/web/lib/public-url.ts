const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

export interface UrlRequestLike {
  url: string;
  headers: { get(name: string): string | null | undefined };
}

/**
 * Resolve the public origin for links embedded in x402 challenges.
 *
 * Behind a tunnel or reverse proxy the Next.js request URL can still be
 * `http://localhost:3000/...`; prefer forwarded headers (or the configured
 * public WEB_URL) so an agent receives a URL it can actually reach.
 */
export function publicOrigin(req: UrlRequestLike, configuredWebUrl: string): string {
  const configured = (configuredWebUrl || '').trim().replace(/\/+$/, '');
  let configuredHost = '';
  if (configured) {
    try {
      configuredHost = new URL(configured).host;
    } catch {
      configuredHost = '';
    }
  }

  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || req.headers.get('host')?.trim() || '';
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();

  let requestProtocol = 'http';
  try {
    requestProtocol = new URL(req.url).protocol.replace(/:$/, '') || 'http';
  } catch {
    // keep the default
  }

  if (host) {
    const hostIsLoopback = LOOPBACK_HOST.test(host);
    const configuredIsPublic =
      configuredHost !== '' && !LOOPBACK_HOST.test(configuredHost);
    if (!(configuredIsPublic && hostIsLoopback)) {
      const proto = forwardedProto || (hostIsLoopback ? requestProtocol : 'https');
      return `${proto}://${host}`.replace(/\/+$/, '');
    }
  }

  if (configured) return configured;
  return `${forwardedProto || requestProtocol}://${host || 'localhost:3000'}`;
}

/** Build the public URL for a paywalled content resource. */
export function publicResourceUrl(
  req: UrlRequestLike,
  slug: string,
  configuredWebUrl: string,
): string {
  return `${publicOrigin(req, configuredWebUrl)}/api/content/${encodeURIComponent(slug)}`;
}
