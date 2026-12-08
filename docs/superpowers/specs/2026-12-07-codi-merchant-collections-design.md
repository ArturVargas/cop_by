# COP By merchant collections and CoDi pilot design

Status: draft for product review. Date: 2026-12-07.

The full design is maintained in [architecture-v1.md](../../architecture/codi-pilot/architecture-v1.md). This entry points to the architecture artifacts rather than duplicating the specification.

Confirmed product direction:

- Merchant creates an amount-specific collection; a customer scans it in COP By and pays Stellar USDC.
- Merchant can receive USDC in their wallet or MXN in a linked bank account.
- Store a merchant default; each new collection copies it. Issued collections do not change when the default changes.
- Merchant enters and tracks all sales in MXN; the app calculates USDC automatically. Preserve the full MXN net amount when settling to the bank.
- Target zero COP By collection fee, spread and extra swaps. Add applicable external protocol/provider/network fees once to the customer's final total, itemized and accepted before signature; preserve the merchant's full net amount.
- Use existing Cavos wallet infrastructure and Pey account registration/CoDi QR capabilities.
- The SOW pilot retains one designated operator, manual bank confirmation and a separately controlled external receiver wallet.

Recommended architecture: reuse the existing Cloudflare-hosted application; share collection identity and receipts, with direct USDC settlement and escrow-backed manual MXN settlement. The [decision matrix](../../architecture/codi-pilot/decision-matrix.md) compares alternatives. The [backlog](../../architecture/codi-pilot/implementation-backlog.md) contains dependencies and acceptance criteria.

The automatic quote source, precise external fee calculation/refund terms, limits and actual funded recovery authority/path must be resolved before mainnet. The customer cost bearer is confirmed. TuCOP Stellar on-ramp activation is a separate readiness task with a December 10, 2026 13:00 Mexico City reminder; the current manual USDC-to-MXN route does not already use it. The expanded merchant scope requires review against the SOW. No feature code, dependencies, contract deployment or production configuration is changed by this design.

Next: review the proposed architecture and product decisions, then write a detailed implementation plan after design approval.
