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
- [ ] Add failing tests for dedicated credentials, missing-key non-fallback, host/environment validation and shared-repository KYC isolation.
- [ ] Run test:ramp, confirm failures; implement settings in pods-client.ts, runtime wiring and sandbox ownership/fingerprints in kyc.ts.
- [ ] Run test:ramp/type-check; commit separately.

## Task 2: Wallet-owned KYC
- [ ] Add failing wallet tests using real PodsKycService and fake provider HTTP: owned session/status/reset/limits, forged fields, origin/CSRF, disabled/network gates.
- [ ] Implement KYC capability plus /api/wallet-ramp/pods/{capabilities,kyc/session,kyc/status,kyc/reset,limits}; derive source wallet/customer; reuse existing handlers.
- [ ] Run test:ramp/type-check; commit separately.

## Task 3: Verification and handoff
- [ ] Run ramp/Stellar tests, type-check and Cloudflare build; focused review, regression-test important findings.
- [ ] Document endpoint contracts, controls and remaining exact Stellar/production KYC prerequisites; commit and push. No production deploy in this slice.

## Execution ledger
Starting point: clean 7d93675. Official guides fetched 2026-11-30 list EVM/Solana hosted KYC, without a Stellar PIX example; user confirms direct provider support.
