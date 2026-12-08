# CoDi foundation qualification report

Date: December 7, 2026, America/Mexico_City. Some chain timestamps are December 8 in UTC. Branch: `feat/codi`.

## Result and limits

The foundation now has an interactive local prototype, tested exact USDC/MXN reference pricing, and real testnet contract funding, approval, release and recovery evidence. **This is not a mainnet or bank-payment launch.**

| Area | Observed result | Not established |
| --- | --- | --- |
| CoinGecko | Existing provider found in `/api/token-prices`; public USDC/MXN response and timestamp verified; exact preview arithmetic passes tests | Configured API key, executable bank rate, operator rate commitment |
| Escrow API | Authentication, deployment, funding, milestone and approval succeeded | Provider release endpoint remains inconsistent; its release/distribution payloads are not approved for signing |
| Escrow contract | Release and recovery succeeded through explicit testnet SDK contract calls | Production protocol treasury, Circle-USDC compatibility, mainnet operational readiness |
| Cavos | Installed `CavosStellar.signXdr` method signed actual testnet envelopes using disposable local control keys | Cavos Vault login/popup, real user signing, live Cavos sponsorship |
| Prototype | Nine mobile/desktop views and eleven behavior/layout checks; receipt-refresh finding fixed and independently rechecked | Camera, bank onboarding, durable orders, wallet/API integration |

## Market reference and precision

The repository already has a CoinGecko integration, not a CoinMarketCap implementation. Its existing endpoint asks for USD/COP and the production route currently reports a missing `COIN_GECKO_API_KEY`. No existing production credential was copied, replaced or exposed.

The probe used:

```text
GET https://api.coingecko.com/api/v3/simple/price
ids=usd-coin
vs_currencies=mxn
include_last_updated_at=true
precision=8
```

An observed public response produced 19.79969260 MXN per USDC at `2026-12-08T02:37:05Z`. For a 100 MXN reference purchase the exact rounded-up principal was 5.0505835 USDC. This is a historical observation, not a current or executable quote. The anonymous public request worked for this probe; it is not a production service-level or key-configuration guarantee.

`parseMarketReference` rejects stale, future, missing, nonpositive and overprecise prices. Proposed preview timing: source age under 120 seconds; lifetime at most 60 seconds and bounded by source freshness. `previewCollection` uses integer centavos and BigInt arithmetic, rounds principal up to one USDC stroop, adds supplied external charge amounts once and returns `kind: reference_only`. It does not issue funding instructions or infer a provider fee from the exchange rate.

Before real collection quotes, configure the existing key, validate caching/freshness server-side, obtain the operator's commitment to the accepted price, and compute actual protocol/provider net/gross amounts. Do not assume USDC equals USD or introduce an extra swap/markup.

## Testnet scope and asset

- Horizon: `https://horizon-testnet.stellar.org`; RPC: `https://soroban-testnet.stellar.org`.
- Provider: `https://dev.api.trustlesswork.com`, V1 single-release endpoints.
- Factory observed and pinned in the probe: `CDHBR6AFWLSLZGAQSXGYRBUEMZHV4AYHH7EAXVOU5VKOV3P5LSERR37D`.
- Asset: **self-issued test token with symbol USDC, not Circle USDC**; seven decimals.
- Test issuer: `GC36LWXMDIGP5DQRDRTEXIS2YLCBDCPDOBFBNNAAPRMORUOC7IFBZXHY`.
- Test SAC: `CCVQI7FRXLX6SGHN5UO2ZP2A5K7XPCESK4YFLMYZGPDGORJS65LNTAYE`.
- Accounts and XLM came from isolated testnet keys/Friendbot. No mainnet wallet was used.
- Platform fee was zero. Explicit direct-contract calls used the disposable test platform account as the **test protocol fee collector**. This does not qualify the real Trustless Work treasury address and is not a COP By production fee configuration.
- Private state and keys are stored only in an OS temporary file with mode 0600; the API key is in ignored `.env.local`. Public evidence below contains no secret keys.

The testnet provider rejected the old `trustline.name` field; its live request accepts `trustline.symbol` and a classic issuer address. The provider also rejected role wallets despite their self-issued USDC trustlines/balances. Adding empty Circle testnet USDC trustlines to the role wallets allowed deployment to proceed; the actual escrow asset remained the self-issued SAC, verified in transaction arguments and balances. This is an observed API qualification requirement, not proof of the provider's internal implementation.

## Release scenario

Escrow: [`CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47`](https://stellar.expert/explorer/testnet/contract/CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47).

| Action | Canonical successful transaction |
| --- | --- |
| Deploy through API | [a1661a45…](https://stellar.expert/explorer/testnet/tx/a1661a456bf06b419bbf04c1bbd2418912922f9828dd4bfe090bb681f384eb89) |
| Fund 1 test token through API | [676d628d…](https://stellar.expert/explorer/testnet/tx/676d628dff93ff230761205bddf753d3ffc704d654cf08ce7d11bba318a7c3b6) |
| Mark milestone complete through API | [a056c71b…](https://stellar.expert/explorer/testnet/tx/a056c71b53bdeafb2552325e3d550f88e81506a66bbeaee61ef76899c865b323) |
| Approve through API | [af231305…](https://stellar.expert/explorer/testnet/tx/af231305a5991b665bba42a21c5593362ed51935906f89a28a0d71ebd283be89) |
| Release through explicit SDK contract call | [cf06c144…](https://stellar.expert/explorer/testnet/tx/cf06c1442854953ffa511124f5d17522c01798d5cc6b2404688ed42e3b22c591) |

Observed recipient increase: **0.9970000 test USDC** from a 1.0000000 escrow; escrow balance after release: **0**. The service-provider, approver and release-signer roles shared the operator signing account; the receiver was a different disposable account. Actual API-returned operations and role arguments were inspected.

### Provider release API blocker

`POST /escrow/single-release/release-funds` returned HTTP 400, `Escrow already in dispute`, on repeated reads of the same funded/approved contract. No dispute action had been submitted. `GET /helper/get-escrow-by-contract-ids` with `validateOnChain=true` returned `flags.disputed=false`, milestone `approved=true`, balance 1 and no reported inconsistencies. Its `contractIds` query must be an array; one scalar value is rejected.

The explicit SDK call to `release_funds` on the same contract then succeeded. **Do not treat the provider API release as qualified or silently implement this diagnostic path as a production fallback.** The provider should receive the contract id, rejected endpoint/message and successful canonical transaction for investigation. This task did not contact the team.

## Funded recovery scenario

Escrow: [`CDZUKXIMSI7ZGX3CVZQG3BFZ37PP7TC3TRQGJH75RAF2IZAGPFCAHNAK`](https://stellar.expert/explorer/testnet/contract/CDZUKXIMSI7ZGX3CVZQG3BFZ37PP7TC3TRQGJH75RAF2IZAGPFCAHNAK).

| Action | Canonical successful transaction |
| --- | --- |
| Deploy through API | [07f09517…](https://stellar.expert/explorer/testnet/tx/07f0951700280c7471204a2b0939b6f7a8657763935f0a4c760d1c409b8c275b) |
| Fund 1 test token through API | [221d2e8c…](https://stellar.expert/explorer/testnet/tx/221d2e8cea7603f296ac4823095022498c6382fd09c7e2d237bcfaec4bc0ddfc) |
| Open recovery via contract dispute primitive | [bc5622f8…](https://stellar.expert/explorer/testnet/tx/bc5622f8ed8469994bcdd8952afafe51ef60201c2181c9fd875bef797f406fd3) |
| Return through resolver's SDK contract call | [8a4d3009…](https://stellar.expert/explorer/testnet/tx/8a4d30093efb3577e4c4cea9ed56bed9211b6d33cf1dc0ba4d7ffef30cda14f5) |

Observed payer increase: **0.9970000 test USDC**; escrow balance after recovery: **0**. The operator role opened the recovery action and a distinct resolver signed resolution. A depositor did not gain an invented unilateral withdrawal right.

The contract's distribution input summed the full 1.0000000 balance; the observed output was net of the protocol charge. This demonstrates why API descriptions and exact contract fee semantics must be qualified before displaying a refund promise. Already incurred protocol/network costs must have disclosed recovery terms; the probe does not guarantee a full gross refund.

## Signing and retry review

The runner executes the installed Cavos SDK signing method with disposable local test control keys, verifies signatures, and preserves transaction hashes. It is **not a browser Vault login, popup or relayer sponsorship test**. Network fees were paid by test accounts.

Independent review found and verified fixes for:

1. Persist the classic signed envelope/hash before Horizon submission; reconcile unknown results without another issuance/payment.
2. Preserve deployment request/configuration and recover a missing contract id from canonical transaction results.
3. Reject unexpected provider operation types, target contract/factory, method, roles, asset, amount and initialization arguments before signing.

The pinned testnet factory can change; a changed factory fails closed for explicit requalification. Provider treasury/distribution signing remains blocked until its parameters are qualified. `--direct-contract-test` is a separate opt-in restricted to the self-issued isolated token and is accurately reported as not qualifying the API release path.

## Reproduce

From `apps/web`, with Node 22 and a local ignored credential file:

```sh
node scripts/test-collections.mjs
node scripts/probe-collection-rate.mjs --public-reference
node --env-file=.env.local scripts/probe-codi-escrow-testnet.mjs --execute-testnet
```

The public rate probe is reference-only. For production configuration, supply the existing `COIN_GECKO_API_KEY` rather than depend on anonymous access. The normal escrow runner stops at unqualified provider behavior. The diagnostic SDK path requires the additional explicit `--direct-contract-test` flag. To resume, pass the private state path printed by the runner; never create new accounts/contracts merely because a response is unknown. `--retry-validation` retries rejected unsigned HTTP-400 requests; `--retry-unsigned` is limited to a checkpoint with no signed envelope, hash or submission.

The local prototype can be served from `docs/architecture/codi-pilot/preview` using a loopback-only static server. It has no real payment connections; see [screens](screens.md) and the [design review](preview-design-review.md).

## Checks and next gates

- 44 Stellar checks, 103 ramp checks, five collection-pricing tests and TypeScript passed in the foundation run.
- Eleven prototype behavior/layout checks passed; nine captures were reviewed at 1440px/390px.
- Mainnet gates remain: real Circle testnet USDC, actual Cavos Vault signing and sponsorship, official protocol treasury, API release correction/qualification, accepted operator pricing and caps, owned Pey account/QR flow, durable order storage/reconciliation and signed recovery operations.
- TuCOP Stellar on-ramp activation remains separate; reminder scheduled for December 10 at 13:00 Mexico City. No Pods or production deployment was performed.

Sources: [Trustless Work API](https://docs.trustlesswork.com/trustless-work/api-rest/introduction), [official V1 request reference](https://github.com/Trustless-Work/trustlesswork-skill/blob/main/trustless-work-dev/skills/api/single-release-escrow.md), [contract interface](https://github.com/Trustless-Work/trustlesswork-smart-contract-stellar/blob/single-release-develop/contracts/escrow/src/contract.rs), [CoinGecko reference](https://docs.coingecko.com/demo/reference/simple-price).
