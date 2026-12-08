# COP By product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Customers who hold Stellar USDC and need wallet transfers or local payments. For the proposed CoDi pilot, one invited Mexican business creates MXN-priced collections; a designated operator settles the bank leg manually.

## Product Purpose

Let people receive, send and spend Stellar USDC through the existing embedded Cavos wallet, with clear progress and a shareable receipt. Extend the product with merchant collections without rebuilding the wallet.

## Operating Context

The merchant enters pesos, generates a collection QR and sees net proceeds. A COP By customer scans, reviews the automatically calculated USDC amount and applicable external fees, then signs. The merchant default selects USDC or MXN receipt and is copied into each order. In the MXN pilot, an operator pays the CoDi QR from a bank account and manually confirms receipt before escrow release to a separately controlled external wallet.

## Capabilities and Constraints

- Existing Stellar wallet, transfers, bank payment flow, activity and receipts are implemented. Merchant/escrow collections are being qualified; they are not live.
- Requested 100 MXN means 100 MXN net for MXN settlement. No merchant-side manual dollar conversion.
- COP By collection fee/FX markup target zero. Applicable external fees are added once to the customer's displayed total before acceptance.
- Reuse Pey for bank registration/QR generation and Trustless Work for escrow. Neither is an automatic bank-payout capability in this pilot.
- No open operator marketplace or dispute UI. Funded recovery still requires a tested signed protocol path.
- Pods remains isolated and is not deployed as part of this work.
- FX source is CoinGecko's existing integration under review; commercial rate commitment, limits, recovery roles and mainnet readiness remain explicit open decisions.

## Brand Commitments

Keep COP By, Spanish operational copy, existing wallet navigation and the committed design system. This is an extension, not a visual identity replacement.

## Evidence on Hand

Code, current wallet UI, existing tests, and the CoDi draft in `docs/architecture/codi-pilot/`. Real pilot evidence is collected separately from simulated prototype content. Do not invent bank receipts, user counts, deployed escrow ids or successful signing claims.

## Product Principles

- Merchant thinks in pesos; the app handles conversion.
- Show net proceeds and complete payer cost before signing.
- Distinguish funding, bank confirmation and release.
- Resume uncertain payments instead of duplicating them.
- Keep signatures with their wallet owners and bank/personal data off chain.
