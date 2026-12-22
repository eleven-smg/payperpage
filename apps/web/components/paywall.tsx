'use client';

import { useCallback, useEffect, useState } from 'react';

interface PaymentInfo {
  txHash: string;
  explorerUrl?: string;
  amountUsd?: string;
  amountMicro?: string;
  payer?: string;
  payTo?: string;
  network?: string;
  clientKind?: string;
}

interface UnlockedState {
  content: string;
  payment?: PaymentInfo;
  viaToken?: boolean;
}

type Phase = 'loading' | 'locked' | 'paying' | 'unlocked' | 'error';

/**
 * Client paywall card. Fetches the paywalled resource: a `402` shows the live
 * x402 challenge + a one-click demo-wallet pay button; a paid retry (or an
 * existing paywall token) reveals the content and the settlement transaction.
 */
export function Paywall({ slug, priceMicro, priceUsd }: { slug: string; priceMicro: string; priceUsd: string }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [challenge, setChallenge] = useState<unknown>(null);
  const [unlocked, setUnlocked] = useState<UnlockedState | null>(null);
  const [error, setError] = useState<string>('');

  const load = useCallback(async () => {
    setPhase('loading');
    try {
      const res = await fetch(`/api/content/${encodeURIComponent(slug)}`, { cache: 'no-store' });
      if (res.status === 402) {
        setChallenge(await res.json());
        setPhase('locked');
        return;
      }
      if (res.ok) {
        const body = (await res.json()) as {
          article?: { bodyMarkdown?: string };
          payment?: PaymentInfo | null;
        };
        setUnlocked({
          content: body.article?.bodyMarkdown ?? '',
          payment: body.payment ?? undefined,
          viaToken: true,
        });
        setPhase('unlocked');
        return;
      }
      setError(`Unexpected response (${res.status})`);
      setPhase('error');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('error');
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const pay = useCallback(async () => {
    setPhase('paying');
    setError('');
    try {
      const res = await fetch(`/api/pay/${encodeURIComponent(slug)}`, { method: 'POST', cache: 'no-store' });
      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
        errorCode?: string;
        content?: string;
        article?: { bodyMarkdown?: string };
        payment?: PaymentInfo;
      };
      if (!res.ok || !body.ok) {
        setError(body.error || body.errorCode || `Payment failed (${res.status})`);
        setPhase('locked');
        return;
      }
      setUnlocked({
        content: body.content ?? body.article?.bodyMarkdown ?? '',
        payment: body.payment,
      });
      setPhase('unlocked');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('locked');
    }
  }, [slug]);

  if (phase === 'loading') {
    return (
      <div className="paywall">
        <div className="paywall-col" style={{ gridColumn: '1 / -1' }}>
          <span className="muted">Loading paywall…</span>
        </div>
      </div>
    );
  }

  if (phase === 'unlocked' && unlocked) {
    return (
      <div className="paywall">
        <div className="paywall-head">
          <span>
            <b style={{ color: 'var(--accent)' }}>Unlocked</b>
            {unlocked.viaToken ? ' · paywall token active — no new payment' : ' · payment settled'}
          </span>
          <span className="mono">{priceUsd}</span>
        </div>
        <div className="paywall-col" style={{ gridColumn: '1 / -1' }}>
          {unlocked.payment?.txHash && (
            <div className="banner banner-ok">
              Paid {unlocked.payment.amountUsd ?? ''} — transaction confirmed on Stellar testnet.
              <div className="tx-box">
                <div className="tx-row">
                  <span className="k">tx</span>
                  <a
                    className="v link-accent"
                    href={unlocked.payment.explorerUrl || '#'}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {unlocked.payment.txHash}
                  </a>
                </div>
                {unlocked.payment.payer && (
                  <div className="tx-row">
                    <span className="k">payer</span>
                    <span className="v">{unlocked.payment.payer}</span>
                  </div>
                )}
                {unlocked.payment.clientKind && (
                  <div className="tx-row">
                    <span className="k">client</span>
                    <span className="v">{unlocked.payment.clientKind}</span>
                  </div>
                )}
              </div>
            </div>
          )}
          <div className="article-body">{renderMarkdown(unlocked.content)}</div>
        </div>
      </div>
    );
  }

  // locked | paying | error → show the challenge + pay button
  return (
    <div className="paywall">
      <div className="paywall-head">
        <span>🔒 Pay per read · x402 exact · stellar:testnet</span>
        <span className="mono">402 Payment Required</span>
      </div>
      <div className="paywall-grid">
        <div className="paywall-col">
          <h3>The live 402 challenge</h3>
          <div className="chips">
            <span className="chip">
              scheme <b>exact</b>
            </span>
            <span className="chip">
              network <b>stellar:testnet</b>
            </span>
            <span className="chip">
              fees <b>sponsored</b>
            </span>
          </div>
          <pre className="challenge-pre">{JSON.stringify(challenge, null, 2)}</pre>
        </div>
        <div className="paywall-col">
          <div>
            <div className="price-big">
              {priceUsd}
              <small>per read</small>
            </div>
            <div className="muted mono" style={{ fontSize: '0.78rem', marginTop: 4 }}>
              {priceMicro} atomic units
            </div>
          </div>
          <ol className="pay-steps">
            <li>Demo wallet signs a TUSD transfer authorization entry.</li>
            <li>The facilitator verifies &amp; settles it on Stellar testnet.</li>
            <li>The article unlocks and a re-read token is issued.</li>
          </ol>
          {error && <div className="banner banner-error">{error}</div>}
          <button className="btn btn-primary" onClick={pay} disabled={phase === 'paying'} style={{ width: '100%' }}>
            {phase === 'paying' ? (
              <>
                <span className="spinner" /> Paying on testnet…
              </>
            ) : (
              <>Pay {priceUsd} &amp; unlock</>
            )}
          </button>
          <p className="demo-note">
            Demo wallet = an embedded testnet-only key (see DECISIONS.md D-004). A production deployment swaps this for
            a browser wallet (Freighter / Stellar Wallets Kit). Asset is <b>Test USDC (TUSD)</b>, not official USDC.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Minimal markdown-ish renderer (paragraphs + headings) — no external dep. */
function renderMarkdown(md: string): React.ReactNode {
  return md.split(/\n{2,}/).map((block, i) => {
    const trimmed = block.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('### ')) return <h4 key={i}>{trimmed.slice(4)}</h4>;
    if (trimmed.startsWith('## ')) return <h3 key={i}>{trimmed.slice(3)}</h3>;
    if (trimmed.startsWith('# ')) return <h2 key={i}>{trimmed.slice(2)}</h2>;
    return <p key={i}>{trimmed}</p>;
  });
}