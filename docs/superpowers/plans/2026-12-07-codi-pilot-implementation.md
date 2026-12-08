# CoDi pilot — implementation handoff

Date: December 7, 2026. Branch: `feat/codi`. This is the next implementation plan, not authorization for mainnet activation. Keep Pods isolated and do not change the submitted SOW.

**December 8 progress:** Owned profiles/orders and the guarded private setup API are implemented. Pey bank/QR operations are durable and locally tested; a live 1 MXN default-account QR was created without sending a payment. Accepted executable reviews/action attempts, actual wallet funding, operator settlement, UI integration and launch are pending. See [implementation status](../../architecture/codi-pilot/implementation-status.md); unchecked financial gates below remain unchecked intentionally.

**Goal:** An invited merchant creates a peso-denominated collection; a COP By customer reviews the full USDC cost and pays; durable receipts distinguish direct USDC settlement from manually operated CoDi settlement.

**Architecture:** Extend the existing Next.js/Cloudflare D1 backend with `src/lib/collections`. Reuse wallet sessions, origin/CSRF validation, exact monetary helpers, encryption and receipt infrastructure. Keep collection state independent of ramp-provider operations. No new backend, swap service or custodial key store.

**Evidence:** [Qualification report](../../architecture/codi-pilot/qualification-report.md), [screen specification](../../architecture/codi-pilot/screens.md), [architecture](../../architecture/codi-pilot/architecture-v1.md). All application paths below are relative to `apps/web`.

## 1. Close signing and pricing gates

- [ ] Fix/qualify Trustless Work's inconsistent release API with its team; retain the successful testnet contract/hash evidence. Never silently promote the diagnostic SDK path to production.
- [ ] Repeat funding/release/recovery with actual Circle testnet USDC, official protocol treasury and real Cavos Vault signing/sponsorship. Verify envelopes and Soroban authorizations survive unchanged.
- [ ] Qualify Freighter (selected by the user), prove ownership without importing its secret, and verify role signatures and receiving trustline.
- [ ] Configure `COIN_GECKO_API_KEY`. Agree operator rate acceptance, fee gross-up, refund treatment, per-order/outstanding limits and availability/deadlines before fundable quotes.

Deliverable: amend the qualification report with actual results, signer requirements and exact expected net/gross arithmetic. Unqualified fees or signers block funding; nonfinancial profile work can proceed independently.

## 2. Add owned profiles and immutable orders

**Create:** `migrations/d1/0006_collections.sql` (verify next available number), `src/lib/collections/types.ts`, `repository.ts`, `service.ts`, and focused tests. Start with owned merchant profiles, destination revisions, orders, immutable quote snapshots, action attempts and audit entries.

- [x] Reuse the verified wallet identity; enforce ownership server-side. Save default mode separately from the mode/destination copied into each order.
- [ ] Use integer centavos and seven-decimal units, unique idempotency keys, one payer reservation and at most one escrow identity per order.
- [x] Make the implemented profile/order/bank/QR state changes and audit writes atomic; retain unknown provider results. Financial attempt persistence remains in step 5; no local-storage payment record is introduced.

Validation: another wallet cannot read private fields or alter a destination; changing defaults does not change issued orders; concurrent acceptance has one winner; a failed transaction leaves no partial reservation/audit state.

## 3. Register Pey accounts and issue known QRs

**Create:** `src/lib/collections/pey/client.ts`, `accounts.ts`, `qr.ts`, with response validation and adapter tests. Use the supplied Pey OpenAPI; do not invent payout/QR-decoding endpoints.

- [x] Implement owned account registration/refresh, holder/entity/CLABE validation, omission of empty optional RFC and encrypted persistence. Live merchant account ownership verification remains a launch prerequisite.
- [x] Require canonical ACTIVE status for MXN collections. Store original Pey QR, digest, provider id, expiry and an opaque order mapping. USDC mode uses a COP By order QR.
- [x] Resolve only exact known payloads; reject modified/unknown codes without fetching arbitrary QR URLs. Keep bank data out of public order responses and chain metadata.

Validation: pending/error activation blocks MXN creation; duplicated QR requests resume one saved provider action; a tampered QR never resolves to a payable order.

## 4. Expose private collection APIs and executable review

**Create:** `src/app/api/collections/[...path]/route.ts`, `src/lib/collections/api.ts`, `quotes.ts`. Reuse `src/lib/ramp/wallet-session.ts` and existing request guards without exposing administrative ramp routes.

Proposed resources: own merchant profile, own collections, exact-QR resolve, order review/acceptance, funding preparation and reconciled status. Separate owner, payer and operator projections. Use idempotency keys on mutations.

- [ ] Cache validated CoinGecko references server-side with their source timestamps. Extend existing `pricing.ts` only after actual fee semantics are qualified; reference-only previews cannot authorize payment.
- [ ] Bind merchant net, operator proceeds, gross debit, itemized fees, rate/time/expiry, payer, destination, network/issuer, roles and order revision into immutable acceptance.
- [ ] Preserve the same payer/escrow once created. Expired terms close the unfunded order only after reconciliation; never attach a replacement escrow to it. Late deposits into historical contracts enter recovery.

Validation: stale prices, unknown fees, changed revisions and expired unsigned acceptance fail closed; changed fees require review again; cross-wallet access and replay are rejected.

## 5. Implement validated wallet funding and durable progress

**Create:** `src/lib/collections/funding.ts`, `reconciliation.ts`, and client orchestration. Reuse `src/lib/stellar` and existing Cavos provider patterns.

- [ ] USDC mode verifies the direct merchant payment and unique order linkage. MXN mode creates/validates the one escrow and prepares its qualified funding instruction.
- [ ] Inspect source, network, Circle issuer, destination/contract, exact gross amount, roles, fees and authorization before signing. Persist the signed hash/action before submission; reconcile unknown results without another debit.
- [ ] Keep pending receipts tied to durable order state after reload/logout. Never equate a wallet signature or provider acknowledgement with bank settlement.

Validation: wrong payload/asset/signer, expired quote, sponsor depletion, timeout after submission and repeated taps cannot create another payment. Reopening shows the original transaction.

## 6. Implement operator actions and signed recovery

**Create:** `src/lib/collections/operator.ts`, `recovery.ts`, restricted operator APIs and durable action records. Reuse the existing authenticated reconciliation deployment pattern; do not add public cron credentials.

- [ ] Show assigned work only after canonical funding. Operator pays the original CoDi QR using their bank, then explicitly records merchant, amount and private evidence.
- [ ] Persist bank confirmation, milestone, approval and release independently. Expected external role signs each qualified action; canonical release to the fixed receiver completes the order.
- [ ] Duplicate/uncertain bank payment freezes further payouts. A different bank payer settling first stops the unpaid operator and starts signed recovery to the original customer.
- [ ] Reconcile lost events and late funding. An unfunded expired order can close; funded/uncertain orders cannot disappear. A failed release resumes release, never bank payment.

Validation: unauthorized actor, duplicate confirmation/release, bank-only race, old-contract late deposit and offline operator preserve funds/evidence. Recovery tests assert actual net returned and disclosed costs.

## 7. Integrate the reviewed screens and unified receipt

**Create:** merchant collect, payer review/progress and operator views under `src/components/collections`. Wire navigation only behind a disabled-by-default invited-pilot flag.

- [ ] Translate the standalone prototype into existing UI tokens/components: MXN entry, full net, saved default/readiness, QR, explicit full USDC total, signing/progress and pending/final/recovery receipt.
- [ ] Reuse `src/components/stellar-receipt.tsx` and `shareable-receipt.tsx` export patterns. One receipt shows payment prominently, fees secondarily and verified chain/manual-bank provenance.
- [ ] Preserve focus/status announcements, mobile layout, expiry refresh and resumed orders. Camera permission denial offers paste; demo data must not reach real payment APIs.

Validation: immediate pending receipt after actual submission, live updates while open, one completed receipt, full image export and keyboard/mobile review. Re-run relevant existing payment suites for regressions.

## 8. Controlled launch and evidence

- [ ] Review all mainnet gates in the Web3 checklist; verify active business, operator fiat liquidity, USDC trustlines, treasury, limits, monitoring and signed recovery runbook.
- [ ] Keep the feature disabled until launch authorization. No Pods deploy or automatic TuCOP pricing changes.
- [ ] Run explicitly approved small trials; record actual attempts/successes, hashes, contracts, timing, redacted bank confirmation and participant feedback. Five payments/participants are targets, not achieved metrics.
- [ ] Commit each verified functional increment separately and push `feat/codi`. Any grant scope revision is a separate document decision.
