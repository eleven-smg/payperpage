# Decisions (ADR-lite)

Newest at bottom. Each: context → decision → consequence.

## D-001 — Monorepo: pnpm workspaces, TypeScript everywhere
**Context:** Need SDK + service + demo site + CLI sharing one protocol definition.
**Decision:** pnpm workspaces; `packages/{core,middleware,agent}` + `apps/{verifier,web}`; `tsx` for dev/scripts, `tsc` for builds, `vitest` for tests.
**Consequence:** One protocol source of truth (`@payperpage/core`); no cross-repo drift.

## D-002 — Ship our own x402 facilitator inside `apps/verifier`
**Context:** x402 `exact` on Stellar requires a facilitator to `/verify` + rebuild-and-submit the tx (it sponsors fees). Public options: Coinbase facilitator, OpenZeppelin Relayer plugin (needs API key), community instances (rate-limited, not audited).
**Decision:** Implement facilitator endpoints (`/verify`, `/settle`, `/supported`) in `apps/verifier` using `@stellar/stellar-sdk` per `scheme_exact_stellar`. Middleware remains facilitator-URL-agnostic (any x402 facilitator works).
**Consequence:** Zero external dependency; judges see a working end-to-end flow offline-from-third-parties. Must validate carefully (auth entries, amount, payTo, asset, expiry, replay).

## D-003 — Asset choice: official testnet USDC if obtainable, else issued tUSDC + SAC
**Context:** Demo wallets need USDC on testnet to pay. Official testnet USDC (`CBIELTK6...`) has no public faucet for arbitrary accounts.
**Decision:** Verify obtainability in P1-T2. If unobtainable → issue `tUSDC` with dedicated issuer, deploy Stellar Asset Contract, label everywhere as "Test USDC (demo)", and keep `ASSET_MODE=official` switch.
**Consequence:** All swaps are real on-chain SAC transfers on testnet; asset identity documented honestly in README/SUBMISSION.
*(Superseded by D-009: final label is **Test USDC (TUSD)**, code `TUSD`.)*

## D-004 — Embedded demo wallet pool (server-seeded keys, client-side signing)
**Context:** Judge environment may lack Freighter/other x402 Stellar wallets; wallet extensions require user setup.
**Decision:** `scripts/seed` pre-funds N testnet keypairs with XLM + USDC (+ trustline). Browser gets a keypair (demo only), signs auth entries **client-side**, submits via the standard 402 flow. A `WalletAdapter` interface keeps Freighter/Wallet Kit pluggable.
**Consequence:** Human demo is one click, genuinely signed in browser; clearly labeled demo. Never used on mainnet.

## D-005 — Store: JSON file with atomic writes behind a `Store` interface
**Context:** Need receipts/stats persistence for verifier; no Docker/DB in env.
**Decision:** `FileStore` writing `data/store.json` atomically (tmp+rename), serialized writes. Interface allows Postgres/SQLite later.
**Consequence:** Zero native deps, Windows-safe, testable with temp dirs.

## D-006 — x402 v2 wire format, `exact` scheme, `stellar:testnet`
**Context:** Protocol compatibility is a judging criterion.
**Decision:** 402 body + `PAYMENT-REQUIRED` header base64 JSON per x402 v2. Paid retry sends `X-PAYMENT` base64 JSON `{x402Version:2, resource, accepted, payload:{transaction:<base64 XDR>}}`. Success sends `X-PAYMENT-RESPONSE` + our `X-PAYWALL-TOKEN` JWT.
**Consequence:** Any spec-compliant x402 Stellar client (`@x402/stellar`) can pay our paywall; conformance test enforces shape.

## D-007 — Paywall token = HS256 JWT in header + HttpOnly cookie
**Decision:** `PAY_PER_PAGE` JWT signed with `PAYWALL_JWT_SECRET`; delivered as `X-PAYWALL-TOKEN` and `Set-Cookie paywall_<slug>`; TTL configurable (default 24h).
**Consequence:** Re-reads free until expiry; no session DB required.

## D-008 — Client-kind attribution
**Decision:** `X-Client-Kind: agent|human` request header (set by `@payperpage/agent`); fallback UA heuristics. Stored on receipt; drives dashboard split.
**Consequence:** Honest for our demo client; documented as best-effort attribution.

## D-009 — Asset resolution (executes D-003)
**Context:** Circle's testnet faucet (only source of official testnet USDC) is a reCAPTCHA web form with no API; the official issuer has no public distribution faucet. No official USDC could be obtained programmatically.
**Decision:** P1-T2 deploys our own **test asset** (issuer keypair we control, 7 decimals) and its **Stellar Asset Contract (SAC)** on testnet; labels everywhere: **"Test USDC (TUSD)" / symbol `TUSD`**. `ASSET_MODE=official` switches to the official testnet USDC SAC (`CBIELTK6...`) when a publisher/agent holds official USDC — zero code change.
**Consequence:** All settlements are real on-chain SAC transfers of a testnet-issued asset we control (we can mint to demo wallets). README + SUBMISSION state clearly it is not official USDC.

### D-009a — Deployed demo asset (real, testnet)
- Asset: **TUSD** ("Test USDC (TUSD)"), 7 decimals, issuer `GAWSZRINWIDSSEEWMXDQYR6DCEUMGFULFFWXAFYBLA3R7CA775OYVN46`.
- Stellar Asset Contract: `CAOHCSKRIGRAM4QEQ3HPBJMU2YAZ3DTGVEAAHS24HMKQPLTZG6WDF6HU`.
- SAC deploy tx: `1b070c7a2c37495ca9fcc2ce02055adcc1dfea696896bbd31a1521af82138285` (invoke_host_function, 2026-12-22T17:21:22Z).
- 10 TUSD minted to the agent wallet and each of the 3 demo wallets; trustlines open for publisher + all payers.
- This is a **demo/test asset we issued**, NOT official Circle USDC. It is used only to prove the x402 pay-per-page flow on testnet.

## D-010 — Reuse `@x402/stellar` primitives for protocol fidelity
**Context:** Auth-entry construction (client) and facilitator verify/settle (fixed-point auth checks, expiry, simulation, rebuild) are subtle; the official `@x402/stellar@2.34` package implements the `exact` scheme per spec.
**Decision:** `apps/verifier` binds `@x402/stellar`'s facilitator `ExactStellarScheme` into a thin HTTP facilitator API + our receipts/stats layer. `packages/agent` and the browser use `@x402/stellar`'s client `ExactStellarScheme`. `packages/middleware` is **our own** implementation: it emits the 402 (`x402Version:2`), validates tokens, enforces idempotency, and delegates verify/settle to any facilitator URL over HTTP.
**Consequence:** Wire compatibility by construction (conformance tests assert our 402 matches what `@x402/stellar`'s server emits); our differentiation is the paywall + dashboard + agent product, not re-implementing XDR parsing.

## Assumptions log
- A-001: Testnet friendbot reachable from build env.
- A-002: `@stellar/stellar-sdk` v14+ has `rpc` + `TransactionBuilder` + `authorizeEntry` helpers needed.
- A-003: Node 24 built-in `fetch`, `crypto`, `node:test`-free (vitest).
- A-004: Testnet resets periodically; `npm run fund` restores.

## Update (final asset naming) ? supersedes the wording in D-003
**Final:** the demo asset is issued and labeled **"Test USDC (TUSD)"** with symbol **TUSD** across the code, docs, UI, and SUBMISSION. Earlier planning notes in D-003/QUEUE said "tUSDC" / "Test USDC (demo)"; the identifier `tUSDC` appears only in that historical decision text and is not used in the shipped product.
