# PayPerPage

> **No subscriptions. No ads. Pay cents per article — with your wallet or your agent.**

PayPerPage is an **x402 pay-per-page toolkit for publishers on Stellar**. Drop a paywall in
front of any Express or Next.js route, get paid per read in **Test USDC (TUSD)** on Stellar
testnet through a self-hosted x402 facilitator, while human readers pay with one click and AI
agents pay **autonomously** over a machine-readable `402 Payment Required`.

Built for **Stellar Hacks: Full Orbit**. Testnet only — never real funds.

---

## Why

- **Publishers** are squeezed between display ads (low trust, low revenue) and all-or-nothing
  subscriptions (<2% convert). Neither works for a casual one-article reader.
- **Readers and AI agents** have no way to pay a few cents for a single page. x402 makes a
  `402 Payment Required` a first-class, machine-readable purchase signal.
- **Stellar** settles Soroban token transfers in ~5s for fractions of a cent, and with fee
  sponsorship a reader needs **zero XLM** to buy an article.

PayPerPage is the missing **publisher SDK + reader UI + agent client + dashboard** bundle on
Stellar. The wire protocol is standard **x402 v2 / `exact` / `stellar:testnet`**, so any
spec-compliant x402 client can pay a PayPerPage wall.

## How it works

```
   Human browser                      AI agent (@payperpage/agent, MCP)
        │  GET /api/content/:slug              │  GET /api/content/:slug
        ▼                                      ▼
┌───────────────────────────────────────────────────────────────┐
│  Publisher route protected by @payperpage/middleware           │
│  Express paywall()  ·  Next.js withPaywall()                   │
│    → 402 Payment Required  { x402Version:2, accepts:[ … ] }    │
└───────────────┬───────────────────────────────┬───────────────┘
                │ signed X-PAYMENT payload       │
                ▼                               ▼
┌───────────────────────────────────────────────────────────────┐
│  apps/verifier — self-hosted x402 facilitator                  │
│  POST /verify · POST /settle · GET /supported                  │
│  rebuilds + sponsors the Soroban transfer, submits to testnet  │
│  records receipts · serves /api/stats, /api/receipts, CSV      │
└───────────────┬───────────────────────────────────────────────┘
                ▼
        Stellar testnet  (SAC transfer of Test USDC (TUSD))
                │
                ▼
   200 + content + paywall token + settlement tx hash
```

1. **Request** — a reader/agent GETs a protected route. The middleware answers `402` with an
   `accepts[]` entry (scheme `exact`, network `stellar:testnet`, price, asset SAC, `payTo`,
   fee-sponsorship flag, nonce).
2. **Sign** — the client builds a Soroban `transfer(from, to, amount)` call, simulates it, and
   signs the **authorization entries** only (no outer-transaction fee — the facilitator sponsors it).
3. **Settle** — the middleware forwards the payload to the facilitator (`/verify` then `/settle`),
   which re-simulates, rebuilds the tx with its own source account, signs, and submits to testnet.
4. **Unlock** — content is released, a short-lived **paywall token** (HS256 JWT + cookie) allows
   free re-reads, and the receipt (tx hash, payer, human/agent) lands in the publisher dashboard.
   Replayed payloads are rejected with `409`.

## Quick start (Windows / macOS / Linux, Node ≥ 22)

```bash
git clone <this repo> payperpage && cd payperpage
pnpm install
pnpm run setup     # generates testnet keys, funds via Friendbot, deploys the TUSD asset, seeds articles
pnpm run judge     # boots verifier + demo blog, prints the walkthrough
```

Then open the URL `pnpm run judge` prints (default <http://localhost:3000>), click an article,
and **Pay & unlock**. Watch the publisher dashboard at `/dashboard`.

> `pnpm run setup` writes a gitignored `.env` with freshly generated **testnet-only** demo keys.
> It deploys a clearly-labeled **Test USDC (TUSD)** asset because official testnet USDC has no
> programmatic faucet (see [Asset disclosure](#asset-disclosure)).

### Other commands

| Command | What it does |
|---|---|
| `pnpm run dev` | Boot verifier + demo blog with prefixed logs |
| `pnpm run e2e` | Real testnet proof: human + agent payments, replay + token checks |
| `pnpm run seed` / `pnpm run reset` | (Re)seed or clear the article store |
| `pnpm run fund` | Re-fund accounts after a testnet reset |
| `pnpm test` | Unit + integration tests (56) |
| `pnpm run build` / `pnpm run typecheck` | Build / type-check all packages |
| `pnpm agent fetch <url>` | Autonomous paid fetch (the agent CLI) |
| `pnpm run mcp` | MCP server exposing `fetch_paid_url` |

## The agent experience

Any x402 client can pay a wall. The bundled agent does it non-interactively:

```bash
# autonomous paid fetch — signs, settles, prints content + tx hash
pnpm agent fetch http://localhost:3000/api/content/the-agentic-web-needs-micropayments --json

# with a spend cap
pnpm agent fetch <url> --max-price 0.05
```

As an **MCP tool** (Claude Desktop / Cursor / any agent runtime):

```json
{ "mcpServers": { "payperpage": { "command": "pnpm", "args": ["run", "mcp"] } } }
```

The server exposes `fetch_paid_url`, which runs the 402 → sign → settle → unlock loop with a
per-call spend cap.

## Monorepo layout

| Path | Package | Responsibility |
|---|---|---|
| `packages/core` | `@payperpage/core` | x402 v2 types, 402 builder, pricing, paywall JWT, file store, stats, content parser |
| `packages/middleware` | `@payperpage/middleware` | `paywall()` (Express) + `withPaywall()` (Next.js); emits 402, delegates verify/settle, issues tokens |
| `packages/agent` | `@payperpage/agent` | `fetchPaid()` client, `payperpage fetch` CLI, MCP `fetch_paid_url` |
| `apps/verifier` | `@payperpage/verifier` | x402 facilitator (`/verify`,`/settle`,`/supported`) + receipts/stats/articles/CSV API |
| `apps/web` | `@payperpage/web` | Demo blog, paywall UI, publisher dashboard, demo-wallet pay route |
| `scripts/` | — | `setup`, `fund`, `seed`, `reset`, `dev`, `judge`, `e2e` |
| `content/articles` | — | 5 demo articles (markdown + front-matter prices) |

## Testing

```bash
pnpm test        # 56 unit/integration tests (core, middleware, verifier, agent) — no network
pnpm run e2e     # real Stellar testnet settlement (needs `pnpm run setup` first)
```

Unit tests cover x402 v2 402 conformance, paid retry, paywall tokens, replay rejection, the
facilitator API, receipts/stats/CSV, requirement selection, and the spend guard. The e2e script
proves the full loop on testnet with **real transaction hashes** and writes `evidence/e2e-evidence.json`.

## Asset disclosure

The demo settles **Test USDC (TUSD)** — a testnet asset **we issued and control** — wrapped in a
Stellar Asset Contract. It is **not official Circle USDC**. Official testnet USDC has no
programmatic faucet (Circle's is a reCAPTCHA web form), so we issue our own labeled asset and keep
an `ASSET_MODE=official` switch that points at the official testnet USDC SAC
(`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`) for publishers/agents that hold it.

On-chain evidence (asset SAC, deploy tx, funded accounts, settlement tx hashes) lives in
[`SUBMISSION.md`](./SUBMISSION.md) and [`evidence/e2e-evidence.json`](./evidence/e2e-evidence.json).

## Judge walkthrough (~3 minutes)

1. `pnpm run setup && pnpm run judge`.
2. Open the demo blog → 5 paywalled articles, each priced in TUSD with an 🤖 agent-readable badge.
3. Click an article → the paywall card shows the **live 402 challenge JSON**. Click **Pay & unlock**
   → the demo wallet signs, the facilitator settles on testnet, the article unlocks with a **real
   tx hash** linking to stellar.expert.
4. Open `/dashboard` → earnings, human-vs-agent split, and receipts with tx links update live.
5. In a terminal: `pnpm agent fetch <payable-url> --json` → an **agent** pays autonomously.
6. `curl` the content URL → raw `402`; re-send with the issued token → `200` without paying again.

See [`JUDGE_GUIDE.md`](./JUDGE_GUIDE.md) and [`DEMO_VIDEO.md`](./DEMO_VIDEO.md) for the scripted run.

## Live demo, video & evidence

- **Live demo (public tunnel, ephemeral):** <https://9nd6ua-ip-197-210-71-100-free.tunnelmole.net> — runs the production Next.js app + self-hosted verifier on Stellar testnet.
- **Demo video:** [`demo-video.mp4`](./demo-video.mp4) — 110 s, 1920x1080 H.264/AAC, narrated, recorded with the demo-video skill from the live app (landing, article, 402 paywall, real click-to-pay, dashboard/receipts, real agent CLI output).
- **Screenshots:** [`docs/screenshots/`](./docs/screenshots).
- **On-chain evidence (Stellar testnet, all `successful: true` on Horizon):**
  - Asset SAC deploy: `1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285` — [explorer](https://stellar.expert/explorer/testnet/tx/1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285)
  - Human click-to-pay (web, tunnel): `1f868a8cd0c8f01322794c878ab5aea42c0100e2b6c14536a73a4b6777c6ae15` — [explorer](https://stellar.expert/explorer/testnet/tx/1f868a8cd0c8f01322794c878ab5aea42c0100e2b6c14536a73a4b6777c6ae15)
  - Autonomous agent CLI: `7ad821698e328d45c8f1485187d2e8cc2e4907a14800081e309faabe5627045e` — [explorer](https://stellar.expert/explorer/testnet/tx/7ad821698e328d45c8f1485187d2e8cc2e4907a14800081e309faabe5627045e)
  - Fresh e2e human settlement (ledger 6507991): `5813bb26ce054309a51c60d6eb87189bf540d9431bd3bdf7c110c63b0eeab1a2` — [explorer](https://stellar.expert/explorer/testnet/tx/5813bb26ce054309a51c60d6eb87189bf540d9431bd3bdf7c110c63b0eeab1a2)
  - Fresh e2e agent settlement (ledger 6507994): `be08f81efe63c87a37f65673f095727c464f6688958f50d7a719972b3cf849dd` — [explorer](https://stellar.expert/explorer/testnet/tx/be08f81efe63c87a37f65673f095727c464f6688958f50d7a719972b3cf849dd)
  - Demo-video human click-to-pay: `277435d2e679db8dcaede569c118fece1b4780b47aa744d18a35925f5b55a7cb` — [explorer](https://stellar.expert/explorer/testnet/tx/277435d2e679db8dcaede569c118fece1b4780b47aa744d18a35925f5b55a7cb)

## Limitations

- **Testnet only.** No mainnet, no real funds.
- **Demo asset.** Settlements use Test USDC (TUSD), clearly labeled; not official USDC.
- **Demo wallet.** The browser pay uses an embedded testnet-only key for one-click demos; a
  production deployment swaps in a real wallet (Freighter / Stellar Wallets Kit) behind the same
  `WalletAdapter` seam.
- **Attribution** of human vs agent is best-effort (`X-CLIENT-KIND` header + user agent).
- **JSON-file store** (atomic writes) behind a `Store` interface; Postgres/SQLite later.
- **Facilitator-trusted receipts** in v1 — each receipt carries a tx hash verifiable independently
  on any explorer.
- **Single-instance replay cache.** The paywall middleware keeps a short-lived in-process replay
  cache; run one instance per paywall route or rely on the verifier's persistent replay store
  (the durable backstop that rejects reused payloads with `409`).

## Roadmap

See [`BACKLOG.md`](./BACKLOG.md) for post-v1.0 ideas (real wallet adapters, pay-what-you-want,
payout sweeps via Stellar anchors, session bundles, on-chain event indexing).

## License

MIT — see [`LICENSE`](./LICENSE).