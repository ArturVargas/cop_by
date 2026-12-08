# Merchant collection screens

Status: local interactive design prototype, not an enabled payment feature. The prototype at `preview/prototype.html` uses synthetic pricing (20 MXN per USDC), a synthetic external fee (0.02 USDC on the MXN example), and a non-fundable demo QR. No banking, wallet or live payment requests are made.

December 8 implementation: the merchant portion is connected in React to the private setup API behind disabled-by-default testnet controls. It implements profile/default, owned bank setup/status, MXN order creation and persisted QR/list/recovery. This status does not apply to the prototype's simulated payer/operator/payment screens. See [implementation evidence](implementation-status.md) and [UI design review](merchant-ui-design-review.md).

## Direction and scope

Extend the existing wallet's operational design: Spanish copy, light surfaces, green actions, purple receipts, visible labels, native radio controls and mobile-first single-column forms. The confirmed product flow fixes the structure; no new visual identity is introduced. Code-led wireframes are used for this session, without storing a new global Impeccable workflow preference.

## Screens and acceptance

| Screen | Primary job | Key information / action | Required states |
| --- | --- | --- | --- |
| Merchant setup/settings | Select how future sales settle | Default MXN or USDC; bank readiness; changes affect future orders | Pending bank activation, invalid bank details, saved default |
| Collect in pesos | Enter sale amount/concept | MXN only; exact merchant net; generate QR | Empty/invalid amount, creating, duplicate submission |
| Collection QR | Present the issued sale | Amount, concept, order reference, settlement snapshot | Open, reserved, funded, completed, expired |
| Payer review | Understand and accept the total | Merchant, MXN purchase, automatic USDC equivalent, actual external fees, zero COP By fee, final total | Quote loading/unavailable/expired/changed, insufficient balance |
| Payment progress | Know what happened and what remains | Signing → submitting → funded → bank confirmation → release; one resumable order | Rejected signature, unknown submission, pending, recovery |
| Operator settlement | Execute only funded work | Exact merchant net, original QR/reference, explicit bank check, required role actions | Not funded, bank paid/release pending, unknown bank debit, recovery |
| Receipt | Confirm the same sale and exact total | Status, merchant, amount, concept, fee breakdown and evidence provenance | In progress, bank confirmed/release pending, complete, manual review |

The clickable prototype covers default changes, MXN entry, QR presentation, simulated scan, itemized review, quote expiry/refresh, immediate signing feedback, separate bank/release actions, pending/final receipts and a manual review case. It does not implement merchant onboarding/activation APIs, camera/file decoding, production persistence, export or wallet authorization; those are mapped to the implementation backlog.

## UX invariants

- The merchant always thinks in pesos. The USDC equivalent is calculated by the app and secondary in the merchant view.
- A requested 100 MXN stays 100 MXN net to the bank. Customer total includes applicable external charges once.
- An issued collection retains its default snapshot after settings change.
- Generated/scanned/submitted/funded does not mean the bank payment and release completed.
- A pending receipt is available without making the customer start another payment.
- A contract or QR is not replaced by an automatic retry. Funded recovery remains visible.
- Quote changes require another explicit review and acceptance.

## Accessibility and validation

Native form controls with visible labels, persistent hints, inputmode decimal, validation after interaction, 48px actions, native radio groups, visible focus, hidden inactive screens, updated document title and focus on the new heading. Dynamic completed/error facts use one polite announcement region. No fake scanner camera prompt or simulated Cavos popup is presented as real integration.

## Future implementation mapping

Use the existing Button and wallet tokens when moving the prototype into React. Merchant defaults and owned bank registration belong to E1; issued QR/order identity to E2; customer review and signing to E3; bank attestation/release to E4; durable recovery and receipt projection to E5. Prototype state is disposable and must not become the persistence layer.
