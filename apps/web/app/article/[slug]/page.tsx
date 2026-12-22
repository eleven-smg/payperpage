import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatUsd } from '@payperpage/core';
import { getArticleBySlug, articleMeta } from '@/lib/catalog';
import { serverConfig } from '@/lib/config';
import { Paywall } from '@/components/paywall';

export const dynamic = 'force-dynamic';

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const record = getArticleBySlug(slug);
  if (!record) notFound();
  const a = articleMeta(record);
  const cfg = serverConfig();
  const webBase = cfg.webUrl.replace(/\/+$/, '');
  const payableUrl = `${webBase}/api/content/${a.slug}`;
  const preview = record.body.slice(0, record.previewChars);

  return (
    <div className="wrap article-wrap">
      <div className="article-head">
        <Link href="/" className="muted">
          ← All articles
        </Link>
        <h1>{a.title}</h1>
        <p className="dek">{a.dek}</p>
        <div className="meta-row">
          <span>{a.author}</span>
          <span>·</span>
          <span>{a.readMinutes} min read</span>
          <span>·</span>
          <span>{a.publishedAt}</span>
          <span className="pill pill-price" style={{ marginLeft: 8 }}>
            {formatUsd(a.priceMicro)} / read
          </span>
          <span className="pill pill-agent">🤖 agent-readable</span>
        </div>
      </div>

      <div className="article-body preview-fade">
        {preview.split(/\n{2,}/).map((para, i) => (
          <p key={i}>{para}</p>
        ))}
      </div>

      <Paywall slug={a.slug} priceMicro={a.priceMicro} priceUsd={formatUsd(a.priceMicro)} />

      <section className="section">
        <div className="card">
          <span className="eyebrow">Agent metadata</span>
          <h3 style={{ margin: '0 0 14px' }}>Machine-readable access</h3>
          <dl className="kv">
            <dt>Protocol</dt>
            <dd>x402 v2 · scheme exact · stellar:testnet</dd>
            <dt>Payable URL</dt>
            <dd>{payableUrl}</dd>
            <dt>Price</dt>
            <dd>
              {a.priceMicro} atomic ({formatUsd(a.priceMicro)})
            </dd>
            <dt>Asset</dt>
            <dd>
              {cfg.assetCode} — {cfg.assetMode === 'official' ? 'USDC (testnet)' : 'Test USDC (TUSD)'}
            </dd>
            <dt>Pay to</dt>
            <dd>{cfg.publisherAddress}</dd>
            <dt>Agent CLI</dt>
            <dd>npx tsx packages/agent/src/cli.ts fetch {payableUrl}</dd>
            <dt>MCP tool</dt>
            <dd>fetch_paid_url</dd>
          </dl>
        </div>
      </section>
    </div>
  );
}