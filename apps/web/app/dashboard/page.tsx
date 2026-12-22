import { microToDecimal } from '@payperpage/core';
import { verifierJson, type StatsResponse } from '@/lib/verifier';
import { serverConfig } from '@/lib/config';

export const dynamic = 'force-dynamic';

const EMPTY_STATS: StatsResponse = {
  totals: {
    earningsMicro: '0',
    payments: 0,
    humanPayments: 0,
    agentPayments: 0,
    views: 0,
    humanViews: 0,
    agentViews: 0,
    uniquePayers: 0,
  },
  articles: [],
  recent: [],
  generatedAt: '',
  payout: { address: '', assetCode: '', assetContractId: '', assetMode: '', assetName: '', network: '' },
  explorerBaseUrl: 'https://stellar.expert/explorer/testnet',
  webUrl: '',
  verifierUrl: '',
};

function tusd(micro: string): string {
  return `${microToDecimal(micro)} TUSD`;
}

export default async function DashboardPage() {
  const cfg = serverConfig();
  const stats = await verifierJson<StatsResponse>('/api/stats', EMPTY_STATS);
  const reachable = stats.payout.address !== '' || stats.totals.payments > 0 || stats.articles.length > 0;
  const totalPayments = Math.max(1, stats.totals.humanPayments + stats.totals.agentPayments);
  const humanPct = (stats.totals.humanPayments / totalPayments) * 100;
  const agentPct = (stats.totals.agentPayments / totalPayments) * 100;

  return (
    <div className="wrap">
      <div className="dashboard-head">
        <div>
          <span className="eyebrow">Publisher dashboard</span>
          <h1>Earnings &amp; receipts</h1>
          <p className="muted" style={{ margin: 0 }}>
            Live from the PayPerPage facilitator · {stats.payout.network || cfg.network} · payouts to{' '}
            <span className="mono">{stats.payout.address || cfg.publisherAddress}</span>
          </p>
        </div>
        <a className="btn btn-ghost" href="/api/dashboard/export.csv">
          ⬇ Export CSV
        </a>
      </div>

      {!reachable && (
        <div className="notice" style={{ marginTop: 24 }}>
          Verifier unreachable at <span className="mono">{cfg.verifierUrl}</span>. Start the stack with{' '}
          <span className="mono">pnpm run dev</span> (or <span className="mono">pnpm run judge</span>) to see live
          earnings and receipts.
        </div>
      )}

      <section className="section">
        <div className="grid-4">
          <div className="card stat-card">
            <div className="label">Total earnings</div>
            <div className="value">{tusd(stats.totals.earningsMicro)}</div>
            <div className="sub">
              {stats.payout.assetName || 'Test USDC (TUSD)'} · demo asset
            </div>
          </div>
          <div className="card stat-card">
            <div className="label">Payments</div>
            <div className="value">{stats.totals.payments}</div>
            <div className="sub">
              {stats.totals.humanPayments} human · {stats.totals.agentPayments} agent
            </div>
          </div>
          <div className="card stat-card">
            <div className="label">Views</div>
            <div className="value">{stats.totals.views}</div>
            <div className="sub">
              {stats.totals.humanViews} human · {stats.totals.agentViews} agent
            </div>
          </div>
          <div className="card stat-card">
            <div className="label">Unique payers</div>
            <div className="value">{stats.totals.uniquePayers}</div>
            <div className="sub">distinct Stellar accounts</div>
          </div>
        </div>
      </section>

      {reachable && (
        <section className="section">
          <div className="card">
            <h3 style={{ margin: '0 0 4px' }}>Human vs agent</h3>
            <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
              Attribution is best-effort via the <span className="mono">X-CLIENT-KIND</span> header and user agent.
            </p>
            <div className="split-bar">
              <div className="seg-human" style={{ width: `${humanPct}%` }} />
              <div className="seg-agent" style={{ width: `${agentPct}%` }} />
            </div>
            <div className="legend">
              <span>
                <i style={{ background: 'linear-gradient(90deg,#5eead4,#7dd3fc)' }} />
                Human · {stats.totals.humanPayments}
              </span>
              <span>
                <i style={{ background: 'linear-gradient(90deg,#a78bfa,#c084fc)' }} />
                Agent · {stats.totals.agentPayments}
              </span>
            </div>
          </div>
        </section>
      )}

      {reachable && stats.articles.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Per article</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Article</th>
                  <th className="num">Price</th>
                  <th className="num">Views</th>
                  <th className="num">Payments</th>
                  <th className="num">Human / Agent</th>
                  <th className="num">Earnings</th>
                </tr>
              </thead>
              <tbody>
                {stats.articles.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <a href={`/article/${a.slug}`}>{a.title}</a>
                    </td>
                    <td className="num mono">{tusd(a.priceMicro)}</td>
                    <td className="num">{a.views}</td>
                    <td className="num">{a.payments}</td>
                    <td className="num">
                      {a.humanPayments} / {a.agentPayments}
                    </td>
                    <td className="num">{tusd(a.earningsMicro)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {reachable && stats.recent.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Recent receipts</h2>
            <span className="muted">newest first · tx hashes link to the testnet explorer</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Settled</th>
                  <th>Article</th>
                  <th>Client</th>
                  <th>Payer</th>
                  <th className="num">Amount</th>
                  <th>Tx</th>
                </tr>
              </thead>
              <tbody>
                {stats.recent.map((r) => (
                  <tr key={`${r.txHash}-${r.settledAt}`}>
                    <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                      {new Date(r.settledAt).toISOString().replace('T', ' ').slice(0, 19)}
                    </td>
                    <td>{r.title || r.slug}</td>
                    <td>
                      <span
                        className={
                          r.clientKind === 'agent'
                            ? 'pill pill-agent'
                            : r.clientKind === 'human'
                              ? 'pill pill-human'
                              : 'pill'
                        }
                      >
                        {r.clientKind}
                      </span>
                    </td>
                    <td className="mono" style={{ fontSize: '0.76rem' }}>
                      {r.payer.slice(0, 6)}…{r.payer.slice(-4)}
                    </td>
                    <td className="num">{tusd(r.amountMicro)}</td>
                    <td>
                      <a
                        className="link-accent mono"
                        href={`${stats.explorerBaseUrl}/tx/${r.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ fontSize: '0.76rem' }}
                      >
                        {r.txHash.slice(0, 10)}…
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {reachable && (
        <section className="section">
          <div className="card">
            <h3 style={{ margin: '0 0 14px' }}>Payout &amp; asset</h3>
            <dl className="kv">
              <dt>Payout address</dt>
              <dd>{stats.payout.address}</dd>
              <dt>Asset</dt>
              <dd>
                {stats.payout.assetCode} — {stats.payout.assetName || 'Test USDC (TUSD)'} (demo, not official USDC)
              </dd>
              <dt>Asset SAC</dt>
              <dd>{stats.payout.assetContractId}</dd>
              <dt>Network</dt>
              <dd>{stats.payout.network}</dd>
              <dt>Facilitator</dt>
              <dd>{cfg.facilitatorAddress}</dd>
            </dl>
          </div>
        </section>
      )}
    </div>
  );
}