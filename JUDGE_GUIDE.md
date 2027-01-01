# PayPerPage — Judge Guide (~5 minutes)

Everything runs locally on **Stellar testnet**. No mainnet, no real funds. Two commands.

## 0. Prerequisites (once)

- Node ≥ 22, `pnpm` (Corepack: `corepack enable`).
- Internet access to Stellar testnet RPC/Horizon/Friendbot.

```bash
pnpm install
pnpm run setup     # ~1-2 min: keys, Friendbot funding, TUSD asset deploy, trustlines, seed
```

`setup` prints the deployed asset SAC and the funded addresses. It writes a gitignored `.env`.

## 1. Boot the stack

```bash
pnpm run judge
```

Wait for `✓ verifier ready` and `✓ web ready`, then open the printed URL (default
<http://localhost:3000>).

## 2. Human pays per page (~60s)

1. Home → click any article (priced $0.01–$0.05 in **Test USDC (TUSD)**).
2. The paywall card shows the **live `402` challenge JSON** (scheme `exact`, network
   `stellar:testnet`, price, asset SAC, `payTo`, fee-sponsorship, nonce).
3. Click **Pay & unlock**. The embedded demo wallet signs a Soroban `transfer` authorization
   entry; the facilitator verifies + settles it on testnet.
4. The article unlocks and a green banner shows the **settlement transaction hash**, linked to
   stellar.expert. Re-loading the article is free (paywall token cookie).

## 3. Publisher dashboard (~30s)

Open <http://localhost:3000/dashboard>:

- **Total earnings**, **payments**, **views**, **unique payers**.
- **Human vs agent** split bar.
- Per-article table (views / payments / earnings).
- **Recent receipts** with client kind, payer, amount, and tx-hash links.
- **Export CSV** downloads the receipts ledger.

## 4. An AI agent pays autonomously (~60s)

In a second terminal:

```bash
pnpm agent fetch http://localhost:3000/api/content/the-agentic-web-needs-micropayments --json
```

The agent GETs the route, reads the `402`, signs a TUSD transfer with its own wallet, retries, and
prints the unlocked content + settlement tx hash. The dashboard now shows **1 human + 1 agent**.

Optional — the same flow as an MCP tool:

```bash
pnpm run mcp     # exposes fetch_paid_url over stdio
```

## 5. Verify it's real (~60s)

- Click any tx hash → it resolves on **stellar.expert testnet** (a real Soroban SAC transfer).
- Or run the automated proof:

```bash
pnpm run e2e
```

It boots the verifier, performs a human and an agent payment on testnet, asserts both tx hashes are
confirmed on Horizon, that a replay is rejected (`409`), and that a paywall token allows a free
re-read (`200`). It writes `evidence/e2e-evidence.json`.

To re-check every referenced transaction on Horizon (store receipts, current/historical e2e runs,
and contract deployments), run:

```bash
pnpm run verify-evidence   # writes evidence/tx-hashes.json (23/23 verified)
```

See [`docs/FEATURE-GUIDE.md`](./docs/FEATURE-GUIDE.md) and the offline guided tour
[`docs/tour/onboarding.html`](./docs/tour/onboarding.html) for every UI surface and command.

## On-chain evidence (from the build)

| Item | Value |
|---|---|
| Network | Stellar Testnet (`Test SDF Network ; September 2015`) |
| Asset | **Test USDC (TUSD)** — demo asset we issued, *not* official USDC |
| Asset SAC | `CAOHCSKRIGRAM4QEQ3HPBJMU2YAZ3DTGVEAAHS24HMKQPLTZG6WDF6HU` |
| SAC deploy tx | `1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285` |
| Example human settlement | `d75816f3f788367855a61e0d1bec63e0a20eb4e679f06529feb866d4272b485d` |
| Example agent settlement | `a3b23dff42f05bcb200853884235fd49e1cabc7df78c2696921764ca402c6004` |

| PayPerPageRegistry contract | `CCNMTUOWOOA2IF6CNRD3EQNOLLTDL75VCAXABWWF7NKNSS35GO2PTHJL` (WASM `bcb26c0c…`, upload/deploy/record txs verified) |

Full, auto-generated evidence: [`SUBMISSION.md`](./SUBMISSION.md), [`evidence/e2e-evidence.json`](./evidence/e2e-evidence.json),
[`evidence/tx-hashes.json`](./evidence/tx-hashes.json), and [`evidence/contracts.json`](./evidence/contracts.json).

## Troubleshooting

- **`setup` fails on funding** — Friendbot is rate-limited; re-run `pnpm run fund` then `pnpm run setup --skip-fund`.
- **Testnet reset wiped accounts** — `pnpm run fund` re-funds XLM; `pnpm run setup --skip-fund` re-opens trustlines and re-mints TUSD.
- **Port in use** — set `VERIFIER_PORT` / `WEB_PORT` in `.env`.
- **Dashboard empty** — the verifier must be running (`pnpm run judge` starts both).