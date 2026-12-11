# Collection QR escrow integration

**Goal:** Connect registered Cobrar QRs to durable Testnet escrow payments, including USDC receipts and explicitly operated MXN settlement.

**Architecture:** Reuse the qualified Cavos/Freighter execution engine with immutable per-collection terms and independent per-order storage. One authenticated payer reservation and one escrow per order. Operator publishes a CoinGecko-based quote and explicit bank cost, payer accepts, Freighter creates the escrow, Cavos funds it, and Freighter completes/approves/releases. MXN completion additionally requires the designated operator's recorded bank-receipt confirmation. USDC mode releases to the merchant wallet; MXN mode releases the operator's compensation only after manual settlement.

**Scope:** User approved both receiving modes and manual MXN confirmation. Existing local development/Testnet/temporary-commission restrictions remain. No deployment, mainnet activation, automatic bank payment, Pods change, private-key collection or automatic signature. The operator control session is the existing authorized Cavos pilot account; financial operator signatures remain Freighter. CoDi bank readiness and registered QR checks remain mandatory. Bank costs are explicitly supplied by the operator; COP By fee is zero. Network sponsorship is not charged again.

**Pricing:** Merchant enters MXN. Server reads a fresh CoinGecko USDC/MXN reference, the operator commits the conversion and external bank cost, and the payer accepts the exact quote before expiry. Acceptance fixes the USDC amounts until the order's funding deadline; no requote or replacement escrow afterward. Gross up the verified 30-bps integer protocol deduction so the merchant/fiat operator receives the full quoted principal. Persist source/time, net/fees/gross, receiver, payer, network, asset, roles, fee recipient and temporary mode.

## Tasks

- [ ] Exact fee arithmetic and reusable, bounded per-collection escrow terms. Regressions for amount/receiver/authorization tampering and unchanged standalone probe. Commit.
- [ ] D1 payment reservation/snapshots/audit and projection to collection state in the same atomic write. One payer/order, version checks, immutable accepted quote/contract, interrupted response recovery. Commit.
- [ ] Authenticated payment/operator API and live reference quote. No public bank data; role checks, MXN confirmation after canonical funding, deadline and concurrent-call checks. Commit.
- [ ] Payer review/accept/fund/status/receipt and merchant paid/pending views; restore from server, no automatic signature or new debit. Operator queue, quote/fees, Freighter actions and manual MXN confirmation. Commit each coherent UI change.
- [ ] SQLite + workerd persistence, financial/permission tests, browser workflows including reload and pending-vs-paid distinction, types and build. Apply migrations locally only. Record signing instructions and remaining real-device checks. Push feat/codi; no deploy.

## Review focus

Cross-wallet reads and fabricated QR amounts; two payers racing; quote expiry while a contract/signature exists; unknown Cavos relay outcome and duplicate funding; manual bank confirmation never inferred from Stellar; changing merchant defaults after creation; third-party fee net/gross rounding and same-wallet receipts; stale browser responses after account switch. Signed attempts and accepted terms must remain recoverable even after the QR expires.
