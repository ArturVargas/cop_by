# CoDi backend implementation status

Date: December 8, 2026. Branch: `feat/codi`. No deployment or mainnet collection funding enabled.

## Implemented

- Encrypted merchant profiles owned by a verified Cavos wallet and network. Settings updates require the current revision; the receiving wallet cannot be replaced by a request field.
- Peso-denominated orders with immutable merchant name, settlement mode, destination and expiry. Changing the merchant default affects new orders only. Concurrent retries share one idempotent order; another wallet cannot access private orders.
- Additive local migrations `0006_collections.sql` and `0007_collection_qr.sql`, with atomic append-only audit triggers. Bank fields and original QR payloads are encrypted at rest. Existing ramp tables are unchanged.
- Private setup API at `/api/collections/*`, restricted to explicitly invited testnet wallets. Independent scoped cookie, wallet proof, CSRF/origin validation, bounded JSON requests and minimal response projections.
- Validated fixed-host Pey client for account registration, canonical status refresh and CoDi QR creation. Optional blank RFC is omitted. Account readiness requires an identity-matching ACTIVE response; a later mismatch revokes the cached readiness.
- One durable bank registration and one QR generation attempt per resource. Requests with an unknown result remain recorded and do not automatically repeat. Recovery of an unknown provider creation needs investigation of the existing request, not a new POST.
- Exact stored QR resolution. Unknown/tampered payloads are rejected without fetching URLs. QR reservation checks the current order and bank in the database; closed, expired or bank-ineligible orders do not expose shareable payloads, including when closure occurs during generation.

The low-level Pey client supports omitting `bankAccountId`, as the provider specifies. The multi-merchant application flow still requires an explicitly owned, verified account; omission is currently for qualification of the single account linked to the API key.

## Live Pey qualification

The supplied credential was saved only in ignored `apps/web/.env.local`, mode 0600. It is not recorded here or in Git.

Two supplied dashboard identifiers returned `404 BANK_ACCOUNT_NOT_FOUND` through `GET /bank-account/{id}`. A store identifier and a bank-account identifier are different resources; the public API has no bank-account listing endpoint.

**A single live QR was created successfully without `bankAccountId`:**

| Field | Observed value |
| --- | --- |
| Provider QR id | `352722f972` |
| Amount | 1.00 MXN |
| Concept | Prueba COP By - no pagar |
| Expiration requested | 600 seconds |
| Destination selection | Pey's API-key-linked default CoDi account |
| Bank payment | None sent |
| Escrow / USDC funding | None sent |

This qualifies API-key authentication and default-account QR generation. It does not prove a paid bank receipt, full merchant onboarding, the beneficiary's legal ownership or crypto/fiat settlement. The payload is retained privately in temporary qualification evidence, not published as an application order.

## Configuration and local checks

Keep the defaults disabled until the next controlled test:

```dotenv
COLLECTIONS_ENABLED=false
COLLECTIONS_PILOT_WALLETS=
PEY_COLLECTIONS_ENABLED=false
PEY_API_KEY=
```

`COLLECTIONS_ENABLED=true` permits setup only when `NEXT_PUBLIC_CAVOS_NETWORK=testnet` and a valid nonempty comma-separated invite list is present. Existing D1 `RAMP_DB`, `RAMP_ENCRYPTION_KEY`, Cavos app/environment and origin settings are reused. The runtime does not initialize Pods or require its settings. Pey's only published host is production; `PEY_COLLECTIONS_ENABLED` is a separate explicit opt-in for real registration/QR creation even during a Stellar testnet pilot.

From `apps/web` with Node 22:

```sh
pnpm test:collections
pnpm test:collections:d1
pnpm type-check
```

The D1 test uses a disposable local workerd database and simulated Pey responses. It applies the new migrations locally; production/staging Cloudflare databases were not migrated by this implementation.

| Method | Route under `/api/collections` | Purpose |
| --- | --- | --- |
| GET | `/capabilities` | Setup availability; funding is always false |
| POST | `/challenge`, `/session` | Prove Cavos wallet access |
| GET / DELETE | `/session` | Read or end scoped session |
| GET / POST / PATCH | `/merchant` | Own profile/default; PATCH requires id and version |
| GET / POST | `/orders` | Own list/create; create requires Idempotency-Key |
| GET | `/orders/{id}` | Own immutable order projection |
| GET / POST | `/bank-account` | Own account status / one registration attempt |
| POST | `/bank-account/refresh` | Canonical status and identity verification |
| GET / POST | `/orders/{id}/qr` | Read / issue the existing order's QR |
| POST | `/resolve` | Match a complete registered payload |

All mutations after login require `x-collections-csrf`. The cookie is scoped to `/api/collections`; existing bank-ramp sessions/routes are unchanged. The implementation deliberately returns 503 for `/orders/{id}/accept`, `/prepare` and `/funding`, regardless of a client-supplied flag.

## Verified and next work

- Nineteen collection tests passed, including real SQLite contracts, cryptographic wallet authentication, QR/client validation and the review regressions.
- Collection and existing ramp D1 workerd contracts passed; 44 Stellar and 103 ramp tests passed. Existing wallet-state and receipt-image browser checks passed.
- TypeScript and the Cloudflare/OpenNext build passed. The build reported dependency bundle warnings for a duplicate case and negative-zero comparison; no collection-source compile error.
- The independent review's important findings were reproduced and fixed: stale ACTIVE identity mismatch, QR lifecycle races and invalid Pey order preflight. Enum checks were also hardened against JSON arrays.

Freighter is the user-selected external operator wallet. Actual Freighter ownership/signing, Cavos Vault/Soroban sponsorship, Circle testnet asset, official protocol treasury, provider release correction and exact executable fees are still gates. No private signing keys are accepted by this backend.

The reference-only CoinGecko pricing module already exists; it is not yet wired to an executable quote. Configure the existing key, obtain operator rate acceptance and qualify protocol gross-up/refund costs before exposing a final payable total. COP By's collection fee remains zero; applicable external charges belong in the payer's disclosed final debit.

Next: qualify the external signing/funding/recovery flow, persist accepted executable reviews and action attempts, then connect the reviewed merchant/payer/operator screens. The standalone prototype remains separate from the live application. Bank-confirmation/reconciliation, fee-bearing receipts and the controlled launch remain pending in the [implementation plan](../../superpowers/plans/2026-12-07-codi-pilot-implementation.md).

Closing a local collection cannot revoke a CoDi QR already copied into a bank app; Pey documents that a QR can be paid repeatedly until expiry. Bank observations and duplicate-payment recovery are therefore mainnet launch gates, not something solved by hiding a payload.

Sources: [Pey OpenAPI](https://docs.pey.mx/openapi.json), [QR creation](https://docs.pey.mx/docs/api/create-qr/), [bank registration](https://docs.pey.mx/docs/api/register-bank-account/).
