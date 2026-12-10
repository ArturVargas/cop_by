# Real-wallet escrow qualification

User-authorized slice of [CoDi implementation step 1](2026-12-07-codi-pilot-implementation.md). Execute inline on `feat/codi`; no deployment. Specification: [qualification report](../../architecture/codi-pilot/qualification-report.md) and the user's request to test Cavos/Freighter and personally sign.

## Scope

Prepare a local, explicitly enabled test bench at `/escrow-testnet`. Reuse Cavos login, collection access proof and local D1. Preserve all existing collection funding blocks. One fixed 1.0000000 Circle-USDC Testnet escrow; no fiat/Pey call, market quote or CoDi payment is represented by this test.

Payer: the existing authorized Cavos Testnet account. Operator/receiver/approver/release signer: the user's selected Freighter Testnet account. Full addresses are configured only in ignored local settings and shown for explicit review in the local screen. Resolver/platform: payer for this two-wallet qualification only; this does not settle production recovery authority. All roles must be shown before funding.

Use fixed Testnet Horizon/RPC/API hosts and Circle issuer/SAC. Provider XDR must match source, expected method/target, asset, amount and roles; source-account Soroban authorization only. Changed factory/WASM requires qualification, not automatic acceptance. Never import wallet secrets. Persist unsigned/signed attempts before submission, reconcile canonical hashes and retain unknown outcomes. Cavos submission uses its SDK's Soroban fee-bump relayer path; Freighter pays its own XLM fees. No fallback to an operator-controlled protocol fee recipient. Release remains blocked unless official protocol treasury is explicitly configured and matched against the provider instruction.

## Tasks / commits

1. **Validated preparation and persistence:** Add testnet-only probe types, provider/chain validation, versioned D1 state and one fixed run per invited payer; reuse collection session/CSRF. Tests must reject mainnet/remote enablement, wrong roles/amount/issuer, unexpected auth, competing prepares, altered signatures and replay. Run `pnpm test:collections` and meaningful SQLite contracts. Commit backend increment.
2. **Wallet signing screen:** Add official Freighter connector and wallet-token UI. Separate preparation, review, explicit signature, persisted submission and canonical refresh. Show trustline preparation, current signer, roles/amount, transaction/contract links and actionable errors. Wallet/network changes cancel continuation. Test signing/submission invariants and UI with synthetic wallets; no claim that fixture signing proves a real wallet. Commit client increment.
3. **Local qualification / handoff:** Apply only the additive local migration, configure ignored local flags/addresses, inspect actual prerequisites and provider drafts without signing. Run existing collection/Stellar regressions, types/build and one independent change review. Record exact instructions and unresolved gates. Commit documentation and push `feat/codi`. User performs every real wallet signature; live results are recorded only after observation.

## Review focus

- A browser reload or relay timeout must not create another funding instruction or debit.
- A malicious provider payload must not change roles, asset, fee recipient or operation count.
- A signed transaction must satisfy the actual account threshold and match the stored envelope.
- A forged relay hash must not mark an operation confirmed; canonical inner transaction and state must match.
- Production and non-local origins must remain unable to expose this bench, regardless of browser flags.

## Initial evidence — December 10

Baseline: 20 collection tests pass. Read-only Horizon checks: payer exists with an authorized Circle USDC trustline and no own XLM; operator exists with Testnet XLM but no USDC trustline. No new transaction was submitted. Official Freighter API 6.0.1 selected. The installed Cavos SDK signs external XDRs and submits sponsored Soroban transactions via `relayer.submit("soroban", feeBumpXdr)`. Qualification now builds the fee bump using the actual inner inclusion fee and resource fee rather than assuming the SDK helper's fixed 100-stroop base fee.

## Final review corrections

Bind submission to the displayed run/action/hash; permit an audited, explicit draft-only retry; preserve unverified outer hash candidates across reload; independently check factory and child executables and simulation authorization trees; enforce medium-threshold signer weights, hints and no unmatched signatures; use the real Soroban fee-bump builder in offline tests; verify final Circle transfer recipients/amounts. Large XDRs are rejected before offering a draft so its signed form fits the existing bounded HTTP reader. The official protocol fee recipient remains a funding gate. See the manual check for completed validation and evidence still requiring the user.
