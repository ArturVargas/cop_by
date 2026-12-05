# Offline Pods fee-bump probe

User requested testing Cavos sponsorship before asking Pods for compatibility confirmation. Work remains on codex/backend-pix-pods; no deployment or production configuration change is authorized.

Run from apps/web with Node 22: `node scripts/test-pods-fee-bump.mjs`.

The probe uses the installed Cavos StellarAdapter, COP By submitSponsoredClassic, and the strict Pods XDR validator. Ephemeral keys sign a synthetic mainnet-shaped Circle USDC payment with memo ID and muxed destination. A simulated relayer signs the outer envelope. All fetch calls are disabled. No Cavos relay, Horizon submission, Pods API, KYC, quote or money movement occurs.

Verified: exact signed inner-envelope preservation, memo/muxed destination, valid sponsor signature, distinct inner/outer hashes, and current application reporting behavior. Current preparePodsFunding rejects zero spendable XLM; reportFunding rejects the outer fee-bump hash and accepts the prepared inner hash. These are application constraints, not observed Pods restrictions. This diagnostic does not enable sponsorship in the application.

Actual Cavos relay acceptance, Pods deposit detection and PIX payout remain untested. A controlled real test needs the user wallet, approved Pods KYC, a user-controlled PIX key and a specified amount. Both hashes should be recorded; do not retry with a new payment after an unknown submission outcome.
