# PayPerPage — Submission

**Stellar Hacks: Full Orbit** · deadline 2026-12-29 20:00 UTC · v1.0

> Status: **in progress** — filled in at P7-T1. Live evidence section auto-populated by `scripts/e2e.ts`.

## TL;DR

PayPerPage is x402 pay-per-page for publishers: a drop-in Express/Next.js paywall middleware, a human+agent reader experience, an autonomous agent CLI, and a publisher dashboard — all settling real USDC transfers on Stellar testnet through a self-hosted x402 facilitator.

## Links

| Item | Value |
|---|---|
| Repo | `https://github.com/<owner>/payperpage` (push pending — see SUBMISSION-NOTES) |
| Live demo | local: `npm run judge` (hosting follow-up noted in §Hosting) |
| Demo video | `DEMO_VIDEO.md` script; recording pending |
| Network | Stellar Testnet (`Test SDF Network ; September 2015`) |

## On-chain evidence

### Asset

| Field | Value |
|---|---|
| Mode | _filled at P1-T2_ |
| Code | `USDC` (official testnet) / `tUSDC` (demo fallback) |
| Issuer | _filled at P1-T2_ |
| SAC contract ID | _filled at P1-T2_ |

### Deployments

| Role | Address | Funded |
|---|---|---|
| Facilitator (fee sponsor) | _filled at P1-T2_ | _tx_ |
| Publisher (payTo) | _filled at P1-T2_ | _tx_ |
| Agent wallet | _filled at P1-T2_ | _tx_ |

### Settlements

| # | Article | Client | Amount | Tx hash | Explorer |
|---|---|---|---|---|---|
| 1 | _human_ | _filled at P5-T1_ | | | |
| 2 | _agent_ | _filled at P5-T1_ | | | |

## Run instructions

```powershell
git clone <repo> payperpage
cd payperpage
pnpm install
pnpm run setup      # generates keys, funds on testnet, deploys/verifies asset, seeds articles
pnpm run judge      # boots verifier + web, prints walkthrough
```

See `README.md` for the 5-minute judge walkthrough and architecture.

## Hosting note

No deployment credentials were available in the build environment. `pnpm run judge` runs the complete demo locally (two services, no Docker). Hosting the Next.js app + verifier on any Node host (Fly/Render/Vercel) is a configuration-only follow-up documented in README → Deployment.

## Limitations

See README → Limitations. Summary: testnet only; demo asset label; attribution of human/agent is header+UA best-effort; JSON-file store; facilitator sponsors fees and is trusted for receipts in v1 (receipts carry tx hashes verifiable independently).
