# Architecture diagnosis

Date: 2026-12-07. Draft supporting the [architecture](architecture-v1.md).

## System, positioning and current baseline

This is an extension of a live non-custodial Stellar payment application, not a new wallet or escrow protocol. Existing code includes Cavos sessions, Circle USDC transfers, Cloudflare D1-backed ramp operations, encrypted snapshots, idempotency, reconciliation, activity and receipts. The merchant/CoDi collection domain and Trustless Work integration are not implemented.

The product now includes merchant defaults and two collection modes. The grant SOW describes the narrower, operated escrow/CoDi pilot. Keep the expanded product design and grant commitment distinct until scope is reviewed. Reuse current architecture rather than merge the separate Celo backend or enable Pods as a prerequisite.

## Findings

1. **The default belongs to the merchant; the promise belongs to the order.** A preference edit cannot reroute a customer who already scanned or funded a QR.
2. **A bank QR and an application order QR have different reach.** USDC settlement does not make a QR bank-payable; CoDi codes do not provide USDC conversion by themselves.
3. **Pey supports account registration, not full business identity verification.** Invited pilot ownership checks are an operational step; ACTIVE is not a KYC verdict.
4. **A funded escrow and a paid bank charge are independent facts.** Preserve both, including bank-paid/release-pending and funded/bank-unpaid exceptions.
5. **The lack of a dispute UI does not remove recovery requirements.** Existing Trustless Work recovery may require dispute/resolver actions under the hood. Validate the exact contract path.
6. **A QR is reusable at the provider.** Local reservation prevents duplicate application funding, but a bank customer can still pay the CoDi QR. Proposed rule: stop the unpaid operator and return customer escrow through signed recovery; uncertain bank debits freeze release/refund for reconciliation.
7. **Operator liquidity and signing are separate dependencies.** A wallet balance or configured exposure ceiling cannot guarantee bank funds or operator availability.
8. **Merchant prices are net MXN commitments.** The app calculates USDC; the merchant does not. Target zero COP By fee/markup/swaps and add applicable external costs once to the customer's accepted final total. A 100 MXN sale must not become a 90 MXN bank receipt.
9. **On-ramp is a separate direction.** Requesting TuCOP Stellar activation is tracked, but fiat-to-USDC onboarding does not imply that the existing USDC-to-MXN manual escrow route runs through TuCOP.

## Recommended shape and boundaries

One merchant-collections module inside the existing app; D1 stores owned orders and audit state. Pey adapter handles registered accounts and original CoDi QR issuance. Trustless Work adapter handles actual escrow steps. User and operator wallet signatures remain client-controlled. Chain evidence proves USDC movement; manual operator confirmation attests bank receipt. See [decision matrix](decision-matrix.md) for alternatives.

## Risk register

| Risk | Impact | Likelihood before validation | Owner | Mitigation / decision |
| --- | --- | --- | --- | --- |
| Wrong receiver or altered default affects issued order | Loss of funds | Medium | Engineering | Snapshot destination and review revision; validate XDR/roles |
| Funded escrow has no usable return path | Stranded funds | High | Product + engineering | Test signed recovery before mainnet |
| Bank payment replay or double operator payment | Financial loss | Medium | Engineering + operator | Unique observations/action keys; unknown-outcome recovery |
| Operator unavailable or bank balance insufficient | Delayed/failed merchant payment | Medium | Operator | Availability gate, exposure caps, agreed deadlines and recovery |
| Rate changes or fee mismatch | Incorrect charge or operator loss | High until pricing set | Product | Immutable accepted quote, explicit fee policy and rounding |
| External signer or sponsor cannot perform required contract action | Pilot blocked | Medium | Engineering | Week-one end-to-end testnet qualification |
| Bank data or participant identity published on chain | Irreversible privacy exposure | Medium | Engineering | Opaque ids, encrypted private records, redacted evidence |
| Broader merchant onboarding exceeds 30-day scope | Missed deliverables | Medium | Product | One invited business; SOW delta review |
| Forged account ownership under shared API key | Misdirected bank collection | Medium | Product + operator | Owner-scoped mapping, manual invited-merchant verification |

## Open product decisions

These questions are recorded for staged discussion; they are not a request to answer all at once. Previously answered choices (single operator, external receiver, default settlement, no dispute UI) are not reopened.

| Priority | Question | Why it matters |
| --- | --- | --- |
| P0 | Which rate source sets MXN-to-USDC quotes, and who absorbs price movement? | Determines pricing service and expiry |
| P0 | Which incurred external fees can actually be returned when a funded order is recovered? | Customer pays fees; define recovery terms without promising reimbursement the protocol/provider cannot supply |
| P0 | Who signs the return of funds when MXN cannot be paid? | Determines resolver configuration and recovery access |
| P0 | What per-sale and aggregate exposure limits apply to this pilot? | Bounds risk and reservation model |
| P0 | How long may a funded customer wait before recovery is initiated? | Determines operator deadlines and support flow |
| P1 | Which external wallet will the operator use for role signatures? | Determines signer compatibility and ownership proof |
| P1 | Which operational addresses hold platform and recovery roles? | Required contract configuration, separate from ordinary recipient |
| P1 | Is merchant support limited to the one invited business for this sprint? | Determines onboarding and grant scope delta |
| P1 | Does the SOW need amendment to include the new USDC collection route and setup screen? | Determines delivery commitment within 30 days |
| P1 | What fees and gas budget are available for testnet qualification and small mainnet trials? | Determines sponsorship and operations readiness |
| P2 | How long should redacted bank evidence and participant feedback be retained? | Determines privacy and evidence storage policy |

Settled UX direction: always enter and show merchant sale prices in MXN, calculate USDC automatically, preserve merchant net, target no extra COP By fee/FX markup/swap, and add applicable external charges to the customer's reviewed final total. Cost bearer is decided. Remaining questions concern the actual quote source, precise fee/net/gross calculation, and incurred-fee recovery terms.

Engineering will choose minor UI details and local module names after approval. Contract role compatibility, fee semantics, API environments and actual refund support are technical qualification tasks, not assumptions to transfer to the product owner.

Builder review also clarified an engineering rule: no replacement escrow under an existing order. Before contract creation a safe unfunded quote can be refreshed; after creation, retain the payer/contract binding and use a newly issued collection if terms must change. Track old contracts so late funding is recovered rather than applied to a different sale.

## Scope and next views

MVP: owned merchant setup/default, amount-specific QR, payer review/funding, manual CoDi operator flow, recovery, receipt and pilot evidence. Post-MVP: public onboarding, multiple operators, automated banking verification. Exclude new escrow protocol, fiat-to-crypto onramp and unknown CoDi decryption. Reopen if pilot actors, money routes or custody responsibilities change.

Next after design approval: screen wireframes, exact state transition table, trust-boundary and signing sequence diagrams, additive schema plan, and a step-by-step implementation plan. The current [backlog](implementation-backlog.md) maps the proposed work to the SOW.
