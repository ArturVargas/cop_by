# Pods wallet KYC continuation implementation plan

> **For agentic workers:** Use superpowers:executing-plans for inline implementation and one focused final review.

**Goal:** Continue the approved modular backend with isolated Pods environments and wallet-owned KYC.

**Architecture:** Reuse PodsKycService, D1, Cavos wallet sessions and the private API. Sandbox gets a dedicated host/key and KYC namespace; production bindings remain compatible. Derive the browser KYC owner/wallet on the server. Keep Stellar funding disabled until its actual provider response is verified.

**Tech Stack:** Existing Next.js/OpenNext, Cloudflare D1 and TypeScript; no dependencies.

**Spec:** docs/architecture/ramp-backend.md and docs/superpowers/plans/2026-11-27-pods-sandbox-integration.md. User authorized continuing integration on 2026-11-30 and confirmed Pods shared Stellar support; exact contract requested.

## Global constraints
- No keys, CPF/email or bearer links in logs or browser storage.
- No real applicants, quotes, payments or Stellar transfers during verification.
- Preserve production TuCOP settings and disabled Pods flags. Commit each change and push codex/backend-pix-pods.

## Review focus
- Never send credentials to the wrong environment/host or reuse sandbox approval in production.
- Client-supplied owner, profile id, wallet and redirect cannot select another KYC profile.
- KYC endpoints work independently of TuCOP; unsupported networks remain gated.
- Preserve origin, CSRF, no-store and private API restrictions.

## Task 1: Environment isolation
- [x] Add failing tests for dedicated credentials, missing-key non-fallback, host/environment validation and shared-repository KYC isolation.
- [x] Run test:ramp, confirm failures; implement settings in pods-client.ts, runtime wiring and sandbox ownership/fingerprints in kyc.ts.
- [x] Run test:ramp/type-check; commit separately.

## Task 2: Wallet-owned KYC
- [x] Add failing wallet tests using real PodsKycService and fake provider HTTP: owned session/status/reset/limits, forged fields, origin/CSRF, disabled/network gates.
- [x] Implement KYC capability plus /api/wallet-ramp/pods/{capabilities,kyc/session,kyc/status,kyc/reset,limits}; derive source wallet/customer; reuse existing handlers.
- [x] Run test:ramp/type-check; commit separately.

## Task 3: Verification and handoff
- [x] Run ramp/Stellar tests, type-check and Cloudflare build; focused review, regression-test important findings.
- [x] Document endpoint contracts, controls and remaining exact Stellar/production KYC prerequisites; commit and push. No production deploy in this slice.

## Execution ledger
Starting point: clean 7d93675. Official guides fetched 2026-11-30 list EVM/Solana hosted KYC, without a Stellar PIX example; user confirms direct provider support.

- Task 1: complete in 1ce5825. Two intended regressions failed, then all 76 ramp tests and TypeScript passed.
- Task 2: complete in e29031e. Three wallet regressions failed, then all 79 ramp tests and TypeScript passed.
- Final review: focused fresh reviewer found no actionable findings. No scope deviations or deferred findings.
- Final checks: 79 ramp / 29 Stellar passed, D1/workerd integration passed, Cloudflare build exit 0. Local HTTP checks passed 200/401/403 gates; temporary Worker stopped after verification. No production deployment.
- Documentation and publication follow these verified commits. Exact Stellar provider example requested from the user; no unsupported funding contract implemented.
