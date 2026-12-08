# Merchant Collect UI Implementation Plan

> Execute inline with superpowers:executing-plans. User approved point 1: connect the merchant flow to the existing backend. No funding, payer/operator screens, production flags or deployment.

**Goal:** Let an invited testnet merchant prove wallet access, save their profile/default, register or refresh their CoDi account, create a peso-priced order and display/reopen its persisted QR.

**Architecture:** Extend the existing wallet navigation with a server-gated Cobrar tab. A separate collection browser client reuses the existing Cavos message-proof format and scoped collections session; the React flow consumes only private API projections. D1 remains authoritative. Session storage holds only an unfinished create request's idempotency key/body, scoped to wallet/network, so an unknown result can resume the same request after reload. No bank data or session token is stored there.

**Tech Stack:** Existing React, Tailwind wallet tokens, Button, qrcode and Cavos. No new dependencies.

**Spec:** [Approved screens](../../architecture/codi-pilot/screens.md), [backend status](../../architecture/codi-pilot/implementation-status.md), root DESIGN.md and apps/web/PRODUCT.md. Mode: Operate; preserve the reviewed single-column prototype and existing identity.

## Constraints and review focus

- Access is explicit; opening a tab never triggers an automatic wallet signature. Logout/account switch/unmount cancels future signing and discards visible private state.
- Native labelled forms, explicit save, MXN amount entry, immutable mode/net summary, no guessed exchange rate or fee total.
- MXN requires the owned canonical ACTIVE account; registration states and uncertain outcomes cannot invite a second provider request. Mainnet remains unavailable.
- A request timeout must not create a new sale on retry/reload. Settings conflicts refresh the saved revision; bank data stays out of browser storage.
- QR display is conditional on current server shareability and local expiry; failed refresh hides the code. Copied CoDi payloads cannot be revoked by hiding the UI, and are not labelled paid.

### Task 1: Browser client and recoverable create intent

Files: `apps/web/src/lib/collection-client.ts`, its test, `apps/web/scripts/test-stellar.mjs`.

- [x] Write tests for scoped session reuse, CSRF/idempotency, wrong-wallet protection, logout guard and resumable same-key intent. Observe RED.
- [x] Implement only merchant/session/bank/order/QR methods and the bounded scoped continuation storage; no funding method.
- [x] Run the client tests and existing Stellar suite; commit the client.

### Task 2: Merchant UI and navigation

Files: `apps/web/src/components/stellar-collect.tsx`, `collection-qr.tsx`, `stellar-home.tsx`, `home-tabs.tsx`; collection API capability projection if needed.

- [x] Add the labelled profile/default form, conditional bank setup/status, MXN order form, saved order list and current QR view.
- [x] Add pending/disabled/access-denied/expired/unknown/retry states. Display merchant net in pesos and clearly state that wallet payment is still unavailable.
- [x] Add Cobrar only when server capability and wallet network permit it; retain keyboard tab behavior. Bind flow lifetime to wallet identity.
- [x] Verify in the browser against the real private API and a disposable local SQLite database; wallet proof uses disposable test keys and Pey responses are simulated.
- [x] Test create, default change, reopen/reload, unknown create/QR results, expired QR, missing storage, account switch and native form focus; inspect desktop/mobile in one batch and at most one confirmation pass.
- [x] Run type checks, affected regression suites and Cloudflare build; commit the UI.

### Task 3: Review and handoff

- [x] Run the Impeccable detector once on changed UI files, then its independent finish review and documentation handoff. Run one independent code review of the implementation slice; fix material findings with regression tests.
- [x] Document actual verification and remaining live Cavos/bank prerequisites. Verify secrets excluded, commit documentation and push feat/codi. Keep the demo/test server stopped at finish; no deploy.
