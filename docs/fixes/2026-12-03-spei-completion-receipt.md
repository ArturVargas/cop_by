# Bank receipt on payment completion

The completed TuCOP payment screen only rendered a status and New Payment button. Receipt sharing existed on Activity, so SPEI completion never displayed the existing receipt.

The payment flow now retains the authenticated bank history response and automatically opens the existing StellarReceipt component only when the operation and matching immutable payment snapshot are both paid. Match by operation id, wallet and network. The receipt preserves fiat payout, exact USDC payment/commission/total and transaction hash. Sharing/download reuse the existing exporter. Late history requests cannot replace newer results. A missing or failed lookup keeps the paid status and offers a receipt-only retry; it cannot create or fund a payment. New Payment clears the completed view. Focus moves to the receipt heading.

Verified the production-baseline35 Stellar tests, TypeScript, Cloudflare build and Chrome processing-to-paid SPEI simulation, failed lookup/retry, exact3.17USDC total, secondary commission, single receipt, focus and New Payment cleanup. Desktop1280/mobile390 screenshots and complete PNG export passed. No financial writes or real test payments.

Production patch is isolated from c8409e3 on codex/fix-spei-completion-receipt. Unpublished Pods integration stays separate on codex/backend-pix-pods and must not be deployed.

Published isolated hotfix Worker eb53bfc1-2e7e-4c05-88f8-f06fc5f311b4 at https://stellar.copby.money. HTTPS home/activity200, mainnet capability, BUILD_ID and exact completion-receipt client bundle match verified. Pods public capability remains enabledfalse. Read-only review found no critical/important issues. No provider payment, funding, secret/configuration or scheduled-worker changes. The same receipt fix was ported into codex/backend-pix-pods with its own42Stellar/typecheck/Chrome regression checks; that branch was not deployed.
