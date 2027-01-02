# PayPerPage — Feature Guide

**Stellar Hacks: Full Orbit** · v1.0 · verified on Stellar testnet, 2027-01-01.

PayPerPage is an x402 v2 pay-per-page publishing toolkit: a drop-in paywall SDK, a reader UI for
humans, an autonomous agent CLI + MCP tool, a self-hosted facilitator/dashboard backend, and an
optional Soroban receipt-registry contract.

> **Run it:** `pnpm install` → `pnpm run setup` → `pnpm run judge` → open <http://localhost:3000>.
> **Guided tour:** open [`docs/tour/onboarding.html`](./tour/onboarding.html) by double-clicking it
> (self-contained, no network requests, no side effects).

---

## 1. Reader web app (`apps/web`)

### Landing page — `/`
Browse the demo publication and jump into the reader or publisher flow.

- **Brand/header navigation** — `Articles` goes to `/`; `Dashboard` goes to `/dashboard`;
  `/api/config` shows public network/asset config; the `Stellar Testnet` pill is status-only.
  Click any header link to navigate.
- **Hero CTAs** — `Read a paywalled article` scrolls to the article grid; `Publisher dashboard`
  opens `/dashboard`.
- **How it works cards** — static explanation of the 4-step flow: Request → Sign → Settle → Unlock.
- **Latest articles grid** — five seeded articles (prices $0.01–$0.05 in Test USDC (TUSD)), each
  card shows title, dek, author, read time, date, price pill and `agent-readable` badge. Click a
  card to open `/article/<slug>`.
- **Agent callout** — copyable code block with an autonomous agent fetch example and the MCP server
  command. On the hosted Render demo the displayed base URL comes from `WEB_URL`.

### Article page — `/article/<slug>`
Read a preview, see the live x402 price, and unlock the full article.

- **Back link** — `← All articles` returns home.
- **Preview** — first part of the article body is visible before payment.
- **Price pill + agent badge** — show the per-read price and that the page exposes an x402-paid
  resource. Informational only.
- **Interactive paywall card** — loads `/api/content/<slug>`; on `402` shows the live challenge.
  - **Challenge chips** — `scheme exact`, `network stellar:testnet`, `fees sponsored`.
  - **Raw 402 JSON pane** — scrollable live `PaymentRequired` object (`x402Version: 2`, `resource`,
    `accepts[]`, nonce, asset SAC, `payTo`, price).
  - **Price + atomic units** — e.g. `$0.05` / `500000 atomic units` (7 decimals).
  - **`Pay $X & unlock` button** — calls `POST /api/pay/<slug>` using the embedded testnet demo
    wallet, then reveals the article. While paying it reads `Paying on testnet…` and is disabled.
  - **Error banner** — shows payment/verifier errors without losing the challenge.
  - **Demo note** — states the embedded wallet is testnet-only and the asset is Test USDC (TUSD),
    not official USDC.
- **Unlocked state** — shows `Unlocked · payment settled` (or `paywall token active — no new
  payment` on a cookie/token re-read), a banner with the settlement tx hash link to stellar.expert,
  payer address, client kind (`human`/`agent`) and the full article body.
- **Cookie re-read** — after a successful pay a `paywall_<slug>` HttpOnly cookie is set; reloading
  the article returns the content without a new payment. Default token TTL is **86400 s**.
- **Agent metadata card** — protocol, payable URL, price, asset, pay-to address, agent CLI command,
  and MCP tool name (`fetch_paid_url`).
- **Limits** — the browser pays with the first configured demo wallet only (`DEMO_WALLET_SECRETS[0]`);
  a real wallet adapter is a documented production follow-up. Replaying the same payment payload
  returns `409`.

### Publisher dashboard — `/dashboard`
Live earnings and receipts from the verifier.

- **Export CSV** — button in the top-right downloads `/api/dashboard/export.csv` as
  `payperpage-receipts.csv` (columns: receipt fields including tx hash, payer, amount, client kind).
- **Summary cards** — Total earnings (TUSD), Payments (human/agent split), Views (human/agent
  split), Unique payers.
- **Human vs agent split bar** — segmented bar + legend with exact counts; attribution is
  best-effort from `X-CLIENT-KIND` and user agent.
- **Per article table** — article title (links to article), price, views, payments, human/agent
  split, earnings.
- **Recent receipts table** — newest first (10 most recent in the dashboard payload), with settled
  time, article, client badge, truncated payer, amount and tx hash link to stellar.expert.
- **Payout & asset panel** — publisher payout address, asset code/name (explicitly `demo, not
  official USDC`), asset SAC, network, facilitator address.
- **Verifier-unreachable notice** — shown if the dashboard cannot load stats; start the stack with
  `pnpm run judge` or `pnpm run dev`.

---

## 2. Publisher SDK and HTTP API

### `@payperpage/middleware`
Drop-in x402 v2 paywall for Express and Next.js.

- **Express `paywall(options)`** — mount as route middleware; reads `getPaywall(res)` in the handler
  to get the paid resource/receipt or token claims. Demo: `GET /express/content/:slug` on the
  verifier (`http://127.0.0.1:4000/express/content/the-economics-of-pay-per-page`).
- **Next.js `withPaywall(options, handler)`** — wraps an App Router `GET` handler. Returns the
  `x402Version: 2` 402 challenge with `accepts[]`, or calls the handler with
  `{ resource, receipt, settlement, claims }`.
- **Required options** — `verifierUrl`, `payTo`, `asset`, `tokenSecret`, `resolve(req)`.
  Optional: `assetCode`, `network`, `tokenTtlSeconds` (default 86400), `maxTimeoutSeconds`,
  `resourceUrl(req)`, `onSettled`, `fetchImpl`, `now`, `nonceFactory`, `verifierTimeoutMs`,
  `cookiePrefix`.
- **Headers** — sends `PAYMENT-REQUIRED` / `PAYMENT-SIGNATURE` / `PAYMENT-RESPONSE` and
  `X-PAYWALL-TOKEN` (also accepts a paywall cookie). Clients can send `X-CLIENT-KIND: human|agent`.
- **Status codes** — `402` payment required (with x402 body), `200` paid or valid token, `404`
  unknown article, `409` replayed payment, `503` verifier unavailable, `502` upstream error.
- **Paywall token** — HS256 JWT bound to the article key and payer; re-reads with a valid token skip
  payment. Default TTL 86400 s; override with `PAYWALL_TOKEN_TTL_SECONDS` in `.env`.
- **Replay guard** — middleware keeps a short-lived in-process replay cache; the verifier's
  persistent `usedPaymentKeys` store is the durable backstop. Run one middleware instance per route
  or rely on the verifier backstop.
- **Public URL helper** — `apps/web/lib/public-url.ts` derives the 402 `resource.url` origin from
  `X-Forwarded-Host`/`Host` (and proto), falling back to `WEB_URL`; loopback requests keep a
  configured public URL. Verified by 6 tests in `apps/web/test/public-url.test.ts`.

### Reader content API (`apps/web/app/api/content/[slug]`)
- `GET /api/content/<slug>` — public article endpoint protected by `withPaywall`.
  - No payment → `402` JSON challenge; `resource.url` is the public `/api/content/<slug>` URL.
  - Valid `PAYMENT-SIGNATURE` → settles, returns `200` JSON with article body + payment receipt,
    sets paywall token header/cookie.
  - Valid `X-PAYWALL-TOKEN` or cookie → `200` with article body, no new charge.
  - Replay → `409`; unknown slug → `404`.

### Demo-wallet pay route (`apps/web/app/api/pay/[slug]`)
- `GET /api/pay/<slug>` — proxies to the local content route (402 or 200 with existing token).
- `POST /api/pay/<slug>` — runs the full agent/paid flow with the embedded demo wallet, sets the
  HttpOnly paywall cookie, and returns `{ ok, access, article, content, payment, settlement }`.
  Errors return `{ ok:false, errorCode, error, status, challenge }` with `402`/`409`/`502`/`500`.
- **Missing demo wallet** — returns `500 demo_wallet_missing` until `pnpm run setup` creates keys.

### Dashboard CSV proxy (`apps/web/app/api/dashboard/export.csv`)
- `GET /api/dashboard/export.csv` — proxies the verifier's `/api/export.csv` with
  `content-disposition: attachment; filename="payperpage-receipts.csv"`; returns `503` if verifier
  is unavailable.

### Self-hosted verifier / x402 facilitator (`apps/verifier`, default :4000)
- `GET /` — service info and endpoint list.
- `GET /health` — liveness + RPC reachability + asset info.
- `GET /supported` — x402 v2 supported kinds (`exact`, `stellar:testnet`, fees sponsored).
- `POST /verify` — validates payment payload shape/asset/network/payee and simulates the transfer;
  returns `{ isValid, invalidReason? }`.
- `POST /settle` — rebuilds/sponsors/signs/submits the Soroban transfer, records the receipt,
  returns `{ success, transaction, network, payer }`; replays return `409`.
- `GET /api/config` — public config: network, asset, payTo, facilitator, x402 routes (`nextjs` and
  `express` content paths), web URL, verifier URL.
- `GET /api/articles` / `GET /api/articles/<slug>` — catalog + agent metadata; `404` if unknown.
- `GET /api/stats` — totals, per-article stats, latest receipts, payout/asset/network/explorer
  info.
- `GET /api/receipts?limit=&kind=` — newest-first receipts; `limit` clamped 1–200 (default 50);
  `kind=human|agent` filters.
- `POST /api/views` — `{ slug, kind? }` records a view (`400` invalid slug).
- `GET /api/export.csv` — full receipts CSV.
- `GET /express/content/:slug` — live Express middleware demo, same 402/paid/token semantics.

---

## 3. Agent CLI and MCP tool (`@payperpage/agent`)

### `payperpage fetch <url>`
Autonomous x402 client: GET → parse `402` → sign TUSD transfer auth entry → retry → settle → print
content + settlement tx.

```bash
pnpm agent fetch http://localhost:3000/api/content/the-agentic-web-needs-micropayments --json
pnpm agent fetch <url> --max-price 0.05 --kind agent
```

- **Flags** — `--json` (full result JSON), `--max-price <usd>` (spend cap; default 0.25 or
  `PAYPERPAGE_MAX_PRICE_USD`), `--secret <S...>` (payer key; default `AGENT_SECRET`),
  `--kind <agent|human>` (default `agent`), `--user-agent <ua>`, `--quiet`, `-h/--help`,
  `-v/--version`.
- **Spend guard** — refuses to pay if the 402 price exceeds the cap (`price ... exceeds max spend`).
- **Error path** — non-402 HTTP errors pass through; missing secret fails with a clear error.
- **Env** — `AGENT_SECRET`, `PAYPERPAGE_MAX_PRICE_USD`; loads `.env` unless `loadEnvFile:false`.

### MCP server — `pnpm run mcp`
- Exposes one stdio tool, **`fetch_paid_url`**, with `url` (required) and `max_price_usd`
  (optional; default configured cap 0.25). Returns unlocked content plus structured
  `{ ok, url, title, slug, payment }`; errors return `isError: true` with a JSON error.
- **Client config** — `{ "mcpServers": { "payperpage": { "command": "pnpm", "args": ["run", "mcp"] } } }`.
- **Limit** — reads the agent wallet from `AGENT_SECRET` (testnet only).

---

## 4. Scripts and operations

| Command | What it does / how to use |
|---|---|
| `pnpm run setup` | Generates testnet keys into `.env` if missing, Friendbot-funds accounts, deploys/reuses TUSD SAC, opens trustlines, mints 10 TUSD when balance < 5, seeds 5 articles. Add `--skip-fund` to skip Friendbot. |
| `pnpm run fund` | Re-funds accounts from existing `.env` keys after a testnet reset. |
| `pnpm run seed` / `pnpm run reset` | Re-seed article catalog / clear local store. |
| `pnpm run dev` | Boots verifier + web with prefixed logs. |
| `pnpm run judge` | Preflights `.env`/store, boots stack, runs quick root check, prints walkthrough and stays up until Ctrl+C. |
| `pnpm run e2e` | Boots an in-process verifier on port `E2E_PORT` (default 4310), pays once as human (demo wallet) and once as agent, asserts Horizon confirmation, replay `409`, token re-read `200`; writes `evidence/e2e-evidence.json`. |
| `pnpm run verify-evidence` | Collects hashes from `data/store.json`, current/historical `evidence/e2e-evidence.json`, and `evidence/contracts.json`; verifies each on Horizon; writes `evidence/tx-hashes.json`. Fails if any candidate is missing/unsuccessful or the contract WASM hash mismatches. |
| `pnpm test` | 62 tests across 5 files (core 19, middleware 15, verifier 14, agent 8, web 6); no network required. |
| `pnpm run typecheck` / `pnpm run build` | Type-check all packages / build packages + Next.js app. |
| `pnpm agent fetch ...` / `pnpm run mcp` | Agent CLI / MCP stdio server (see §3). |

### Configuration (`.env`, gitignored)
- **Network** — defaults to Stellar testnet passphrase, Soroban RPC, Horizon, Friendbot, and
  stellar.expert testnet explorer. Never mainnet in this project.
- **Asset** — `ASSET_MODE=demo` (default) uses self-issued **Test USDC (TUSD)**; `ASSET_MODE=official`
  points at official testnet USDC SAC but you must fund wallets yourself.
- **Roles** — facilitator, publisher, agent, issuer, demo wallet secrets (generated by setup).
- **Paywall tokens** — `PAYWALL_JWT_SECRET`, `PAYWALL_TOKEN_TTL_SECONDS` (default 86400).
- **Services** — `VERIFIER_PORT=4000`, `WEB_PORT=3000`, `VERIFIER_URL`, `WEB_URL`, `STORE_FILE`.
- **Facilitator** — optional `PAYPERPAGE_FACILITATOR_URL` (third-party x402 facilitator) and
  `PAYPERPAGE_MAX_FEE_STROOPS` (default 500000 = 0.05 XLM).
- **Agent spend guard** — `PAYPERPAGE_MAX_PRICE_USD` (default 0.25).
- **Secrets** — `.env` and `data/` are gitignored; never commit real keys.

---

## 5. On-chain contracts and evidence

### Test USDC (TUSD) Stellar Asset Contract
- **What** — self-issued demo asset wrapped as a Soroban SAC; label always **Test USDC (TUSD)**,
  not official Circle USDC.
- **Where** — SAC `CAOHCSKRIGRAM4QEQ3HPBJMU2YAZ3DTGVEAAHS24HMKQPLTZG6WDF6HU`, deploy tx
  `1b070c7a…8285`.
- **How to use** — `pnpm run setup` deploys/reuses it and prints its ID; `ASSET_MODE=official`
  switches to official testnet USDC if you fund accounts yourself.

### PayPerPageRegistry Soroban contract (`contracts/registry`)
Optional on-chain audit log for settled receipts; source `contracts/registry/src/lib.rs`.

- **`record(payer, pay_to, amount, slug, tx_hash)`** — payer authorizes; increments count, stores a
  receipt (`payer`, `pay_to`, `amount`, `slug`, `tx_hash`, `ledger`), returns the 1-based id.
- **`count()`** — read-only number of stored receipts.
- **`get(id)`** — read-only receipt by 1-based id (`null`/none if absent).
- **Deployed testnet contract** — `CCNMTUOWOOA2IF6CNRD3EQNOLLTDL75VCAXABWWF7NKNSS35GO2PTHJL`,
  WASM hash `bcb26c0c…4deb`. Real upload/deploy/record txs are listed in
  [`evidence/contracts.json`](./evidence/contracts.json) and verified in
  [`evidence/tx-hashes.json`](./evidence/tx-hashes.json).
- **Build/deploy/invoke** (requires `stellar` CLI v30+ and wasm32 target):
  `stellar contract build --manifest-path contracts/registry/Cargo.toml --out-dir contracts/registry/out`,
  then `stellar contract deploy --network testnet --source-account <funded-secret> --wasm contracts/registry/out/payperpage_registry.wasm`.
  Read with `stellar contract invoke --id <id> --source-account <public-key> --network testnet -- count`.
- **Current limit** — deployed and exercised manually with a real `record()`; the v1.0 facilitator
  does not call it automatically after settlement yet.

### Evidence files and commands
- `evidence/e2e-evidence.json` — latest real e2e run (human + agent hashes, ledgers, checks).
- `evidence/tx-hashes.json` — **23/23 unique transactions confirmed successful on Horizon**
  (19 settlements, 1 TUSD SAC deploy, 3 registry txs); each row has ledger, close time, fee,
  explorer URL and source references. Regenerate with `pnpm run verify-evidence`.
- `evidence/contracts.json` — registry contract ID, WASM hash/size, deploy/record txs, verified
  `count()`/`get(1)` read-back.
- `docs/submission/dorahacks-submission.json` — DoraHacks BUIDL #57816 proof (owner listing,
  hackathon application 63576 status 4 track 4848, BUIDL detail, updated description/links).
- `docs/submission/dorahacks-buidl.png` — signed-in screenshot of the published BUIDL page.
- `docs/screenshots/` — app screenshots used by the guided tour.

---

## 6. Verification status and known limits

Verified on 2027-01-01:

- **62 tests pass** across 5 test files; typecheck clean; `next build` green.
- **Fresh real-testnet e2e PASS** — human tx `f4b8b042…811d`, agent tx `ef90cd70…0442`
  (2027-01-01); earlier verified run archived in `evidence/e2e-history.json`.
- **23/23 referenced transactions confirmed on Horizon**.
- **Registry contract** deployed and `record()`/`count()`/`get(1)` verified on testnet.
- **Live Render demo** <https://payperpage-stellar-demo.onrender.com> (verified 2027-01-02) serves
  `/`, `/article/the-agentic-web-needs-micropayments` and `/dashboard` (200), unpaid
  `/api/content/…` (402 with Render-origin `resource.url`), live `POST /api/pay/…` settlement on
  testnet (tx `7347383a24c3c18e756b94a79b052dfd307b69c7793640525f7d1ddda2c7b3a6`, Horizon
  `successful: true`), and `/api/dashboard/export.csv` (200 with receipt). The earlier 2027-01-01
  tunnel URL is retired.
- **DoraHacks BUIDL #57816** live, application status 4, track 4848, description/demo URL/links
  updated; proof JSON + screenshot saved.

Known limits / not implemented (not hidden UI controls):

- Testnet only; demo asset **Test USDC (TUSD)** is not official USDC.
- Live demo runs on Render Free (ephemeral disk, 15-minute idle spin-down, GitHub Actions keepalive loops pinging every ~4 minutes in chained 5h45m runs); no paid always-on SLA or custom domain. The local path remains `pnpm run judge` / `scripts/render-start.sh`.
- Browser payment uses an embedded testnet-only demo wallet, not Freighter/Stellar Wallets Kit.
- Receipt registry is not yet called automatically by the facilitator.
- Attribution human vs agent is best-effort via header/user-agent.
- JSON-file store, single-instance in-process middleware replay cache (verifier persistent store is
  the durable backstop).
- No mainnet, fiat payouts, subscriptions, WordPress plugin, or production analytics.
