# Bank receipt on payment completion

The completed TuCOP payment screen only rendered a status and New Payment button. Receipt sharing existed on Activity, so SPEI completion never displayed the existing receipt.

The payment flow now retains the authenticated bank history response and automatically opens the existing StellarReceipt component only when the operation and matching immutable payment snapshot are both paid. Match by operation id, wallet and network. The receipt preserves fiat payout, exact USDC payment/commission/total and transaction hash. Sharing/download reuse the existing exporter. Late history requests cannot replace newer results. A missing or failed lookup keeps the paid status and offers a receipt-only retry; it cannot create or fund a payment. New Payment clears the completed view. Focus moves to the receipt heading.

Verified the production-baseline35 Stellar tests, TypeScript, Cloudflare build and Chrome processing-to-paid SPEI simulation, failed lookup/retry, exact3.17USDC total, secondary commission, single receipt, focus and New Payment cleanup. Desktop1280/mobile390 screenshots and complete PNG export passed. No financial writes or real test payments.

Production patch is isolated from c8409e3 on codex/fix-spei-completion-receipt. Unpublished Pods integration stays separate on codex/backend-pix-pods and must not be deployed.
