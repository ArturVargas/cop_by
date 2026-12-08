# Merchant collections and CoDi — proposed implementation backlog

Date: 2026-12-07. Scope: one invited merchant, one operator, existing COP By wallets; no Pods deployment. Foundation pricing, a simulated prototype and isolated testnet probes are implemented on `feat/codi`; production collections are not. See [qualification results](qualification-report.md) and the [next implementation plan](../../superpowers/plans/2026-12-07-codi-pilot-implementation.md).

## Epics and dependencies

| Epic | Outcome | Dependencies | SOW |
| --- | --- | --- | --- |
| E0 Qualification and product decisions | A viable signing, pricing, and recovery design | Design approval | Deliverable 1 |
| E1 Merchant setup | Business profile, default, and bank readiness | E0 security/ownership decisions | Supporting scope addition |
| E2 Collections and QR | A uniquely identified collection with frozen settlement mode | E1, E0 pricing | Deliverables 1–2 |
| E3 Customer payment | Scan, review, sign, durable progress | E2, E0 signing qualification | Deliverable 1 |
| E4 CoDi operator settlement | Manual MXN payment and verified USDC release | E3 escrow funding, E0 recovery | Deliverable 2 |
| E5 Recovery and receipts | No lost funded order or duplicate settlement | E2–E4 | Deliverable 2 |
| E6 Pilot and evidence | Actual measured outcomes and public evidence index | E0–E5, mainnet readiness review | Deliverable 3 |

## Tasks and acceptance criteria

| ID | Task | Acceptance criteria | Depends on |
| --- | --- | --- | --- |
| T00 | Approve product boundary and SOW delta | One business/operator, both modes and default preference documented; expanded grant wording reviewed separately | Design review |
| T01 | Define automatic MXN pricing and exact customer-paid fees | Merchant enters MXN only; freeze full merchant net (100 MXN requested means 100 MXN bank receipt); app quotes USDC; COP By fee/spread/platform-fee target zero; no DEX swap; add actual external fees once to payer gross total; validate rate/rounding/expiry, protocol deduction semantics and incurred-fee refund policy | T00 |
| T02 | Qualify Trustless Work and Cavos | Real testnet create/fund/approve/release; exact Circle asset, roles, XDR/auth, sponsor and contract version recorded; no mock-only success claim | T00 |
| T03 | Qualify recovery and external signer | Actual funded-but-unpaid return path tested; required resolver authority and external wallet ownership proof/signing demonstrated | T02 |
| T04 | Set exposure and availability policy | Per-order and total outstanding MXN/USDC limits, operator availability, bank-payment deadline and offline behavior agreed | T00–T03 |
| T05 | Request TuCOP Stellar on-ramp enablement | Owner requests activation; confirm fiat rails, Stellar asset, destination requirements, limits, identity, pricing/fees, webhooks and deposit matching. Docs currently describe COP/Bre-B Stellar deposits and reject MXN/BRL Stellar; ask explicitly about MXN. Reminder: Dec 10, 2026 at 13:00 Mexico City. Do not claim activation or on-ramp implementation from this task | Owner/provider action; separate from escrow pilot dependency |
| T10 | Add owned merchant profile | Verified owner creates/reads/edits own profile; another wallet cannot access private fields or change destinations | T00 |
| T11 | Add default settlement preference | Merchant chooses USDC or MXN; revision changes affect only newly created orders; no silent fallback from MXN to USDC | T10 |
| T12 | Register merchant bank account through Pey | Validate CLABE/holder/entity; omit empty optional RFC; encrypt local data; provider id belongs to merchant | T10 |
| T13 | Track CoDi activation | PENDING/PROCESSING/ERROR visible; canonical ACTIVE required before issuing MXN collection; authenticated event plus status refresh | T12 |
| T20 | Add collection model and constraints | Immutable mode/destination/amount snapshots; idempotent creation; one active sale reservation; atomic status/audit persistence | T01, T11 |
| T21 | Generate correct collection QR | USDC uses COP By order QR; MXN uses original Pey QR with explicit ACTIVE account; store digest/id/expiry and owned mapping | T13, T20 |
| T22 | Resolve scanned QR safely | Known exact QR resolves to saved order; tampered/unknown payload rejected; no arbitrary URL fetch or redirect; no bank-data exposure | T21 |
| T23 | Build merchant Collect view | MXN amount/concept entry, full merchant net MXN, app-calculated secondary USDC equivalent, default mode/readiness; no manual dollar conversion; QR/progress; no second order from double-submit | T20–T22 |
| T30 | Build payer review and quote | Show merchant net MXN, mode, automatic USDC equivalent, itemized customer-paid external charges, COP By fee zero and final gross USDC debit/expiry; acceptance binds reviewed revision; changed fees need fresh acceptance; never hide fees in merchant deductions or FX markup | T01, T22 |
| T31 | Implement USDC settlement | Source/destination/asset/amount/network and unique order linkage verified on chain; reload/retry cannot double debit; receipt after success | T02, T30 |
| T32 | Create and fund MXN escrow | One escrow per order, permanently payer-bound after creation; fixed validated receiver/roles/fees; Cavos signs only expected payload; unknown outcome reconciles; expired contract terms require a new collection, not another escrow under the old order | T02–T04, T30 |
| T33 | Add immediate payment feedback | Signing/submitting/funded/settling/released states distinguished; pending receipt opens after actual submission and survives reopen | T31–T32 |
| T40 | Build restricted operator view | Only allowlisted proven operator sees assigned funded work; no bank action before canonical funding; original QR/amount shown | T03–T04, T32 |
| T41 | Record manual bank confirmation | Explicit check of merchant, amount, reference and receipt; private audit evidence; duplicate/uncertain outcomes block another payout | T40 |
| T42 | Implement approval and release actions | Actual protocol steps persisted independently; expected role signs; release verified to fixed receiver once; replays resume existing action | T41 |
| T50 | Implement recovery workflow | Funded payments remain visible; tested signed return to verified original customer when assigned operator did not pay; late funding of closed historical contract enters recovery; no timeout-based deletion; failed release resumes without another bank payment | T03, T32, T42 |
| T51 | Reconcile provider and chain observations | Durable/deduplicated Pey events; canonical refresh; duplicate bank payments flagged; external bank-only payment creates no escrow claim; bank-payer race stops unpaid operator and escrow release; uncertain bank debit freezes settlement for reconciliation | T13, T20, T42 |
| T52 | Unify activity and receipts | One collection receipt with payment, fees, escrow evidence and manual bank provenance; current export layout reused and verified | T33, T42, T50–T51 |
| T60 | Verify release criteria | Test 100 MXN net invariant, zero application fee/no markup, customer-paid fee net/gross rounding, no duplicate provider fee or sponsored-gas charge, and reacceptance after fees change; concurrency, expiry, bank-only races, reload/logout, sponsor depletion, wrong signer/asset, duplicate release and privacy | E1–E5 |
| T61 | Run controlled mainnet pilot | Approved small amounts and limits; active merchant, funded operator and wallets; record actual attempts and outcomes with five-participant target | T60 and mainnet review |
| T62 | Publish evidence index and report | Public commits, app/demo, contract/network and transaction links, redacted bank evidence, measured timing and anonymized feedback | T61 |

## Suggested sprint placement

| Period | Proposed work | Exit evidence |
| --- | --- | --- |
| Before Dec 16 | Review design, pricing, role/recovery decisions and credentials; retain existing active merchant account | Approved boundaries and readiness inputs |
| Dec 16–22 | E0 and minimal E1/E2 skeleton after approval | Real testnet signing/funding/release/recovery links; initial merchant setup |
| Dec 23–29 | E2–E5 customer/operator integration and failure cases | Complete controlled test flow and recovery runbook |
| Dec 30–Jan 5 | Mainnet readiness, initial controlled trials | Actual payment records and timing; no target numbers presented as achieved |
| Jan 6–12 | Complete pilot sessions, fix issues, produce evidence | Demonstration and draft report |
| Jan 13–14 | Final verification and Chapter Lead handoff | Deliverable-to-evidence index and honest results |

USDC collections and broad merchant onboarding are additions to the original SOW. If qualification overruns, preserve the core escrow → manual CoDi → release → evidence deliverable and defer extra merchant onboarding conveniences. Any reduction in agreed scope needs explicit product review; do not silently drop a promised route.

## Open decisions before executable planning

See [diagnosis questions](diagnosis-report.md#open-product-decisions). T01–T04 remain partially open and block fundable mainnet UX. CoinGecko reference conversion and preview expiry/rounding are implemented. Self-issued testnet release/recovery succeeded through explicit contract calls; the provider release API, actual Cavos Vault/sponsor and Circle asset remain unqualified. The merchant MXN-first/full-net requirement, zero application fee target and customer-paid external charges are settled product direction; executable operator pricing, exact fee/refund calculations and operating limits remain open. T05 is provider readiness for a separate on-ramp, not a hidden addition to the current escrow implementation. This backlog does not authorize mainnet deployments, production flags, real funds movement or editing the submitted SOW.
