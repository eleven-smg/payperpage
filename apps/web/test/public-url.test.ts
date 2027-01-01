import { describe, expect, it } from 'vitest';
import { publicOrigin, publicResourceUrl } from '../lib/public-url';

function req(url: string, headers: Record<string, string> = {}): Request {
  return new Request(url, { headers });
}

describe('public URL resolution for 402 challenges', () => {
  it('uses the local origin when configured and requested on loopback', () => {
    const r = req('http://localhost:3000/api/content/stellar-x402-explained', {
      host: 'localhost:3000',
    });
    expect(publicOrigin(r, 'http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('advertises https for a public tunnel host even if the upstream request is http', () => {
    const r = req('http://localhost:3000/api/content/stellar-x402-explained', {
      host: 'cmefyk-ip-102-91-78-83-free.tunnelmole.net',
    });
    expect(publicOrigin(r, 'http://localhost:3000')).toBe(
      'https://cmefyk-ip-102-91-78-83-free.tunnelmole.net',
    );
  });

  it('prefers x-forwarded-host and x-forwarded-proto from a reverse proxy', () => {
    const r = req('http://127.0.0.1:3000/api/content/x', {
      host: '127.0.0.1:3000',
      'x-forwarded-host': 'pay.example.com, internal-proxy',
      'x-forwarded-proto': 'https, http',
    });
    expect(publicOrigin(r, 'http://localhost:3000')).toBe('https://pay.example.com');
  });

  it('keeps a configured public URL when the request arrives on loopback', () => {
    const r = req('http://localhost:3000/api/content/x', { host: 'localhost:3000' });
    expect(publicOrigin(r, 'https://demo.example.com/')).toBe('https://demo.example.com');
  });

  it('uses the configured fallback when no Host header is present', () => {
    const r = req('http://localhost:3000/api/content/x');
    expect(publicOrigin(r, 'http://localhost:3000/')).toBe('http://localhost:3000');
  });

  it('builds an encoded resource URL on the resolved public origin', () => {
    const r = req('http://localhost:3000/api/content/a-b', {
      host: 'tunnel.example.net',
      'x-forwarded-proto': 'https',
    });
    expect(publicResourceUrl(r, 'a b/c', 'http://localhost:3000')).toBe(
      'https://tunnel.example.net/api/content/a%20b%2Fc',
    );
  });
});
