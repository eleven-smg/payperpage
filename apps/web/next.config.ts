import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Allow the dev server to serve client assets when demoed through a Cloudflare
  // quick tunnel (e.g. https://<random>.trycloudflare.com).
  allowedDevOrigins: ['*.trycloudflare.com'],
  // Server-side packages are loaded from node_modules at runtime (native/Node APIs).
  serverExternalPackages: [
    '@payperpage/core',
    '@payperpage/middleware',
    '@payperpage/agent',
    '@stellar/stellar-sdk',
    '@x402/stellar',
  ],
};

export default nextConfig;
