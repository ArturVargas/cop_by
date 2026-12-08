# Web3 architecture checks

Status: partial testnet qualification, not a completed audit. See [observed evidence and limits](qualification-report.md). Checked items below apply only to the isolated self-issued test token, not to Circle USDC or mainnet.

| Question | Design answer |
| --- | --- |
| Why Stellar? | USDC is received, locked and released as a transferable on-chain asset |
| Why a contract? | MXN path locks customer funds for a specific operator task; no decorative logger |
| Is fiat verified by the contract? | No; the operator manually attests it |
| Who signs? | Customer and merchant use their Cavos wallets; operator uses a separately controlled external wallet |
| Is a new custodial key service needed? | No |
| What is public? | Contract configuration and chain transactions; opaque application ids only |
| What remains private? | Bank data, QR payload records, business personal data and participant evidence |
| Is an external indexer mandatory? | Not selected; start from qualified canonical chain/provider reads and durable reconciliation |

## Before testnet qualification

- [x] Select pinned Trustless Work version, API environment and actual deployed contract flow for the isolated testnet probe. Provider API release still needs correction/qualification.
- [ ] Check Circle USDC asset/decimals per network and exact fee/net/gross semantics.
- [x] Deploy the isolated test contract with platform fee zero; record protocol deductions separately. Production gross-up and full merchant-net preservation are still gates below.
- [x] Verify shared operator role compatibility and required signatures for the isolated deploy/fund/milestone/approve/SDK-release case. Actual external wallet integration remains unchecked.
- [ ] Verify the operator's external signer and ownership challenge; do not import its secret into the backend.
- [ ] Demonstrate Cavos Soroban authorization and submission, including the actual gas sponsor path.
- [x] Demonstrate signed funded-but-unpaid recovery with an operator dispute action and distinct resolver, through explicit testnet contract calls. Observe net return of 0.997 from 1; do not promise a full gross refund.
- [ ] Verify wrong asset, destination, role, amount, network, time bounds and changed payload are rejected.

## Before mainnet pilot

- [ ] Product-approved rate, fee, exposure and deadline policy.
- [ ] Automatic MXN-to-USDC quoting with no merchant calculation, no application markup/swap, and itemized applicable external fees included once in the customer's accepted final total.
- [ ] Exact protocol/provider net/gross fee arithmetic, no duplicate sponsored-gas charge, changed-quote reacceptance and incurred-fee recovery terms verified.
- [ ] Correct ACTIVE merchant CoDi account and consent/ownership check.
- [ ] Correct external operator receiver and USDC trustline; sufficient fiat liquidity.
- [ ] Operator/resolver availability and tested recovery runbook.
- [ ] Concurrency/replay/unknown outcome/duplicate bank payment handling verified.
- [ ] Signer UX and receipt distinguish customer approval, funding, bank attestation and release.
- [ ] Monitoring and gas top-up responsibility assigned; no silent local-state fallback.
- [ ] Small mainnet test amounts approved; deployment enablement reviewed separately.

## Limits of the trust model

The pilot is operated, not an independent bank-payment oracle or an open trustless marketplace. A contract protects the configured release rules; it does not prove the operator's banking claim. Removing dispute UI does not remove existing contract capabilities. No automatic refund or upgrade authority is promised until verified against the pinned contract. Prefer reuse of Trustless Work to designing a new escrow protocol within the grant sprint.

References: [Trustless Work lifecycle](https://docs.trustlesswork.com/trustless-work/introduction/technology-overview/escrow-lifecycle), [mainnet protocol fee](https://docs.trustlesswork.com/trustless-work/api-rest/introduction).
