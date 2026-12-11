# CoDi role separation implementation plan

> **For agentic workers:** Use superpowers:executing-plans task by task. The user explicitly approved implementation; execute inline without another approval round.

**Goal:** Separate payer, merchant and operator experiences, bound the operator fee to 2–6%, and support Cavos operators plus existing Pey accounts without changing historical payments.

**Architecture:** Reuse authenticated collection APIs, encrypted D1 snapshots and escrow verification. Persist operator access/signing mode per new payment; legacy records retain their original configuration. Dedicated routes wrap the existing collection components.

**Tech Stack:** Next 15, React, TypeScript, D1, Stellar SDK, Cavos, Pey.

**Spec:** `docs/superpowers/specs/2026-12-11-codi-role-separation-design.md`

## Global constraints

- `feat/codi`, local Testnet only, commits per logical change and push; no deployment.
- Operator commission 200–600 basis points, default 200; integer flooring to USDC's seventh decimal. Direct USDC has no bank operator fee.
- Merchant receives full MXN; protocol fee remains separate; COP By fee zero.
- Preserve existing accepted quotes, signatures, destinations and hashes.
- No real bank/payment/wallet signing actions by the agent. No secrets in Git or output.

## Review focus

- Old client sends arbitrary fixed fee: reject it at API boundary.
- New operator configuration must not strand an old Freighter payment.
- Lost sponsored-send response must reuse the saved envelope and never submit directly first.
- A different browser wallet or a typed role/id cannot access private operator or bank data.
- Reload/auth callback must restore the correct role route and merchant opt-in.

## Task 1: Percent fees

Files: `payment-service.ts`, `payment-types.ts`, `api.ts`, `collection-client.ts`, payment panel/receipt, service/API/browser fixtures.

- [x] Add failing tests for MXN quote at 200/600 bps (5 USDC principal → .1/.3 fee), reject 199/601/fractional/NaN, reject legacy `bankFeeUsdc` payload, preserve accepted snapshot.
- [x] Run `pnpm test:collections` and observe new failures.
- [x] Change `quote(..., operatorFeeBps:number)` and API/client field to `operatorFeeBps`. Persist optional bps on new quotes; keep `bankFeeUnits` for historical hash compatibility. Form exposes constrained percent selector (2,3,4,5,6) with default 2; receipt distinguishes historical bank fee.
- [x] Update API/browser fixtures, run collection suite and types, commit.

## Task 2: Separate role routes and merchant opt-in

Files: `stellar-home.tsx`, `home-tabs.tsx`, spend QR entry, collection route wrapper, `/collections/{merchant,pay}/page.tsx`, safe login-return helper, UI tests.

- [x] Add failing browser/SSR checks for absent trial/operator links, hidden Cobrar before profile creation, dedicated role routes and safe return-path validation.
- [x] Remove trial/operator home entries. Profile existence enables Cobrar access. Explicit «Tengo un comercio» opens merchant route; Gastar QR opens payer route. Reuse existing authenticated merchant profile as opt-in, not a client-only role toggle.
- [x] Add route wrappers with wallet identity, login/preparation state and permitted internal callback restoration. Preserve in-progress legacy entry recovery.
- [x] Run relevant suites and types, commit.

## Task 3: Cavos operator and saved identities

Files: payment service/repository/types, escrow service/config, operator page/panel, escrow client, financial tests.

- [x] Add failing tests: new Cavos operator config; payer cannot operate; operator session/signature mismatch denied; changing current config still permits original old payment; accepted hash unchanged; Cavos operator persists before relay with no direct broadcast.
- [x] New payments persist `operatorAccount` and `operatorSigning` plus required original contract config. Optional configured Cavos operator address drives new payments only. Historical fallback remains original payer/Freighter setup. Enforce immutability of signing/access metadata in repository.
- [x] Configure each escrow engine from its saved payment. Skip direct operator broadcast only for persisted Cavos mode; relay and reconcile same signed inner envelope. One explicit action prepares, signs, saves, submits; retain clear recovery actions after cancellation/unknown result.
- [x] Run financial/client/API suites and type check, commit.

## Task 4: Link existing Pey account

Files: QR service, repository bank linkage uniqueness, API/client, merchant form and Pey tests.

- [x] Add failing tests: verified existing ACTIVE account links without POST creation; id plus wrong holder/CLABE rejects; no foreign bank data returned; another merchant cannot link same provider account; registration path remains intact.
- [x] Add explicit existing-account input with provider id and holder details; GET canonical account, compare identity, persist encrypted owned record and current status. Reuse D1 uniqueness/atomic checks, adding a local migration if needed.
- [x] Merchant chooses «Ya tengo una cuenta en Pey» or register new. Explain missing bank id without silently binding default API-key account.
- [x] Run collections and D1 tests, types, commit.

## Task 5: Integrated verification and handoff

- [x] Update browser fixtures and run full payer/merchant/operator paths including MXN manual, cancellation/recovery and old Freighter path.
- [x] Inspect mobile/desktop screenshots, keyboard focus and receipt PNG; run collections, Stellar, D1 and types; stop dev briefly for Cloudflare build if needed and restart it afterward.
- [x] Independent final review of whole change, address important issues with regressions. Update user guide and configuration documentation, mark plan results, commit and push.
- [x] Explain separate browser profiles, new operator public-address authorization and existing Pey bank-id requirements; no automatic real signatures or payments.

## Execution ledger

- Approved design: `dbd59c0`; initial workspace clean on `feat/codi`.
- Execution: inline; reuse this worktree, no new dependencies. Existing server remains running unless verification requires a build.

- Task 1: `096f715`, fee tests RED→GREEN, 55 collection checks + types.
- Task 2: `f38b1ff`, route return and merchant link checks RED→GREEN, 56 collection + 60 Stellar checks.
- Task 3: `03b9f51`, Cavos operator persist-before-relay and frozen identity RED→GREEN; complete Cavos and legacy Freighter browser flows.
- Task 4: `2c9ae0a`, existing bank identity/uniqueness RED→GREEN; new and existing bank browser paths + D1 pass. No migration needed; provider id already has a UNIQUE constraint.
- Final independent review: two important findings fixed with RED→GREEN regressions: actor-scoped recovery after 101 unrelated newer payments and mandatory re-quote for unaccepted historical MXN fixed fees. Accepted snapshots remain unchanged.
- Operator device-approval/loading and saved commission selection were verified and corrected during the role UX pass. No deferred findings.
- Ruling: use a paginated encrypted-snapshot scan before the per-user result limit instead of a new operator index migration — supports legacy records without re-encryption; scanning cost grows with this local pilot's total payment history and should be indexed if enabled at production scale.
- Ruling: keep the original Freighter environment variables as legacy recovery configuration; the new operator's Cavos address controls new payments only. Do not replace legacy values when changing the current operator.
- Final checks: 63 collection + 60 Stellar checks, D1/workerd contracts, 22 role/QR UI scenarios, new/existing bank setup, Cavos/Freighter complete USDC/MXN synthetic journeys, lost-response and cancel recovery, types, OpenNext build and visual inspection. Physical Cavos signing and real MXN receipt remain user-run.
- User supplied the new public Cavos operator address; authorized in ignored local env and pilot invites only. No secrets committed; no deployment.
