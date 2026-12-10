# Collection QR and payment review implementation plan

> **For agentic workers:** Use superpowers:executing-plans for this approved slice of the existing CoDi plan.

**Goal:** An invited testnet wallet scans or pastes a registered collection QR and reviews its canonical details without authorizing payment.

**Architecture:** Extend Gastar with a locally selected collection flow; leave bank payments intact. Reuse CollectionClient, Cavos access proof and POST /api/collections/resolve. A resolved order is a read-only preview, not an executable quote or acceptance. Decode camera frames locally with a lazily loaded QR decoder; always offer paste, including when camera permission is denied.

**Tech Stack:** Existing Next.js, React, Tailwind wallet tokens, Cloudflare D1 and Cavos; jsQR for local frame decoding.

**Spec:** Existing merchant collection design and architecture; the user approved QR reading and payment review on December 9. This is an extension of tasks 4 and 7 of `2026-12-07-codi-pilot-implementation.md`, not activation of its financial tasks.

## Constraints and decisions

- Work only on `feat/codi`; commit each functional change. No deployment, production changes, provider writes, funding, escrow, reservation or transfer signature.
- Retain existing palette, layout and controls. Camera access starts only on a user action; no audio or uploaded frames. Stop tracks on decode, cancel, hide or unmount, including late permission results.
- Trust the stored order resolved from the exact registered payload, never QR-encoded prices or arbitrary URLs. Authenticated invited testnet access and CSRF remain mandatory.
- Review merchant, MXN amount, concept, receipt mode, network, expiry and reference. USDC equivalent, external costs and total remain explicitly unquoted; never show a fake zero fee or a payment CTA.
- Unknown, modified, expired or closed codes fail without changing the order. No private bank fields in the payer projection; account changes and late responses must clear/ignore old reviews.
- Keep the payer surface reachable in Gastar even when banking providers are disabled. This is a read-only pilot, so an owner may review their own code for the current manual test.

## Tasks

### 1. Canonical QR resolution client

- [x] Add a bounded payload validator and CollectionClient.resolve method; preserve original registered data, reject empty/oversized input before requests.
- [x] Add client and real-API tests: stored USDC QR resolves, unknown/tampered/expired codes fail, minimal response has no wallet/bank secrets, resolution never creates orders or enables funding.
- [x] Run client and collection suites (53 and 20 passing), then commit.

### 2. Local camera reader

- [ ] Add lazy jsQR decoder and camera control with paste fallback in its parent.
- [ ] Test a real encoded QR round trip; browser-test camera permission rejection, stop/cancel/hide/unmount and late getUserMedia cleanup.
- [ ] Run relevant tests, then commit.

### 3. Payer review and Gastar integration

- [ ] Add explicit access proof, paste/scan loading/error states, canonical read-only review and expiry invalidation. Refresh only the same payload; a failed refresh must remove the previous review.
- [ ] Add a Gastar chooser between collection review and existing bank payment flow, retaining the latter's implementation.
- [ ] Browser-test valid, missing/modified/expired QR, reload and account isolation, stale response, camera cleanup, keyboard focus, mobile overflow and disabled funding. Inspect desktop/mobile captures once, fix material issues in one batch.
- [ ] Run Stellar/client, collection, TypeScript and Cloudflare build checks; get a final review, update implementation status and commit. Do not deploy.
