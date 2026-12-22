import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
