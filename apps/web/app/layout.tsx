import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'PayPerPage — pay-per-page publishing on Stellar',
  description:
    'No subscriptions. No ads. Pay cents per article with your wallet or your agent — an x402 paywall toolkit settling on Stellar testnet.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="wrap header-inner">
            <Link href="/" className="brand">
              <span className="brand-mark">P</span>
              PayPerPage
            </Link>
            <nav className="nav">
              <Link href="/">Articles</Link>
              <Link href="/dashboard">Dashboard</Link>
              <Link href="/api/config" className="hide-sm mono">
                /api/config
              </Link>
              <span className="net-pill">
                <span className="dot" /> Stellar Testnet
              </span>
            </nav>
          </div>
        </header>

        <main>{children}</main>

        <footer className="site-footer">
          <div className="wrap footer-inner">
            <span>
              PayPerPage — x402 pay-per-page for humans &amp; agents. Demo asset <b>Test USDC (TUSD)</b>, Stellar
              testnet. Not official USDC.
            </span>
            <span className="mono">
              scheme exact · network stellar:testnet · fees sponsored by the facilitator
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}