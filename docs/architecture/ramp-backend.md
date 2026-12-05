# Modular Stellar → PIX backend

Date: 2026-11-27. Branch: codex/backend-pix-pods. Operational details and current resources: ramp-runbook.md.

## Confirmed scope
USDC from a Cavos Stellar wallet pays BRL via PIX. Pods and TuCOP implement the same operation service; TuCOP uses pay with the integrator’s own verified provider account. Signing stays on the user's device. This branch builds private integration APIs and an official sandbox runner; a separate wallet-proof browser facade now exposes the TuCOP flow behind a disabled-by-default capability gate. It does not enable live funds.

## Architecture
Next.js Route Handlers on Cloudflare/OpenNext with Cloudflare D1 persistence. D1 replaces the initial unused ramp Postgres implementation to respect the user's all-Cloudflare hosting choice. No remote ramp data needed migration. The legacy Celo APIs keep their separate Neon dependency.

The provider id is stored on each operation, so changing the default cannot reroute in-flight payments. A small provider interface handles quotes, funding instructions, status and webhook verification. TuCOP prepares a payment only at acceptance; quotes alone never expose executable funding. TuCOP is disabled unless explicitly configured for the matching key/network environment. Mock returns simulation-only instructions with no executable destination. Official pBRL sandbox uses a separate test client because its Base Sepolia chain, token, decimals and settlement mechanics differ from Stellar.

The private API uses server-only Bearer RAMP_INTERNAL_API_TOKEN and a trusted X-Ramp-Customer-Id. This is an administrator integration principal, not end-user authentication. The browser facade proves Stellar wallet control with a single-use Cavos-prefixed signature, derives customer ownership and uses an origin/CSRF-bound session; it does not claim to verify a Cavos identity JWT. Never put the integration token in a browser.

## Data and sources of truth
Pods owns KYC, currency capability, limits, quotes and canonical settlement status. Stellar owns actual funding. D1 owns application idempotency, operation snapshots, audit revisions, KYC ownership associations, customer-owned TuCOP destination confirmations and webhook inbox. A reported hash or ACTION_UPDATE success is not evidence of payout; query the quote status.

Stellar money uses exact string/BigInt amounts with seven ledger decimals; BRL has two. pBRL sandbox uses eighteen decimals and independent bounds. Preserve exact quote amount, fees, expiry and destination. Pods requires explicit thirdParty; TuCOP pay uses locally owned and explicitly confirmed third-party destinations. Do not adapt another network's bytecode into an invented Stellar operation.

D1 stores encrypted operation snapshots with AES-256-GCM, bound to customer/operation id. HMAC keys derived from the encryption key protect idempotency and identity fingerprints. CAS revisions plus SQLite triggers make snapshot writes and audit appends atomic. Attempt timestamps rotate work queues even when provider queries fail. No runtime DDL or memory fallback.

Hosted KYC reserves a unique customer/applicant/wallet binding before POSTing to Pods. CPF/email are not persisted. Store keyed fingerprints, encrypted wallet and unique provider profile id; verify the provider wallet before releasing any verification bearer link. Status/reset/limits look up the profile from the owning principal. Retry the same session request using Pods' CPF idempotency; never silently replace an existing profile/wallet. KYC links remain transient, uncached and unlogged.

## State and event handling
States: quoting, quoted, awaiting_funding, funding_reported, processing, paid, refunded, expired, failed, needs_attention. Reserve before provider quote creation. Unknown timeout outcomes are retained without automatic duplicate requests. Pending observations cannot reopen funding after processing, and stale observations cannot downgrade paid/refunded states. Later confirmed refunds are allowed.

Canonical fulfilled is paid even if the bank receipt has not arrived. For Pods expose receiptPending, retain original/refund PIX ids independently and keep the first observed values. Failure codes remain separate from creation/transport errors.

Signed webhooks are authenticated over raw bytes, replay-bounded and durably deduplicated before acknowledgement. They enqueue canonical status reconciliation. Pods does not automatically retry webhook delivery, so scheduling/polling remains required; this branch does not publish a scheduler.

## TuCOP own-account pay

TuCOP authenticates with a server API key, without per-user Party-Session or Pods KYC. Preflight reads /consumer and /ramp/parties/me to check the key environment, pay and business KYC/terms/currency endorsement. The updated production key passed those read-only checks on 2026-11-27 (pay, KYC approved, terms accepted, pix_offramp approved, unrestricted). This does not establish a completed Stellar payout; no production POST was sent.

Destination registration supports BRL PIX (recipient name and CPF/CNPJ), COP Bre-B and MXN SPEI (18-digit checked CLABE and holder name, no address). Each customer has an encrypted D1 mapping and a confirmation tied to the displayed holder revision. Provider-global confirmation does not authorize another customer's payment. The quote uses the destination fiat amount; USDC source/fees are exact strings. SPEI has a separate 35,000 MXN monthly cap per wallet/network (UTC acceptance month), enforced atomically in D1 before the first funding XDR is returned. Used and reserved amounts are separate; provider settlement truth is always persisted. The authenticated /api/wallet-ramp/spei-quota route returns the current allowance.

Acceptance reserves an attempt before POST /ramp/payments and uses payment:<local operation UUID> across retries. Persist the returned provider payment id before its follow-up GET so canonical reads recover without mutable onboarding checks. Only a canonical creating state resumes the exact same POST/key/body, inside the same 23-hour safety window. Unknown outcomes without an id retry only inside a conservative 23-hour window, below TuCOP's 24-hour idempotency retention. Account/trustline and total balance are checked before the first payment creation. No transaction is signed or broadcast by the backend.

Before exposing funding, GET the latest payment. This includes idempotent replays of quote creation. Validate Stellar network, Circle issuer, exact current deposit amount, G address + memo and optional matching M address. Consumer fee/wallet remain separate metadata; a 0x commission wallet is not converted into an invented Stellar payment. Nonfundable statuses can contain null deposit/amount fields and still reconcile safely. Public funding stops after a reported hash, processing or the conservative 28-minute cutoff; provider status remains authoritative for actual cancellation/refund.

TuCOP webhooks use Standard Webhooks, distinct from Pods: raw bytes, decoded whsec_ key, webhook-id/timestamp/signature, signed id match, five-minute replay window. Events only enqueue canonical GET reconciliation; no webhook body directly changes payout state.

## Readiness boundaries
- Dedicated D1 staging database and migrations exist. No production Worker deploy or production D1 binding was added.
- API key accepted a limits query at api.pods.finance; sandbox confirmation route returned404 there. The separate staging host was confirmed on 2026-11-29; KYC scenarios passed there. Pods fixed the staging customer policy on 2026-11-30; the sandbox runner subsequently completed pBRL mint/burn, four failure codes, duplicate confirmation rejection and payer-mismatch refund.
- Hosted KYC requires account enablement and return URL allowlisting. The current currency-unlock schema is USD-only; hosted BRL readiness is checked through brlaEnabled.
- Stellar token identifier, KYC wallet support, mainnet funding response and third-party payout support need credentialed validation. Keep live Stellar disabled.
- BR Code amountOut pricing and abnormal/late funding need an explicit product flow before advertising them.
- Production enablement/review of the wallet-proof facade, production secrets/database, scheduled reconciliation and real-corridor verification remain prerequisites for live customer payments.

## Primary sources
- https://admin.ramp.tucop.xyz/docs/own-provider-account
- https://admin.ramp.tucop.xyz/docs/payments#usdc-on-stellar
- https://admin.ramp.tucop.xyz/docs/destinations
- https://admin.ramp.tucop.xyz/docs/webhooks
- https://admin.ramp.tucop.xyz/docs/api-reference
- https://docs.pods.finance/guides/kyc/pods-hosted
- https://docs.pods.finance/guides/kyc/sandbox
- https://docs.pods.finance/guides/ramp/overview
- https://docs.pods.finance/guides/ramp/quotes
- https://docs.pods.finance/guides/ramp/status
- https://docs.pods.finance/guides/ramp/sandbox
- https://docs.pods.finance/guides/webhooks
- https://docs.pods.finance/openapi.yaml
- https://developers.cloudflare.com/d1/worker-api/prepared-statements/
- https://opennext.js.org/cloudflare/bindings


Wallet UI delivery on 2026-11-29: Gastar now uses /api/wallet-ramp, keeps all provider/admin secrets server-side, and signs one persisted classic Stellar inner transaction only after user review. Account/logout generation cancels signing before async cleanup and immediately before relay submission. Canonical provider state remains the payout source of truth. See the runbook for endpoint/session/recovery details and simulated browser verification.

Pods staging update: https://staging-api.pods.finance and a dedicated sandbox key passed preflight and hosted KYC approval/rejection/reset scenarios. The initial SANDBOX_CUSTOMER_RESTRICTED quote blocker was resolved by Pods and verified on 2026-11-30: the full pBRL runner passed and independent Base Sepolia receipts confirmed mint/burn and the refund transaction. This establishes sandbox pBRL settlement, not the Stellar financial corridor. Test runner isolates staging from PODS_API_KEY and respects the observed 10-per-minute budget. The business account merge and production hosted-KYC enablement/return allowlist remain provider/user decisions.


## Pods Stellar envelope contract (branch only, 2026-12-02)

Pods is an optional PIX alternative, with independent hosted KYC and authenticated /api/wallet-ramp/pods routes. G/M identities stay distinct strings; browser signing uses classic G. Validate original xdrUnsigned against public CircleUSDC, gross amount, M destination, memoID, expiry and source sequence. Persist exact envelope/hash before signing and submit unchanged to Horizon. No rebuild, second commission, fee bump or EVM execution. Source-account reserves use current Horizon ledger data. Fees preserve raw units and denomination; net BRL comes from tokenOut.amount. The public projection hides unsignedXdr until preparation persists.

Receiptless fulfilled remains processing until a PIX receipt appears, because the team distinguishes opening the payout from completion. Keep provider truth, receipt IDs and recovery. This integration is intentionally not deployed or enabled in production, per user instruction; the runbook records prerequisites and tests.
