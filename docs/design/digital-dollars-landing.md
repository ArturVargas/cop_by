# Dólares digitales: marketing landing

## Brief and selected direction

Purpose: persuade Spanish-speaking Latin American users who receive Stellar USDC and need local payments. Primary message: **“Recibe dólares digitales. Paga en moneda local.”** Primary action: open the existing COP By wallet.

The user selected a warm editorial/product direction inspired by Conta's clarity: COP By green on paper, original neighborhood art, and an interactive purple receipt as the central product proof. The shorter flow is hero → receive/review/track → country availability → dark green control section → Testnet QR pilot → FAQ → final action. No alternative concepts, seed workshop or separate comp were requested for this implementation.

## Decisions and boundaries

- Marketing is a scoped extension at `/landing`, with `noindex`/`nofollow`. It does not replace wallet identity. The wallet provider is isolated in the `(wallet)` route group; `/`, `/activity` and `/analytics` retain their URLs.
- Warm paper and product green retain human-scale commerce; Newsreader italic adds editorial emphasis while inherited Inter keeps controls familiar. Newsreader is loaded through `next/font` only on this route. Root `DESIGN.md` records the exact additional palette, size formulas and radii with a `landing-*` prefix.
- Receipt stages are real HTML buttons with `aria-pressed` and an announced content region. Financial labels remain semantic text and definition lists. The FAQ uses native disclosures, and anchor targets reserve sticky-header clearance.
- The panorama is original raster art; no Conta assets are copied. Controls, receipt, headings and diagrams remain HTML. Asset: `apps/web/public/landing/barrio-copby.webp` (1983 × 793, approximately 380KB). Exact generation prompt and timestamp are preserved in the adjacent `barrio-copby.webp.json`; that provenance file is authoritative.
- The merchant, 100 MXN amount, USDC amounts, fee and completion status in the receipt are illustrative, not a live quote or a real operation. Keep the disclosure visible in every demo state.
- Country rows show the country, payment rail and local currency without readiness badges. The project owner confirmed PIX is working on December 10 and requested removing the former tested/validation labels and outdated footnote. This is separate from the undeployed Pods alternative. QR collection creation/review is still a Testnet pilot; USDC funding is not enabled. Stellar confirmation and bank delivery are distinct. No adoption numbers, backers or testimonials are invented.
- Authorization covers implementation in the selected branch, without deployment or movement of funds.

## Evidence and review status

Source of truth: `apps/web/src/app/landing/page.tsx`, `landing.css`, and `apps/web/src/components/landing/payment-demo.tsx`. The root design sidecar contains scoped component samples and extension metadata; its synthesized tonal ramps are inspection aids, not additional CSS tokens.

Production-mode visual captures supplied for review live in `apps/web/.impeccable/review/digital-dollars-landing/`:

| Width | Full page | Hero |
| --- | --- | --- |
| 1440px | `desktop.png` | `desktop-hero.png` |
| 390px | `mobile.png` | `mobile-hero.png` |
| 320px | `small-mobile.png` | `small-mobile-hero.png` |

The initial review found a missing sticky-header offset for `#demo`; the same 110px offset as section anchors has been applied. A new browser check reproduced the failure against the prior build, then passed on desktop and mobile after correction. Focused `anchor-desktop.png` and `anchor-mobile.png` captures were checked by the reviewer, who scored the named fix resolved with a ship disposition at that fix scope. The six full-page/hero captures were regenerated and remained valid. This is design-preview acceptance, not deployment or financial-readiness approval.

Cloudflare/OpenNext compilation, post-build TypeScript, 57 Stellar/client tests and the existing wallet-state regression passed. Browser checks cover the demo, keyboard FAQ, anchors, responsive layout at 1440/390/320px and no Cavos/API initialization on the landing. Existing dependency bundle and QR SSR title warnings remain. The preview stays at `/landing` with indexing disabled; it is not deployed.

The existing mechanical report at `/private/tmp/copby-landing-design-detect.json` contains 69 advisories against the prior wallet-only system: 17 color, 49 font-size and 3 radius occurrences. These describe the intentional, scoped marketing extension now recorded in `DESIGN.md`; they are not a reason to recolor or resize the wallet. The detector was not rerun as part of documentation.
