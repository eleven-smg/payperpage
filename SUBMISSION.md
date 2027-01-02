# PayPerPage — Submission

**Stellar Hacks: Full Orbit** · v1.0 · updated 2027-01-01

> Status: **v1.0 — working product proven on Stellar testnet.** The full 402 → sign → verify →
> settle → unlock loop settles real Soroban SAC transfers (see §On-chain evidence and
> §Verification). Reproduce with `pnpm run setup && pnpm run e2e`.

## TL;DR

PayPerPage is x402 pay-per-page for publishers: a drop-in Express/Next.js paywall middleware, a
human + agent reader experience, an autonomous agent CLI + MCP tool, and a publisher dashboard —
settling real Soroban SAC transfers of a clearly-labeled test asset (**Test USDC (TUSD)**) on
Stellar testnet through a self-hosted x402 facilitator. A real Soroban receipt-registry contract
is also deployed and exercised on testnet.

## Links

| Item | Value |
|---|---|
| Repo | <https://github.com/eleven-smg/payperpage> (public, default branch `main`) |
| Live demo | <https://payperpage-stellar-demo.onrender.com> (Render Free web service, verified 2027-01-02: prod pages 200, unpaid 402 challenge, live testnet payment settled, dashboard CSV; GitHub Actions keepalive loops pinging every ~4 min; local `pnpm run judge` also works) |
| Demo video | [`demo-video.mp4`](./demo-video.mp4) — 110 s, 1920×1080 H.264/AAC, narrated; CDN mirror <https://cdn.jsdelivr.net/gh/eleven-smg/payperpage@main/demo-video.mp4> |
| DoraHacks BUIDL | <https://dorahacks.io/build/57816> |
| DoraHacks proof JSON | [`docs/submission/dorahacks-submission.json`](./docs/submission/dorahacks-submission.json) |
| DoraHacks screenshot | [`docs/submission/dorahacks-buidl.png`](./docs/submission/dorahacks-buidl.png) |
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

> The official testnet USDC SAC (`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`) is
> supported via `ASSET_MODE=official`, but Circle's faucet is a reCAPTCHA web form with no API,
> so the demo runs on our own clearly-labeled `TUSD` asset. All transfers below are real on-chain
> Soroban SAC transfers on Stellar testnet.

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

### PayPerPageRegistry Soroban contract (new real testnet contract)

Source: [`contracts/registry/src/lib.rs`](./contracts/registry/src/lib.rs) · artifact:
[`contracts/registry/payperpage_registry.wasm`](./contracts/registry/payperpage_registry.wasm)
(2,711 bytes) · machine-readable record: [`evidence/contracts.json`](./evidence/contracts.json).

| Field | Value |
|---|---|
| Contract ID | `CCNMTUOWOOA2IF6CNRD3EQNOLLTDL75VCAXABWWF7NKNSS35GO2PTHJL` |
| WASM hash | `bcb26c0c82442b7fe53829dc054072e0f3e1ddca06d3205116ba923e08be4deb` |
| Upload WASM tx | `b2c99973cbe4d1b8bc4cfa11352cee66d9c89e6ff4ea231d7297ec0a4c995755` (ledger 6557182) |
| Deploy contract tx | `188098865c9bd4aafe60344548f05bb430f3c89c85a4a122950f328fb697403b` (ledger 6557184) |
| `record()` tx | `9d7eaf9367b9c7b5b9287f312335dab31ffccf9b0eb6ecb6eee8ac3e2b613fe8` (ledger 6557192) |
| Reads | `count()` = `1`; `get(1)` returned the stored receipt |

`record()` anchored a real settlement (`5813bb26…`, 300000 atomic TUSD, article
`the-economics-of-pay-per-page`) and returned receipt id `1`. `get(1)` returned:

```json
{"amount":"300000","ledger":6557192,"pay_to":"GCEQ2ZXB6CSHJHB3ER3EGAN2LVZQMAKSXTUGSE6SOF2THPIP6UTZDWWO","payer":"GB34TW3WRME4CPUW4XFDKN7CMUHGTJQKYVR2QUB4MOSUICO2JXJ3KQDE","slug":"the-economics-of-pay-per-page","tx_hash":"5813bb26ce054309a51c60d6eb87189bf540d9431bd3bdf7c110c63b0eeab1a2"}
```

The contract is an optional audit log; the v1.0 facilitator still writes receipts to its JSON
store automatically. Automatic anchoring from the facilitator is a documented next step.

### Settlements

Latest `pnpm run e2e` run (committed in [`evidence/e2e-evidence.json`](./evidence/e2e-evidence.json),
generated `2027-01-01T13:36:48.554Z`) settled two real testnet payments:

| # | Article | Client | Amount (TUSD) | Tx hash | Ledger | Explorer |
|---|---|---|---|---|---|---|
| 1 | what-agentic-commerce-looks-like-in-2026 | human (demo wallet) | 0.03 | `f4b8b042417e3102aa14a0505d09021fd935054e70b2411c6aa38293f481811d` | 6557381 | [stellar.expert](https://stellar.expert/explorer/testnet/tx/f4b8b042417e3102aa14a0505d09021fd935054e70b2411c6aa38293f481811d) |
| 2 | the-agentic-web-needs-micropayments | agent (`@payperpage/agent`) | 0.02 | `ef90cd70705e416a84476658af06f68217f4cbcfe70b04ffaa841a0168970442` | 6557387 | [stellar.expert](https://stellar.expert/explorer/testnet/tx/ef90cd70705e416a84476658af06f68217f4cbcfe70b04ffaa841a0168970442) |

An earlier verified run (`1c8471d7…6f11` / `8ed53a62…dd79`, 2027-01-01T13:11:15Z) is archived
in [`evidence/e2e-history.json`](./evidence/e2e-history.json) so its hashes stay re-verifiable.

Replay of the same payment is rejected with `409`, and the issued paywall token grants a free
re-read (`200`).

**All referenced transactions:** `pnpm run verify-evidence` checked every hash in the store,
current and historical e2e evidence, and contract deployment records against
`horizon-testnet.stellar.org/transactions/:hash` and wrote [`evidence/tx-hashes.json`](./evidence/tx-hashes.json).
Result: **23/23 unique transactions confirmed successful** — 19 settlement payments, 1 TUSD SAC
deploy, and 3 registry contract transactions (upload, deploy, record). Each row includes ledger,
closed-at timestamp, fee and explorer URL.

## Run instructions

```powershell
git clone <repo> payperpage
cd payperpage
pnpm install
pnpm run setup            # generates keys, funds on testnet, deploys/verifies asset, seeds articles
pnpm run judge            # boots verifier + web, prints walkthrough
pnpm run e2e              # optional: fresh real-testnet settlement proof
pnpm run verify-evidence  # optional: re-verify all referenced tx hashes on Horizon
```

See `README.md` for the 5-minute judge walkthrough and architecture.

## Verification & evidence

| Check | Result |
|---|---|
| Unit + integration tests (`pnpm test`) | **62 passing across 5 files** (core 19, middleware 15, verifier 14, agent 8, web 6) |
| Typecheck (`pnpm -r typecheck`) | clean across 5 packages |
| Build (`pnpm -r build`, incl. `next build`) | green |
| Real-testnet e2e (`pnpm run e2e`) | **PASS** — human + agent settle, replay→409, token re-read→200 |
| Horizon verification (`pnpm run verify-evidence`) | **23/23** unique transactions successful |
| Registry contract | built to WASM, deployed, `record()` tx confirmed, `count()`/`get(1)` read-back verified |
| Web runtime smoke (prod build) | 2027-01-02 on Render: `/`, `/article/:slug`, `/dashboard` HTTP 200; `/api/content/:slug` HTTP 402 with public `resource.url`; live payment HTTP 200 and tx confirmed on Horizon; CSV export includes receipt |
| DoraHacks BUIDL | #57816, application 63576, status 4, track 4848; proof JSON + screenshot captured. The stored BUIDL demo URL points to the retired 2027-01-01 tunnel and still needs a signed-in update to the Render URL |
| CI (`.github/workflows/ci.yml`) | install → typecheck → build → test (unit) |
| Secrets audit | `.env` never tracked; only fake test fixtures match secret patterns |

## Hosting note (Render Free, 2027-01-02)

The live demo runs on a Render Free web service (`srv-dcsghl7lk1mc739ncgcg`) in a separate Hobby
workspace, with no card. Build command: `corepack enable && pnpm install --frozen-lockfile &&
pnpm run build`. Start command: `bash scripts/render-start.sh`, which seeds the article catalog,
starts the verifier on loopback `127.0.0.1:4000`, and starts Next.js on `0.0.0.0:$PORT`. `WEB_URL`
is set to `https://payperpage-stellar-demo.onrender.com`. All secret values from the ignored `.env`
are stored only as Render environment variables.

The Render free instance has an ephemeral disk and sleeps after 15 minutes without traffic. On each
cold start the startup script recreates the JSON store with the five articles; the service takes
about 1 minute to wake. Two GitHub Actions keepalive workflows in `eleven-smg/trustlayer`
(`.github/workflows/keepalive.yml` and `keepalive-b.yml`) run chained 5h45m loops that ping the
root URL every ~4 minutes to keep it awake (GitHub cron alone was unreliable).

Current live deployment facts (2027-01-02): TUSD SAC
`CAXVE4YH3IFRFAD2RBOV6LB2JMYMBH4VVBCASUOTAATOHU3AIOFGPK2F`, publisher
`GDNKEOPGHF3TAPHH2XYISGIH66WD42BZCCQWH4DEC2G3WBA2BE5YDZBP`, facilitator
`GCRUVY3HCCSRDGO5HJDYNZHIIKWRGPK6J4WIBIKPUCBKB37MRS3KBGCF`. A live browser-wallet payment through
`POST /api/pay/the-agentic-web-needs-micropayments` returned HTTP 200 and testnet tx
`7347383a24c3c18e756b94a79b052dfd307b69c7793640525f7d1ddda2c7b3a6` (Horizon `successful: true`,
ledger `6575310`); `/api/dashboard/export.csv` returned HTTP 200 and included that receipt. Earlier
evidence below was recorded against the previous 2027-01-01 testnet setup and an ephemeral tunnel;
those tx hashes remain historical testnet proof but use a different TUSD SAC. The DoraHacks BUIDL
still needs its demo URL updated to this Render URL (requires a signed-in DoraHacks session).

## Limitations

See README → Limitations. Summary: testnet only; demo asset label; attribution of human/agent is
header+UA best-effort; JSON-file store; facilitator sponsors fees and is trusted for receipts in
v1 (receipts carry independently verifiable tx hashes); registry contract is deployed and exercised
but not yet called automatically by the facilitator; demo browser wallet is embedded testnet-only.

## Human-only follow-ups

- **Hosting:** Render Free web service is live (no card, separate Hobby workspace, ephemeral disk, idle sleep after 15 minutes, external cloud keepalive loops pinging every ~4 minutes). There is no paid always-on SLA or custom domain.
- **Official testnet USDC:** Circle faucet is reCAPTCHA-gated; demo uses labeled `TUSD`;
  `ASSET_MODE=official` points at the official SAC.
- **Production browser wallet:** swap the embedded testnet demo key for Freighter / Stellar
  Wallets Kit behind the existing adapter seam.
- **Automatic registry anchoring:** call `record()` from the facilitator after settlement when
  operational keys are configured.
