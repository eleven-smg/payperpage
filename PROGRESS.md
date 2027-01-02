# Progress log (append-only)

> One entry per completed task. Format: `YYYY-MM-DD HH:mm UTC — Px-Ty — summary — tests — commit`.

## 2026-12-20 — Session start

- Loaded x402 Stellar spec (`scheme_exact_stellar`), confirmed official testnet USDC SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` (issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`).
- Decision: ship **own x402 facilitator** in `apps/verifier` (public facilitators need API keys / are community-run). Keeps 402 wire format standard.
- Phase 0 planning files authored.

## 2026-12-20 — P0-T1 — plan locked

- Files created: `MAP.md`, `QUEUE.json`, `STATE.json`, `PROGRESS.md`, `DECISIONS.md`, `BACKLOG.md`, `SUBMISSION.md`.
- Scope frozen (MAP §9). 14 tasks queued across P1–P8.
- Tests: n/a (docs only).

## 2026-12-21 — P1-T1 — monorepo skeleton + toolchain (commit 18b3ba5)

- pnpm workspaces: `packages/{core,middleware,agent}` + `apps/{verifier,web}`; shared `tsconfig.base.json`, root `vitest.config.ts`, `.npmrc`, `.gitignore`.
- Root scripts wired: `dev/build/test/typecheck/setup/seed/fund/judge/e2e/reset/agent/mcp`.
- Tests: n/a (skeleton).

## 2026-12-21 — P2-T1 — @payperpage/core (commit feed513)

- x402 v2 types, 402 builder, error-code registry, HS256 paywall tokens, micro-USDC pricing, JSON `FileStore`, stats/CSV, content parser, client-kind classifier, config loader.
- Tests: 19 passing (`packages/core/test/core.test.ts`).

## 2026-12-21/22 — P2-T2 + P2-T3 + P3-T2 — verifier + middleware + agent (commit 564387b)

- `apps/verifier`: Express facilitator (`/verify`, `/settle`, `/supported`) bound to `@x402/stellar` `ExactStellarScheme`, plus receipts/stats/articles/CSV/config API and an Express `paywall()` demo route. Builds clean.
- `packages/middleware`: framework-agnostic `PaywallEngine` + Express `paywall()` + Next.js `withPaywall()` adapters; 402 builder, token/cookie issuance, idempotency, replay guard.
- `packages/agent`: `fetchPaid()` client + `payperpage fetch` CLI + MCP `fetch_paid_url` tool; x402 `exact` payer via `@x402/stellar`.
- Fixed type mismatches between our wire types and `@x402/core` (resource/extra normalisation, ledger field).
- Tests: builds green; package tests still pending (next chunk).

## 2026-12-22 — P1-T2 — REAL testnet asset + funded wallets (this commit)

- `scripts/lib/{env,stellar}.ts`, `scripts/gen-keys.ts`, `scripts/fund.ts`, `scripts/setup.ts`, `.env.example`.
- Funded 7 testnet accounts via Friendbot (real tx hashes): facilitator `b9037cc4…`, publisher `9d9cafbf…`, agent `efbf99cd…`, issuer `91b29914…`, demo wallets `36f85b93…`/`1078179d…`/`b83431e7…`.
- Deployed **Test USDC (TUSD)** Stellar Asset Contract on testnet:
  - SAC `CAOHCSKRIGRAM4QEQ3HPBJMU2YAZ3DTGVEAAHS24HMKQPLTZG6WDF6HU`
  - deploy tx `1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285`
  - issuer `GAWSZRINWIDSSEEWMXDQYR6DCEUMGFULFFWXAFYBLA3R7CA775OYVN46`
- Opened trustlines (publisher/agent/3 demo wallets) and minted 10 TUSD to each paying wallet (mint txs `92b6fa22…`, `547c9758…`, `5ca95335…`).
- Seeded 5 articles into `data/store.json`.
- Labeling standardized to **"Test USDC (TUSD)"** across config/CLI/MCP (never implies official USDC).
- Tests: setup ran end-to-end against real testnet; unit tests for scripts pending.

## 2026-12-22 — P5-T1 — REAL testnet 402 → pay → verify → settle → unlock loop (this commit)

- `scripts/e2e.ts` boots the verifier in-process, drives a **human** payment (demo wallet) and an **agent** payment (`@payperpage/agent`) against two paywalled articles, then asserts the full loop.
- Both payments settled as real Soroban SAC transfers on Stellar testnet, confirmed on Horizon:
  - human: `d75816f3f788367855a61e0d1bec63e0a20eb4e679f06529feb866d4272b485d` (0.03 TUSD, ledger 6388557)
  - agent: `a3b23dff42f05bcb200853884235fd49e1cabc7df78c2696921764ca402c6004` (0.02 TUSD, ledger 6388559)
- Replay of an identical payment → `409 payment_already_used`. Paywall-token re-read → `200` (no new payment).
- `/api/stats` reflects 1 human + 1 agent; receipts recorded with tx hashes. Evidence in `data/e2e-evidence.json`; tx hashes recorded in `SUBMISSION.md`.
- Passed twice in a row (idempotent re-runs mint fresh nonces/payments).
- Tests: e2e is the integration proof; package unit tests still pending (next chunk).

## 2026-12-22 — P2-T2/P2-T3/P3-T1/P3-T2 — package unit tests (this commit)

- `packages/middleware/test/middleware.test.ts` — 15 tests: x402 v2 402 conformance (accepts[], PAYMENT-REQUIRED header), paid retry, paywall-token re-read, replay→409, verify/settle/unavailable error mapping, client-kind attribution, Express adapter (real server) and Next.js adapter.
- `packages/agent/test/agent.test.ts` — 8 tests: requirement selection, spend guard, missing-secret, full 402→sign→retry→unlock with mocked fetch+payer, error passthrough.
- `apps/verifier/test/verifier.test.ts` — 14 tests: /supported, /verify (valid/mismatch/malformed), /settle (receipt recorded + replay→409), /health, /api/config, /api/articles, /api/stats, /api/export.csv, receipts helpers.
- Fixed `@payperpage/agent` 200-path to set `paymentAttempted: false` explicitly.
- **Full suite: 56 tests passing** (core 19, middleware 15, verifier 14, agent 8). Builds green.
- QUEUE: P2-T2, P2-T3, P3-T1, P3-T2 → done.

## 2026-12-22 — P4-T1/P4-T2 — demo blog, paywall UI, dashboard + launch scripts (this commit)

- `apps/web`: root layout (header/nav/footer), home page (hero + 5-article grid + how-it-works + agent callout), article page (preview + client paywall card + agent-metadata kv), publisher dashboard (earnings/payments/views stat cards, human-vs-agent split bar, per-article + receipts tables with tx links, payout/asset panel, CSV export).
- Client `Paywall` component: fetches the resource, shows the **live 402 challenge JSON**, one-click demo-wallet pay, reveals content + settlement tx hash/explorer link.
- Fixed two pre-existing type errors in `app/api/content/[slug]/route.ts` (`HeaderLike.get` nullability, `receipt.payTo` → `cfg.publisherAddress`).
- Launch scripts: `scripts/dev.ts`, `scripts/judge.ts`, `scripts/seed.ts`, `scripts/reset.ts`, shared `scripts/lib/runstack.ts`.
- **Runtime smoke test (production build) — all passed**: `/`, `/article/:slug`, `/dashboard` render (200); `/api/content/:slug` → 402 + x402; `POST /api/pay/:slug` **settled a real testnet tx `4a2a8a42a2f894a1…`**; paywall-cookie re-read → 200.
- `next build` green; QUEUE: P4-T1, P4-T2 → done.

## 2026-12-22 — P5-T2 + P6-T1 — hardening, CI, README & judge docs (this commit)

- **P5-T2 bug bash**: e2e re-run green a **third** time on current code (human `6ed1a175…2025` ledger 6390570, agent `e6600543…0df` ledger 6390572); replay→409, token re-read→200. e2e has retry-on-transient hardening; `fund`/`setup --skip-fund` cover testnet-reset recovery.
- **P6-T1 CI + docs**:
  - `.github/workflows/ci.yml` — pnpm install → typecheck → build → test (unit only; real-testnet e2e is manual/judge). Verified all steps green locally.
  - `README.md` — problem/solution, architecture diagram, quick start, agent CLI + MCP, monorepo table, asset disclosure, judge walkthrough, limitations, roadmap.
  - `LICENSE` (MIT), `JUDGE_GUIDE.md` (~5-min verified runbook), `DEMO_VIDEO.md` (<3-min shot-by-shot script).
  - Typecheck clean (5 packages), `next build` green, 56 tests passing.
- QUEUE: P5-T2, P6-T1 → done. 13/16.

## 2026-12-22 — P6-T2 + P7-T1 — clean-clone verified, submission assets final (this commit)

- **P6-T2**: `judge`/`setup`/`seed` one-command flow done earlier; **clean-clone simulation now PASSES** — fresh `git clone` → `pnpm install --frozen-lockfile` → 56 tests → package builds all green (an earlier attempt hit a transient host ENOSPC; freed disk to 6.5 GB and it passed). Docs updated (README/JUDGE_GUIDE).
- **P7-T1**: `DEMO_VIDEO.md` (shot-by-shot <3-min script) and `SUBMISSION.md` finalized — status, verification table, on-chain evidence (asset SAC, deploy tx, funded accounts, multiple settlement tx hashes), run instructions, hosting note, limitations, and a **Human-only follow-ups** section.
- **Secrets audit**: `.env` never tracked, `.env` + `data/store.json` gitignored; only fake test fixtures match secret patterns.
- QUEUE: P6-T2, P7-T1 → done. 15/16. Remaining: P8-T1 final audit + tag v1.0.

## 2026-12-22 — P8-T1 — final audit + v1.0 (this commit)

- **Agent CLI end-to-end verified**: booted the verifier and ran the real `payperpage fetch` CLI
  against a live paywalled route — it paid and unlocked on testnet (tx `559b6337…`). Last DoD gap closed.
- Final verification: 56 tests passing, typecheck clean (5 packages), `next build` green.
- Docs aligned to the executed **TUSD** labeling (MAP.md asset table + risk table, core test fixture).
- Secrets audit clean; throwaway scripts removed; `DONE.md` written; `STATE.json next_up = COMPLETE`.
- Tagged **v1.0**. QUEUE: P8-T1 → done. **16/16.**

## 2026-12-27 — Blind judge verification pass — 80/100 (BLOCK), fixable gaps fixed

- **Blind judge sub-agent** (no chat history, read-only) scored **80/100 — BLOCK** (PASS requires 97–100):
  - Working product **26/30** — real x402 v2 flow, 56/56 tests, Horizon-verified settlements (`d75816f3…`, `a3b23dff…`, deploy `1b070c7a…`), real web pages/UI; deductions: evidence artifact gitignored, no hosted demo/video/real wallet/official USDC.
  - Innovation **18/25** — complete product layer over `@x402/stellar`/x402, not a new protocol (subjective ceiling).
  - Market fit **19/25** — real publisher/AI-crawler pain framed well; testnet-only, no usage/ willingness-to-pay validation.
  - Code quality **17/20** — strict typecheck clean (5 packages), real assertions, no secrets, all commits in window; deductions: process-local middleware replay cache, doc drift, evidence absent.
  - Reference compared: `x402-foundation/x402`.
- **Fixable judge-visible gaps fixed (this commit, no product-scope code changes):**
  - Evidence artifact was gitignored (`data/`): committed `evidence/e2e-evidence.json`; `scripts/e2e.ts` now writes there; links updated in README, JUDGE_GUIDE, DEMO_VIDEO.md, DONE.md, SUBMISSION.md. Re-verified the committed run's hashes on Horizon (`6ed1a175…` ledger 6390570, `e6600543…` ledger 6390572).
  - Stale docs/commands: SUBMISSION `npm run judge` → `pnpm run judge` and dead `SUBMISSION-NOTES` ref removed; MAP stale `npx payperpage fetch …/api/content/agentic-commerce` → `pnpm agent fetch …/the-agentic-web-needs-micropayments --json`, price $0.02→$0.03, curl API URL; DECISIONS D-003 marked superseded by D-009 (TUSD); README documented single-instance replay cache + durable verifier backstop.
  - `main` fast-forwarded to branch tip; tag `v1.0` moved to final audit commit.
- **Gaps remaining (not code-fixable, recorded in SUBMISSION.md Human-only follow-ups):**
  - HUMAN-ONLY: public repo push + real URL, live hosting, demo video recording, official testnet USDC (reCAPTCHA faucet), real browser wallet (Freighter/Wallet Kit).
  - SUBJECTIVE: product-layer innovation over existing x402 Stellar scheme; testnet-only / no market validation.
- Verification: **56 tests pass**, typecheck clean across 5 packages. Judge verdict remains **BLOCK 80/100** because human-only/subjective gaps keep it below 97; no further code changes made.

## 2027-01-01 — P9 closeout

### What shipped (P9 improvements)

- **Public URL helper** (`apps/web/lib/public-url.ts`): Derives `resource.url` from `X-Forwarded-Host`/`Host` headers with `WEB_URL` fallback for tunnel/proxy deployments. **6 new tests** in `apps/web/test/public-url.test.ts`.
- **Soroban Registry Contract** (`contracts/registry/`): Deployed real `PayPerPageRegistry` on Stellar testnet.
  - Contract ID: `CCNMTUOWOOA2IF6CNRD3EQNOLLTDL75VCAXABWWF7NKNSS35GO2PTHJL`
  - WASM hash: `bcb26c0c82442b7fe53829dc054072e0f3e1ddca06d3205116ba923e08be4deb` (2,711 bytes)
  - Verified txs: WASM upload `b2c99973…`, deploy `18809886…`, `record()` `9d7eaf93…`
  - Evidence in `evidence/contracts.json`.
- **`scripts/verify-evidence.ts`**: New script that verifies all referenced tx hashes on Horizon (store, e2e, contracts). Outputs `evidence/tx-hashes.json`.
- **`evidence/e2e-history.json`**: Archives earlier e2e runs so hashes persist across e2e re-runs.
- **Feature guide** (`docs/FEATURE-GUIDE.md`) and **guided tour** (`docs/tour/onboarding.html`): Self-contained offline preview with 8 slides (home, article, paywall, unlocked, dashboard, receipts, proof, reproduce) using real screenshots with clickable callout markers and keyboard navigation.
- **DoraHacks proof**: Canonical proof at `docs/submission/dorahacks-submission.json` + `docs/submission/dorahacks-buidl.png`. Stale `DORAHOCKS_PROOF.json` removed.

### P9 verification results (2027-01-01)

| Check | Result |
|---|---|
| Tests | **62 passing across 5 files** (core 19, middleware 15, verifier 14, agent 8, web 6) |
| Typecheck | Clean across 5 packages |
| Build | Green (`next build` + workspace builds) |
| Live hosting (2027-01-02) | Render Free web service `srv-dcsghl7lk1mc739ncgcg`: <https://payperpage-stellar-demo.onrender.com> — `/`, `/article/the-agentic-web-needs-micropayments`, `/dashboard` 200; unpaid `/api/content/...` 402 with Render-origin `resource.url`; `POST /api/pay/...` 200 and testnet tx `7347383a24c3c18e756b94a79b052dfd307b69c7793640525f7d1ddda2c7b3a6` confirmed on Horizon (`successful: true`, ledger 6575310); `/api/dashboard/export.csv` 200 includes receipt. `scripts/render-start.sh` seeds catalog, starts verifier on loopback :4000 and Next.js on `$PORT`; cloud keepalive loops every ~4 min via `eleven-smg/trustlayer` Actions (two chained 5h45m runs). Earlier 2027-01-01 tunnel URL is retired. |
| E2E | PASS fresh run (human `f4b8b042…811d`, agent `ef90cd70…0442`) |
| Horizon verification | **23/23 unique transactions successful** (19 settlements, 1 SAC deploy, 3 registry txs) |
| Registry contract | Deployed, `record()` invoked, `count()=1`, `get(1)` returned stored receipt |
| DoraHacks BUIDL | #57816, application 63576, status 4, track 4848 |

### P9 commit count

Total commits to this point: **30** (from initial `task(P0-T1)` through P9-T5). Each P9 task added commits. The repo now has all required evidence committed and pushed.

### Final push (2027-01-01 13:48 UTC)

- Pushed P9 changes to `orbit/payperpage-v1`
- Fast-forwarded `main` branch
- `git status --short` shows clean working tree
