# Bank receipts, recovery and recipients implementation plan

**Goal:** One receipt per COP By bank payment, a secondary commission, no stale draft/terminal payment cache, and reusable successful recipients separated by rail.

**Architecture:** Keep encrypted D1 financial records/idempotency. Add an authenticated same-origin history view derived from owned operations and persisted funding XDR, never infer commissions from small amounts. Match chain hashes/inner hashes and exact source/destination/amounts; unrelated batched transfers stay separate. Return only successful recipients with masked keys/local destination ids, no full keys or CPF. Reuse a destination through fresh server verification and holder confirmation. Existing green/purple visual system remains.

**Scope:** Bre-B and PIX payment flows; SPEI is a separate inactive recipient group until its corridor is integrated. No real quotes, payments or signing during tests. Commit each logical change, push and deploy after checks.

- [ ] Authenticated history/recipient projections: real XDR regression and owner/origin tests; D1 and memory listing; no provider request when listing.
- [ ] Group matching chain operations into one bank activity item and extend the existing exported receipt with primary fiat payout and secondary exact USDC commission. Cover split pages, wrong hashes/amounts, fee-bump inner hashes and bank pending/refund status.
- [ ] Cache only uncertain/prepared/submitted funds; remove drafts, terminal entries and stale legacy markers after canonical lookup. Keep same-transaction recovery and do not erase financial backend records.
- [ ] Reuse only completed recipients per currency through fresh destination GET/confirmation; retain amount validation. No raw banking data in localStorage.
- [ ] Ramp/Stellar/D1 and browser regressions, export image check and one batched desktop/mobile QA. Focused independent review; build, deploy, HTTPS smoke; commits/push.

Known constraints: existing paid payments have persisted funding XDR and reported fee-bump hashes; public on-chain history cannot disclose private recipient/fiat metadata. The existing signed wallet session is the ownership boundary. Bound recent server history to 200 records; on-chain pagination remains independent and never hides unrecognized transfers.
