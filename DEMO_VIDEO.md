# PayPerPage — Demo Video

**Delivered:** [`demo-video.mp4`](./demo-video.mp4) — 110 s, 1920x1080, 30 fps, H.264 + AAC, narrated with Windows SAPI voice "Zira", recorded with the `demo-video` skill (Playwright + auto red box/arrow highlights + burned-in captions).

Sections covered (9 recorded steps):
1. Landing page — x402 pay-per-page pitch and how it works.
2. Click "The Economics of Pay-Per-Page" article.
3. Live 402 challenge — scheme exact, stellar:testnet, fees sponsored, price/asset/payTo.
4. Click "Pay $0.05 & unlock" — demo wallet signs, facilitator settles on testnet (real tx `277435d2...a7cb`).
5. Unlocked article with real transaction hash banner.
6. Dashboard — live earnings, payments, views, human-vs-agent split.
7. Recent receipts with explorer links (human + agent rows).
8. Real autonomous agent CLI output card — command, paid JSON and real testnet tx `7ad82169...045e` (plus fresh e2e agent tx `be08f81e...49dd`).
9. Outro — repo and live demo URL.

The recording used `http://localhost:3000` for speed while the same production build was served publicly through the tunnel; the payment shown is a real Stellar testnet settlement.

## Original script

## Shot list

### 0:00 – 0:15 · Hook (home page)
- **Visual:** Demo blog home. Slow scroll over the 5 article cards.
- **VO:** "Publishers today choose between ads and subscriptions. But what if a reader — or an AI
  agent — could just pay a few cents for one article? This is PayPerPage: pay-per-page publishing
  on Stellar, using the x402 protocol."
- **On-screen text:** `No subscriptions. No ads. Pay cents per article.`

### 0:15 – 0:35 · The problem in one line (optional title card)
- **Visual:** Title card: `402 Payment Required → sign → settle → unlock`.
- **VO:** "x402 turns HTTP's oldest ignored status code into a purchase signal. Any client that
  understands a 402 can buy access and pay on-chain."

### 0:35 – 1:20 · Human pays per page
- **Visual:** Click article #1 ("The economics of pay-per-page"). Show the paywall card.
- **VO:** "The route is protected by a few lines of middleware. Unpaid, it answers 402 with a
  machine-readable price — here's the live challenge: scheme exact, network stellar:testnet, the
  asset, the pay-to address, and fees sponsored by the facilitator."
- **Action:** Click **Pay & unlock**.
- **VO:** "One click. The embedded demo wallet signs a Soroban transfer authorization entry — the
  reader never pays a network fee."
- **Visual:** Article unlocks; green banner with the **tx hash**. Click the hash → stellar.expert
  testnet shows the confirmed transfer.
- **VO:** "The facilitator verified and settled it on testnet. Real transaction hash, publicly
  verifiable. Re-reading is free via a paywall token."

### 1:20 – 1:55 · An AI agent pays autonomously
- **Visual:** Terminal. Run:
  `pnpm agent fetch http://localhost:3000/api/content/the-agentic-web-needs-micropayments --json`
- **VO:** "Now the same flow, but the buyer is software. The agent reads the 402, signs a TUSD
  transfer with its own wallet, retries, and gets the content — fully autonomous, with a spend cap."
- **Visual:** Highlight the printed `payment.txHash` and the unlocked markdown.
- **On-screen text:** `agent pays too — X-CLIENT-KIND: agent`

### 1:55 – 2:30 · Publisher dashboard
- **Visual:** Open `/dashboard`.
- **VO:** "For the publisher: total earnings, payments, views, and a human-vs-agent split. Every
  receipt carries its settlement hash. Both of our payments are here — one human, one agent."
- **Action:** Point at the split bar (1 human / 1 agent), then the receipts table; click a tx link.
- **Action (brief):** Click **Export CSV** to show the receipts ledger download.

### 2:30 – 2:45 · Close
- **Visual:** Back to home, then the architecture diagram (or README screenshot).
- **VO:** "PayPerPage: a drop-in x402 paywall for Express and Next.js, a reader experience for
  humans and agents, an autonomous agent CLI, and a publisher dashboard — settling real transfers on
  Stellar testnet. No subscriptions. No ads. Pay cents per page."
- **On-screen text:** `github.com/eleven-smg/payperpage · Stellar Hacks: Full Orbit`

---

## Recording checklist

- [ ] `pnpm run setup` completed; `.env` present; TUSD asset deployed.
- [ ] `pnpm run judge` running; both health checks green.
- [ ] Demo wallet + agent wallet hold TUSD (setup mints 10 each).
- [ ] Have a backup tx hash from `pnpm run e2e` in case a live payment is slow.
- [ ] Zoom/crop so tx hashes are legible.
- [ ] Keep it under 3:00.

## Fallback if live settlement is slow on the day

Use the pre-recorded `pnpm run e2e` output (it prints both tx hashes and the PASS line) and the
`evidence/e2e-evidence.json` artifact as the "proof" segment, clearly labeled as the automated run.