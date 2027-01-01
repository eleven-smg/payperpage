import { headers } from 'next/headers';
import Link from 'next/link';
import { formatUsd } from '@payperpage/core';
import { getCatalog, articleMeta } from '@/lib/catalog';
import { serverConfig } from '@/lib/config';
import { publicOrigin } from '@/lib/public-url';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const articles = getCatalog().map(articleMeta);
  const cfg = serverConfig();
  const requestHeaders = await headers();
  const sampleOrigin = publicOrigin(
    { url: 'http://localhost:3000', headers: requestHeaders },
    cfg.webUrl,
  );

  return (
    <div className="wrap">
      <section className="section" style={{ marginTop: 56 }}>
        <div className="hero">
          <span className="eyebrow">x402 · Stellar testnet · pay-per-page</span>
          <h1>
            No subscriptions. No ads.
            <br />
            <span className="grad-text">Pay cents per article</span> — with your wallet or your agent.
          </h1>
          <p className="lede">
            PayPerPage is a drop-in x402 paywall for publishers. Protect any route, get paid per read in{' '}
            <b>Test USDC (TUSD)</b> on Stellar testnet, while readers pay one click and AI agents pay autonomously.
          </p>
          <div className="btn-row">
            <Link className="btn btn-primary" href={`#articles`}>
              Read a paywalled article
            </Link>
            <Link className="btn btn-ghost" href="/dashboard">
              Publisher dashboard
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>How it works</h2>
          <span className="muted">402 → sign → settle → unlock</span>
        </div>
        <div className="steps">
          <div className="step">
            <span className="step-num">1</span>
            <h4>Request</h4>
            <p>
              A reader (or agent) GETs an article. The paywall answers <span className="mono">402 Payment Required</span>{' '}
              with a machine-readable price.
            </p>
          </div>
          <div className="step">
            <span className="step-num">2</span>
            <h4>Sign</h4>
            <p>
              The client signs a Soroban <span className="mono">transfer</span> authorization entry for the TUSD asset.
              Readers need zero XLM — fees are sponsored.
            </p>
          </div>
          <div className="step">
            <span className="step-num">3</span>
            <h4>Settle</h4>
            <p>
              The facilitator verifies and submits the transfer on Stellar testnet, returning a real transaction hash.
            </p>
          </div>
          <div className="step">
            <span className="step-num">4</span>
            <h4>Unlock</h4>
            <p>
              Content is released and a paywall token allows free re-reads. The publisher sees the receipt in the
              dashboard.
            </p>
          </div>
        </div>
      </section>

      <section className="section" id="articles">
        <div className="section-head">
          <h2>Latest articles</h2>
          <span className="muted">
            {articles.length} pieces · {cfg.assetMode === 'official' ? 'USDC (testnet)' : 'Test USDC (TUSD)'}
          </span>
        </div>
        <div className="article-grid">
          {articles.map((a) => (
            <Link key={a.id} href={`/article/${a.slug}`} className="article-card">
              <h3>{a.title}</h3>
              <p className="dek">{a.dek}</p>
              <div className="meta-row">
                <span>{a.author}</span>
                <span>·</span>
                <span>{a.readMinutes} min read</span>
                <span>·</span>
                <span>{a.publishedAt}</span>
              </div>
              <div className="card-foot">
                <span className="pill pill-price">{formatUsd(a.priceMicro)} / read</span>
                <span className="pill pill-agent">🤖 agent-readable</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="callout">
          <span className="eyebrow">For AI agents</span>
          <h2 style={{ margin: '0 0 12px', fontSize: '1.4rem' }}>Your agent can pay for what it reads.</h2>
          <p className="muted" style={{ marginBottom: 14 }}>
            Every article exposes agent metadata and a payable URL. Point the PayPerPage agent (or any x402 client) at
            it and it will negotiate, pay, and read autonomously:
          </p>
          <pre className="codeblock">
{`# autonomous paid fetch (Stellar testnet)
$ npx tsx packages/agent/src/cli.ts fetch ${sampleOrigin}/api/content/the-agentic-web-needs-micropayments

# or as an MCP tool
$ pnpm run mcp   # exposes fetch_paid_url`}
          </pre>
        </div>
      </section>
    </div>
  );
}