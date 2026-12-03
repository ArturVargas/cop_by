# Stellar → PIX backend runbook

This branch adds a wallet-authenticated Gastar flow for TuCOP pay, alongside the private Pods/administrator integration API. Cavos signs only after explicit user confirmation. On 2026-11-30 the user authorized the production backend rollout and supplied Cavos production/mainnet settings. See the production record below for deployed resources and validation; no financial end-to-end test is claimed. Cloudflare D1 is now the ramp database; the earlier Postgres ramp implementation/migration was replaced before deployment. Legacy Celo APIs retain their own Neon dependency.

## Current resources and observed connectivity

- Branch: codex/backend-pix-pods.
- Cloudflare staging database: **copby-ramp-staging**, id **1d5067ab-4193-4329-8029-8767ad8833c1**, binding **RAMP_DB** under Wrangler environment **staging**.
- D1 migrations 0001_ramp.sql, 0002_kyc.sql and 0003_tucop_destinations.sql and 0004_wallet_challenges.sql have been applied to that staging database. No user profiles, payouts or real payment data were inserted remotely.
- The production Worker copby-stellar now serves the wallet UI and ramp backend at https://stellar.copby.money. Staging and production D1 remain separate.
- On 2026-11-27, the configured key was accepted by `GET https://api.pods.finance/api/v1/limits` for the public documentation example address (HTTP 200). Public `/health` also returned 200.
- An empty `POST /v2/swap/status/sandbox/confirmed` at that host returned **404 NOT_FOUND**. The sandbox runner stopped at preflight with SANDBOX_UNAVAILABLE, before creating any profile/quote. This does not prove that the key itself has a staging or production label; it proves the tested host/key combination did not expose that sandbox route. This was the historical production-host probe; Pods later confirmed the separate staging host on 2026-11-29, as recorded below.

## D1 setup and local development

The staging and default production bindings are configured separately in apps/web/wrangler.jsonc. Production uses copby-ramp-production (e2984a6d-7e71-4851-a6e2-9080b059dde0); migrations 0001 through 0004 were applied remotely on 2026-11-30. No database is created during an HTTP request, and there is no process-memory fallback.

From apps/web:

```sh
pnpm exec wrangler d1 migrations apply RAMP_DB --env staging --local
# Run only against the intended remote staging database:
pnpm exec wrangler d1 migrations apply RAMP_DB --env staging --remote
pnpm dev
```

Next development initializes the local Cloudflare bindings using the staging configuration. Local D1 uses separate storage from remote D1. Do not point a production Worker at this staging database.

Server variables are listed in .env.template. Existing local secrets in .env are ignored by Git. RAMP_INTERNAL_API_TOKEN requires at least 32 characters. RAMP_ENCRYPTION_KEY is base64 of 32 random bytes and must stay stable: it encrypts operation snapshots and KYC wallet associations, and derives HMAC keys for idempotency/identity fingerprints. Rotation requires re-encrypting snapshots and updating keyed fingerprints. No values are included in this guide.

## Private API and identity boundary

All private requests require Authorization: Bearer RAMP_INTERNAL_API_TOKEN. Customer endpoints also require X-Ramp-Customer-Id supplied by a trusted server. These are administrator integration credentials, not a Cavos login verifier. The browser flow uses a separate wallet-control proof and derived customer id; it never receives this administrator token. Pods hosted KYC browser access remains a separate integration. Never embed the integration token in the browser.

| Method | Path under /api/ramp | Purpose |
| --- | --- | --- |
| GET | /providers | Provider availability/networks |
| POST | /kyc/session | Create/reuse an owned Pods hosted session |
| GET | /kyc/status | Read the owning customer's profile and BRL capability |
| POST | /kyc/reset | Reset the owned rejected_retryable profile |
| GET | /limits | Read directional BRL offramp limits for the owned approved wallet |
| POST | /quotes | Create operation; Idempotency-Key required |
| GET | /operations/:id | Read owned operation |
| POST | /operations/:id/accept | Accept a current quote and expose funding instructions |
| POST | /operations/:id/funding | Record a 64-hex Stellar txHash as an unverified report |
| POST | /operations/:id/reconcile | Query canonical provider quote status |
| POST | /reconcile | Scheduler batch, `{ "limit": 5 }`, maximum 20 |
| POST | /webhooks/pods | Public only with valid Pods HMAC; durable inbox |
| GET | /tucop/account?currency=BRL | Read-only own-business readiness; no per-user TuCOP session |
| POST | /tucop/destinations | Register/reuse owned third-party PIX, Bre-B or SPEI destination; Idempotency-Key |
| GET | /tucop/destinations/:id | Refresh holder, status and the customer's confirmation revision |
| POST | /tucop/destinations/:id/confirm | Confirm displayed holderRevision; Idempotency-Key |
| POST | /webhooks/tucop | Public only with valid Standard Webhooks signature; durable inbox |

Request bodies are bounded and responses uncached. API errors expose sanitized codes/messages, never raw provider bodies. Plaintext CPF, KYC evidence, bearer verification links, authorization headers and provider URLs with PIX keys must not enter logs.

## Hosted KYC and limits

Ask Pods to enable hosted KYC and allowlist the exact HTTPS return URL. Set PODS_KYC_ENABLED=true and optional PODS_KYC_REDIRECT_URL on the server only after environment/account readiness is confirmed. The status endpoint is authoritative; a browser return does not imply approval. Poll roughly every five seconds during verification.

POST /kyc/session accepts only:

```json
{ "cpf": "TEST_OR_APPLICANT_CPF", "email": "applicant@example.com", "walletAddress": "APPROVED_WALLET_FORMAT" }
```

CPF check digits, email and wallet format are validated. A customer/applicant/wallet association is reserved before contacting Pods. Identity and wallet fingerprints and provider profile ids are unique across customers. The provider's idempotency by CPF supports retrying the same session request after transport failures; changing applicant data or wallets requires a separate verified account-management flow, not silently replacing the mapping.

CPF/email are not persisted locally. The wallet association is encrypted; identity/request fingerprints are HMACs. The verification link is returned only after fetching the associated provider profile and checking its wallet. It is not persisted. Status/reset/limits resolve the profile from the authenticated customer; callers cannot pass another user's kycUserId.

Use the returned status, brlaEnabled and reason fields. Reset is limited to rejected_retryable; rejection and blocked states do not trigger automatic retries. Hosted KYC unlocks BRL as part of provider onboarding. The current currency-unlock OpenAPI accepts USD, despite narrative guides mentioning manual BRL unlock; this implementation checks brlaEnabled and does not invent a BRL request.

On 2026-12-02 Pods confirmed that production Hosted KYC accepts classic G and muxed M Stellar addresses. Preserve the exact same string in originAddress; G/M keys are distinct identities. Browser sessions use classic G. Sandbox approval does not establish a production Stellar profile. The user explicitly requested keeping this integration on codex/backend-pix-pods without deploying; production enablement flags remain unchanged.

Limits use `offramp.remaining` and `offramp.remainingGlobalUsd`, not deprecated top-level aliases. Blocked accounts and zero limits cannot obtain a live quote. The backend preserves the directional decimal strings/currencies as supplied by Pods, without comparing a USDC amount with a BRL or USD cap; Pods performs the exact quote-specific limit check.

## Live Stellar corridor

Pods confirmed public Circle USDC issuer GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN, seven decimals and chain id31415. The branch validates and preserves original xdrUnsigned, including the M destination and ID memo. Keep production flags unchanged until a later user activation instruction. Provider confirmation alone does not authorize deployment.

Stellar USDC uses seven ledger decimals. Amounts are strings/BigInt. Quote creation reserves idempotency before the provider call; duplicate normalized inputs reuse the operation and conflicting inputs return 409. A timeout never automatically creates a second quote. A record stuck without a provider quote reference requires operator/provider review. Public quote responses expose funding only after acceptance while unexpired, awaiting funding and without a reported hash.

The live adapter uses GET /v2/swap/quote; no new /bytecode integration or invented Stellar /fulfill API. The exact source and quoted BRL amounts are checked on status responses. BR Codes with provider-calculated source amounts, late repricing and abnormal deposits require explicit future handling before advertising those cases. Third-party payouts are documented for Base/Monad; do not advertise Stellar third-party payments until Pods confirms support.

## TuCOP pay on Stellar

This provider uses COP By's own verified provider account and product pay, not withdraw. Cavos login and Pods KYC are independent; no per-user TuCOP session/OTP is required in this model. Private API identity restrictions above still apply.

On 2026-11-27, after the user replaced the key, production GET /consumer and GET /ramp/parties/me returned 200. The adapter's own readiness check also passed: environment live/production, pay enabled, KYC approved, terms accepted, PIX offramp approved, unrestricted. The previous key's 401 is resolved. No destination, quote, payment or production funding transaction was created during this verification. Neither these reads nor fixture tests prove the Stellar payout corridor is operational.

Server variables:

- TUCOPRAMP_API_KEY: ignored local .env or a server secret, never NEXT_PUBLIC_*.
- TUCOPRAMP_ENVIRONMENT: sandbox (default) or production; must match the test/live key prefix and authoritative GET /consumer environment.
- TUCOPRAMP_ENABLED: false by default; production enablement requires explicit deployment authorization and verified environment readiness. Financial execution still requires the user to confirm the actual payment.
- TUCOPRAMP_API_BASE_URL: optional; official defaults are https://sandbox.api.ramp.tucop.xyz and https://api.ramp.tucop.xyz. No redirects or plaintext HTTP.
- TUCOPRAMP_WEBHOOK_SECRET: separate Standard Webhooks whsec_ secret. Do not reuse Pods' secret or the API key.

The user's current key is production; it cannot run sandbox financial scenarios. A test key from TuCOP's sandbox console and a sandbox-linked business are required for those. Local test fixtures never call either provider.

Example destination body for POST /tucop/destinations (synthetic values only):

```json
{"currency":"BRL","key":"recipient@example.com","ownerName":"Test Recipient","documentNumber":"52998224725"}
```

BRL requires the recipient's CPF/CNPJ digits (11/14) and full name. COP uses {"currency":"COP","key":"BRE_B_KEY"}, optionally ownerName. MXN uses {"currency":"MXN","key":"18_DIGIT_CLABE","ownerName":"Test Recipient"}; normalize whitespace and validate the CLABE checksum before contacting TuCOP. Address is omitted, per user instruction. Registration triggers a 0.01 MXN provider validation deposit. A provider-confirmed SPEI destination still requires local approval of the current holder revision; do not repeat the Bre-B provider confirmation call when SPEI is already confirmed. Confirm the returned holder explicitly by POSTing {"holderRevision":"REVISION_FROM_THE_DISPLAYED_DESTINATION"} to /tucop/destinations/:id/confirm. Each customer must confirm independently, even if TuCOP already marked its shared destination confirmed. A holder change invalidates local consent.

A TuCOP quote request uses the destination fiat amount, unlike Pods' source USDC input:

```json
{
  "provider":"tucop",
  "network":"testnet",
  "sourceAddress":"G_ACCOUNT_OF_THE_USER",
  "amount":"250.00",
  "currency":"BRL",
  "destinationId":"LOCAL_OWNED_DESTINATION_UUID",
  "returnMemo":"copby-return"
}
```

Production requires network mainnet; sandbox requires testnet. COP amounts are whole pesos. returnMemo is 1–28 printable ASCII bytes without outer whitespace. Quote acceptance creates the provider payment with quote_id, source_chain stellar, return_address and return_memo. The return account must exist, trust the correct Circle USDC issuer and cover source plus consumer fee before first creation.

The service reserves acceptance before network calls, keeps the exact payment idempotency key/body on retries, and checkpoints the provider id before fetching deposit instructions. A failed follow-up GET cannot lose that id or trigger a new payment. Recover known ids by GET. Only canonical creating resumes the exact same POST/key/body, with the same id checked; unknown outcomes and creating resumption only retry inside 23 hours. Beyond that window, operator/provider review is required rather than a new idempotency key.

Refresh the operation immediately before constructing a client transaction; idempotent quote replays and reads also refresh accepted unfunded payments. Use the exact latest funding.amount and validated network/assetIssuer plus G destination with memo, or the matching memolessDestination alternative. The backend builds the unsigned XDR; Cavos signs only after user confirmation. consumerFeeWallet may be 0x as confirmed by the user; metadata acceptance alone does not authorize signing. The dedicated ramp builder supports the validated memo/M destination and a same-transaction USDC consumer fee only to a valid Stellar G account. A positive fee directed to 0x is rejected before signing; metadata acceptance does not make that address executable on Stellar.

TuCOP deposit amount may change while awaiting_funds without changing the state. Fund only before the exposed cutoff (28 minutes from creation), and never infer expiry/payout from a local timer or reported hash. TuCOP normally cancels unfunded payments after 30 minutes, subject to its chain-read rules. Canonical canceled maps to expired with providerStatus canceled and error_code preserved as failureCode. completed maps to paid and a later refunded is retained. Failed/canceled responses with null deposit/amounts still reconcile. No TuCOP PIX receipt-pending promise is inferred from the Pods schema.

Webhook validation uses HMAC SHA-256 over webhook-id + '.' + webhook-timestamp + '.' + exact raw body, with the base64-decoded whsec_ key and v1 signature entries. Compare the signed payload id, enforce ±5 minutes, deduplicate durably and then fetch canonical status. Production endpoint https://stellar.copby.money/api/ramp/webhooks/tucop is registered as on_off_ramp / operation.updated (whep_0fc50yac4z8tfaqvh03ssjcw4n). Its signing secret is configured privately in the app Worker. The real TuCOP signed test ping returned 202; an unsigned request returned 401. The scheduled Worker described below consumes the durable inbox and queries canonical provider status.

## Settlement, receipts and webhooks

Canonical `fulfilled` confirms completion even when fiatSettlement/receipt is still absent. The response exposes receiptPending until the original PIX id arrives. If fiatSettlement is present its method must be PIX. Store the first endToEndId and refundEndToEndId independently, preserve original case/values, and expose failureCode separately from quote-creation errors. A client-supplied transaction hash never proves completion.

Register the webhook URL and PODS_WEBHOOK_SECRET with Pods. Verify X-Deframe-Webhook-Id/Timestamp/Signature over `timestamp.id.` plus exact raw body bytes with a five-minute replay window. Persist a digest/action-id inbox row and deduplicate before returning 202. ACTION_UPDATE is an invalidation hint, not direct proof of payout. No raw webhook body is stored.

Pods documents no automatic delivery retries; expiration is not pushed. copby-ramp-reconciler is a scheduled-only Worker, configured by apps/web/wrangler.reconciler.jsonc with cron */5 * * * * (every five minutes in production; changed from the one-minute testing interval at the user's request). It calls the app service binding APP, authenticated with the same private RAMP_INTERNAL_API_TOKEN, POST /api/ramp/reconcile with limit 2 and a 55-second timeout. It has no public fetch handler or workers.dev route. Each batch may perform up to twice limit provider lookups; increase capacity with measured backlog rather than removing canonical verification. Monitor errors/backlog and records without quote references.

D1 CAS revisions protect concurrent updates. SQLite triggers atomically append audit revisions. Inbox and operation queues record attempts before provider lookups, avoiding starvation when earlier requests fail. Stale/pending responses cannot reopen funding after processing; paid/refunded states do not regress. Active operations are polled; paid/failed/expired entries are polled for seven days from creation for late receipts/refunds. Older terminal records can be reconciled manually. Refunded is terminal. Unmatched action events remain pending for later matching and need monitoring/retention management.

## Official pBRL sandbox

The official sandbox is Base Sepolia pBRL, not Stellar Testnet USDC. Test funds have no real BRL claim or PIX payout. It uses 18 token decimals, a 1:1 BRL rate, zero fees, 0.01–1000 BRL bounds, and fifteen-minute quotes. It is deliberately isolated from the live Stellar adapter and its seven-decimal money limits.

First diagnose the configured API host without creating profiles or quotes:

```sh
# From apps/web; Node 22 is the tested runtime. Loads only the local ignored .env.
pnpm test:pods:sandbox -- --probe
```

The command uses an empty confirmation POST and expects VALIDATION_ERROR from an existing sandbox route. NOT_FOUND/auth/transport failures block the full run. A passing probe checks route availability, not hosted-KYC account enablement or successful settlement.

Pods confirmed https://staging-api.pods.finance on 2026-11-29. Set PODS_SANDBOX_ENABLED=true, PODS_SANDBOX_API_BASE_URL=https://staging-api.pods.finance and the dedicated PODS_SANDBOX_API_KEY in ignored .env. The runner never falls back to PODS_API_KEY or the production host. Then:

```sh
pnpm test:pods:sandbox
```

The runner creates synthetic identities and fresh test wallets, checks dummy hosted links use the reserved .invalid domain, and exercises approval, final rejection, retry/reset, pBRL mint/redeem, duplicate confirmation, four payout failure reasons and payer-mismatch refund. Status polling is bounded. It logs only scenario/status/opaque ids/testnet hashes, never CPF/email/bearer links/headers/key. It does not test an actual fifteen-minute expiry by waiting; expiry handling is fixture-tested. If a run stops after a transition, inspect that quote before rerunning; the script does not retry mint/burn POSTs automatically.

## Verification

From the repo root:

```sh
pnpm --filter web test:ramp
pnpm --filter web test:ramp:d1
pnpm --filter web type-check
pnpm --filter web cf:build
```

D1 tests use an ephemeral local Cloudflare binding, never the remote database. They cover concurrent idempotency/CAS, trigger audit, encrypted snapshots, customer isolation, webhook deduplication, failed-provider queue rotation, identity uniqueness and profile reassignment rejection. An additional local Next/D1 HTTP smoke covered private auth, persisted mock quote, acceptance and cross-customer 404.

TuCOP local verification covers destination ownership/consent, concurrent acceptance, provider-id checkpoints, bounded recovery, dynamic amount refresh including quote replay, null terminal data, exact Stellar instructions and the published webhook-signature fixture. The updated production key passed a read-only check through the actual adapter and the local HTTP route. Final checks (before the wallet UI slice): 53 ramp tests, 22 Stellar tests, local D1 integration, type-check, local Next/D1 HTTP smoke and Cloudflare build passed. No TuCOP financial E2E test ran.

Remaining external prerequisites: TuCOP sandbox key/linked business and controlled Stellar payment validation; Pods production hosted-KYC enablement/return allowlist and Stellar hosted-KYC wallet-format/funding contract validation. Pods staging access and the authenticated pBRL money-movement scenarios were verified on 2026-11-30. Production deployment/D1/secrets and reconciliation configuration are recorded below. No live PIX payment was executed.


## Wallet browser flow (2026-11-29)

Gastar now implements TuCOP PIX/BRL and Bre-B/COP: register destination, display holder/name/bank/document last four, explicitly confirm the current holder revision, quote fiat amount, accept the same quote, review fresh exact USDC deposit and total, sign with Cavos and follow canonical provider status. A changed holder revision clears consent and renews the confirmation idempotency key. An unresolved saved payment blocks a new entry form until its outcome is read. Browser storage contains only the operation id or quote idempotency key, scoped to wallet/network; no CPF, recipient key, provider key or signed envelope is stored there.

Set server-only RAMP_WALLET_ENABLED=true only after environment readiness. RAMP_WEB_ORIGIN must be the exact HTTPS app origin (localhost HTTP is allowed for local development). Capability checks fail closed for disabled providers or a mismatch between the wallet's Stellar network and TuCOP's environment. The deployed public Cavos App ID now uses mainnet/production and callback https://stellar.copby.money/. Production backend secrets and a separate stable encryption key are stored in ignored apps/web/.env.production.local and Worker secrets; local/staging .env credentials were preserved.

| Method | Path under /api/wallet-ramp | Purpose |
| --- | --- | --- |
| GET | /capabilities | Availability for the app's configured network; no credentials exposed |
| GET | /limits?currency=COP (or BRL) | Read-only effective per-payment min/max; origin/gates checked, no signing session required; no integrator usage exposed |
| POST | /challenge | Single-use, origin/app/environment/network/account-bound five-minute challenge |
| POST | /session | Verify Cavos-prefixed Ed25519 proof and Horizon signing authority; set cookie |
| GET / DELETE | /session | Read short-lived session/CSRF or clear cookie |
| POST | /destinations | Create owned TuCOP third-party destination |
| GET | /destinations/:id | Refresh holder data and revision |
| POST | /destinations/:id/confirm | Confirm displayed revision |
| POST | /quotes | Create owned TuCOP quote with server-derived wallet/network/provider |
| GET | /quotes/:key | Recover an unknown quote outcome without another creation POST |
| GET | /operations/:id | Owned operation; canonical reads after acceptance, including submitted/processing states |
| POST | /operations/:id/accept | Create/recover the same provider payment |
| POST | /operations/:id/prepare | Reserve/reuse one exact unsigned inner XDR before signing |
| POST | /operations/:id/funding | Report hash without treating it as payout proof |
| POST | /operations/:id/reconcile | Explicit recovery/status reconciliation |

Authentication establishes control of the Stellar wallet, not a separately verified Cavos user/JWT or an applicant's legal identity. The installed Cavos hook exposes signMessage, not a server-verifiable identity token. Verify its exact Cavos domain prefix and an on-chain Ed25519 signer whose weight meets all account thresholds. Consume the D1 challenge atomically. Encrypted HttpOnly SameSite Strict cookie lasts 15 minutes and is bound to origin, app, environment and network; HTTPS adds Secure. Mutations require matching Origin and session CSRF. Host validation uses the incoming Host header (or URL host when absent), because Next may normalize the internal URL to localhost behind a server/proxy; foreign Host/Origin values are rejected. Customer id, source wallet and network come from that proof, never browser headers. The administrator token stays server-side in the facade.

The server checks the latest funding revision and spendable USDC (including selling liabilities), builds classic payment with validated M or G+exact memo and optional Stellar consumer fee, and atomically persists one unsigned XDR/hash/expiry in the encrypted operation. UI reload/timeout retries reuse that same inner transaction; expiry or repricing blocks signing rather than creating a fresh debit. SignXdr output must preserve the reviewed transaction hash/source. The existing sponsored classic relay is used; no SAC/claimable/paid fallback. Logout invalidates signing synchronously before awaiting cookie cleanup, and the relay checks again immediately before submit, after awaiting its fee source.

A relay result awaiting a failed hash-report request has its own local pending-registration notice. It never invents funding_reported. Every canonical terminal state clears that notice; pending/processing never says completed. Polling is single-flight and fenced by active operation/version/account; accepted provider ids query canonical status even after funding was reported. A failed or expired prepared transaction requires status/support review before another debit.

Verification: 65 ramp tests, 29 Stellar/UI/signing tests, wallet-state regression, local D1/workerd integration, Next/D1 HTTP smoke and Cloudflare build passed. Browser fixture flow exercised holder document-only change/new confirmation key, saved-reference remount recovery, exact signed envelope, lost report and automatic processing-to-paid, with desktop/mobile overflow checks. Screenshots are explicitly labeled simulated local responses; no actual wallet/provider financial E2E is claimed. Independent reviewer scored the final logout and terminal-state fixes resolved. Existing design tokens/components were preserved; no redesign or deployment occurred.

## Confirmed Pods staging evidence (2026-11-29)

The dedicated staging key is saved only in ignored .env as PODS_SANDBOX_API_KEY; PODS_API_KEY was preserved. Authenticated sandbox preflight passed. Hosted KYC sandbox passed approval with brlaEnabled=true, final rejection, and retry/reset to approval. The first approved synthetic profile is 691866c0-785c-4c0f-9467-ea5f6a9a33b4. Staging rate headers advertise 10 requests per 60 seconds, so the runner paces requests at least 6.5 seconds apart and respects remaining/reset. The initial burst stopped at RATE_LIMIT_EXCEEDED; the approved profile was reused rather than replaced.

The first pBRL onramp quote was blocked with SANDBOX_CUSTOMER_RESTRICTED on 2026-11-29. The official sandbox guide identifies this as a staging customer access policy. Pods reported the fix on 2026-11-30; the resumed run below confirmed the restriction was lifted and completed the sandbox settlement scenarios. To reuse the approved synthetic profile:

```sh
# From apps/web, using ignored .env and Node22:
node --env-file=.env scripts/test-pods-sandbox.mjs --resume-approved 691866c0-785c-4c0f-9467-ea5f6a9a33b4
```

The runner's secondary rejection/reset identities use separate test wallets. It logs only scenario/status/opaque ids/testnet hashes; no CPF, email, links or key. This pBRL/Base Sepolia validation does not verify the Stellar USDC corridor.

Hosted KYC return URL proposed for Pods allowlisting: https://stellar.copby.money/ (existing app root, exact HTTPS origin/path). A return alone never approves KYC; status polling remains authoritative. Production hosted KYC requires Pods enablement. Their current hosted-KYC guide lists EVM/Solana wallet addresses, so ask them to confirm Stellar G support before creating an actual Stellar applicant.

Pods account merging was not performed. Ask for the account identifiers and intended primary business before deciding; keep sandbox and production keys/data separate. No account credentials or KYC identities were migrated.


## Pods sandbox fix verification (2026-11-30)

After Pods reported its staging fix, the existing runner completed with exit 0 and complete/passed using the dedicated sandbox key and https://staging-api.pods.finance. The previously approved synthetic profile was reused; no production key fallback was possible. SANDBOX_CUSTOMER_RESTRICTED no longer blocked quotes. No application code changes were required.

Verified outcomes:

- Approved KYC resumed with brlaEnabled=true; separate synthetic profiles passed final rejection and retry/reset to approval.
- BRL onramp quote and 1 pBRL mint reached fulfilled.
- A duplicate confirmation was rejected with PAYMENT_STATE_CONFLICT.
- Four offramp failures reached failed with the expected codes: PROVIDER_REJECTED, THIRD_PARTY_PAYOUT, KYC_REJECTED and AMOUNT_MISMATCH.
- The 1 pBRL offramp burn reached fulfilled.
- An onramp confirmed with null payer KYC reached refunded with THIRD_PARTY_PAYER.

Independent eth_getTransactionReceipt reads at https://sepolia.base.org confirmed chain 84532 and status 0x1 for all three settlement transactions. The pBRL contract emitted ERC-20 Transfers from/to the zero address for mint/burn, each exactly 10^18 base units. The refund receipt succeeded and contained a pBRL contract log without a mint Transfer. No real PIX or Stellar USDC transfer occurred; this does not establish the Stellar corridor or production hosted-KYC eligibility.

| Scenario | Quote | Base Sepolia transaction |
| --- | --- | --- |
| pbrl_mint | 6600e7f6-95e9-424d-9d2a-2d0dd1ae5047 | 0xd4efaefbcb5649aa888a95f20b2347267d5f10a5d1c11960901c58dc519ddd2b |
| pbrl_redeem | 4a749037-311f-4629-8d6b-e2952c8f761c | 0x15b8d6c58549986ce760c1107e1e8c70fdcd5f8d1e02f4fb72bce0c01262ed9f |
| payer_mismatch_refund | b21c7987-7760-42eb-b4df-264ff189e3f0 | 0x5a11d56fd3ff19cc884646c503e134adaff86fbd4d5b701b3ea897fb8580024b |

Production TuCOP settings, Pods disabled flags and the five-minute production reconciler were unchanged. Staging requests remained paced for the observed 10-per-minute limit. The runner still does not wait fifteen minutes to verify expiry; expiry handling remains fixture-tested.

## Production rollout record (2026-11-30)

- User confirmed TuCOP Stellar enablement. Production adapter GET account readiness returned 200: pay, BRL, approved KYC, accepted terms, pix_offramp approved and unrestricted.
- App build and TypeScript passed; 69 ramp tests passed, including Worker-compatible redirect handling. A real Cloudflare local-runtime smoke returned home 200, capabilities mainnet, private API 401 without auth. The deployed app also passed these HTTPS checks.
- Public asset scan found no TuCOP API key, encryption key or internal token; the new public Cavos App ID was present. Cavos branding recognized the App ID and its Stellar mainnet relayer returned a configured fee payer. Interactive login and wallet signing still require the user's browser.
- Production D1 initially contained zero operations/destinations. Only an authenticated TuCOP test notification was inserted during setup. No applicant, destination, quote, provider payment, bank payout or Stellar transfer was created for validation.
- The app is deployed with TuCOP as the default ramp provider, mock disabled, and Pods Stellar/KYC disabled. Pods sandbox configuration stays separate from this production deployment.
- Build in a directory with its own frozen-lockfile installation. Symlinking node_modules to a repository outside the build root prevents some OpenNext patches from matching, producing a Worker that compiles but fails at runtime. The failed version was rolled back, then a self-contained build was verified locally before publication.
- Workers at the pinned runtime/date reject redirect:error. Server provider/Horizon calls and the internal scheduler use redirect:manual and reject non-success responses; they never follow Location or forward provider credentials to redirect destinations. The browser client's redirect:error remains supported.
- On 2026-11-30, the real cron ran twice with outcome ok, zero exceptions and {reconciled:0,events:0,errors:0}, proving the service binding and authentication against the live app. Scheduler version dcce97ec-a672-4ba2-946a-038031bf07dc. The app code version before final gate activation was 9be501fd-ff2a-4998-ae6a-4be1956ca025.

Redeploy from apps/web with pnpm exec opennextjs-cloudflare deploy after pnpm --filter web cf:build. Deploy the scheduler separately with pnpm exec wrangler deploy --config wrangler.reconciler.jsonc; configure only RAMP_INTERNAL_API_TOKEN on that Worker. Retain all app secrets and the production D1 binding. To pause new wallet payments, set RAMP_WALLET_ENABLED=false; keep reconciliation/webhook processing available for existing operations. Do not rotate RAMP_ENCRYPTION_KEY during a redeploy.

Final production checks: RAMP_WALLET_ENABLED=true and TUCOPRAMP_ENABLED=true; public capabilities returned {enabled:true,network:mainnet,reason:null}. Authenticated providers returned TuCOP available and Pods unavailable. Home 200, private routes without auth 401, account readiness 200 and unsigned webhook 401. No financial execution was performed.


## Cavos mainnet setup and retry loop (2026-11-30)

A reported Horizon 404 was for the fee_payer returned by the public Cavos Stellar relayer endpoint with network=stellar-mainnet and environment=production. It was not evidence that the user's wallet was missing. The user found the organization Gas balance empty and deposited gas; a subsequent read of the same relayer account returned Horizon 200. Cavos documents mainnet sponsorship as prepaid organizational XLM under dashboard Gas: https://docs.cavos.xyz/llms.mdx/docs/stellar/content.md.

The home had a separate bug: undeployed account preparation ignored bootstrapError, so a failed create retriggered on state changes. The browser regression reproduced 2,239 automatic calls before the fix. The error guard now applies to both undeployed and ready setup paths: one automatic failed attempt, one explicit attempt per button click, and successful manual recovery. Existing balance request-order/account-switch checks remained green. Verification: wallet-state browser regression, 29 Stellar tests, TypeScript, Cloudflare build, local workerd home 200/private API 401 and public-asset secret scan passed. No financial payment or user-wallet signing was executed for this fix.


## Cavos network rejection: insufficient sponsored reserves (2026-11-30)

After the organization Gas deposit activated the relayer account, the user's create request reached Cavos but returned HTTP 400 with {"error":"Transaction rejected by network"}. Reading the relayer's Horizon transaction history with include_failed=true and matching only createAccount for the reported wallet established the canonical cause, without resubmission:

- 62f4c4de63e6d9d9375597815880c706217c6bda7cbbd3f0214bfb978a19dfce: txFailed; createAccountSuccess followed by manageDataLowReserve.
- 3d19881430889d2a30fc959ecbafc95878d618e30a79861a73e2aff44dbe2164: txFailed; createAccountLowReserve, subsequent operations opNoAccount.

The observed sponsor balance was 1.9999800 XLM with zero subentries/sponsoring/sponsored and zero selling liabilities. Mainnet ledger 65758369 reported base_reserve_in_stroops=5000000 (0.5 XLM). This SDK's four-operation create includes the new account's two base reserves and its cv:v data entry. Together with the sponsor's own minimum and the subsequent USDC trustline, this setup requires 3 XLM of aggregate sponsor reserves plus transaction fees, assuming no other sponsored entries/liabilities. More wallets require additional reserves. Organizational Gas must provide sufficient actual sponsor liquidity; HTTP 200/source existence alone is not a sponsorship-readiness check. All operations of a failed transaction roll back, explaining why the wallet address remained absent in Horizon.

User action: replenish the organization's Cavos Gas and retry the existing wallet's preparation once. No SDK change, live transaction replay or top-up was executed by the agent during diagnosis. Reference for reserve accounting: https://developers.stellar.org/docs/learn/fundamentals/lumens.


## Effective TuCOP payment minimums (2026-11-30)

A read-only production GET /ramp/limits confirmed this integrator's effective pay.minimum_per_operation was 4000.00 COP (Bre-B) and 20.00 BRL (PIX). The documented general COP default is not this account's minimum. The app now reads the effective limits instead of hardcoding either value; optional maximum_per_operation is also enforced.

The browser facade's GET /api/wallet-ramp/limits?currency=COP|BRL exposes only currency, minimum and optional maximum, after the usual origin/enablement checks. It intentionally requires no signing session because these are corridor bounds, and never returns integrator monthly/daily usage. Provider keys remain server-only. Wrong/missing/duplicate currencies are rejected.

Gastar loads limits for the selected currency, ignores late responses for previous currencies and offers explicit retry after lookup failures. The minimum is visible before entry. Native custom validity blocks invalid amounts before wallet authentication or destination creation; inline errors appear after blur/submit, are linked with ARIA, retain input and clear during editing. Failed lookup does not erase form data. Optional maxima and COP whole-peso/BRL cent precision use BigInt comparisons. The backend independently re-reads limits before creating a quote; provider-side minimum errors also get a bounded, sanitized amount-specific message without exposing raw detail.

Verification: 74 ramp tests, 29 Stellar tests, TypeScript and Cloudflare build passed. Browser regression covered 3999 COP blocked with zero mutation requests, exactly 4000 COP proceeding, optional maximum, BRL 19.99 below 20, lookup retry, and stale BRL response after switching to COP. Emulated 390px mobile and 1280px desktop snapshots passed overflow checks. Fixtures used synthetic limits/recipients; no actual destination, quote or payment was created during validation. Local workerd read-only limits returned COP4000/BRL20, invalid currency 400, and the public-asset scan found no backend secrets. Independent focused review found no material issue; the Impeccable detector returned no findings on the changed form.

Production Worker version a08db0c7-ea5d-4c22-a710-0a126959618d was deployed successfully. HTTPS checks returned home 200, effective limits COP4000/BRL20, unsupported or duplicate currency 400, foreign Origin 403 and unauthenticated private provider API 401. The deployed limits/form bundle matched the local build by SHA-256. The production five-minute reconciler configuration was not changed.


## Pods wallet KYC continuation (2026-11-30)

The user confirmed Pods shared Stellar support; the specific Stellar request/response example is still needed. The currently published ramp/hosted-KYC guides fetched on this date do not describe a Stellar route. Read-only USDC catalog queries succeeded with both configured keys (sandbox: 9 entries; production: 16), but neither returned a Stellar entry. This catalog observation does not negate account-specific/private support. Do not invent a token id, memo or execution format from EVM examples.

### Runtime environment isolation

PODS_ENVIRONMENT defaults to production and accepts only production or sandbox. Production selects PODS_API_KEY and the fixed https://api.pods.finance host. Sandbox requires PODS_SANDBOX_ENABLED=true and selects only PODS_SANDBOX_API_KEY and https://staging-api.pods.finance; it never falls back to the production key. Optional PODS_API_BASE_URL/PODS_SANDBOX_API_BASE_URL must match the corresponding official origin and root path, without credentials/query/fragment. The standalone pBRL runner retains its existing dedicated sandbox settings.

Sandbox KYC bindings use a separate owner namespace and environment-scoped identity/wallet/request fingerprints. Existing production bindings and encryption contexts remain compatible. Approval of the same applicant/wallet in sandbox cannot satisfy a production binding. Runtime sandbox settings never enable Stellar mainnet funding or wallet KYC; the pBRL Base Sepolia test client remains separate.

### Same-origin wallet endpoints

All routes remain under the existing RAMP_WALLET_ENABLED parent gate. These new routes do not select the payment provider or alter TuCOP operations:

| Method | Path | Input / behavior |
| - | - | - |
| GET | /api/wallet-ramp/pods/capabilities | Public readiness only: enabled, network, environment, reason. Does not return identity or bearer links. |
| POST | /api/wallet-ramp/pods/kyc/session | Authenticated JSON with only cpf and email; the server supplies the session wallet and derived owner. Returns the owned hosted-verification session. |
| GET | /api/wallet-ramp/pods/kyc/status | Reads only the authenticated owner's stored profile; no client kycUserId. |
| POST | /api/wallet-ramp/pods/kyc/reset | Empty JSON object; retry only when the owned profile is rejected_retryable. |
| GET | /api/wallet-ramp/pods/limits | Reads BRL directional limits only after owned KYC approval and brlaEnabled. |

Query parameters are rejected on Pods wallet routes. Session/reset mutations require the existing CSRF token and exact configured origin. All responses use no-store. Caller-supplied walletAddress, customerId, kycUserId and redirectUrl are rejected; the redirect comes from server configuration. The private integration token and Pods key remain on the server. Hosted bearer links must not be logged or stored in browser storage.

KYC capabilities are independent of TuCOP payment availability. They require configured Pods credentials, PODS_KYC_ENABLED=true, PODS_STELLAR_ENABLED=true, a production Pods environment and Cavos mainnet. Flags alone do not grant provider access: Pods still needs to enable production hosted KYC and allowlist the exact configured return URL. Preserve https://stellar.copby.money/ as the proposed return URL until Pods confirms registration. The wallet challenge is available when either TuCOP payments or Pods KYC is ready. Existing TuCOP payment routes retain their own capability checks.

### Verification and remaining work

- Regression tests were observed failing before each implementation. Final checks: 79 ramp tests, 29 Stellar tests, TypeScript and the OpenNext Cloudflare build passed. The build retains an existing bundled dependency warning about negative zero.
- Real local D1/workerd integration passed encrypted storage, isolation, idempotency/CAS, atomic audit, webhook deduplication and fair polling. Focused independent review found no actionable issues.
- Local built-Worker HTTP checks: home 200; Pods capabilities 200 with enabled=false/mainnet/production/KYC_NOT_CONFIGURED; wallet/private KYC status without auth 401; foreign Origin 403.
- No production deployment, migration, flag/secret update, real applicant, quote, PIX payout or Stellar transfer occurred in this continuation. No browser onboarding screen is included yet.
- Next: verify the provider's Stellar USDC token identifier, KYC wallet binding and exact funding response (G+memo, M or XDR), plus third-party PIX support; then connect the user-facing KYC/quote/signing flow and configure webhook/return URL readiness. The earlier completed pBRL suite remains sandbox evidence, not proof of Stellar settlement.

References: https://docs.pods.finance/guides/kyc/pods-hosted ; https://docs.pods.finance/guides/ramp/quotes ; https://docs.pods.finance/api-reference/tokens/list-tokens .


## TuCOP Stellar commission wallet and net minimum rollout (2026-12-02)

TuCOP confirmed its Stellar commission fix in production. The quote remains chain-agnostic and may carry the Celo 0x consumer_fee_wallet. Each canonical Stellar payment response instead carries the registered Stellar G account or null; changing it in the console also changes later responses for an existing payment. fees.consumer remains the quote's amount. Official contract: https://admin.ramp.tucop.xyz/docs/payments#usdc-on-stellar (Your fee on Stellar / Minimum on Stellar).

The adapter now reads and validates the canonical payment wallet rather than retaining the quote wallet. Reconciliation propagates the address, including explicit null, into the encrypted snapshot and review revision. A missing/malformed fee-wallet field on fundable payment responses fails closed. A positive fee with no usable Stellar account still cannot prepare a transaction; the app never drops that fee or sends it to the old Celo wallet. The existing two-operation transaction charges the exact fee in the same signed transaction as the deposit, retaining the deposit's single memo.

New Stellar payment creation checks source_amount minus fees.tucop with seven-decimal integer arithmetic: at least 1 USDC for COP and 2 USDC for BRL/MXN. The consumer fee is added separately and is not subtracted in this floor check. Existing/unknown creation outcomes retain their original recovery/idempotency path; this check never authorizes a second debit. Provider amount_below_minimum responses with minimum.asset=USDC now show sanitized USDC/Stellar messages rather than assuming fiat. Effective fiat limits remain an additional independent validation.

Verification:
- Regressions first failed for stale quote wallet, explicit null, malformed canonical wallet, net ledger-unit boundaries, pre-POST rejection and USDC error messages. Final ramp suite: 85 passed; Stellar suite: 29 passed; TypeScript and OpenNext Cloudflare build passed. Independent review found no actionable findings and independently passed all85 ramp tests.
- Read-only production checks confirmed TuCOP now returns a valid registered Stellar fee account. Horizon returned 200 for that account with the correct Circle USDC trustline authorized and no SEP-29 memo-required flag. No account address or credentials are recorded here.
- App Worker version 660ee8c0-774c-48bb-b8b7-386fa1009dc8 deployed successfully with the production D1 binding. Live HTTPS: home200, TuCOP mainnet capabilities enabled, effective COP minimum4000, private API401, unsigned TuCOP webhook401; BUILD_ID matched the verified local build.
- An authenticated read of the previous rejected preparation refreshed its fee wallet to the canonical Stellar account. That old operation was expired and had no funding attempt; testing must start a new operation.
- Pods wallet-KYC backend routes from the earlier verified commits are now included in the app build but remain disabled in production (KYC_NOT_CONFIGURED). No Pods key/flag, TuCOP secret, D1 migration, five-minute scheduler setting, destination, quote or payment was created/changed for this rollout. No funds were signed or transferred by the agent; a complete mainnet payout still requires the user's controlled test.


## Unified bank receipt, recovery and successful recipients (2026-12-02)

GET /api/wallet-ramp/history is a same-origin, no-store, wallet-session-protected view. Customer/address/network come from the authenticated session. It reads the newest 200 owned TuCOP records, checks each stored funding XDR's inner hash, source, USDC asset/issuer and payment operations, and returns explicit receipt fields without raw XDR, CPF or full banking keys. No provider call is made while listing. Returned recipient entries come only from paid operations and use owned local destination ids, holder names and masked keys. Encrypted financial history and idempotency records remain in D1.

Activity opens bank history through the existing signed Cavos wallet-proof flow. It groups the exact deposit and consumer commission into one item only when the known hash/inner hash, sender, destination and amounts match; unrelated transfers remain visible. Both members must be loaded, so an incomplete on-chain page remains raw until the next page arrives. Public /api/stellar/activity continues to contain only public on-chain movements and never discloses bank/identity metadata. If private detail loading fails, public movements remain available with an explicit retry message.

The existing shareable PNG receipt gives the fiat payout the primary amount and shows its USDC deposit, exact smaller commission and total in one document. Pending settlement never says completed; failed/refunded status has its own label/icon. Historical commission addresses/amounts come from the prepared XDR, avoiding later console-wallet edits rewriting what was actually sent.

Browser storage no longer saves quote keys or unsigned drafts, and removes paid/failed/expired/refunded recovery markers. Legacy ids are checked automatically; terminal/unsigned entries disappear. A minimal id remains for prepared/unknown/submitted funds so an interrupted relay/report can recover the same transaction rather than authorize another debit. Unfunded in-memory drafts can be explicitly discarded. This is browser cleanup, not deletion of provider operations or financial audit records.

Gastar lists successful reusable recipients separately under Bre-B, PIX and inactive SPEI (Próximamente). Selecting a recipient keeps only its local id in memory; submitting an amount refreshes the owned destination and requires confirmation of the current holder. It does not re-register the raw key or ask for the full CPF again. Switching currency clears the other rail's recipient inputs. No address is added to a CLABE registration; the SPEI payment corridor is still out of this slice.

Validation: 86 ramp tests, 33 Stellar tests, TypeScript, actual local D1/workerd and OpenNext Cloudflare build passed. Extended Chrome regressions cover one bank item/receipt, exact commission, complete image export, legacy terminal cleanup, uncertain-funding retention and fresh saved-recipient verification. Desktop/mobile captures and exported PNG were inspected. Independent review had no actionable findings. Worker version 97668813-6c11-4a2f-9615-b2e6a253afea was deployed; production checks verify home/activity200, unauthenticated history401, foreign-Origin403 and matching BUILD_ID. TuCOP stays enabled on mainnet, Pods KYC stays disabled, and the five-minute reconciler was not changed. No live payment was created or signed for this verification.


## SPEI on Stellar — 2026-12-02

Adapted the read-only Cop-BY/cop_by feat/off_spei implementation at 7e7abb77943c2a0aec81817e5ecd38bf4c67e62b, verified against its remote SSH ref. Reused CLABE checksum, third-party ownership, immediate SPEI verification and the user-approved 35,000 MXN monthly product cap. The legacy address requirement was explicitly excluded. Stellar funding continues to use the existing exact Circle USDC amount, memo/M account and same-transaction consumer commission; no Celo swap logic was copied.

Read-only production checks found TuCOP party KYC/terms accepted and SPEI approved, with an effective 50 MXN minimum. Stellar also requires at least 2 USDC after TuCOP fees. The provider minimum is fetched dynamically; the 35,000 MXN product cap is additional.

The monthly cap applies per authenticated wallet/network, using the UTC month of payment acceptance (createdAt fallback). Processing/paid payouts count as used. A first persisted unsigned funding attempt atomically reserves allowance; unsigned quotes or unprepared deposits do not. Uncertain outcomes retain their hold, while canonical failed/expired/refunded states release it. Actual settlement observations are always recorded even if a late correction exceeds the cap; future funding remains blocked.

GET /api/wallet-ramp/spei-quota requires the wallet session, rejects query parameters and returns uncached {month,limit,used,reserved,remaining} decimal strings. The browser rereads it after authentication and before destination registration/reuse; private quote/accept checks and the final D1 trigger enforce the same policy. The UI is advisory; D1 is authoritative under concurrent requests.

Migration 0005_spei_budget.sql must be applied before deploying code that reads its three budget columns. It adds metadata/index/trigger without removing financial records. Existing MXN snapshots would require a backfill: the rollout preflight privately decrypted all six production snapshots and found zero MXN operations, so no backfill was necessary. Keep RAMP_ENCRYPTION_KEY unchanged. Successful SPEI recipients appear only after canonical paid status, in a separate México · SPEI group; the browser stores no raw CLABE.

Verification used synthetic provider data only: 100 ramp tests, 34 Stellar/receipt tests, TypeScript, actual local workerd/D1 atomic-budget tests and Chrome mobile/desktop form regressions. No real CLABE was registered or financial transaction signed by the agent.

Rollout completed: migration0005 applied to staging and production D1, then app Worker version d0267a31-6b73-4701-82bf-49de0323f818 deployed at https://stellar.copby.money. Verified home/activity200, mainnet capability, public MXN minimum50, private quota/history401 without a session, foreign-origin quota403, matching BUILD_ID and exact uploaded SPEI bundle. Remote D1 lists both migration0005 and ramp_spei_budget trigger. App-only deploy; the existing five-minute reconciler schedule remains unchanged. Final read-only whole-change review found no actionable issues. Real payout validation remains the user's next step.


## Country selector and recipient reuse — 2026-12-02

Gastar now has a single «Forma de pago» selector: Brasil · PIX, Colombia · Bre-B, México · SPEI with country flags. Native radios retain keyboard semantics and visible focus. Only the active rail's successful recipients are displayed. Selecting one fills the protected key/CLABE and holder fields and reuses its owned destination id, including the stored PIX data; registration is not repeated. «Nuevo destinatario» and switching rail clear the previous contact. Verification still refreshes the canonical holder before the user approves a quote. No plaintext banking keys or documents were added to browser storage.

Validated35 Stellar/UI tests, TypeScript, Chrome contact-reuse/country-switch regressions, native arrow-key navigation, desktop1280/mobile390 screenshots and OpenNext build. App-only Worker version718fa0a9-6688-4682-9772-538fec30fee5 deployed. HTTPS home/activity200, mainnet capability, BUILD_ID and selector bundle parity verified. No real payments or destination registrations were executed.

## Pods PIX alternative - branch only, 2026-12-02

The user chose Pods as an alternative to TuCOP for PIX and explicitly instructed DO NOT DEPLOY. Changes remain on codex/backend-pix-pods. No Cloudflare deployment, secret/flag changes, ignored production-profile edits or real KYC/quote/payment/funding actions were performed. Production stays at the prior selector release718fa0a9-6688-4682-9772-538fec30fee5.

The branch selects Brasil/PIX then service TuCOP(default) or Pods when the server advertises readiness. Pods has separate owned KYC/quote/payment paths under /api/wallet-ramp/pods. The server derives the profile, wallet, network and customer from the verified session. CPF/email, PIX key and hosted link never enter browser storage; only a prepared or uncertain funding recovery id is retained. Account switches and stale KYC responses cannot authorize new actions. TuCOP recipients keep their existing provider-owned flow.

Hosted KYC needs approved BRL eligibility and the exact address used in the quote. Return example https://stellar.copby.money/?pixProvider=pods uses the allowlisted root with query strings, explicitly supported by Pods. It selects Gastar/Pods without treating a redirect as approval. Server-controlled redirects reject HTTP/credentials and drop fragments.

Funding accepts an unsigned classicV1 envelope with one exact Circle USDC payment to the quoted M destination, ID memo, valid timebounds and source sequence. Persist original XDR/hash once before signing; never regenerate it on retry. Cavos signs, then Pods submission posts the signed envelope directly to public Horizon without rebuilding or fee-bumping it. Existing TuCOP keeps its own sponsored relay. Pods needs spendable XLM beyond source-account reserves/liabilities; preparation reads the current ledger reserve. A defensive0.1XLM fee ceiling rejects unsupported envelopes. Unsigned XDR encodes no network identifier; validation binds public Circle issuer, public Horizon account and public-network hash.

amountIn is gross seven-decimal USDC; tokenOut.amount is authoritative net BRL in centavos. Fees preserve amountRaw/asset/decimals. Never recompute rates or add listed fees again to gross USDC. Invoice fees explicitly say they are charged to COP By, not the wallet. The exact Stellar fee appears separately in XLM. No bytecode endpoint or EVM action is called. Optional fulfill-by-hash is not needed; canonical polling detects funding.

Settlement caveat: the team says fulfilled opens PIX while the public guide calls it final success. Conservatively, receiptless fulfilled stays processing/providerStatusfulfilled with PIX requested, receipt pending copy. fulfilled plus fiatSettlement.methodPIX confirms paid, even without captured IDs. Receipt fields do not override other canonical states. This may stay pending until Pods publishes a receipt; confirm alternate evidence with Pods before relaxing the rule.

The key already in ignored .env passed a read-only limits query200. The ignored production profile has no Pods key or webhook secret and its Stellar/KYC flags are false; none were changed. Future activation needs server configuration and optionally the signed webhook https://stellar.copby.money/api/ramp/webhooks/pods with separate PODS_WEBHOOK_SECRET. Canonical polling works without webhooks. Preserve RAMP_PROVIDER=tucop and the five-minute reconciler schedule.

Validation:115 backend tests,42 Stellar/UI tests, TypeScript, actual localworkerd/D1 persistence, OpenNext build, native keyboard/country/contact regressions and simulated KYC/approval/PIX quote. Reviewed390px/1280px quote screens and390px KYC. Includes own/third-party flags, invoice semantics, forged identity/CSRF/ownership rejection, insufficient spendable XLM, exact prepare/hash, stale KYC/account switch and uncertain recovery. Real KYC and payouts remain untested.

Final review: both KYC/quote recovery findings fixed inbb705c8; scoped re-review clean. Pending reservations and missing/expired links can repeat the same-applicant POST; blocked/rejected/foreign profiles cannot. Unfunded no-quote attempts can be discarded with a fresh key; funded/uncertain attempts stay protected. Final evidence:115backend+42Stellar/UI, TypeScript, localD1, build and Chrome40checks passed. Public production capability returned enabledfalse/mainnet/KYC_NOT_CONFIGURED. No deployment/configuration changes or real financial actions occurred.
