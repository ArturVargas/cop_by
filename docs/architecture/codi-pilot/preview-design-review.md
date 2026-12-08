# CoDi pilot prototype design review

Reviewed 2026-12-07. Verdict: accepted for the standalone design-prototype scope. The finish review's active-receipt refresh issue was fixed and rechecked as resolved. This verdict does not establish a working bank, wallet or escrow integration.

## Scope and visual authority

The reviewed artifact comprises [prototype.html](preview/prototype.html), [prototype.css](preview/prototype.css), [prototype.js](preview/prototype.js) and [demo-qr.svg](preview/demo-qr.svg). Product intent comes from [PRODUCT.md](../../../apps/web/PRODUCT.md); screen coverage and implementation boundaries are recorded in [screens.md](screens.md).

This is an ordinary extension of COP By. The existing [DESIGN.md](../../../DESIGN.md) remains the visual authority and was not rewritten. No new visual identity, global workflow preference or design configuration was introduced.

## Inherited tokens and treatment

| Existing commitment | Prototype evidence |
| --- | --- |
| Green actions and positive states | Brand `#0E7C4F`, hover `#0A5F3C`, positive surface `#E6F4EE` |
| Purple receipts | Receipt header `#6D45B8` |
| Light operational surfaces | Ink `#17211B`, muted `#66736B`, border `#DDE4DC`, surface `#F7F8F5`, white cards |
| Explicit warnings and errors | Warning surface `#FFF6D8`, error `#9B1C1C`, accompanied by text |
| Existing typography and shapes | `Inter, system-ui, sans-serif`; 16px inputs; 8px controls; 12px QR and receipt containers |
| Mobile forms and clear interaction | Single-column content up to 512px, 16px mobile inset, native radio controls, visible focus, actions at least 48px high |

The desktop role navigator is a prototype traversal aid. The standalone files reproduce the existing tokens locally; they do not establish a new component system. React implementation should use the wallet's existing Button and tokens.

## Review evidence

The session's visual review verified all nine saved screenshots: [desktop](preview/screenshots/desktop.png), [mobile collection](preview/screenshots/mobile.png), [QR](preview/screenshots/mobile-qr.png), [payer review](preview/screenshots/mobile-review.png), [signing](preview/screenshots/mobile-signing.png), [pending receipt](preview/screenshots/mobile-pending-receipt.png), [operator](preview/screenshots/mobile-operator.png), [complete receipt](preview/screenshots/mobile-complete-receipt.png) and [recovery](preview/screenshots/mobile-recovery.png).

The [saved check record](preview/screenshots/checks.json) reports 11 passing checks at desktop width 1440px and mobile width 390px: merchant net, default snapshot, invalid amount, payer total, quote expiry, pending receipt, separate bank/release, recovery, USDC direct route, no horizontal overflow and no page errors. These are bounded prototype checks, not production payment tests or a complete accessibility audit.

The finish reviewer found one issue: a receipt already open during simulated release could retain its pending state after release completed. The release callback now refreshes whichever relevant view is active, including the receipt. The session recheck covered navigating to the receipt during release and confirmed that it becomes complete without leaving the screen; the reviewer marked the finding resolved.

## Detector findings and disposition

The session detector output (`/private/tmp/copby-codi-impeccable-findings.json`) contained ten warnings/advisories, rather than ten confirmed defects:

- Two warnings flag Inter as an overused font. Inter is an explicit inherited commitment; replacing it would conflict with this extension's scope.
- One padding warning flags the payer identity block's bottom divider. Its stylesheet supplies 16px block padding; the visual review did not confirm cramped content against that divider.
- Seven advisories flag local font sizes outside DESIGN.md's limited documented type ramp (`1.75rem`, `2.25rem`, `1.125rem`, `2rem`, `.8rem`, `1.25rem`, `1.6rem`). These remain local prototype hierarchy choices and have not been promoted into global tokens. The report does not claim exact type-ramp conformance.

No unresolved blocking issue remained in the reviewed prototype scope. The detector dispositions and review verdict do not authorize changing the incumbent visual system.

## Limits and documentation caveat

All pricing, timing, funding, bank confirmation and release states are synthetic. The example uses 20 MXN per USDC and a 0.02 USDC external fee on the MXN route. The demo QR is non-fundable; the receipt explicitly does not prove a transfer. The files issue no wallet, banking, market or payment requests.

The prototype covers settings, amount entry, QR presentation, simulated scan, itemized review, quote expiry/refresh, signing feedback, separate bank/release actions, pending/final receipts and manual review. It does not implement merchant activation APIs, real camera/file decoding, wallet authorization, durable persistence, export, automatic bank payouts or a signed recovery protocol. Production readiness and real pilot evidence require separate implementation and validation.

An existing documentation mismatch remains outside this change: DESIGN.md describes Gastar as informational, while PRODUCT.md describes the existing bank payment flow as implemented. This review neither resolves that product-status wording nor changes either source.
