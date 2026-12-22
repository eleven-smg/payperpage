---
title: x402 on Stellar, Explained for Publishers
dek: A plain-language tour of the 402 challenge, signed Soroban authorization entries and fee-sponsored settlement — without the protocol jargon.
author: Daniel Reyes
price: 0.01
tags: x402, stellar, protocol, explainer
publishedAt: 2026-12-17
previewChars: 400
agentSummary: Step-by-step explanation of the x402 exact scheme on Stellar: 402 challenge, transfer authorization entries, facilitator verify and settle, fee sponsorship.
---
If you have ever wired a Stripe Checkout button into a website, x402 will feel familiar — except there is no checkout page and no account. The buyer is software, and the whole negotiation happens inside two HTTP requests.

Here is the first request. A reader asks for `/api/content/your-article`. Because the publisher has put a paywall in front of the route, the server answers `402 Payment Required`. The body is JSON listing what the server accepts: the `exact` scheme, the `stellar:testnet` network, the price in atomic units, the asset contract, the address to pay, and how long the offer is valid. The same JSON is echoed, base64-encoded, in a `PAYMENT-REQUIRED` header so that clients can read it without parsing the body.

The client looks at that offer and decides. If the price is acceptable, it builds a Stellar transaction containing a single call to the token contract: `transfer(from, to, amount)`. It simulates the call to discover which authorization entries the network will require, then signs those entries with the buyer's key. Notice what is *not* signed: the outer transaction. The buyer never pays a network fee and never needs a balance of XLM.

The signed transaction is base64-encoded and sent back on the retry, in a `PAYMENT-SIGNATURE` header. The publisher's middleware does not trust it. It forwards the payload to a facilitator — the verifier — asking two questions in turn.

First: *is this valid?* The facilitator decodes the transaction and checks that it has exactly one operation, that the operation invokes `transfer` on the expected asset contract, that the recipient and amount match the challenge exactly, that the payer signed the authorization entries, and that those signatures have not expired. It also re-simulates the transaction against the current ledger to make sure it would actually succeed and would move only the expected funds.

Second: *settle it.* Only after verification passes does the facilitator rebuild the transaction with its own account as the source, pay the small Stellar fee on the buyer's behalf, sign, and submit it. When the transaction is included in a ledger, the facilitator returns the transaction hash. The publisher's middleware now releases the article and issues a short-lived paywall token so the reader can reload the page without paying again.

Two details make this practical. The first is fee sponsorship: because the facilitator pays the network fee, a reader can start with zero XLM and still buy an article. The second is price granularity: any SEP-41 asset works, so prices can be as small as one ten-millionth of a dollar.

The whole exchange takes a few seconds and one on-chain transfer. No card networks, no chargebacks, no minimum ticket size — just a status code that has been waiting thirty years for software to take it seriously.
