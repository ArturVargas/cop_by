# Digital dollars landing — implementation plan

**Goal:** Build an unpublished Spanish landing preview at `/landing`, with “dólares digitales” as the primary message and USDC/Stellar explained in product details.

**Approved direction:** The user accepted the shorter Conta-inspired editorial/product approach: warm ivory, COP By green, dark type, an original Latin American everyday-commerce illustration and an illustrative payment/receipt demo. Preserve the wallet identity and existing routes; do not copy competitor assets or claim their backing.

**Architecture:** Keep root HTML/fonts shared. Move wallet pages into a route group with the existing Cavos provider and account navigation so the marketing route can stay independent of login/wallet initialization. Use a server-rendered landing with one local interactive demo and native FAQ disclosures. Scope styles to the landing, reuse brand colors, and use local optimized image assets.

## Delivery tasks

1. Create `codex/landing-dolares-digitales` from the current clean `feat/codi` checkout. Add the marketing route shell and retain `/`, `/activity`, `/analytics` and API URLs. Verify existing wallet tests; commit the shell separately.
2. Generate an original commerce illustration, optimize it locally and keep its exact prompt/provenance. Build the approved message/section flow, bounded product claims, illustrative receipt demo, FAQ, working wallet CTA and responsive/mobile navigation. No account creation, funds, forms transmitting data, fabricated metrics or testimonials.
3. Verify desktop/mobile, keyboard and FAQ/demo controls, asset loading, overflow, reduced motion, and absence of wallet initialization on the landing. Run TypeScript, relevant wallet regressions and Cloudflare build. Perform one batched visual review plus one correction batch if needed, get an independent final review, document and commit. Push the new branch; do not deploy or merge.

## Content boundaries

- Primary copy: **Recibe dólares digitales. Paga en moneda local.** CTA **Abrir COP By**, secondary **Ver cómo funciona**.
- Explain that COP By uses Circle USDC on Stellar; it is not a bank account or physical USD deposit.
- Show bank corridors honestly. Update after user review on December 10: PIX is working according to the project owner; remove the tested/validation badges and obsolete qualification footnote from the country list. Do not imply automatic on-ramp, universal availability or guaranteed delivery times, or enable the separate Pods integration.
- Explain that users see the local amount and total before signing. Do not advertise zero fees or use a live-looking unqualified quote calculator.
- Any specimen amounts, names and completed receipt in the marketing demo are explicitly illustrative, not actual transaction evidence. No made-up chain hashes.
- The merchant QR flow remains a clearly labeled testnet pilot with no payable quote or USDC funding; it must not become the main live-product promise.
- No deployment, production settings changes, provider operations or modification of Pods integration.

## Review focus

Root wallet paths/providers must survive route-group movement. Landing should not load wallet auth/relay requests. Demo step changes must not imply a real payment or change a quoted amount. Mobile must show useful product content without hiding the CTA. FAQ/menu must work with keyboard and no custom focus trap; reduced motion must preserve visible content.

## Completed verification — December 10

- Shell isolated in `c1f7a22`; original art and exact prompt provenance committed in `23e5f11`. No wallet destination, API, provider setting or production configuration was changed.
- 57 Stellar/client tests and the existing wallet-state regression passed after updating the moved activity-page test import.
- Cloudflare/OpenNext build passed. The first standalone type check saw stale `.next/types` paths from before the route-group move; regenerating them through the build fixed that check. The subsequent type check passed.
- Production-mode browser checks passed at 1440px, 390px and 320px: wallet CTAs, all anchors, keyboard FAQ, three illustrative payment stages, no horizontal overflow, loaded artwork, no page errors/failed assets and no Cavos or API initialization on the landing. Root wallet URL returned HTTP 200.
- Independent review accepted the visual direction and identified one anchor offset defect. Its added test failed against the old build and passed after the CSS correction. Reviewer scored that fix resolved from desktop/mobile captures; disposition ship at that fix scope.
- Original WebP is approximately 380KB, carries an adjacent exact-prompt record, and passed provenance scan (one raster, zero missing). Scoped design additions are recorded in DESIGN.md and the design sidecar; wallet styles remain unchanged.
- Existing dependency bundle warnings (duplicate case and negative-zero comparison) and QR SSR title warnings remain outside the landing scope. No new live payment, provider operation, merge or deployment was performed.

Preview route: `/landing` with `noindex, nofollow`. The current wallet remains at `/`. Public launch, final legal/support links and any promotion of pilot routes require a separate publishing step; no missing destination was replaced with an invented link.
