# Wallet Ramp UI Implementation Plan

> For agentic workers: use superpowers:executing-plans inline, with one final independent review.

**Goal:** Connect Gastar to TuCOP safely and prepare exact memo/M deposits signed by Cavos, preserving testnet.
**Architecture:** Same-origin wallet-authenticated browser facade calls the existing provider/service. Persist wallet challenges in D1 and one prepared transaction in encrypted operation snapshots.
**Tech Stack:** Next15/React18, Cloudflare D1/OpenNext, StellarSDK16, Cavos kit, existing Tailwind tokens.
**Spec:** docs/superpowers/specs/2026-11-27-ramp-wallet-ui-design.md

## Global constraints
No new dependencies; no production POST/deployment; no secret in client bundles; keep current network/environment; commits per logical change and push existing branch.

## Review focus
- Forged wallet/customer/header, replayed or wrong-origin/expired challenges cannot access someone else's payment.
- Repricing, memo/issuer/network mismatch and unsupported consumer fee cannot sign an old or incomplete deposit.
- Concurrent confirmation, reload and relay timeout reuse one persisted inner transaction, never a new debit.
- Account switch/logout and expired session discard stale UI responses and require fresh wallet proof.
- Pending settlement never shows paid; unknown submission remains recoverable and does not create another payment.

### Task 1: Wallet session and browser facade
Files: ramp/wallet-session.ts, wallet-api.ts, runtime.ts, migration0004, routes /api/wallet-ramp/[...path], tests/wallet-api.test.ts.
- [x] Add failing signature/replay/origin/ownership tests, using real generated Ed25519 keys and fake Horizon I/O.
- [x] Implement challenge/store/cookie validation, wallet-derived customer and narrow owned TuCOP routes; bind source/network/provider server-side.
- [x] Run ramp + D1 tests; commit.

### Task 2: Exact prepared funding and Cavos submission
Files: ramp/funding.ts, types.ts/service.ts, submit-ramp-funding.ts, tests/funding.test.ts and Stellar tests.
- [x] Add failing SDK XDR tests for M/memo, exact amounts, same-tx fee, wrong assets/networks/EVM fee and concurrent/retry preparation.
- [x] Build and checkpoint one transaction per operation, add funding prepare endpoint and validate signed payload before existing sponsored relay.
- [x] Run ramp/Stellar tests and type-check; commit.

### Task 3: Gastar form and recovery
Files: components/stellar-spend.tsx, lib/wallet-ramp-client.ts, stellar-home.tsx, component tests.
- [x] Add failing state/markup tests for holder confirmation, review, pending vs paid, unavailable testnet and recoverable attempts.
- [x] Implement existing-style forms, wallet session, fresh review and explicit signing, operation recovery and bounded polling.
- [x] Run functional/browser tests and mobile+desktop inspection once; fix material issues in one batch; commit.

### Task 4: Verification and delivery
- [x] D1 integration, HTTP smoke, tests, types and Cloudflare build; independent code/UX review and regression fixes.
- [x] Update runbook/config/doc records, verify secrets absent, push commits and clean status. No deployment/live payments.


Delivery evidence (2026-11-29): wallet proof/facade and exact funding were committed separately, followed by UI+review fixes. Initial five findings plus logout-intent/terminal-notice edges have red→green regressions; final verdict ship for the reviewed fix list. 65 ramp tests (including new staging config/policy cases), 29 Stellar/UI tests, wallet-state, D1, Next HTTP smoke, type-check and Cloudflare build pass. The UI/browser flow is fixture tested and kept on testnet; no production POST, live payment or deployment. Pods financial sandbox remains blocked by customer policy and is tracked separately.
