# PayPerPage — MAP (north star)

> **No subscriptions. No ads. Pay cents per article — with your wallet or your agent.**

**Hackathon:** Stellar Hacks: Full Orbit — deadline 2026-12-29 20:00 UTC
**Repo:** `C:\Users\Devine\full-orbit\payperpage` (self-contained; do not touch sibling folders)
**Version:** v1.0 target

---

## 1. North star

PayPerPage is **the Stripe-for-pay-per-page on Stellar**. It is three things in one repo:

1. An **embeddable x402 paywall SDK** (`@payperpage/middleware`) that any Express or Next.js publisher drops in front of an article route.
2. A **reader experience** for both **humans** (click, wallet signs, article unlocks) and **AI agents** (machine-readable 402 → autonomous payment → content), plus an **agent CLI + MCP tool** (`@payperpage/agent`).
3. A **publisher dashboard** with real testnet settlements, human-vs-agent split, tx hashes, and CSV export — backed by a **self-hosted x402 facilitator/verifier**.

The wedge: publishers lose traffic to AI answers and readers hate subscriptions. Stellar's sub-cent fees make per-article micropayments (US$0.01–0.05) economically real for the first time. x402 is the wire protocol; **nobody has shipped the publisher-side SDK + reader UI + agent client + dashboard bundle on Stellar.**

## 2. Users

| User | Job to be done | What they touch |
|---|---|---|
| **Reader (human)** | "I want this one article, not a $12/mo subscription." | Demo blog paywall UI, embedded testnet wallet |
| **AI agent / agent dev** | "My agent needs this source and must pay for it unattended." | 402 wire format, `payperpage fetch`, MCP `fetch_paid_url` |
| **Publisher (indie blog, newsletter, data site)** | "Monetize AI + casual readers without ads or a paywall vendor." | `@payperpage/middleware`, dashboard, payout address |
| **Judge** | "Show me it works, on-chain, in 3 minutes." | `pnpm run judge`, live tx hashes on stellar.expert |

## 3. Problem → solution

- **Problem:** Display ads pay pennies and destroy trust; subscriptions convert <2% and block casual readers; AI crawlers take content for free. There is no drop-in "charge per page" primitive on Stellar.
- **Solution:** A 402-first paywall. The article route answers `402 Payment Required` with a machine-readable price. Any x402 client — browser wallet, script, or LLM agent — pays USDC on Stellar and retries with proof. The publisher sees every settlement in a dashboard.
- **Why Stellar:** Soroban SAC transfers settle in ~5s for fractions of a cent; x402 `exact` scheme + auth-entry signing means the facilitator sponsors fees, so a reader needs **zero XLM** to read.

## 4. Architecture

```
                         ┌──────────────────────────────────────────────┐
   Human browser         │  apps/web  (Next.js App Router, :3000)       │
   ┌────────────┐        │  • /                demo blog index          │
   │ embedded   │  HTTP  │  • /a/[slug]        paywalled article        │
   │ testnet    │───────▶│  • /dashboard       publisher dashboard      │
   │ wallet     │        │  • /api/*           proxy to verifier + demo │
   └────────────┘        └───────────────┬──────────────────────────────┘
                                         │ @payperpage/middleware
                                         │ (paywall() / withPaywall())
   AI agent                              ▼
   ┌────────────┐        ┌──────────────────────────────────────────────┐
   │@payperpage │  HTTP  │  apps/verifier (Express, :4000)              │
   │/agent CLI  │───────▶│  • POST /verify   x402 facilitator verify    │
   │ + MCP tool │        │  • POST /settle   rebuild+sign+submit tx     │
   └────────────┘        │  • GET  /supported                           │
                         │  • GET  /api/stats, /api/receipts            │
                         │  • POST /api/paywall-token                   │
                         └───────────────┬──────────────────────────────┘
                                         │ @stellar/stellar-sdk
                                         ▼
                         ┌──────────────────────────────────────────────┐
                         │  Stellar Testnet                             │
                         │  Soroban RPC  soroban-testnet.stellar.org    │
                         │  Horizon      horizon-testnet.stellar.org    │
                         │  Asset        USDC SAC (see §7)              │
                         └──────────────────────────────────────────────┘
```

### Packages

| Path | Package | Responsibility |
|---|---|---|
| `packages/core` | `@payperpage/core` | 402 types + builders, pricing, paywall-token (JWT), receipt/stat types, Stellar helpers, nonce store, config schema. Zero framework deps. |
| `packages/middleware` | `@payperpage/middleware` | `paywall()` (Express) and `withPaywall()` (Next.js). Emits 402, talks to verifier, issues tokens, idempotency, error codes. |
| `packages/agent` | `@payperpage/agent` | `payperpage fetch <url>` CLI + MCP server (`fetch_paid_url`). Parses 402, pays, retries. |
| `apps/verifier` | `@payperpage/verifier` | x402 facilitator (`/verify`, `/settle`, `/supported`) + receipts/stats API + token minting. Owns the store. |
| `apps/web` | `@payperpage/web` | Demo blog (5 articles), paywall UI, publisher dashboard, demo wallet pool. |
| `scripts/` | — | `setup`, `seed`, `e2e`, `judge`, `reset`. |

## 5. Data model

```ts
// Article — publisher content + price
{ id, slug, title, dek, author, bodyMarkdown, priceMicro: bigint /* 7dp */,
  asset: "USDC", previewChars: number, tags: string[], publishedAt: ISO }

// PaymentRequirement — the x402 `accepts[]` entry
{ scheme: "exact", network: "stellar:testnet", amount: string /* micro-USDC */,
  asset: string /* SAC C... */, payTo: string /* G... */,
  resource: string, description: string, mimeType: string,
  maxTimeoutSeconds: number, extra: { areFeesSponsored: boolean, nonce: string, articleId: string } }

// Receipt — one settled payment (append-only)
{ id, articleId, slug, payer, payTo, amountMicro, asset, network,
  txHash, ledger, settledAt, clientKind: "human" | "agent" | "unknown",
  userAgent, nonce, verifiedBy: "facilitator" | "own-verifier" }

// PaywallToken (JWT HS256) claims
{ iss: "payperpage", sub: articleId, addr: payer, jti: receiptId,
  iat, exp /* now + TTL */, scope: "read" }

// Stat (derived) — { articleId, views, reads, earningsMicro, humanCount, agentCount }
```

## 6. API + 402 protocol

### 402 response (x402 v2 wire-compatible)

`GET /api/content/:slug` without credentials →

```
HTTP/1.1 402 Payment Required
Content-Type: application/json
PAYMENT-REQUIRED: <base64(JSON of PaymentRequired)>

{
  "x402Version": 2,
  "error": "payment_required",
  "resource": { "url": "...", "description": "...", "mimeType": "text/markdown" },
  "accepts": [ { "scheme": "exact", "network": "stellar:testnet",
                 "amount": "20000", "asset": "C...", "payTo": "G...",
                 "maxTimeoutSeconds": 60,
                 "extra": { "areFeesSponsored": true, "nonce": "...", "articleId": "..." } } ]
}
```

### Paid retry

`X-PAYMENT: <base64(JSON PaymentPayload)>` where `payload.transaction` is base64 XDR of a
Soroban tx invoking `transfer(from, payTo, amount)` on the SAC with signed auth entries
(standard x402 `exact` on Stellar, spec: x402-foundation `scheme_exact_stellar`).

Server → `POST {VERIFIER}/verify` → `POST {VERIFIER}/settle` → 200 + content.

### Success response

```
HTTP/1.1 200 OK
X-PAYMENT-RESPONSE: <base64(JSON SettlementResponse)>
X-PAYWALL-TOKEN: <jwt>
Set-Cookie: paywall_<articleId>=<jwt>; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400
{ "article": {...}, "content": "...", "payment": { "txHash", "payer", "amount" } }
```

### Re-read

`X-PAYWALL-TOKEN: <jwt>` or cookie → 200 without payment (until `exp`).

### Error codes (stable, documented)

| Code | HTTP | Meaning |
|---|---|---|
| `payment_required` | 402 | No credentials; `accepts` present |
| `invalid_payment_payload` | 402 | Malformed / undecodable `X-PAYMENT` |
| `payment_verification_failed` | 402 | Verifier rejected (amount/payTo/asset/auth) |
| `payment_settlement_failed` | 402 | Settlement tx failed |
| `payment_already_used` | 409 | Nonce/tx hash replay |
| `paywall_token_expired` | 402 | Token past `exp` |
| `paywall_token_invalid` | 402 | Bad signature/claims |
| `article_not_found` | 404 | Unknown slug |
| `verifier_unavailable` | 503 | Verifier unreachable |

### Verifier API

| Endpoint | Purpose |
|---|---|
| `POST /verify` | x402 facilitator verify `{paymentPayload, paymentRequirements}` → `{isValid, invalidReason?}` |
| `POST /settle` | rebuild with facilitator source, sign, submit → `{success, transaction, network, payer}` |
| `GET /supported` | `{kinds:[{x402Version:2, scheme:"exact", network:"stellar:testnet"}], extensions:[]}` |
| `GET /health` | liveness + RPC reachability |
| `GET /api/stats` | totals + per-article + human/agent split |
| `GET /api/receipts?limit=&cursor=` | recent receipts with explorer links |
| `GET /api/articles` | article catalog with prices + stats |
| `GET /api/export.csv` | CSV of receipts |
| `POST /api/paywall-token` | internal: mint token after settle |
| `GET /api/config` | public: network, asset, payTo, verifier mode |

## 7. Stellar primitives

| Primitive | Use |
|---|---|
| **Soroban SAC `transfer`** | The actual payment. SEP-41 token transfer on a SAC. |
| **Auth-entry signing** | x402 `exact`: client signs auth entries, facilitator sponsors fees. Reader needs 0 XLM. |
| **Soroban RPC** `soroban-testnet.stellar.org` | simulate / sendTransaction / getTransaction / getEvents |
| **Horizon** `horizon-testnet.stellar.org` | account + trustline + classic fallback verification |
| **Friendbot** | fund facilitator + demo wallets with testnet XLM |
| **Network passphrase** | `Test SDF Network ; September 2015` |

### Assets (see `DECISIONS.md` D-003)

| Asset | Code | Issuer | SAC contract |
|---|---|---|---|
| Official testnet USDC | `USDC` | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |

If official testnet USDC cannot be sourced for demo wallets, we deploy our own
clearly-labelled `TUSD` (**Test USDC (TUSD)**) asset + SAC and document the deviation (done — see
`DECISIONS.md` D-009/D-009a). **Never fake a settlement.**

## 8. Demo script (what the judge sees)

1. `pnpm run judge` — boots verifier + web, seeds demo wallets, prints URLs.
2. Open `/` → 5 articles, prices $0.01–$0.05, each with a "🤖 agent-readable" badge.
3. Click article #1 → paywall card shows the **live 402 payload** (JSON, collapsible).
4. Click **Pay $0.03** → demo wallet signs → content reveals → **tx hash link** to stellar.expert.
5. Terminal: `pnpm agent fetch http://localhost:3000/api/content/the-agentic-web-needs-micropayments --json` → agent pays autonomously → prints markdown + tx hash.
6. Open `/dashboard` → total earnings, per-article table, **human vs agent split** now shows 1 human + 1 agent, both tx hashes clickable.
7. `curl http://localhost:3000/api/content/the-agentic-web-needs-micropayments` → see raw `402` JSON. `curl` with `X-PAYWALL-TOKEN` → 200 without paying again.

## 9. Scope lock (v1.0)

**IN:** items 1–8 of the brief (`@payperpage/middleware`, demo blog, `@payperpage/agent` CLI, publisher dashboard, verifier service, real testnet settlement, ship quality, demo video script).
**OUT (→ `BACKLOG.md`):** DRM/anti-piracy, fiat payouts, WordPress plugin, mainnet, production facilitator hardening, pay-what-you-want, per-paragraph pricing, payout sweep.

Scope is **frozen after P0**. New ideas go to `BACKLOG.md` only.

## 10. Risks + fallbacks

| Risk | Likelihood | Fallback (pre-approved) |
|---|---|---|
| Public x402 facilitator unavailable / needs API key | High | **We ship our own facilitator** in `apps/verifier` (the plan of record). Document as deliberate. |
| `@x402/stellar` facilitator helpers incomplete | Medium | Implement `/settle` manually with `@stellar/stellar-sdk`: parse XDR, rebuild with our source, sign, `sendTransaction`. |
| Official testnet USDC unobtainable | Medium | Issue `TUSD` + deploy SAC; label everywhere "Test USDC (TUSD)". |
| Browser wallet extensions absent in judge env | High | Pre-funded embedded testnet keypair pool (server-seeded, client-side signing) behind a `WalletAdapter` interface. |
| Testnet reset wipes accounts | Medium | `npm run fund` re-funds from `.env` keys without regenerating. |
| No hosting credentials | Medium | `pnpm run judge` local one-command + documented live-link follow-up in `SUBMISSION.md`. |
| Windows path/script quirks | Medium | All scripts Node-based (`tsx`), no bash-only tooling. |

## 11. Definition of Done (v1.0)

- [ ] `npm install && npm run setup && npm run dev` works from a clean clone on Windows.
- [ ] All unit + integration tests green (`npm test`), CI workflow green.
- [ ] Real testnet settlement: ≥1 human payment + ≥1 agent payment, tx hashes in `SUBMISSION.md`.
- [ ] 402 wire format matches x402 v2 `exact`/`stellar:testnet`; verified by a spec-conformance test.
- [ ] Middleware works in **both** Express and Next.js (integration test for each).
- [ ] Agent CLI pays end-to-end against the running demo.
- [ ] Dashboard shows real receipts, human/agent split, CSV export.
- [ ] README: architecture diagram, 5-minute judge walkthrough, limitations/roadmap.
- [ ] `SUBMISSION.md`: contract/asset IDs, tx hashes, demo video script, run instructions.
- [ ] No secrets committed; `.env.example` complete; testnet only.
