# Cavos and Freighter: local Testnet escrow check

Prepared December 10, 2026 on `feat/codi`. No deployment, mainnet change, bank payment or real wallet signature has been performed by this preparation.

## What is ready

Open [the local test screen](http://localhost:3000/escrow-testnet) in **Chrome with the Freighter extension installed**. The test runs against Stellar Testnet and the development Trustless Work API. It uses a fixed 1.0000000 Circle USDC amount, not a peso quote or a CoDi payment.

The ignored `.env.local` selects the already authorized Cavos payer and the user-supplied Freighter operator. Keys remain local. Migration `0008_escrow_probe.sql` was applied with `--local --env staging`; no remote D1 database was changed. Existing collection acceptance/funding endpoints remain disabled. The screen and probe API reject production/mainnet or a non-local origin even if their feature flag is set.

**The official Trustless Work Testnet fee recipient remains unconfirmed.** On December 10 the user explicitly authorized a temporary recipient owned by the user to continue wallet qualification. `ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT` now selects the Cavos Testnet payer ending `MT6Z5I`; Freighter remains the separate principal recipient ending `ZK2PVY`. The UI labels this as a temporary-commission test. Official and temporary recipient configuration cannot coexist; this option remains restricted to development, localhost and Testnet. The selected address and temporary mode are persisted before funding and cannot be redirected or relabeled afterward. Without either recipient, funding remains blocked.

The deployed escrow is `CBCD7E44WX2KSYCZ6YNLGYH5YP3LG5S55HAZQ2VBNXSSWZRZNORLBQLO`. It is confirmed on Stellar, but the provider's funding endpoint returns HTTP 400 `Escrow not found`. Temporary mode explicitly prepares fund/milestone/approval/release calls against this same pinned contract using Stellar RPC; deployment still uses the provider-generated draft. This is a chosen local test path, not an automatic fallback or a qualification of the provider's index/API. Funding uses the exact on-chain escrow struct and 1.0000000 Circle USDC; the unsigned draft passed an independent RPC simulation with the Cavos payer holding 15.0000000 test USDC and no own XLM. No diagnostic funding signature or broadcast was performed. The funding source remains Cavos with its Soroban relayer; the operator signs subsequent steps in Freighter.

## What the user does to sign

1. Select **Testnet** in Freighter and the operator account ending `ZK2PVY`.
2. Open the local test screen. Sign in with the existing Cavos Testnet account ending `MT6Z5I`. Cavos's approved login callback returns to `/`; use **Abrir prueba de escrow** below the transaction-history button to return. This shortcut appears only when the local Testnet probe is configured; it is separate from **Cobrar**.
3. Click **Abrir prueba con Cavos**. This restores the collection session or asks for an off-chain access proof; it does not transfer tokens.
4. Click **Conectar Freighter** and approve the site connection. This button is visible as soon as the authorized Cavos account is ready, even before the probe loads. The selected address and network must match the screen. Nothing is signed automatically on connection.
5. For **Habilitar USDC en Freighter**, click **Preparar este paso**, then **Firmar con Freighter**, and approve the transaction in the extension. It opens the Circle-USDC Testnet trustline with a 100 USDC limit, using Freighter's Testnet XLM reserve/fee. It does not send USDC.
6. Click **Enviar firma guardada**, then **Consultar este envío** if confirmation is pending. Reopening the same page and opening the same test recovers its stored action. An already active authorized trustline is detected instead of submitting another change.
7. The next step is **Crear el escrow**, also signed with Freighter. Review the fixed roles and Testnet contract before signing and sending. A changed factory or escrow executable fails closed.
8. Reopen the same test and verify **Prueba con comisión temporal** and the recipient ending `MT6Z5I`. The Cavos deposit button is enabled when the local configuration is complete: prepare, review **1.0000000 USDC**, sign, then send the saved signature. Cavos's Soroban relayer pays the XLM fee; no direct-to-Horizon fallback charges the empty-XLM Cavos account. An explicit recipient is still required even in temporary mode.
9. Freighter then signs the test milestone, approval and release as separate steps. These actions describe wallet qualification, never a bank receipt. The final check verifies canonical Circle SAC transfers of **0.9970000 USDC to the operator** and **0.0030000 USDC to the configured fee recipient**, as well as an empty escrow. In this temporary run that fee returns to the Cavos payer; it does not reach Trustless Work. Different fees or transfers require investigation rather than a success label. The official recipient and provider API remain pending even if this run completes.

The current Cavos prerequisites include an authorized Circle trustline and a positive Testnet USDC balance, but no own XLM. Freighter has Testnet XLM and initially had no USDC trustline. These are observations from preparation, not promises about balances at signing time. The app refreshes prerequisites explicitly.

## Interrupted steps

The December 10 real-wallet deployment attempt exposed two integration mismatches: the provider requires `roles.platformAddress` in its REST request (the contract role remains `platform`), and its initial milestone status is `pending`. Both are now covered by regressions. The corrected request returned HTTP 201, and the unsigned envelope passed independent RPC simulation and the pinned role/asset/contract checks. No deployment signature or broadcast was performed during diagnosis. The user's Freighter trustline is confirmed; the failed deployment draft remains recoverable in the same run using **Recuperar borrador sin firma**, then **Preparar este paso**.

- Signature and submission are separate. A signature must be stored server-side before any broadcast.
- Submitted actions are bound to the displayed run, action and inner hash. A stale tab cannot submit a later step. Resend uses the same signed envelope/sequence, never a new debit instruction.
- The relayer's outer hash is stored as an **unverified candidate** until a canonical fee-bump envelope matches the stored inner transaction. Failed transactions are included in bounded Horizon recovery reads. An unconfirmed candidate is not shown as a verified transaction link.
- A draft-only provider error or interrupted preparation can use **Recuperar borrador sin firma**. An expired unsigned envelope also requires a closed ledger after expiry, an unused source sequence and no canonical transaction. Every prior version remains in the encrypted audit. A signed/submitted action cannot be cleared through this control.
- If a transaction is signed but its result is unknown, consult the same action. Do not create a second escrow, change accounts to bypass a failure, or manually send tokens to a guessed address.
- This bench tests normal release. Real-wallet refund/recovery, commercial quotes and actual CoDi settlement remain later qualification work. The two-wallet test's payer/resolver role is not approval of production recovery authority.

## Verification and remaining evidence

- 36 collection tests and 60 Stellar/client/SSR tests pass, including stale submission rejection, unsigned-draft recovery, fee-bump candidate recovery across reload, wrong executable/authorization/signature rejection and final transfer verification.
- The new browser fixture uses synthetic wallets only. It verifies StrictMode, no automatic signatures/broadcasts, wrong-network rejection, reload after signing, persistence before Cavos relay and layout widths 1440/390/320. The existing 20 collection UI scenarios also passed.
- TypeScript and the Cloudflare/OpenNext build are checked separately; a successful build is not a deployment or a real signing result. Existing dependency warnings remain.
- The browser connector was unavailable in this chat. Native Cavos/Freighter approval windows and actual relayer sponsorship still require the user's manual check above.
- The observed Testnet factory executable was pinned separately from the expected child executable. After deployment and again before funding, the probe reads ledger contract-instance executables directly; a contract's self-reported JSON is insufficient. Protocol-recipient and executable configuration is immutable once used by a funded attempt.

References: [Trustless Work API](https://docs.trustlesswork.com/trustless-work/api-rest/introduction), [Testnet tokens](https://docs.trustlesswork.com/trustless-work/introduction/stellar-and-soroban-the-backbone-of-trustless-work/testnet-tokens), [single-release contract](https://github.com/Trustless-Work/trustlesswork-smart-contract-stellar/blob/single-release-develop/contracts/escrow/src/contract.rs). Local API/SDK inspection is recorded in the implementation plan. No private signing keys are accepted by the backend.
