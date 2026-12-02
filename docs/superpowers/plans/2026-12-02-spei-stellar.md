# SPEI for Stellar implementation plan

## Confirmed specification
The user requested reviewing Cop-BY/cop_by feat/off_spei and adapting it to the current Stellar app. Remote tools cannot access that repository, but the clean local clone /Users/artur/Desktop/readymag/mini_apps/Celo/cop_by is on feat/off_spei at 7e7abb77943c2a0aec81817e5ecd38bf4c67e62b, matching its origin tracking ref. Relevant files: lib/breb/fiat-currency.ts, lib/breb/destinations.ts, lib/breb/month-limit.ts, lib/tucopramp/client.ts, components/spend-panel.tsx, spei-flow.test.ts. Read those as source evidence; never modify that clone.

The current official TuCOP destinations guide confirms third_party + rail=spei + clabe + owner_name. CLABE is 18 digits with 3/7/1 check digit; provider registers verified/confirmed without a Bre-B directory wait. The user explicitly said to omit address; do not copy the legacy required domicile. No raw CLABE, CPF or address in browser persistence. Selecting a successful recipient reuses its owned id and freshly confirms the displayed holder.

User explicitly chose to preserve the product monthly cap of 35,000 MXN. It applies per authenticated wallet/network and UTC month, matching the reference's user-address/month policy, independently of the provider's integrator limits. Actual used amount includes processing/paid; refunds/failed/expired do not consume spent allowance. Unsigned quotes/accepted unfunded deposits do not permanently consume allowance. Hold potential spend atomically when the first exact funding XDR is persisted; preserve holds across unknown relay/report outcomes, release on canonical failed/expired/refunded states. A transient hold is separate from used allowance. Never block persistence of real provider settlement/failure/refund observations just because a later correction exceeds policy; block new funding instead.

Read-only production preflight passed party KYC/terms and spei endorsement approved; effective MXN minimum is50. Stellar minimum remains2 netUSDC. No real recipient or payment creation/signing is authorized for agent validation; registering a real CLABE would cause a0.01MXN validation deposit.

## Interfaces and ownership
Shared apps/web/src/lib/spei.ts initially exports SPEI_MONTHLY_LIMIT="35000" and type SpeiQuota={month,limit,used,reserved,remaining:string}. Rail implementation owns adding normalizeClabe/isValidClabe helpers to this file.

Budget implementation owns RampRepository.speiQuota(customer:string,at?:number):Promise<SpeiQuota>, and D1/Memory methods, service/API limit checks, migration0005 and D1 tests. Atomically guard quota in the same SQLite update that reserves a first funding attempt; CAS failures and idempotent retries must not double-reserve. An operation's month is anchored to acceptedAt (fallback createdAt), consistent with the reference's payout creation month. Root/client reads quota using server Date.now, never a caller-chosen month.

Rail implementation owns /api/wallet-ramp/spei-quota (authenticated,no-query,no-store); it calls repository.speiQuota(customer,Date.now()). WalletRampClient.speiQuota() returns SpeiQuota. Public effective-limits lookup admits MXN; static per-operation maximum may be bounded by35000, while the private quota remains authoritative for cumulative usage. Root owns browser fixture/tests, final integration, docs, migration/deploy and publication.

## Execution
- [x] Task A: atomic monthly budget. Test exact35000, one-cent boundary, concurrent preparation, same-id replay/CAS, owner and UTC-month isolation, draft exclusion, paid/processing usage, canonical failure/expiry/refund release, unknown-outcome retention, truthful late settlement. No real D1 migrations or provider calls by subagent.
- [x] Task B: adapt CLABE validation + third-party destination/verified SPEI local confirmation; add MXN form/limits, no address, successful-recipient reuse, monthly quota display, bank receipt MXN. Existing PIX/Bre-B and Stellar exact/memo/M funding remain intact. Test backend shape/checksum/ownership and MXN sandbox fixture lifecycle.
- [x] Root: extend real browser regression for50MXN floor, bad checksum no POST, address omission, fresh holder,35000 cap and quota changes; run full ramp/Stellar/D1/TypeScript, focused reviews and Cloudflare build. One desktop/mobile visual pass. Apply additive D1 migration before app deployment, verify HTTPS and no funds moved. Commit backend, UI and rollout separately; try authorized publication, report genuine auth blockers.

## Constraints
Use existing Node22/pnpm8/OpenNext/D1/Stellar SDK and design tokens; no new dependencies, no global Git auth changes, no main merge or force push. Source branch remains read-only. Keep all integration secrets server-only. The existing unresolved Git push403 is not permission to grant third-party repo access. Financial records/idempotency are retained; no destructive cleanup.

## Ledger
- Starting HEAD9992765 with a clean working tree. Previous receipt work is deployed at Worker97668813-6c11-4a2f-9615-b2e6a253afea and has5 unpublished local commits because neither terminal nor connector currently has write access to the origin.

## Verification checkpoint
100 ramp tests and34 Stellar tests passed; TypeScript and actual local D1 passed. Chrome fixtures passed at390px and1280px with no financial execution; inspected both SPEI form captures. Production snapshot preflight found6 operations, zeroMXN, so0005 requires no historical backfill. SSH verified the source ref and successfully published the previous5 commits through9992765; no global auth change.

## Completion
Final whole-change review of861ed39 ande7bcb6f: no actionable issues or declined behaviors. Migration0005 applied to staging/production; Worker d0267a31-6b73-4701-82bf-49de0323f818 deployed and HTTPS/build parity checks passed. Monthly policy35,000MXN preserved. No real financial action performed. Keep the existing feature branch, publish without merge/force.
