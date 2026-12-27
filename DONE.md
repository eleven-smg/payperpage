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
| Content | 5 demo articles with per-page prices | ✅ |
| Ops | `setup` / `fund` / `seed` / `reset` / `dev` / `judge` / `e2e` scripts; `.env.example`; CI workflow | ✅ |
| Docs | README, JUDGE_GUIDE, DEMO_VIDEO script, SUBMISSION, DECISIONS, MAP, BACKLOG | ✅ |

## Verification evidence (all real, Stellar testnet)

- **Tests:** 56 passing (core 19, middleware 15, verifier 14, agent 8). Typecheck clean (5 packages). `next build` green.
- **Real-testnet e2e (`pnpm run e2e`):** PASS repeatedly — human + agent payments settle as Soroban SAC
  transfers, replay → `409`, paywall-token re-read → `200`. Example txs: human
  `d75816f3…485d` / `6ed1a175…2025`, agent `a3b23dff…6004` / `e6600543…0df`.
- **Agent CLI end-to-end:** the real `payperpage fetch` CLI paid and unlocked a live paywalled route
  (testnet tx `559b6337…`).
- **Web runtime smoke (production build):** `/`, `/article/:slug`, `/dashboard` render; `POST /api/pay/:slug`
  settled real testnet tx `4a2a8a42…`; cookie re-read → `200`.
- **Clean clone:** fresh `git clone` → `pnpm install --frozen-lockfile` → 56 tests → builds, all green.
- **Demo asset:** **Test USDC (TUSD)** SAC `CAOHCSKRIGRAM4QEQ3HPBJMU2YAZ3DTGVEAAHS24HMKQPLTZG6WDF6HU`
  (deploy tx `1b070c7a…8285`) — clearly labeled, **not official USDC**.
- **Secrets:** `.env` never tracked; `.env` + `data/` gitignored; only fake test fixtures match secret patterns.

Full, machine-readable proof: [`evidence/e2e-evidence.json`](./evidence/e2e-evidence.json) and [`SUBMISSION.md`](./SUBMISSION.md).

## Run it

```bash
pnpm install
pnpm run setup     # testnet keys + Friendbot funding + TUSD asset + seed
pnpm run judge     # boots verifier + demo blog, prints the walkthrough
pnpm run e2e       # automated real-testnet settlement proof
```

See [`README.md`](./README.md) and [`JUDGE_GUIDE.md`](./JUDGE_GUIDE.md).

## Human-only follow-ups (fallbacks implemented, listed in SUBMISSION.md)

Public repo push (orchestrator), live hosting, demo-video recording, official testnet USDC, and a
real browser wallet adapter. None block the working product.

---

**Queue: 16/16 tasks done. All Definition-of-Done items satisfied. v1.0 tagged.**