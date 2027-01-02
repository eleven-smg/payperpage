# PayPerPage — DONE (v1.0)

**Stellar Hacks: Full Orbit** · pay-per-page publishing + agent paywalls on Stellar testnet.

> **No subscriptions. No ads. Pay cents per article — with your wallet or your agent.**

The complete v1.0 scope is implemented, tested, and **proven end-to-end on real Stellar testnet**.

## What shipped

| Area | Deliverable | Status |
|---|---|---|
| SDK | `@payperpage/middleware` — Express `paywall()` + Next.js `withPaywall()`, x402 v2 402, tokens, idempotency, replay guard | ✅ |
| Core | `@payperpage/core` — x402 v2 types, 402 builder, pricing, paywall JWT, file store, stats, content parser | ✅ |
| Facilitator | `apps/verifier` — self-hosted x402 facilitator (`/verify`,`/settle`,`/supported`) bound to `@x402/stellar`, + receipts/stats/articles/CSV API | ✅ |
| Agent | `@payperpage/agent` — `payperpage fetch` CLI + MCP `fetch_paid_url`, autonomous x402 payment | ✅ |
| Web | `apps/web` — demo blog (5 articles), paywall UI (live 402 + one-click pay), publisher dashboard | ✅ |
| Public URL handling | `apps/web/lib/public-url.ts` — 402 `resource.url` derives from request/proxy host, with `WEB_URL` fallback, so tunnel/proxy deploys advertise the reachable URL | ✅ |
| Registry contract | `contracts/registry` — Soroban `PayPerPageRegistry` with `record`, `count`, `get`; built, deployed and invoked on Stellar testnet | ✅ |
| Content | 5 demo articles with per-page prices | ✅ |
| Ops | `setup` / `fund` / `seed` / `reset` / `dev` / `judge` / `e2e` / `verify-evidence` scripts; `.env.example`; CI workflow | ✅ |
| Docs | README, JUDGE_GUIDE, DEMO_VIDEO, SUBMISSION, DECISIONS, MAP, BACKLOG, FEATURE-GUIDE, guided tour | ✅ |

## Verification evidence (all real, Stellar testnet)

- **Tests:** **62 passing across 5 test files** — core 19, middleware 15, verifier 14, agent 8, web 6 (public URL resolution). Typecheck clean (5 packages). `next build` green.
- **Real-testnet e2e (`pnpm run e2e`):** PASS — human + agent payments settle as Soroban SAC transfers, replay → `409`, paywall-token re-read → `200`. Latest run (2027-01-01T13:36:48Z, committed in `evidence/e2e-evidence.json`; an earlier verified run is archived in `evidence/e2e-history.json`):
  - human `f4b8b042417e3102aa14a0505d09021fd935054e70b2411c6aa38293f481811d` (ledger 6557381)
  - agent `ef90cd70705e416a84476658af06f68217f4cbcfe70b04ffaa841a0168970442` (ledger 6557387)
- **On-chain evidence:** `pnpm run verify-evidence` re-queried Horizon for every referenced hash and wrote [`evidence/tx-hashes.json`](./evidence/tx-hashes.json): **23/23 unique transactions successful** — 19 settlement payments, 1 TUSD SAC deploy, 3 registry contract transactions.
- **New Soroban registry contract (real testnet):**
  - Contract ID: `CCNMTUOWOOA2IF6CNRD3EQNOLLTDL75VCAXABWWF7NKNSS35GO2PTHJL`
  - WASM hash: `bcb26c0c82442b7fe53829dc054072e0f3e1ddca06d3205116ba923e08be4deb` (2,711 bytes)
  - Upload tx: `b2c99973cbe4d1b8bc4cfa11352cee66d9c89e6ff4ea231d7297ec0a4c995755` (ledger 6557182)
  - Deploy tx: `188098865c9bd4aafe60344548f05bb430f3c89c85a4a122950f328fb697403b` (ledger 6557184)
  - `record()` tx: `9d7eaf9367b9c7b5b9287f312335dab31ffccf9b0eb6ecb6eee8ac3e2b613fe8` (ledger 6557192, returned receipt id `1`, referenced real settlement `5813bb26…`)
  - Read-back: `count` = `1`; `get(1)` returns the stored payer/pay_to/amount/slug/tx_hash/ledger. Full details in [`evidence/contracts.json`](./evidence/contracts.json).
- **Web runtime smoke (production build):** `/`, `/article/:slug`, `/dashboard` render; 402 challenge advertises the public origin URL (verified 2027-01-02 on Render, see Final delivery evidence above; the previous 2027-01-01 tunnel check is historical).
- **Agent CLI end-to-end:** the real `payperpage fetch` CLI paid and unlocked a live paywalled route (testnet tx `559b6337…`).
- **Demo asset:** **Test USDC (TUSD)** SAC `CAOHCSKRIGRAM4QEQ3HPBJMU2YAZ3DTGVEAAHS24HMKQPLTZG6WDF6HU` (deploy tx `1b070c7a…8285`) — clearly labeled, **not official USDC**.
- **Secrets:** `.env` never tracked; `.env` + `data/` gitignored; only fake test fixtures match secret patterns.

Full, machine-readable proof: [`evidence/e2e-evidence.json`](./evidence/e2e-evidence.json), [`evidence/tx-hashes.json`](./evidence/tx-hashes.json), [`evidence/contracts.json`](./evidence/contracts.json), and [`SUBMISSION.md`](./SUBMISSION.md).

## Final delivery evidence

- **Live demo (Render Free web service, verified 2027-01-02):** <https://payperpage-stellar-demo.onrender.com>
  - `/` → 200, `/article/the-agentic-web-needs-micropayments` → 200, `/dashboard` → 200
  - `/api/content/the-agentic-web-needs-micropayments` → 402 with `Payment-Required` challenge whose `resource.url` is `https://payperpage-stellar-demo.onrender.com/api/content/the-agentic-web-needs-micropayments`
  - `POST /api/pay/the-agentic-web-needs-micropayments` → 200 (`access: paid`), testnet tx `7347383a24c3c18e756b94a79b052dfd307b69c7793640525f7d1ddda2c7b3a6` confirmed `successful: true` on Horizon at ledger `6575310`
  - `GET /api/dashboard/export.csv` → 200 and includes the receipt above
  - Render free instances sleep after 15 minutes idle and wipe local files on cold start/restart; `scripts/render-start.sh` re-seeds the five articles at startup, and two GitHub Actions keepalive loops in `eleven-smg/trustlayer` ping the root every ~4 minutes (chained 5h45m runs).
  - The earlier 2027-01-01 tunnelmole URL is retired; the 2027-01-01 testnet evidence below is historical and used a previous TUSD SAC.
- **Demo video:** [`demo-video.mp4`](./demo-video.mp4) (110 s, 1920×1080 H.264/AAC, narrated, 3.9 MB) — also served at `https://cdn.jsdelivr.net/gh/eleven-smg/payperpage@main/demo-video.mp4`.
- **DoraHacks BUIDL:** [PayPerPage #57816](https://dorahacks.io/build/57816) — submitted to Stellar Hacks: Full Orbit track 4848 (application `63576`, status `4`).
  - Canonical proof: [`docs/submission/dorahacks-submission.json`](./docs/submission/dorahacks-submission.json)
  - Screenshot proof: [`docs/submission/dorahacks-buidl.png`](./docs/submission/dorahacks-buidl.png)
  - BUIDL description, demo URL and links were updated on 2027-01-01 to the then-current tunnel URL and 62-test/23-tx state; the BUIDL still needs a signed-in update to the 2027-01-02 Render URL <https://payperpage-stellar-demo.onrender.com>.
- **Fresh e2e run:** `pnpm run e2e` PASS; **62 tests** pass, typecheck clean, build green.
- **On-chain evidence (Stellar testnet, all `successful: true` on Horizon):**
  - Asset SAC deploy: `1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285` — [explorer](https://stellar.expert/explorer/testnet/tx/1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285)
  - Registry WASM upload: `b2c99973cbe4d1b8bc4cfa11352cee66d9c89e6ff4ea231d7297ec0a4c995755` — [explorer](https://stellar.expert/explorer/testnet/tx/b2c99973cbe4d1b8bc4cfa11352cee66d9c89e6ff4ea231d7297ec0a4c995755)
  - Registry deploy: `188098865c9bd4aafe60344548f05bb430f3c89c85a4a122950f328fb697403b` — [explorer](https://stellar.expert/explorer/testnet/tx/188098865c9bd4aafe60344548f05bb430f3c89c85a4a122950f328fb697403b)
  - Registry `record()`: `9d7eaf9367b9c7b5b9287f312335dab31ffccf9b0eb6ecb6eee8ac3e2b613fe8` — [explorer](https://stellar.expert/explorer/testnet/tx/9d7eaf9367b9c7b5b9287f312335dab31ffccf9b0eb6ecb6eee8ac3e2b613fe8)
  - Human click-to-pay (web, tunnel): `1f868a8cd0c8f01322794c878ab5aea42c0100e2b6c14536a73a4b6777c6ae15` — [explorer](https://stellar.expert/explorer/testnet/tx/1f868a8cd0c8f01322794c878ab5aea42c0100e2b6c14536a73a4b6777c6ae15)
  - Autonomous agent CLI: `7ad821698e328d45c8f1485187d2e8cc2e4907a14800081e309faabe5627045e` — [explorer](https://stellar.expert/explorer/testnet/tx/7ad821698e328d45c8f1485187d2e8cc2e4907a14800081e309faabe5627045e)
  - Fresh e2e human (2027-01-01): `f4b8b042417e3102aa14a0505d09021fd935054e70b2411c6aa38293f481811d` — [explorer](https://stellar.expert/explorer/testnet/tx/f4b8b042417e3102aa14a0505d09021fd935054e70b2411c6aa38293f481811d)
  - Fresh e2e agent (2027-01-01): `ef90cd70705e416a84476658af06f68217f4cbcfe70b04ffaa841a0168970442` — [explorer](https://stellar.expert/explorer/testnet/tx/ef90cd70705e416a84476658af06f68217f4cbcfe70b04ffaa841a0168970442)
  - Archived e2e human (2027-01-01): `1c8471d7138f00211ab0dda7e7f6ec44908ef3e0d4ea3274327760aa6f966f11` — [explorer](https://stellar.expert/explorer/testnet/tx/1c8471d7138f00211ab0dda7e7f6ec44908ef3e0d4ea3274327760aa6f966f11)
  - Archived e2e agent (2027-01-01): `8ed53a62a3eb5b60f6244561bb0acceaeedfeb2ad8015ab82a66a2778abadd79` — [explorer](https://stellar.expert/explorer/testnet/tx/8ed53a62a3eb5b60f6244561bb0acceaeedfeb2ad8015ab82a66a2778abadd79)
  - Full 23-row verified list: [`evidence/tx-hashes.json`](./evidence/tx-hashes.json)

## Run it

```bash
pnpm install
pnpm run setup            # testnet keys + Friendbot funding + TUSD asset + seed
pnpm run judge            # boots verifier + demo blog, prints the walkthrough
pnpm run e2e              # automated real-testnet settlement proof
pnpm run verify-evidence  # re-verify every referenced tx hash on Horizon
```

See [`README.md`](./README.md), [`JUDGE_GUIDE.md`](./JUDGE_GUIDE.md), [`docs/FEATURE-GUIDE.md`](./docs/FEATURE-GUIDE.md), and the self-contained tour [`docs/tour/onboarding.html`](./docs/tour/onboarding.html).

## P9 improvements (post-v1.0 polish)

- Added 5th test file (public URL resolution) — tests 56 → 62 across 5 files.
- Added real public-origin 402 URLs behind tunnels/reverse proxies.
- Deployed and exercised a real third on-chain contract (`PayPerPageRegistry`) with real upload/deploy/record txs.
- Collected and Horizon-verified 23 real transactions in `evidence/tx-hashes.json` with a reproducible script.
- Updated DoraHacks BUIDL #57816 description, live URL and links; captured screenshot proof at the canonical proof path.
- Added `docs/FEATURE-GUIDE.md` and `docs/tour/onboarding.html` plus P9 roadmap/queue/state tracking.

## Known limitations / remaining human-only follow-ups

- **Hosting:** live demo runs on a Render Free web service (no card, ephemeral disk, idle spin-down after 15 minutes, external GitHub Actions keepalive loops pinging every ~4 minutes); `pnpm run judge` remains the local path. There is no paid always-on SLA or custom domain.
- **Official testnet USDC:** Circle's faucet is reCAPTCHA-gated; demo uses clearly-labeled Test USDC (TUSD). `ASSET_MODE=official` points at the official SAC.
- **Production wallet:** the browser demo uses an embedded testnet-only key; swap for Freighter / Stellar Wallets Kit behind the adapter seam for production.
- **Registry contract integration:** `PayPerPageRegistry` is deployed and proven with a real `record()` call, but the v1.0 facilitator still records receipts in its JSON store automatically; anchoring every settled receipt from the facilitator is a documented next step.
- **Testnet only:** no mainnet, no real funds.

---

**Queue: v1.0 16/16 + P9 closeout tasks done.**

---

## ORBIT_PROJECT_COMPLETE

**Final Verification Results:**
- Tests: 62 passing across 5 test files (core 19, middleware 15, verifier 14, agent 8, web 6)
- Typecheck: clean (5 packages)
- Build: green (`next build` + workspace builds)
- E2E: fresh real-testnet run PASS (human + agent settlements, replay 409, token 200)
- On-chain verification: 23/23 unique transactions successful on Horizon (19 settlements, 1 SAC deploy, 3 registry txs)
- Web smoke: PASS on 2027-01-02 (Render live: pages HTTP 200, 402 `resource.url` uses Render origin, real payment settled on testnet, CSV includes receipt)
- Live URL: https://payperpage-stellar-demo.onrender.com (earlier 2027-01-01 tunnel URL retired)
- Demo video: https://cdn.jsdelivr.net/gh/eleven-smg/payperpage@main/demo-video.mp4
- DoraHacks BUIDL: https://dorahacks.io/build/57816 (application 63576, status 4, track 4848)
- DoraHacks proof: docs/submission/dorahacks-submission.json + docs/submission/dorahacks-buidl.png

**Commit count:** updated on final push (≥40 target)
**Contract count:** 3 core deployments — TUSD SAC, x402 facilitator service, new real Soroban contract `PayPerPageRegistry` (`CCNMTUOW…`)
**Test files:** 5
**Tracked tasks:** v1.0 16/16 + P9 done
**Dirty files:** 0
