# CoDi backend implementation status

## Piloto de un peso en Cloudflare · 14 de diciembre de 2026

El piloto de [CoDi](https://codi.copby.money) sigue restringido a wallets invitadas. Los USDC son de Stellar Testnet. El pago CoDi desde el banco usa pesos reales. El tope de $1 MXN es por cobro, sin límite acumulado de liquidaciones manuales.

1. En [Cobrar](https://codi.copby.money/collections/merchant), selecciona recepción en pesos y crea un cobro nuevo. Con `COLLECTION_AUTO_MXN_TESTNET_ENABLED=true` el servidor exige $1 MXN. Los cobros con recepción en USDC conservan su flujo anterior.
2. En [Pagar](https://codi.copby.money/collections/pay), solicita la cotización. La comisión del operador es del 2 % sobre el equivalente en USDC. La comisión del contrato aparece por separado. Revisa el total y acéptalo. El agente crea la garantía y el pagador firma el depósito con Cavos.
3. En [Operador](https://codi.copby.money/collections/operator), verifica el depósito confirmado, revisa si Pey o el banco ya registraron el pago y genera el QR bancario solo si corresponde. Paga una vez, comprueba el abono, adjunta el comprobante y confirma. Solo así queda habilitada la liberación por el agente.

### Avisos privados

Aplica la migración `0010_codi_alerts.sql` en D1 de CoDi antes de actualizar los Workers. El monitor `copby-codi-alerts-testnet` se ejecuta cada minuto sin ruta pública. Revisa depósitos confirmados de $1 MXN que aún requieren liquidación. Al registrar el abono de Pey o la confirmación del operador, la app desactiva el aviso pendiente en la misma escritura. El monitor reserva cada aviso antes del envío y guarda su entrega. Ante un error de red puede repetirse el mensaje. Verifica siempre la misma operación antes de pagar.

Para activar Telegram, abre un chat privado con tu bot, envía `/start` y configura estos dos secretos desde `apps/web` en el Worker del monitor. Introduce los valores en los prompts privados de Wrangler.

```sh
node_modules/.bin/wrangler secret put CODI_TELEGRAM_BOT_TOKEN --config wrangler.codi-alerts.jsonc
node_modules/.bin/wrangler secret put CODI_TELEGRAM_CHAT_ID --config wrangler.codi-alerts.jsonc
```

Usa el ID numérico positivo de tu chat privado. Sin ambos secretos el monitor consulta los pendientes y conserva su elegibilidad para una entrega posterior. Verifica la primera alerta antes de pausar el respaldo local. Nunca subas el archivo de entorno completo al monitor.

## Actualización: integración QR + escrow, 10 de diciembre de 2026

Ya están conectados los cobros registrados con pagos por QR, cotización aceptada, escrow independiente por cobro, depósito de Cavos, operación con Freighter y comprobantes. Incluye recepción USDC y MXN con confirmación manual del operador antes de liberar. Solo está habilitado localmente en Testnet con comisión temporal; no se desplegó. La información anterior describe las etapas previas.

Consulta [la guía vigente de prueba, configuración y evidencia](qr-escrow-local-check.md). La prueba integrada real de 100 MXN con recepción USDC quedó confirmada con Cavos y Freighter; los importes, enlaces y alcance están en esa guía. Siguen pendientes la recepción MXN confirmada manualmente, la dirección oficial y el indexado/API del proveedor.


Date: December 10, 2026. Branch: `feat/codi`. No deployment or mainnet collection funding enabled. Merchant setup and read-only payer QR/review screens are connected to the backend; executable collection quotes, funding, operator and settlement screens remain pending. A separate localhost-only real-wallet escrow qualification bench is prepared at `/escrow-testnet`; it does not enable payment of collection orders. See [manual signing instructions and gates](real-wallet-escrow-check.md).

## Implemented

- Encrypted merchant profiles owned by a verified Cavos wallet and network. Settings updates require the current revision; the receiving wallet cannot be replaced by a request field.
- Peso-denominated orders with immutable merchant name, settlement mode, destination and expiry. Changing the merchant default affects new orders only. Concurrent retries share one idempotent order; another wallet cannot access private orders.
- Additive local migrations `0006_collections.sql` and `0007_collection_qr.sql`, with atomic append-only audit triggers. Bank fields and original QR payloads are encrypted at rest. Existing ramp tables are unchanged.
- Private setup API at `/api/collections/*`, restricted to explicitly invited testnet wallets. Independent scoped cookie, wallet proof, CSRF/origin validation, bounded JSON requests and minimal response projections.
- Validated fixed-host Pey client for account registration, canonical status refresh and CoDi QR creation. Optional blank RFC is omitted. Account readiness requires an identity-matching ACTIVE response; a later mismatch revokes the cached readiness.
- One durable bank registration and one QR generation attempt per resource. Requests with an unknown result remain recorded and do not automatically repeat. Recovery of an unknown provider creation needs investigation of the existing request, not a new POST.
- Exact stored QR resolution. Unknown/tampered payloads are rejected without fetching URLs. QR reservation checks the current order and bank in the database; closed, expired or bank-ineligible orders do not expose shareable payloads, including when closure occurs during generation.
- A server-gated Cobrar tab with explicit Cavos access proof, profile/default editing, conditional bank registration/status, MXN amount/concept entry, persisted order list and reopenable QR. Each issued order keeps its original reception mode and a selectable reference. No automatic wallet signature on tab open.
- First order creation binds `merchantVersion` to the settings shown to the user; a concurrent change requires fresh review. Existing same-key replay retains the original order. Authenticated reads and writes require the restored session's token, preventing another tab's wallet cookie from substituting private data.
- Gastar offers **Un cobro con QR** in the enabled testnet pilot. The payer can paste the full code or scan it locally with a lazily loaded jsQR camera reader. Camera tracks stop on detection, cancel, hidden page, unmount or late permission; scanning does not authenticate or resolve automatically.
- Explicit **Revisar cobro** reuses the scoped Cavos proof and exact stored QR resolution. It shows canonical merchant, MXN amount, concept, receipt mode, network, expiry and reference. USDC equivalent, external costs and total stay unquoted; there is no payment/signature CTA, payer reservation, acceptance or funding. Unknown/closed/expired QR failures and failed refreshes clear the old review; account changes suppress late responses. Bank progress stays mounted when choosing the collection flow.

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

`pnpm test:collections:ui` additionally requires Chrome and an existing Playwright test runtime. If Playwright is supplied outside this repository, set `PLAYWRIGHT_MODULE` to that installed module's path (no application dependency was added). The runner uses a disposable local database and synthetic wallet/Pey fixtures, closes its server/browser on completion, and makes no live provider requests. `COLLECTION_UI_CAPTURES` optionally selects a local screenshot directory.

The UI stores only the unfinished create request's idempotency key/body in wallet/network-scoped session storage, so an interrupted response can resume the same request after reload. This is not a payment record; bank data, API keys and session tokens are never stored there. Failure to save the continuation blocks the POST. D1 remains authoritative for orders and QR state.

The D1 test uses a disposable local workerd database and simulated Pey responses. It applies the new migrations locally; production/staging Cloudflare databases were not migrated by this implementation.

## Hosted Testnet pilot

`codi.copby.money` uses the separate `copby-codi-testnet` Worker and D1 database configured in `apps/web/wrangler.codi.jsonc`. The Cavos Testnet app must allow the HTTPS origin and the root callback URL with a trailing slash. Access to collections requires a wallet in the pilot allowlist.

Build from a clean checkout without local dotenv files containing credentials. Export the four `NEXT_PUBLIC_CAVOS_*` values from the CoDi configuration before running `opennextjs-cloudflare build --config wrangler.codi.jsonc` from `apps/web`. Use the same configuration when deploying. Store the encryption key, wallet and escrow settings, and provider credentials as Worker secrets. Preserve the encryption key across versions.

The signed Pey webhook is at `https://codi.copby.money/api/collections/webhooks/pey`. Point the pilot's Pey webhook at that endpoint and match its signing secret. Stellar funds are test funds, while any bank payment made from a banking app uses real MXN.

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

All authenticated resource reads and mutations require `x-collections-csrf`; the initial session read/proof and same-origin logout are exceptions. The cookie is scoped to `/api/collections`. Wallet logout now clears both bank-ramp and collection cookies, with bounded requests. The implementation deliberately returns 503 for `/orders/{id}/accept`, `/prepare` and `/funding`, regardless of a client-supplied flag.

## Verified and next work

- Nineteen collection tests and 51 Stellar/client/SSR tests passed, including real SQLite contracts, cryptographic wallet authentication, session binding, merchant revision conflicts, QR encoding fallback and review regressions.
- Twelve merchant browser scenarios passed against the actual private API and disposable local SQLite: proof/profile, MXN order/QR, reload/reopen, immutable default, bank activation, unknown QR, inactive/failed bank refresh, unknown create across reload, validation focus, storage failure, expiry and account isolation. Desktop/mobile captures were reviewed; the finish reviewer scored its two material fixes resolved.
- Collection and existing ramp D1 workerd contracts passed; the current Stellar/client/SSR suite has 51 passing tests and the ramp suite has 103. Existing wallet-state and receipt-image browser checks passed; wallet-state was rerun for the navigation/logout extension.
- TypeScript and the Cloudflare/OpenNext build passed. The build reported dependency bundle warnings for a duplicate case and negative-zero comparison; no collection-source compile error.
- The independent review's important findings were reproduced and fixed: stale ACTIVE identity mismatch, QR lifecycle races and invalid Pey order preflight. Enum checks were also hardened against JSON arrays.

Freighter is the user-selected external operator wallet. Actual Freighter ownership/signing, Cavos Vault/Soroban sponsorship, Circle testnet asset, official protocol treasury, provider release correction and exact executable fees are still gates. No private signing keys are accepted by this backend.

The reference-only CoinGecko pricing module already exists; it is not yet wired to an executable quote. Configure the existing key, obtain operator rate acceptance and qualify protocol gross-up/refund costs before exposing a final payable total. COP By's collection fee remains zero; applicable external charges belong in the payer's disclosed final debit.

December 10 validation: 57 Stellar/client/SSR tests and 20 collection tests passed; the browser suite now has 20 scenarios, including payer resolution of another wallet's QR, camera denial fallback, actual QR video-frame decoding, cancellation/late-permission cleanup, hidden-page shutdown, stale responses, refresh errors and expiry. The existing wallet-state regression, TypeScript and Cloudflare/OpenNext build passed. Dependency bundle and existing QR SSR title warnings remain. Six payer captures were reviewed (ship disposition); Gastar chooser/progress preservation has source-level review rather than screenshot coverage. The user previously confirmed real Cavos access, merchant edit, QR creation and reload persistence; physical-device camera and the new payer proof still need a manual test. See the [payer slice plan](../../superpowers/plans/2026-12-09-collection-qr-review.md).

Next: qualify pricing, external signing/funding/recovery, persist accepted executable reviews and action attempts, then connect payable payer/operator screens. Merchant setup and payer read-only review remain behind disabled-by-default testnet controls; the standalone prototype remains separate. Bank-confirmation/reconciliation, fee-bearing receipts and the controlled launch remain pending in the [implementation plan](../../superpowers/plans/2026-12-07-codi-pilot-implementation.md).

Closing a local collection cannot revoke a CoDi QR already copied into a bank app; Pey documents that a QR can be paid repeatedly until expiry. Bank observations and duplicate-payment recovery are therefore mainnet launch gates, not something solved by hiding a payload.

Sources: [Pey OpenAPI](https://docs.pey.mx/openapi.json), [QR creation](https://docs.pey.mx/docs/api/create-qr/), [bank registration](https://docs.pey.mx/docs/api/register-bank-account/).
