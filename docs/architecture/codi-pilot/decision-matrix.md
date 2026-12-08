# Decision matrix

Status: draft, 2026-12-07. Confirmed requirements and proposed engineering choices are separate.

## Classification and pattern selection

| Signal | Pattern | Reason |
| --- | --- | --- |
| Existing Next.js/Cloudflare/D1 payment app | Modular monolith | Reuse owned sessions, encryption, reconciliation and receipt UI |
| Pey and escrow APIs have distinct semantics | Small integration adapters | Keep order rules independent of provider schemas |
| Financial retries and external observations | Idempotent commands, version checks, durable inbox and audit | Preserve unknown outcomes and prevent repeated settlement |
| USDC genuinely moves on Stellar | On-chain payment verification | Database state cannot substitute for transfer evidence |
| Bank receipt is manually attested | Explicit trust boundary | A contract does not independently verify fiat |
| One merchant and operator in pilot | No microservices or marketplace | Additional infrastructure does not solve the pilot requirement |

## Confirmed decisions

| Decision | Source | Effect |
| --- | --- | --- |
| Merchant creates QR with amount; customer scans | User | Merchant-issued collection model |
| Merchant receives USDC or MXN | User | Settlement mode is a first-class field |
| Merchant preference is a default | User | Store merchant setting; copy into new collection |
| Merchant prices in MXN; conversion is automatic in the app | User | No merchant USDC amount input or manual FX calculation |
| Protect merchant net; target zero COP By fee, spread and extra swaps | User direction | Track exact net/gross |
| Add applicable external fees to the customer's final total | User | Customer accepts itemized charges before signing; no merchant deduction or assumed subsidy |
| Operator uses separate external wallet | User/SOW | Separate signer and receiver configuration from Cavos merchant wallet |
| Manual banking confirmation; no dispute UI | User/SOW | Human evidence source, still require funded recovery procedure |
| Pods stays on its own branch, not deployed | User | No dependency of this feature on Pods |

## Architecture options

| Option | Advantages | Trade-offs | Decision |
| --- | --- | --- | --- |
| Shared collection; direct USDC and escrow MXN routes | Minimal new money paths, clear responsibilities | Route-specific evidence and recovery | Recommended, awaiting design approval |
| Escrow on both routes | One protocol pattern | More gas, signer dependency and refunds for ordinary USDC receipt | Not recommended for pilot |
| New independent commerce backend | Separate ownership/deployments | Duplicated sessions, secrets and operations | Deferred |

## Proposed ADRs

### ADR-001: Snapshot the merchant default

Changing a default must never change an issued QR's destination or settlement mode. Snapshot mode and destination revision at collection creation; freeze price and fee terms on accepted quote. Initial UI has no per-order override. Status: proposal; default requirement itself is confirmed.

### ADR-002: Separate collection state from ramp state

Reuse infrastructure patterns but give collections their own domain/tables. Escrow approval, fiat confirmation and release have no safe one-to-one mapping to an existing ramp provider status. Status: proposal.

### ADR-003: Recognize registered QRs, do not invent a decoder

USDC uses an application order QR. MXN uses the original Pey CoDi payload tied to our saved order. Unknown bank QR decryption is not promised. Full-payload match and stored ownership protect against substituting an id in an arbitrary payload. Status: proposal.

### ADR-004: No autonomous fiat release

Pey authenticated payment observations supplement operator review. They cannot alone sign release transactions or turn unassociated bank payments into customer escrow claims. Status: manual confirmation is confirmed; integration details proposed.

### ADR-005: Recoverability before mainnet

No dispute UI does not mean no recovery role. Select and test the actual protocol refund mechanism before real funding; never invent automatic timeout withdrawal. Status: required safety condition; responsible signer open.

### ADR-006: MXN-first collections and transparent external costs

The merchant's requested MXN amount is the net commitment, not a gross amount from which app fees are deducted. COP By targets zero collection/platform fee and no FX markup or DEX swap. Automatically quote the USDC equivalent and add applicable external fees to the customer's reviewed final debit. Preserve actual net/gross fee semantics and avoid double-counting fees already included by a provider; sponsored gas is not charged again. Zero app fee does not remove the currently documented 0.3% mainnet Trustless Work protocol fee. Do not silently bill the merchant or assume TuCOP executes the manual route. Status: merchant UX, no-extra-app-fee direction and customer-paid external fees confirmed. CoinGecko reference pricing is implemented with a 120-second source-age limit, at most 60-second preview lifetime and seven-decimal ceiling. Operator rate acceptance and exact charge/refund calculations remain open; see [qualification results](qualification-report.md).

## Deferred or excluded options

| Option | Reason | Reopen if |
| --- | --- | --- |
| Public merchant onboarding | SOW validates one business | Pilot proves operations and verification policy is defined |
| Automatic outgoing CoDi payment through Pey | Current API documents collection, not bank execution | Documented outgoing capability becomes available |
| Automatically converting a bank receipt to merchant USDC | Requires another fiat-to-crypto route and treasury policy | A separate onramp scope is approved |
| Custom Soroban logger/escrow protocol | Existing escrow serves a real custody/release function | Proven contract capability gap |
| Open multi-operator marketplace | Not part of the controlled SOW | Pilot supports demand and a dispute/liquidity model exists |

## Open decisions

| Priority | Decision | Consequence |
| --- | --- | --- |
| P0 | Operator acceptance of the CoinGecko reference, actual charge amounts and incurred-fee refund treatment | Reference timing/rounding are implemented; an executable quote must preserve merchant net and disclose the final total |
| P0 | Refund authority and actual protocol recovery | Determines risk of stranded funds |
| P0 | Limits and operator availability | Determines maximum fiat/USDC exposure |
| P1 | External signer and account-role compatibility | Determines wallet integration and role transactions |
| P1 | SOW scope revision for added merchant flow | Determines delivery commitments |
| P1 | TuCOP Stellar on-ramp activation and actual supported routes | Separate fiat-to-USDC readiness; reminder Dec 10, 2026 at 13:00 Mexico City |
