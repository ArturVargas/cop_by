# Payer collection UI — design evidence

Reviewed December 10, 2026. Mode: **Operate**. Disposition: **ship for the six reviewed captures**, with no material visual fixes required. This is an ordinary extension of the existing wallet; root `DESIGN.md` remains authoritative and unchanged. This verdict covers QR reading and nonfinancial review, not payment readiness.

## Direction and durable choices

The payer pastes the complete collection code or reads it with the camera, explicitly requests review, then sees the saved merchant, peso amount, concept, reception mode, network, expiry and full reference. Camera reading populates the field and asks the payer to press **Revisar cobro**; it does not immediately consult the order. Access proof is requested by the backend client only when review is explicitly requested (including refresh), with copy distinguishing that proof from payment authorization.

Preserve the incumbent light wallet, dark text, green actions, bordered white surfaces, narrow single column, 16px fields and at least 48px principal controls. Cards, textarea and camera viewport use 8px corners; shared Button retains its existing exception recorded below. Amount emphasis and monospace references are local hierarchy within this system. No new visual world, global token or raster asset is introduced.

USDC equivalence stays **Por cotizar**, external fees **Por confirmar**, and total **Aún no disponible**. The review explicitly says USDC sending is not enabled. Unknown codes produce an explanatory error while retaining the input; expired orders retain their saved details/reference and offer another QR, without a payment action. There is no executable quote, funding, transfer or deployment in this extension.

## Incumbent-system comparison

| Existing commitment | Evidence in the extension |
| --- | --- |
| Light surfaces, dark text, green actions and explicit errors | Payer components reuse wallet color tokens. Captures show white bordered cards, green primary actions and a written unknown-code error on the existing soft negative surface. No purple receipt treatment is added to an unpaid review. |
| 16px inputs, compact labels/metadata and monospace identifiers | The native textarea uses 16px text; labels/details use 14px, metadata/reference 12px. The complete reference wraps and remains selectable. The amount uses tabular numerals. |
| Narrow single column, 16px card padding and restrained depth | Mobile and desktop input/review captures remain one column with bordered, unshadowed cards. Wider viewports retain a narrow centered reading area rather than expanding into a dashboard. |
| Existing Button, visible focus and accessible native controls | Source reuses Button, brand focus outlines, a labeled textarea, status/alert semantics and focus on the review heading or error. Principal buttons are at least 48px high. Camera has an accessible video label and a close action. Static captures do not establish a complete accessibility audit. |
| Existing Gastar navigation and bank operation continuity | `stellar-spend.tsx` adds an optional native-radio choice between bank payment and collection QR inside Gastar. Bank flow remains mounted while hidden so switching preserves an existing payment. This integration was inspected in source, not captured in the wallet shell. |

## Evidence and coverage

All six existing PNGs in `apps/web/.impeccable/review/payer-collect/` were visually inspected:

- `payer-mobile-input.png` and `payer-desktop-input.png`: paste/camera entry, access-proof explanation and explicit review action.
- `payer-mobile-review.png` and `payer-desktop-review.png`: merchant/amount hierarchy, unquoted costs, full reference and refresh/another-QR actions.
- `payer-mobile-unknown.png`: unrecognized-code error with retained input and retry path.
- `payer-mobile-expired.png`: unavailable-order explanation, retained identity/reference and another-QR action.

Source comparison covered `payer-collection-flow.tsx`, `payer-collection-review.tsx`, `collection-camera.tsx`, Gastar integration in `stellar-spend.tsx`, shared Button and global wallet colors, against root `DESIGN.md` and `apps/web/PRODUCT.md`. The existing mechanical detector result at `/private/tmp/copby-payer-design-detect.json` is `[]`; it is supporting evidence, not a payment or accessibility certification. No tests, server, detector or browser session were run for this documentation pass. The captures do not visually verify active camera permission/decoding, Cavos approval, the full Gastar shell or paid success.

## Existing artifact drift left unchanged

Shared Button uses `rounded-md` (6px), while `DESIGN.md` generally describes 8px controls. This inherited exception is not promoted into a new design rule. Its 44px minimum remains compatible with this extension's larger 48px actions.

No `design.json` sidecar was found by the workspace hidden-file search; that existing documentation gap remains. `DESIGN.md` still calls Gastar informational, whereas `PRODUCT.md` and the existing bank-flow source describe implemented payment behavior. That product-status mismatch predates this payer review and is not resolved here. All system artifacts, product files, configuration and existing documents remain unchanged.
