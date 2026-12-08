# COP By merchant collections and CoDi pilot — architecture v1

Date: 2026-12-07. Status: **design draft for review, not an implementation or deployment approval**.

## Intent and SOW alignment

Extend the live Stellar wallet with a merchant **Collect / Cobrar** flow. A merchant creates a collection with an MXN amount; a customer scans it in COP By, reviews the USDC cost, and signs. The merchant's default selects USDC or MXN settlement. Each collection copies that selection, so later preference changes affect new collections only.

**Merchant experience:** the sale is always priced and entered in MXN. The app calculates and displays any USDC equivalent automatically; the merchant never manually converts pesos to dollars or enters a USDC amount to create the sale. For MXN settlement, a 100 MXN collection promises 100 MXN net to the merchant, not 90 MXN after deductions. For USDC settlement, show the exact quoted USDC equivalent as a secondary value and make clear that its future MXN market value is not guaranteed.

The locally prepared final SOW requests USD 5,000 for December 16, 2026–January 14, 2027. Its three deliverables are Soroban escrow integration, an operated CoDi flow, and pilot evidence. Target: five controlled payments with five participants at one business. Product background metrics from another implementation must remain separate from Stellar pilot results.

Merchant setup and USDC settlement were added during design. They expand the earlier SOW description; the published grant document has **not** been modified. Proposed scope is one invited business and one operator for this sprint, with general merchant self-service deferred. The USDC route must not displace the escrow/CoDi deliverable. Approve any scope change with the Chapter Lead before changing the grant commitment.

## Confirmed decisions and proposals

| Decision | Status |
| --- | --- |
| Merchant creates the amount-specific QR; customer scans in COP By | User-confirmed |
| Merchant can receive USDC or MXN and stores a default preference | User-confirmed |
| Merchant enters and tracks sales in MXN; the app calculates the USDC equivalent | User-confirmed |
| Preserve the merchant's full collection amount; target zero COP By collection fee, no COP By FX markup or extra swap | User-confirmed product direction |
| Add applicable external fees to the payer's reviewed final total; do not deduct them from merchant proceeds | User-confirmed; no collection-fee subsidy assumed |
| Use the existing Cavos wallet infrastructure; use Pey for CoDi account registration and QR generation | User-confirmed direction; live integration untested |
| One operator manually pays and confirms the banking leg; external operator wallet receives escrow USDC | Previously confirmed for the SOW pilot |
| Copy the default into an immutable per-order settlement snapshot | Proposed implementation rule |
| Direct Stellar USDC payment for USDC settlement; escrow only for MXN settlement | Recommended approach, pending design approval |
| One invited business, one operator, five pilot participants | SOW baseline; proposed boundary for expanded merchant flow |
| No per-order settlement override in the first UI | Proposal; change the default before creating the next order |

## Approaches

| Approach | Benefit | Cost / limitation | Recommendation |
| --- | --- | --- | --- |
| Shared collection/order model, direct USDC settlement, escrow-backed MXN settlement | Reuses the wallet and gives each route a concrete purpose | Two settlement implementations and explicit receipt evidence | Recommended draft |
| Escrow for both modes | Similar contract lifecycle for every sale | Extra signatures, fees, release authority, and recovery for a simple USDC payment | Not recommended for pilot |
| Separate merchant service and new wallet stack | Independent deployment and broader commerce scope | Duplicates authentication and operations before demand is proven | Deferred |

## Components and boundaries

Use the current Next.js/OpenNext application and Cloudflare D1. Add an internal merchant-collections module, not another backend. Reuse wallet proof sessions, CSRF/origin validation, exact monetary arithmetic, encrypted persistence patterns, transaction tracking, and receipt primitives. Existing ramp tables and bank-provider state machines remain separate: a CoDi escrow is not a TuCOP or Pods quote.

```mermaid
flowchart LR
  M[Merchant: Cobrar] --> A[COP By API]
  U[Customer: Scan and review] --> A
  O[Operator: manual settlement] --> A
  A --> D[(D1: orders, snapshots, audit)]
  A --> P[Pey adapter: register account and create CoDi QR]
  A --> T[Trustless Work adapter: escrow actions]
  U --> W[Cavos: customer signature]
  W --> S[Stellar: USDC and Soroban escrow]
  O --> B[Bank app: pay merchant CoDi QR]
  O --> X[External wallet: operator signatures]
  X --> S
  P --> R[Reconciliation service]
  S --> R
  R --> D
```

Adapters describe external capabilities and validate responses. Domain rules belong to the collection service. Scheduled refreshes and authenticated webhooks invoke that service; neither directly declares an order paid from an unverified callback.

## Merchant setup and preference

1. Sign in with Cavos and prove wallet control through the existing server session.
2. Create one pilot business profile owned by that identity. Display name is separate from the bank account's legal holder name.
3. Select **Receive USDC** or **Receive MXN** as the default. Do not silently choose a platform default.
4. For USDC, verify the merchant's current Cavos Stellar account and correct USDC trustline. A receiving wallet change is not part of this pilot UI.
5. For MXN, collect holder name, alias, validated CLABE, and PERSON/BUSINESS; RFC is optional. Server calls Pey `POST /bank-account`. Map the response to the owner and poll `GET /bank-account/{id}` until ACTIVE. Do not label pending registration as ready.
6. A default can be saved while account activation is pending, but MXN collection creation is blocked until readiness checks pass. Expose registration state in the merchant view.
7. Default changes are versioned. Existing issued orders keep their mode, bank-account revision or wallet, and quoted terms.

Pey account activation is registration for CoDi, not proof of our customer's legal identity or account ownership. The pilot uses an invited business whose account is manually checked by the operator. Broader onboarding requires a separate verification policy.

## QR and order identity

**USDC mode:** show a COP By collection QR that resolves to an opaque order reference in our app. It is not a CoDi payment request and is not advertised as payable by Mexican bank apps. The merchant's primary price is always MXN; the app calculates the equivalent and a customer accepts a time-bounded USDC quote before any transfer.

**MXN mode:** generate the actual CoDi QR through Pey, explicitly passing the merchant's ACTIVE `bankAccountId`, amount, concept, expiration, and an opaque order reference in metadata. Store the returned QR string, hash, and provider QR id. A COP By scan recognizes a registered QR and loads our saved order. It does not assume the bank data can be decrypted from arbitrary CoDi payloads. Match the complete stored payload/hash, not just an untrusted editable identifier. Unknown QR codes are unsupported for this pilot.

Pey QR codes can be paid repeatedly before expiry. Local single-use order constraints do not cancel a QR at Pey or prevent another bank app from paying it. One order may accumulate multiple external payment observations; only one settlement completes the sale. Additional or ambiguous bank payments enter manual exception handling and cannot authorize additional USDC releases.

An MXN order could be paid directly by a bank app without a COP By customer. Such a payment has no associated escrow entitlement. Display this truthfully; do not create USDC obligations or count it as a Stellar pilot payment. Handling races between such a payment and escrow funding must be tested before exposing live collection QRs.

Proposed pilot rule: if a different bank payer settles the QR before the assigned operator pays, stop the operator payout. Record the merchant's bank receipt and move the customer-funded escrow to `recovery_required`; the unpaid operator is not entitled to its USDC. Return escrow funds to the verified original customer through the qualified, signed recovery path, never to a wallet supplied in a screenshot. If the operator's bank debit is already uncertain, freeze further actions and manually reconcile both receipts before any release or refund. Additional bank credits require separate, audited banking recovery; the contract cannot undo them. This rule is proposed for design approval, not an assertion of current automation.

## Pricing and immutable review

Use integer centavos for MXN and exact seven-decimal USDC quantities, never floating-point money arithmetic. The customer pays applicable external costs as part of the reviewed final total. CoinGecko USDC/MXN is the implemented market-reference source: reject observations older than 120 seconds and limit a preview to 60 seconds, bounded by source freshness. Round the principal up to one USDC stroop using exact integer arithmetic. This is a reference preview, not an executable bank quote. The operator's rate commitment, actual external charges, protocol gross-up and recovery terms remain open before live funding. The merchant never supplies the conversion. The existing bank-ramp 1% COP By consumer fee is not adopted for these collections; changing this design does not change the currently deployed bank-ramp pricing.

### Merchant net amount and zero application fee

- Freeze the merchant's requested MXN net amount. A 100 MXN order settles 100 MXN to the bank; external costs must not silently reduce it.
- Target `copbyCollectionFee = 0`, zero COP By spread/FX markup, and zero COP By escrow platform fee where the pinned contract supports that setting. Do not add a DEX swap to route USDC that already exists on Stellar. Calculating a display/quote equivalent is not executing a swap.
- USDC mode transfers the exact reviewed USDC equivalent to the merchant wallet. Gas is separate from merchant proceeds and needs a confirmed sponsor/cost policy.
- External charges are distinct from the COP By application fee. Trustless Work currently documents a **0.3% mainnet protocol fee**; setting the platform fee to zero does not remove it. Pey and network costs must be checked rather than inferred from the app's fee target.
- The current manual CoDi/escrow route does not execute through TuCOP, so it does not automatically incur a TuCOP commission. Any later TuCOP-backed route uses that provider's actual quote and fee semantics, without stacking the existing COP By percentage on top.
- Applicable external collection fees are paid by the customer and added to the final total before signature. Persist each actual charge and its asset, with the customer as cost bearer; no platform/operator fee subsidy is assumed. Unknown charges block a fundable quote rather than reduce merchant proceeds or become hidden FX markup.
- A quote must separate merchant net MXN / quoted USDC equivalent, applicable external charges by asset, zero COP By fee, and the customer's gross USDC debit. Fees are included exactly once: when a provider already includes them in a gross quote, display its breakdown without adding them again. Do not invent a fee for a route/provider that is not used or bill a sponsored network fee again. If a cost uses another asset, convert it only through the reviewed pricing rule and identify it; never add unlike monetary units.
- Show the final total and require fresh acceptance if the quote or charge amounts change before funding. The receipt preserves the same accepted net, fees, and gross total. Define treatment of already incurred external costs in recovery/refunds before mainnet; do not promise their automatic reimbursement.
- Model actual escrow fee deduction and rounding so the operator's agreed net compensation and the merchant's full MXN receipt are preserved; do not assume multiplying a rate or adding a nominal percentage reproduces protocol/provider fees. Persist inspected charge amounts and exact net/gross quantities.

Example presentation with no invented rate: merchant sees **Collect 100.00 MXN** and **You receive 100.00 MXN**. Customer sees **Purchase: 100.00 MXN**, the automatically calculated USDC equivalent, **External fees**, **COP By fee: 0**, and **Total to pay in USDC** including the applicable fees. Show a fee line only when it applies to the selected route.

A stored review snapshot binds order id, payer, merchant, mode, destination revision, merchant net MXN, merchant equivalent USDC, payer gross USDC debit, applicable external charges and their customer cost bearer, zero application fee, rate/source/time, quote expiry, network, Circle issuer, and escrow roles where relevant. Acceptance reserves the order atomically for one payer. Expired unsigned quotes can be requoted without creating another order. Unknown or confirmed funding keeps the reservation until reconciled, even after a browser session ends.

Requoting is limited to the period before an escrow is created and while no submitted/unknown funding attempt exists. Once an escrow exists, bind the order to that payer and contract: resume the same actions under unchanged valid terms, or close the unfunded collection after canonical reconciliation and issue a new collection if terms expire. Never create a replacement escrow under the same order. Historical contracts/attempts remain indexed; a later deposit into a closed order is a recovery event, not automatic payment for a replacement sale. Neither a new quote nor an empty balance at one instant proves an old contract can never receive funds.

## Settlement flows

### USDC

Customer reviews the quote → accepts a single order reservation → signs one validated Stellar transfer → backend verifies source, destination, asset, exact amount, success, and a unique transaction/operation association → collection becomes paid. Include an order-specific identifier in the funding plan; select the supported classic/memo or contract mechanism during the wallet spike. A transaction hash alone is not a payment match. Gas sponsorship must be qualified for the chosen path.

Do not create a CoDi QR, escrow, bank payout, or conversion merely to receive USDC. No automatic exchange of an incoming bank payment into merchant USDC is in scope.

### MXN through escrow

1. Verify operator availability and configured MXN exposure capacity before offering a fundable quote. A limit reservation is local coordination, not a lock on the operator's bank balance.
2. Reserve the order for the payer. Create and persist one single-release escrow and immutable roles/terms. Unknown creation results must be reconciled before retrying; no fresh escrow on every reload.
3. Customer reviews and signs the validated funding instruction through Cavos. Verify canonical on-chain funding and exact escrow configuration before asking the operator to pay.
4. Operator opens the original CoDi QR in their bank app and pays the merchant in MXN using their own funds.
5. Operator confirms bank receipt manually and records the checked order, amount, account, reference, and time. A screenshot alone is not automatic payment verification. Bank evidence remains private.
6. The operator signs the required milestone update, approval, and release actions according to the deployed Trustless Work role rules. Resume missing actions after interruptions; do not collapse them into an invented single API call.
7. Verify canonical release to the fixed external receiver and show a final receipt. Until release is confirmed, show **merchant payment manually confirmed; USDC release pending**, not full completion.

### Escrow roles

| Role | Proposed assignment | Authority / constraint |
| --- | --- | --- |
| Depositor | Customer Cavos wallet | Funds escrow; no invented unilateral withdrawal right |
| Service provider | External operator signing account | Records completion of the manual payment task |
| Approver | Operator signing account | Attests manual bank receipt for this controlled pilot |
| Release signer | Operator signing account | Authorizes release after required approval |
| Receiver | Operator's designated external USDC account | Fixed before funding; distinct from merchant's Cavos receiving wallet |
| Platform address | Dedicated COP By configuration account | Optional protocol/platform fee destination; exact authority to qualify |
| Dispute resolver | Not yet selected | Required role/recovery mechanism must be checked even without a dispute UI |

The isolated testnet probe demonstrated shared operator service-provider/approver/release-signer roles and a distinct resolver, using a self-issued test token. It did not qualify Circle USDC, the operator's real external signer, Cavos Vault/sponsorship or the production treasury. The provider's release API returned an inconsistent dispute error; explicit SDK contract release and recovery succeeded. See the [qualification report](qualification-report.md) for exact boundaries and evidence. The pilot has no independent bank-payment adjudication: one operator also controls the participating business.

## Product screens and behavior

| Screen / feature | Main action and feedback | Failure / edge behavior |
| --- | --- | --- |
| Business setup | Create owned profile; choose default USDC or MXN | Explain missing trustline or pending bank activation; do not silently switch modes |
| Business settings | Show default and bank readiness; change preference for future collections | Explain that issued collections keep their original mode |
| Collect | Enter MXN amount and concept; show exact merchant net MXN and selected default; app calculates secondary USDC equivalent | No manual USDC conversion; reject unsupported amounts and unallocated fees; preserve same order on retry |
| Scan / import QR | Read a known merchant collection using camera or uploaded image | Denied camera permission has an image-upload fallback; unsupported or altered QR gives a clear error |
| Review payment | Merchant net MXN, automatic USDC equivalent, itemized customer-paid external charges, zero COP By fee, final gross USDC total, expiry and signing action | Expired or changed quote requires fresh review; already claimed/paid order cannot be funded again; no merchant-net deductions or double-counted fees |
| Payment progress / receipt | Immediate signing/submitting feedback, then route-specific confirmed facts | Bank paid and escrow released are distinct; reopening resumes existing order |
| Merchant collections | Sale list with pending, paid and recovery states, linked to one receipt | Unfunded drafts may expire; funded exceptions remain visible |
| Operator settlements | Assigned funded orders, original CoDi QR, manual confirmation and remaining escrow actions | Unknown bank outcome stops another payment; failed release resumes chain work only |

All screens must work on mobile. Merchant/customer labels stay in the app's existing language; this engineering document is in English. A scan, generated QR or submitted transaction is never described as a completed merchant payment.

## Sources of truth and lifecycle

| Fact | Authority |
| --- | --- |
| Merchant ownership, default preference, issued order and accepted terms | D1 application records |
| CoDi account readiness and Pey collection identifiers | Canonical Pey API, refreshed after authenticated notifications |
| USDC deposit, escrow configuration/balance, approval/release/refund | Canonical Stellar transactions and contract state |
| MXN receipt for escrow release | Operator's explicit manual confirmation in this pilot |
| Pey bank payment notifications | Supplemental evidence matched to amount/account/QR/transaction; never automatic release in the pilot |
| Customer or merchant screen | Projection of the separate facts above |

Proposed order states: `draft`, `open`, `reserved`, `funding_pending`, `funded`, `settling`, `release_pending`, `paid`, `cancelled`, `expired`, `recovery_required`, `refund_pending`, `refunded`.

Each settlement attempt stores finer facts separately: quote accepted, escrow created, funding hash/operation, funding verified, bank payment claimed/observed/confirmed, milestone completed, approved, release submitted/verified. These facts prevent a single status field from hiding unfinished steps. Enforce transitions with CAS/version checks and unique action keys. Store all hashes and provider ids before acknowledging recoverable work where possible.

Only unfunded orders may end as cancelled/expired without recovery. A funded order never disappears or loses a signing/report attempt on quote or QR expiry. No release on funding alone. No repeated bank payout after an unknown result. Reconcile canonical chain state before requesting another signature. A paid USDC transfer is not reversed by changing D1.

## Data model

| Entity | Essential fields |
| --- | --- |
| `merchant` | id, authenticated owner binding, display name, default mode, settings revision, invited/active status |
| `merchant_bank_account` | merchant id, encrypted legal/bank data, provider id, activation state, revision |
| `collection_order` | id, merchant id, immutable settlement mode/destination revision, MXN centavos, status/version, expiry, opaque public reference |
| `collection_qr` | order id, kind COPBY/CODI, encrypted payload, digest, provider QR id, expiry |
| `settlement_attempt` | order/payer, idempotency key, review snapshot, merchant net amounts, payer gross debit, applicable external fee amounts/assets and customer cost bearer, rate source/expiry, funding plan, role snapshot, provider/contract ids, observed facts |
| `bank_payment_observation` | order/account/QR linkage, unique provider transaction id, exact amount/time, source manual/provider, redacted evidence reference |
| `collection_audit` | actor, action, order/revision, prior and resulting facts, timestamp; append-only |

Tables are proposed and additive. Reuse existing authenticated identity bindings; do not redefine business ownership as knowledge of a public wallet address. Keep bank details encrypted and public QR lookup responses minimal. Audit traces should not log raw KYC/banking payloads or API keys.

## Proposed application endpoints

The setup subset is now implemented under `/api/collections/*`; see the [route table and readiness boundaries](implementation-status.md). The broader financial endpoints below remain proposed.

These are our proposed routes, not claims about provider endpoints:

- Merchant: `GET/POST /api/merchant`, `PATCH /api/merchant/preferences`, `POST /api/merchant/bank-accounts`, `GET /api/merchant/bank-accounts/{id}`.
- Collections: `POST /api/collections`, authenticated merchant list, limited scan resolution, and owner-scoped order details.
- Payer: accept quote, prepare funding, report submission, and read reconciled state under `/api/collections/{id}/...`.
- Operator: assigned settlement list, record manual confirmation, prepare role-authorized escrow actions, and report their hashes under `/api/operator/collections/{id}/...`.
- Provider ingress: dedicated Pey webhook route with raw-body signature verification, bounded replay, durable deduplication, and canonical reconciliation.

No server wallet private key is accepted or stored. Operator authentication must prove the allowlisted external signer controls its address; an address typed in a form is insufficient. Existing Cavos proof format cannot be assumed compatible with every external wallet. Pick and test one external wallet/signature format for the pilot.

## Recovery and operational rules

No dispute interface or automatic CEP check is in scope, but a signed recovery procedure is mandatory before funding on mainnet. Trustless Work's documented refund/reallocation path involves dispute resolution; do not promise an ordinary cancel endpoint, an automatic timeout refund, or that disabling the UI removes contract roles. Decide the responsible recovery signer and test the actual contract path. Until this works, the MXN route remains testnet-only.

An unfunded abandoned collection may expire. Funded, ambiguous, bank-paid, and release-pending records remain durable and visible. Bank errors, QR expiry after deposit, under/overfunding, duplicate bank payments, provider outages, gas depletion, and signer unavailability go to explicit recovery with an operator action log.

Reuse the existing reconciler infrastructure with a separate collection service and bounded work batches. Proposed pilot cadence: one minute, following the existing testing preference; production cadence and RPC budgets must be reviewed before broad launch. Browser polling is a display aid, not the only progress mechanism. Do not change deployed schedules in this design task.

## Pilot release criteria

- Design and grant scope delta reviewed; price/fee policy, limits, role addresses, recovery authority, and external signer resolved.
- Testnet proves create → fund → milestone → approve → release and funded-but-unpaid recovery using the actual wallet integrations.
- Cavos/Trustless Work XDR and Soroban auth survive signing/sponsorship without changing required terms.
- Merchant account ACTIVE; operator's independent MXN liquidity and USDC receiver trustline verified.
- Replays, concurrent scans, logout/reload, quote/QR expiry, unknown submissions, bank duplicates, and one-time release tested.
- Existing bank payments and Pods isolation preserved; feature disabled outside invited pilot.
- Mainnet uses explicitly approved small test amounts and limits. Testnet or mock success is not recorded as bank settlement.

## TuCOP Stellar on-ramp readiness — separate work item

Ask TuCOP to enable Stellar on-ramp for the COP By account and confirm the actual supported origin fiat rails, asset/issuer, destination wallet requirements, rate and fees, identity requirements, limits, webhooks, and deposit reference matching. A reminder is scheduled for **December 10, 2026 at 13:00 America/Mexico_City**; the request has not been sent by this design task and activation is not confirmed.

Documentation checked December 7: TuCOP describes **COP/Bre-B deposits to Stellar** with extra integrator enablement. Its BRL/MXN deposits section currently excludes Stellar and documents `422 chain_not_supported`. Ask explicitly about MXN support rather than assuming a general Stellar enablement makes Mexican peso on-ramp available. This is a public-document capability boundary, not an authenticated test of our account.

On-ramp means **fiat → Stellar USDC**. The customer's existing USDC funding a merchant's MXN payment is **crypto → fiat**; the manual CoDi operator currently supplies that liquidity. Enabling on-ramp does not itself replace or complete this escrow/operator flow. No additional fiat-to-USDC execution path is included in the pilot until separately designed and approved. Provider fees must not be labeled as COP By fees or advertised as the only external charge while escrow/network costs remain.

## Evidence and sources

Link each pilot order to redacted bank confirmation, exact contract/network, funding/release transactions, fee breakdown, timestamps, and participant feedback. Report actual attempts, successes, and participant count; target five is not a guarantee. Provide a public code/evidence index with no bank identifiers or personal data on chain.

- [Pey registration](https://docs.pey.mx/docs/api/register-bank-account/), [QR creation](https://docs.pey.mx/docs/api/create-qr/), [QR payment events](https://docs.pey.mx/docs/webhooks/codi/qr/), [OpenAPI](https://docs.pey.mx/openapi.json).
- [Trustless Work roles](https://docs.trustlesswork.com/trustless-work/introduction/technology-overview), [lifecycle and recovery](https://docs.trustlesswork.com/trustless-work/introduction/technology-overview/escrow-lifecycle), [single release](https://docs.trustlesswork.com/trustless-work/api-rest/deploy/release-funds).
- [Trustless Work mainnet protocol fee](https://docs.trustlesswork.com/trustless-work/api-rest/introduction), [protocol/platform fee split](https://docs.trustlesswork.com/trustless-work/introduction/technology-overview/escrow-lifecycle/initiation-phase).
- [TuCOP deposit direction, fees and Stellar/currency support](https://admin.ramp.tucop.xyz/docs/deposits).
- Existing [`README`](../../../README.md), [`ramp architecture`](../ramp-backend.md), and [`ramp runbook`](../ramp-runbook.md). Some historical docs describe earlier rollout states; use current code and verified runtime evidence.
- Supporting artifacts: [qualification results](qualification-report.md), [screen specification](screens.md), [interactive prototype](preview/prototype.html), [diagnosis](diagnosis-report.md), [decisions](decision-matrix.md), [backlog](implementation-backlog.md), [Web3 checks](web3-checklist.md), [component checks](component-architecture-checklist.md), [intake](architecture-intake.yaml).
