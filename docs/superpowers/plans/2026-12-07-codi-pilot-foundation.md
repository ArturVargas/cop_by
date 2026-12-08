# CoDi Pilot Foundation Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to execute the authorized foundation work in this chat. Steps use checkbox syntax. Product authorization on December 7 covers the testnet spike, screen design, pricing investigation and planning; it does not enable mainnet collections or deploy Pods.

**Goal:** Qualify escrow operations on testnet, produce a reviewable merchant/payer/operator prototype, validate the existing CoinGecko integration for USDC/MXN, and prepare bounded implementation tasks.

**Architecture:** Keep merchant collections inside the existing Next.js/Cloudflare app. Use a standalone, explicitly simulated prototype and a testnet-only escrow runner while adding isolated exact pricing primitives. Do not wire the new collection flow into production navigation or create live payment endpoints in this foundation.

**Tech Stack:** Existing Node 22, TypeScript, Stellar SDK, Cavos Kit, esbuild and Node test runner. CoinGecko Demo API; Trustless Work testnet API. No new application dependencies.

**Completion:** Foundation completed on `feat/codi`; the API release, Circle asset, real Cavos Vault/sponsorship and mainnet gates remain open. See the [qualification report](../../architecture/codi-pilot/qualification-report.md) and [next implementation plan](2026-12-07-codi-pilot-implementation.md).

**Spec:** [Merchant collections architecture](../../architecture/codi-pilot/architecture-v1.md), [implementation backlog](../../architecture/codi-pilot/implementation-backlog.md).

## Global constraints

- Merchant enters MXN only; conversion is automatic. A requested 100 MXN is 100 MXN net on the MXN route.
- Merchant USDC/MXN default is copied into the order and cannot change issued orders.
- COP By collection fee/FX markup is zero; no additional swap. Applicable external fees are paid by the customer, disclosed once before acceptance.
- Testnet only for protocol qualification. Never use mainnet accounts, balances, keys or API hosts in the runner.
- External operator wallet is distinct from the merchant Cavos wallet. Manual bank confirmation remains the SOW trust model.
- Keep Pods isolated on `codex/backend-pix-pods`; no production deployment or SOW document editing.
- Each logical deliverable gets its own verified commit; push the feature branch without merging.

## Review focus

1. Stale, future, missing or invalid market prices must not yield a usable preview; source timestamp, cache and quote expiry are separate.
2. A market price is not a guaranteed bank execution rate; a preview is not permission to fund an escrow.
3. Preserve merchant net with seven-decimal USDC arithmetic; charges already included by a provider must not be added twice.
4. Testnet runner evidence must distinguish real chain effects, test asset, SDK signing, actual Cavos Vault login and gas sponsorship.
5. QR expiry, repeated scans, default changes and uncertain submission must not create another sale/escrow or hide a funded payment.

## Task 1: Baseline and provider qualification

**Files:** Existing `apps/web/src/app/api/token-prices/route.ts`, public provider schemas; new `docs/architecture/codi-pilot/qualification-report.md`.

**Interfaces:** Confirm `COIN_GECKO_API_KEY` and `TRUSTLESS_WORK_TESTNET_API_KEY` by presence only. Never log values. Fix external hosts in code.

- [x] Run `node scripts/test-stellar.mjs` and `node scripts/test-ramp.mjs` from `apps/web`; record clean baseline.
- [x] Inspect existing market endpoint: CoinGecko, USD/COP only, missing current key. Verify public `usd-coin`/`mxn` timestamp response independently.
- [x] Read actual Trustless Work testnet OpenAPI, including deployment, funding, milestone, approval, release and resolution.
- [x] Record live host/status/version and boundaries without publishing credentials or full untrusted responses.
- [x] Commit evidence with the testnet task rather than a standalone configuration commit.

## Task 2: Exact reference pricing primitives

**Files:** Create `apps/web/src/lib/collections/pricing.ts`, `pricing.test.ts`, `apps/web/scripts/test-collections.mjs`; add package script `test:collections`.

**Interfaces:**
- `parseMarketReference(body: unknown, now: number): MarketReference` validates `usd-coin.mxn` and `last_updated_at` and returns source, MXN per USDC as an exact decimal string, observation and expiry times.
- `previewCollection({mxnAmount, rate, feesUsdc}, now): CollectionPreview` returns reference-only merchant amount, rounded-up seven-decimal principal, provided exact fee total, zero COP By fee and gross total. It cannot issue funding instructions.

- [x] Write failing tests for 100 MXN / 20 = 5 USDC, additive supplied fees, seven-decimal rounding, stale/future/zero/invalid prices, invalid amounts and expired reference. Run `node scripts/test-collections.mjs`; confirm missing implementation fails.
- [x] Reuse `amountToUnits` / `unitsToAmount`; use BigInt division with ceiling for monetary conversion. Do not implement unqualified escrow fee assumptions in reference pricing.
- [x] Use an explicit proposed source-age limit of 120 seconds, quote/preview lifetime of at most 60 seconds, with expiry bounded by source freshness. These timing choices must remain visible in the architecture.
- [x] Verify tests and TypeScript, plus existing Stellar/ramp suites. Commit `feat: add exact USDC MXN collection pricing previews`.

## Task 3: Testnet escrow runner

**Files:** Create `apps/web/scripts/probe-codi-escrow-testnet.mjs`, qualification report and private ignored runtime state.

**Interfaces:** `node --env-file=.env.local scripts/probe-codi-escrow-testnet.mjs`; fixed `https://dev.api.trustlesswork.com`, `Networks.TESTNET` and testnet RPC/Horizon. API key required before chain effects. Save disposable signer state outside Git with mode 0600; output only public addresses, hashes, contract ids and sanitized step status.

- [x] Build a minimal script against the observed API schemas. Use the actual unsigned envelope from the provider; verify source/network/expected operation and contract before signing.
- [x] Use isolated testnet accounts and a clearly identified test asset. Circle testnet USDC is preferred if a funding faucet is available; a self-issued test USDC probe must be labeled as such and cannot establish Circle compatibility.
- [x] Execute create → fund → mark complete → approve through the API; execute release through the explicitly separate SDK diagnostic after the API returned an inconsistent dispute error. Record canonical chain success and receiver amount; API release remains unqualified.
- [x] Execute an independent funded recovery case using the actual dispute/resolve primitives and a distinct resolver. Never describe this as a new dispute UI.
- [x] Exercise the installed Cavos `signXdr` method with disposable test control keys as a technical SDK seam check. Do not label this as Cavos Vault popup/login or live sponsorship validation; browser verification remains a separate explicit step.
- [x] On unknown result, persist ids/hashes and reconcile; do not issue a new escrow on retry. If actual API behavior differs, update the runner/report with observed contracts.
- [x] Verify network guards and canonical chain receipts; commit `test: qualify Trustless Work escrow lifecycle on testnet` only with accurate evidence of what ran.

## Task 4: Merchant, payer and operator prototype

**Files:** Create product context, `docs/architecture/codi-pilot/screens.md`, `prototype.html` and scoped supporting files as needed. Preserve `DESIGN.md` tokens and existing Spanish app terminology.

**Interfaces:** Standalone local preview with simulated order data, clearly labeled. No API keys, Cavos login, actual fundable QR or payment submission. It is not a new production route.

- [x] Merchant setup/default → Collect MXN → QR → collection progress. Clearly show full merchant net and activation state; preference changes only affect new examples.
- [x] Payer scan illustration → review with itemized fees and full USDC total → simulated signing/submission → funding/settlement/release → receipt.
- [x] Operator view shows funded order and manual bank confirmation, then role-action progress. Include failed/recovery example and no duplicate payment path.
- [x] Empty/invalid/expired states, keyboard and screen-reader feedback, 390px/mobile layout and desktop. Demo rates/fees explicitly synthetic; no false bank/chain evidence.
- [x] Render and inspect mobile/desktop once, batch fixes, and confirm at most once more. Review and document the extension without rebranding existing wallet UI.
- [x] Commit `design: prototype merchant collections and CoDi checkout`.

## Task 5: Full pilot implementation handoff

**Files:** Update architecture/backlog/qualification report; write a follow-up execution plan only for technically qualified scope.

- [x] Map prototype states and existing wallet/session/receipt components to exact future routes/modules.
- [x] Keep merchant schema/default, Pey account ownership/activation, immutable order/QR and payer reservation as independent tested tasks.
- [x] Funding plan must bind exact roles, amounts, fees, network, contract, payer and order revision; preserve unknown outcomes and canonical reconciliation.
- [x] Operator manual confirmation and approval/release need ownership proof, idempotency, durable audit and no automatic payout from a webhook alone.
- [x] Test closed/old escrow late funding, concurrent bank-only payment, receiver change, expired quote and already-incurred fee recovery.
- [x] Mainnet remains blocked until Circle asset, actual Cavos Vault/sponsor, rates accepted by operator, operational limits, role addresses and signed recovery are verified.
- [x] Mark actual completed tasks and remaining dependencies accurately; commit documentation separately from functional changes.

## Completion evidence for this foundation

Deliver a local clickable prototype and screen specification, price source and precise tested arithmetic, testnet transaction/contract evidence or exact blocking errors, and a task-by-task backlog. Do not claim a live CoDi bank payment, mainnet readiness or Cavos Vault approval based on synthetic UI or an SDK-only probe.
