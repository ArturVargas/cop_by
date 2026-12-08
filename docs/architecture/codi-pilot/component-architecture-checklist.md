# Component architecture checks

This is an internal product module in the existing application, not a standalone service or a new custody SDK. Proposed paths below are planning names; no files have been scaffolded.

| Component | Responsibility | Inputs / outputs | Reuse |
| --- | --- | --- | --- |
| Merchant service | Owned profile, default and readiness | Wallet owner + merchant settings → versioned profile | Existing wallet-proof sessions and CSRF |
| Collection service | Issue, reserve, price, transition and recover orders | Owned commands → immutable snapshots + audit | Existing D1/CAS/encryption patterns |
| Pey adapter | Register/read accounts, issue QR, query observations | Server-only provider calls → validated provider records | Existing raw-body webhook and timeout patterns |
| Escrow adapter | Build/inspect protocol steps and canonical state | Frozen roles/amounts → validated action payloads and observations | Stellar SDK/Cavos signing primitives |
| Operator actions | Manual bank confirmation and role-bound release | Proven allowlisted signer + assigned order → audited actions | Existing ownership/authorization principles, not end-user permissions |
| Reconciliation | Refresh incomplete external actions | Durable inbox + work queue → canonical facts | Existing scheduled Worker infrastructure |
| Receipt projection | One collection with route-specific evidence | Reconciled facts → customer/merchant receipt | Existing activity/receipt export primitives |

## Proposed module map

```text
apps/web/src/lib/collections/       # collection and merchant domain
apps/web/src/lib/collections/providers/ # Pey and Trustless Work boundaries
apps/web/src/app/api/merchant/      # merchant-owned commands
apps/web/src/app/api/collections/   # issuer/payer flows with scoped access
apps/web/src/app/api/operator/     # explicitly restricted operator actions
apps/web/migrations/d1/            # additive schema after approval
```

## Boundary checklist

- [ ] Provider credentials never enter client bundles or public QR payloads.
- [ ] Merchant ids, bank accounts and destination revisions are authorized server-side.
- [ ] External API callbacks are signature-checked, replay-bounded and durably deduplicated.
- [ ] Domain service alone applies allowed transitions and version checks.
- [ ] Scheduled refreshes use the same service as interactive status requests.
- [ ] Customer and operator only sign payloads bound to their expected roles, network and order revision.
- [ ] Public scan response reveals enough to review the sale, without exposing bank or personal details.
- [ ] Complete QR hash/ownership mapping is checked; arbitrary external QR ids cannot select another order.
- [ ] Unknown action results remain resumable and cannot create another payment/escrow.
- [ ] Default/preference updates leave issued orders and accepted price terms unchanged.
- [ ] MXN-only merchant entry; app-calculated USDC equivalent and exact merchant net are distinct from payer gross and itemized customer-paid external charges.
- [ ] No COP By collection fee, FX markup or extra DEX swap is inherited from existing bank-ramp configuration; applicable fees enter the accepted payer total once, without duplicate provider/sponsored-gas charges.
- [ ] Bank observation provenance is retained independently of manual confirmation and chain settlement.
- [ ] Funded orders survive reload/logout, QR expiry and service interruptions.
- [ ] New collection data stays separate from ramp provider operation semantics.
- [ ] Existing TuCOP production flows and the isolated Pods branch are unaffected.

## Open component qualifications

Exact external wallet adapter, Trustless Work contract/API version, rate source, optional private evidence storage, and per-environment gas mechanism require qualification or product decisions before implementation. Do not create generic custody, queue or multi-chain frameworks for the pilot.
