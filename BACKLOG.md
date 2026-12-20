# Backlog (post-v1.0)

Scope frozen after P0. Nothing here is in v1.0.

## Stretch (only after v1.0 is green)
- **MCP server package** (`@payperpage/mcp`) exposing `fetch_paid_url` tool for Claude/Desktop/Cursor — stretch in P3.
- **OpenAI/Anthropic tool example**: "paid content fetcher" tool definition and sample loop.
- **Freighter / Stellar Wallets Kit adapter** for the browser paywall (real user wallets, not just demo pool).
- **Pay-what-you-want** and **per-paragraph pricing** (tiered 402 accepts).
- **Payout sweep**: publisher-initiated transfer from collection address to cold address / fiat off-ramp via Stellar Anchors (SEP-24/31).
- **Session / subscription bundles**: MPP-style pre-paid channel for high-volume agents.
- **Publisher onboarding self-serve**: create account, paste snippet, get payTo.

## Non-goals (explicitly never in v1.0)
- DRM / anti-piracy / text watermarking
- Fiat payouts / KYC
- WordPress plugin, Ghost plugin
- Mainnet deployment
- Production-grade facilitator hardening (rate limits, channel accounts, monitoring)

## Later hardening (if productionized)
- Postgres/SQLite store, Redis nonce cache
- Multi-facilitator failover + reputation
- Webhook events (`payment.settled`) for publishers
- On-chain event indexing instead of facilitator-trusted receipts
- Rate limiting, abuse and crawler management
- OpenAPI + SDK generation, public npm publish, hosting
