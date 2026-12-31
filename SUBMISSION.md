# PayPerPage — Submission

**Stellar Hacks: Full Orbit** · deadline 2026-12-29 20:00 UTC · v1.0

> Status: **v1.0 — working product proven on Stellar testnet.** The full 402 → sign → verify →
> settle → unlock loop settles real Soroban SAC transfers (see §On-chain evidence and §Verification).
> Reproduce with `pnpm run setup && pnpm run e2e`.

## TL;DR

PayPerPage is x402 pay-per-page for publishers: a drop-in Express/Next.js paywall middleware, a human+agent reader experience, an autonomous agent CLI, and a publisher dashboard — settling real Soroban SAC transfers of a clearly-labeled test asset (**Test USDC (TUSD)**) on Stellar testnet through a self-hosted x402 facilitator.

## Links

| Item | Value |
|---|---|
| Repo | <https://github.com/eleven-smg/payperpage> (public, `main` @ `c8d888c`) |
| Live demo | <https://rq5zai-ip-105-117-88-160-free.tunnelmole.net> (ephemeral public tunnel; local `pnpm run judge` always works) |
| Demo video | [`demo-video.mp4`](./demo-video.mp4) — 110 s, 1920x1080 H.264/AAC, narrated |
| Network | Stellar Testnet (`Test SDF Network ; September 2015`) |

## On-chain evidence

### Asset

| Field | Value |
|---|---|
| Mode | `demo` (self-issued test asset) |
| Code | `TUSD` |
| Label | **Test USDC (TUSD)** — demo asset, NOT official Circle USDC |
| Issuer | `GAWSZRINWIDSSEEWMXDQYR6DCEUMGFULFFWXAFYBLA3R7CA775OYVN46` |
| SAC contract ID | `CAOHCSKRIGRAM4QEQ3HPBJMU2YAZ3DTGVEAAHS24HMKQPLTZG6WDF6HU` |
| SAC deploy tx | `1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285` |

> The official testnet USDC SAC (`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`) is supported via `ASSET_MODE=official`, but Circle's faucet is a reCAPTCHA web form with no API, so the demo runs on our own clearly-labeled `TUSD` asset. All transfers below are real on-chain Soroban SAC transfers on Stellar testnet.

### Deployments (Stellar testnet)

| Role | Address | Funded (Friendbot tx) |
|---|---|---|
| Facilitator (fee sponsor) | `GB34TW3WRME4CPUW4XFDKN7CMUHGTJQKYVR2QUB4MOSUICO2JXJ3KQDE` | `b9037cc46eb05aff…` |
| Publisher (payTo) | `GCEQ2ZXB6CSHJHB3ER3EGAN2LVZQMAKSXTUGSE6SOF2THPIP6UTZDWWO` | `9d9cafbf513b4cb5…` |
| Agent wallet | `GANPXRTMPJMCNZN5RCMLJDC2P373E7H2VJIACUFRBBM6DYTMOBXZBHY3` | `efbf99cd896169cd…` |
| Asset issuer (TUSD) | `GAWSZRINWIDSSEEWMXDQYR6DCEUMGFULFFWXAFYBLA3R7CA775OYVN46` | `91b29914d1d0c5fa…` |
| Demo wallet 1 | `GBG7AGIYNASHG2WO6HO7DRTXZDKNMUBGUPNLNMMTXAQXJCGMFKRHBZMG` | `36f85b932ac9b83c…` |
| Demo wallet 2 | `GDWYYAIJ5AFRSFGAX5G7ZVYFGM5CNTE5FT3JMIIQ6RJWUKZZGRVBZKQA` | `1078179d7f4109b3…` |
| Demo wallet 3 | `GBN2SUGULURA57MCIRIMGC27GMQFJG3EM32ESLTLQ3OUO7FFNDRIYUEN` | `b83431e7226b7c3e…` |

### Settlements

Proven by `pnpm run e2e` (real testnet 402 → sign → facilitator verify → settle → unlock). Both transactions are confirmed on Stellar testnet Horizon; replay of the same payment is rejected with `409`, and the issued paywall token grants a free re-read (`200`). Machine-readable proof: [`evidence/e2e-evidence.json`](./evidence/e2e-evidence.json), committed from the latest automated run (`6ed1a175…`, `e6600543…`); the table below shows an earlier confirmed run.

| # | Article | Client | Amount (TUSD) | Tx hash | Explorer |
|---|---|---|---|---|---|
| 1 | what-agentic-commerce-looks-like-in-2026 | human (demo wallet) | 0.03 | `d75816f3f788367855a61e0d1bec63e0a20eb4e679f06529feb866d4272b485d` | [stellar.expert](https://stellar.expert/explorer/testnet/tx/d75816f3f788367855a61e0d1bec63e0a20eb4e679f06529feb866d4272b485d) |
| 2 | the-agentic-web-needs-micropayments | agent (`@payperpage/agent`) | 0.02 | `a3b23dff42f05bcb200853884235fd49e1cabc7df78c2696921764ca402c6004` | [stellar.expert](https://stellar.expert/explorer/testnet/tx/a3b23dff42f05bcb200853884235fd49e1cabc7df78c2696921764ca402c6004) |

Ledgers: human 6388557, agent 6388559. Amounts are in the demo asset **Test USDC (TUSD)**, not official USDC.

## Run instructions

```powershell
git clone <repo> payperpage
cd payperpage
pnpm install
pnpm run setup      # generates keys, funds on testnet, deploys/verifies asset, seeds articles
pnpm run judge      # boots verifier + web, prints walkthrough
```

See `README.md` for the 5-minute judge walkthrough and architecture.

## Final on-chain evidence (2026-12-29)

- **On-chain evidence (Stellar testnet, all `successful: true` on Horizon):**
  - Asset SAC deploy: `1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285` — [explorer](https://stellar.expert/explorer/testnet/tx/1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285)
  - Human click-to-pay (web, tunnel): `1f868a8cd0c8f01322794c878ab5aea42c0100e2b6c14536a73a4b6777c6ae15` — [explorer](https://stellar.expert/explorer/testnet/tx/1f868a8cd0c8f01322794c878ab5aea42c0100e2b6c14536a73a4b6777c6ae15)
  - Autonomous agent CLI: `7ad821698e328d45c8f1485187d2e8cc2e4907a14800081e309faabe5627045e` — [explorer](https://stellar.expert/explorer/testnet/tx/7ad821698e328d45c8f1485187d2e8cc2e4907a14800081e309faabe5627045e)
  - Fresh e2e human settlement (ledger 6507991): `5813bb26ce054309a51c60d6eb87189bf540d9431bd3bdf7c110c63b0eeab1a2` — [explorer](https://stellar.expert/explorer/testnet/tx/5813bb26ce054309a51c60d6eb87189bf540d9431bd3bdf7c110c63b0eeab1a2)
  - Fresh e2e agent settlement (ledger 6507994): `be08f81efe63c87a37f65673f095727c464f6688958f50d7a719972b3cf849dd` — [explorer](https://stellar.expert/explorer/testnet/tx/be08f81efe63c87a37f65673f095727c464f6688958f50d7a719972b3cf849dd)
  - Demo-video human click-to-pay: `277435d2e679db8dcaede569c118fece1b4780b47aa744d18a35925f5b55a7cb` — [explorer](https://stellar.expert/explorer/testnet/tx/277435d2e679db8dcaede569c118fece1b4780b47aa744d18a35925f5b55a7cb)

## Hosting note

No deployment credentials were available in the build environment. `pnpm run judge` runs the complete demo locally (two services, no Docker). Hosting the Next.js app + verifier on any Node host (Fly/Render/Vercel) is a configuration-only follow-up documented in README → Deployment.

## Limitations

See README → Limitations. Summary: testnet only; demo asset label; attribution of human/agent is header+UA best-effort; JSON-file store; facilitator sponsors fees and is trusted for receipts in v1 (receipts carry tx hashes verifiable independently).

## Verification & evidence

| Check | Result |
|---|---|
| Unit + integration tests (`pnpm test`) | **56 passing** (core 19, middleware 15, verifier 14, agent 8) |
| Typecheck (`pnpm -r typecheck`) | clean across 5 packages |
| Build (`pnpm -r build`, incl. `next build`) | green |
| Real-testnet e2e (`pnpm run e2e`) | **PASS**, run repeatedly — human + agent settle, replay→409, token re-read→200 |
| Web runtime smoke (prod build) | `/`, `/article/:slug`, `/dashboard` render; `POST /api/pay/:slug` settled real testnet tx `4a2a8a42a2f894a1…` |
| CI (`.github/workflows/ci.yml`) | install → typecheck → build → test (unit) |
| Clean clone | **passes** — fresh `git clone` → `pnpm install --frozen-lockfile` → 56 tests → package builds, all green (an earlier attempt hit a transient host ENOSPC; resolved by freeing disk) |

Multiple confirmed settlement tx hashes across runs (all real, all on Stellar testnet):
human `d75816f3…485d`, `6ed1a175…2025`; agent `a3b23dff…6004`, `e6600543…0df`; web-pay `4a2a8a42…`.
Machine-readable proof: [`evidence/e2e-evidence.json`](./evidence/e2e-evidence.json) (committed, generated by the latest `pnpm run e2e` run).

## Human-only follow-ups

These need a human (credentials, a browser with a wallet, or a recording setup) and were implemented
with the pre-approved fallbacks where possible:

- **Public repo + push.** Done — published by the portfolio orchestrator at
  <https://github.com/eleven-smg/payperpage> (public; `main` is the default branch).
- **Live hosting.** No deployment credentials were available, so the demo runs locally via
  `pnpm run judge`. Hosting the Next.js app + verifier on any Node host is configuration-only
  (README → Deployment).
- **Demo video recording.** `DEMO_VIDEO.md` is a complete shot-by-shot script; the actual recording
  needs a screen-capture setup.
- **Official testnet USDC.** Circle's faucet is a reCAPTCHA web form; the demo uses our labeled
  `TUSD` asset. `ASSET_MODE=official` switches to the official USDC SAC for anyone who holds it.
- **Real browser wallet.** The one-click pay uses an embedded testnet key (D-004); a production
  deployment swaps in Freighter / Stellar Wallets Kit behind the same adapter seam.
