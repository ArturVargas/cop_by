---
version: 1
slug: "apps-web-src-components-stellar-collect-tsx"
primary_target: "apps/web/src/components/stellar-collect.tsx"
related_targets: ["apps/web/src/components/collections/merchant-collection-flow.tsx"]
---

# Merchant Collect UI — design evidence

December 8, 2026. Mode: Operate. This extends the approved prototype and existing wallet, without a new visual world or comp-led reconstruction. The direction below records the inherited decision; it is not a claim that a new concept round occurred.

## Direction contract

**THESIS:** A merchant creates and reopens one peso-priced sale. Profile/default, bank readiness, order and QR are distinct facts; a QR is not a paid receipt.

**OWN-WORLD:** Preserve DESIGN.md's light wallet surfaces, dark Inter text, green actions, native form controls, visible focus and 8px controls. No new palette or identity.

**STORY:** Confirm wallet access; save merchant/default; activate the owned CoDi account when receiving MXN; enter pesos and concept; create one durable order; display or recover its QR.

**FIRST VIEWPORT:** Inside the existing wallet's 448/512px column, show the saved merchant and reception preference, then the MXN amount/concept form and full-width Generate QR action. An issued sale replaces that form with amount, immutable mode, state, selectable reference and a centered functional QR; saved orders remain below.

**FORM:** Inherited Operate form and the reviewed single-column prototype. No ranked direction list, seed key or new QUALITY BAR card applies: new-work.md sections 1 and 3 explicitly exempt local additions and precisely specified narrow requests from concept-seed. The incumbent DESIGN.md, approved screens and prototype are the quality reference. Do not invent a seed key.

**FINISH:** Unreviewed and undocumented is unfinished. Record the finish verdict and evidence, preserve the incumbent DESIGN.md, and record provenance for any shipping raster. This extension ships no raster assets.

## Verification boundary

The screenshots show the real React flow using the actual private API, cryptographic test-wallet proof and disposable local SQLite. Pey responses are simulated. They do not establish live Cavos login, bank activation, bank payment or USDC funding. No new raster assets ship; QR geometry encodes the saved payload using the existing qrcode dependency.

Captured at 1440px and 390px: form, saved USDC QR, bank pending, CoDi QR and expired sale. Root DESIGN.md remains authoritative and unchanged. The valid mechanical detector run returned no findings. An initial wrong-relative-path invocation inspected no files; it was corrected, not counted as a successful detector pass.

## Finish verdict

The final reviewer marked both material fixes resolved: the full persistent order reference is visible and selectable in current and expired order details, and FORM explicitly records the inherited quality reference and concept-seed/QUALITY BAR exemption. Disposition: **ship for these two scored fixes only**. This is not a whole-surface audit or a live payment-readiness verdict.

The current USDC QR, CoDi QR and expired captures visibly retain the complete reference. Source confirms the same `selected.id` is rendered without truncation, with selection and wrapping enabled, in the shared current/expired detail view. Expired details retain the reference while hiding the QR. The explicit FORM exemption above closes the documentation finding without inventing a seed or approving a new visual world.

## Incumbent-system comparison

This is an ordinary extension. Root DESIGN.md remains authoritative; no global design tokens, rules or identity changes were made in this documentation pass.

| Incumbent rule | Evidence checked in this extension |
| --- | --- |
| Light wallet surfaces, dark text and green actions | The form and details reuse `wallet-card`, `wallet-ink`, `wallet-muted`, `wallet-brand` and `wallet-border`; global CSS values match DESIGN.md's palette and Tailwind maps them to the existing custom properties. |
| Inter body, 16px inputs and compact metadata | App layout supplies Inter; merchant fields use 16px text, labels use 14px, metadata uses 12px and the full order reference uses monospace. The sale amount's 30px emphasis is local hierarchy, not a new system title token. |
| Centered 448/512px wallet column, 16px content padding, flat bordered surfaces | The supplied desktop/mobile form captures preserve a single column; merchant surfaces use 16px padding and 8px corners without a new shadow treatment. |
| Existing Button, visible focus, minimum 44px actions and native fields | Merchant controls reuse Button, brand focus outlines and native inputs/radios; principal form/detail controls are at least 48px tall. The inherited Button radius discrepancy is recorded below. |
| Existing wallet navigation and accessible tabs | Source comparison of `home-tabs.tsx` and `navbar.tsx` shows the optional Cobrar tab uses the incumbent tab list, focus outline, arrow/Home/End handling and account header. The isolated merchant captures do not visually verify the full wallet shell. |
| Functional, locally generated black-and-white QR | `collection-qr.tsx` uses the existing `qrcode` dependency to encode the saved payload as SVG, with a four-module margin and a responsive 256px maximum. These are functional payment identifiers, not generated illustration assets. |

Evidence checked: `apps/web/PRODUCT.md`; root `DESIGN.md`; `globals.css`, `tailwind.config.js` and app layout; `merchant-collection-flow.tsx`, `collection-qr.tsx`, `stellar-collect.tsx`, Button, tabs and navbar; all six existing PNGs in `apps/web/.impeccable/review/merchant-collect/`; their `checks.json`; and the existing valid `/private/tmp/copby-collect-design-findings.json` result (`[]`). No additional detector or browser run was performed for this documentation pass. Captures are QA artifacts from the actual local UI/private API/disposable database with synthetic signer and simulated Pey responses; the checks file records local exercise, not production bank or wallet validation.

## Drift left unchanged

The inherited shared Button resolves to a 6px radius (`rounded-md`), and tabs explicitly use 6px inner corners, whereas DESIGN.md generally describes 8px controls. These existing exceptions were not promoted into a new system rule or repaired here. No `design.json` sidecar was found at root, under `apps/web/.impeccable`, or by the workspace hidden-file search; this pre-existing documentation gap remains absent. Root DESIGN.md and all existing design-system files remain unchanged.
