# COP By on Stellar

**Receive, send and spend Stellar USDC through an embedded wallet and local bank payment rails.**

## What are you building?

We are building **COP By, a non-custodial payments app that connects Stellar USDC to local bank payments in Latin America**. It is for people who hold USDC and need to send it to another wallet or pay someone in local currency.

Users sign in with an embedded Cavos wallet, receive and send USDC on Stellar, and fund bank payments through Bre-B in Colombia or SPEI in Mexico. We are also validating PIX payments in Brazil. Bank recipients receive local currency without needing a crypto wallet.

COP By brings the quote, fees, payment tracking and shareable receipt into one flow. Users review and sign every payment; Stellar transfers the USDC, and ramp providers handle the local bank payout.

**Live app:** [stellar.copby.money](https://stellar.copby.money/) · **Activity:** [stellar.copby.money/activity](https://stellar.copby.money/activity)

## Product status

The deployed app uses **Stellar mainnet**. Local development defaults to **Stellar testnet** unless configured otherwise.

| Area | Status |
| --- | --- |
| Wallet | Cavos login, account creation and USDC trustline setup. Cavos sponsorship requires the organization's gas balance. |
| Receive | Stellar address, QR code, copy and share actions. |
| Send | USDC transfers, optional memo, amount review and user signature. |
| Activity | Stellar USDC movements, explorer links and shareable/downloadable receipts. |
| Bank payments | TuCOP integration for Bre-B, PIX and SPEI; quote, recipient confirmation, funding and status tracking. Controlled Bre-B and SPEI mainnet payments have completed. Real PIX payout validation remains pending. |
| Recipients and receipts | Recipients from completed TuCOP payments, separated by payment method; a combined payment receipt with a secondary commission section. |
| Pods Finance | Alternative PIX flow developed on [`codex/backend-pix-pods`](https://github.com/ArturVargas/cop_by/tree/codex/backend-pix-pods). Not deployed or enabled in production. |

The Pods pBRL sandbox was tested separately. Hosted KYC, the Stellar funding adapter and the wallet UI have local automated coverage, but a real Stellar USDC → PIX payout and Cavos fee sponsorship for that route remain unverified. Sandbox pBRL results do not establish mainnet PIX settlement.

## How it works

1. Sign in with Cavos and prepare the Stellar account and USDC trustline.
2. **Recibir:** share an address or QR code to receive USDC.
3. **Enviar:** review the recipient, amount and optional memo, then sign the transfer.
4. **Gastar:** choose a payment method, select or register a recipient, confirm the holder and review the fiat payout, USDC debit and commissions before signing.
5. **Actividad:** follow the transaction and open or share its receipt. A confirmed Stellar funding transaction and a completed bank payout are tracked separately.

SPEI has a COP By product limit of **35,000 MXN per wallet/network per UTC month**, in addition to provider limits. For TuCOP PIX recipients, the key and full holder name are required; CPF/CNPJ is optional and omitted from the provider request when empty. This recipient rule is separate from Pods' payer KYC requirements.

## What runs on Stellar

- Classic Stellar accounts, USDC trustlines and Circle-issued USDC balances.
- Classic payment transactions with the memo or muxed destination required by the funding instructions.
- Cavos-signed transactions; the TuCOP flow uses Cavos fee sponsorship.
- The USDC Stellar Asset Contract (SAC) for the wallet's contract-based transfer path.

The bank rails execute through the ramp provider. Its canonical status is the source of truth for the bank payout; a transaction hash alone is not proof of fiat delivery.

**No custom COP By Soroban contract is deployed for this payment flow.** The existing `apps/contracts` directory contains legacy Solidity/Hardhat contracts for Celo, not Stellar deployments.

Mainnet asset configuration and the Circle USDC issuer are defined in [`cavos-config.ts`](apps/web/src/lib/cavos-config.ts).

## Backend and hosting

- **Application:** Next.js 15 App Router, React, TypeScript and Tailwind CSS.
- **Wallet and chain:** Cavos Kit, Stellar SDK, Horizon and the USDC SAC.
- **Hosting:** Cloudflare Workers with OpenNext and a Cloudflare-managed custom domain.
- **Payment persistence:** Cloudflare D1 with encrypted snapshots, idempotency, version checks and a webhook inbox.
- **Providers:** TuCOP for deployed bank payments; Pods remains a separate, disabled integration.
- **Reconciliation:** signed provider webhooks plus a scheduled Worker that refreshes payment status.

Payment provider credentials stay on the server. Wallet signatures authorize the user's on-chain transactions. Legacy Celo routes and their database dependencies remain in the repository and are not the storage layer for the Stellar ramp.

## Local development

Use **Node.js 22.12+** and **pnpm 8.10.0**.

```sh
pnpm install --frozen-lockfile
```

Create an ignored `apps/web/.env.local` with the public Cavos configuration:

```dotenv
NEXT_PUBLIC_CAVOS_APP_ID=<your Cavos App ID>
NEXT_PUBLIC_CAVOS_NETWORK=testnet
NEXT_PUBLIC_CAVOS_ENVIRONMENT=development
NEXT_PUBLIC_CAVOS_REDIRECT_URI=http://localhost:3000/
```

Register `http://localhost:3000` as an allowed origin and `http://localhost:3000/` as a callback URL in Cavos. The network and environment must match your Cavos application configuration. Public variables are embedded during the build.

```sh
pnpm --filter web dev
```

Open [localhost:3000](http://localhost:3000/). Bank payments additionally require a D1 binding and server-side provider/session configuration; the four public variables above only configure the wallet. See the [ramp runbook](docs/architecture/ramp-runbook.md) for those settings. Use the network-appropriate USDC issuer; testnet assets cannot fund mainnet payments.

## Verification

```sh
pnpm --filter web type-check
pnpm --filter web test:stellar
pnpm --filter web test:collections
pnpm --filter web test:collections:d1
pnpm --filter web test:collections:ui
pnpm --filter web test:ramp
pnpm --filter web test:ramp:d1
pnpm --filter web test:wallet-state
pnpm --filter web test:receipt-export
pnpm --filter web cf:build
```

The browser checks require Chrome/Chromium; the collection UI runner also uses an installed Playwright test runtime (`PLAYWRIGHT_MODULE` can identify one outside the repo). These automated suites use local databases, fixtures and simulated wallet/provider interactions; they do not establish a real bank payout. The separate `test:pods:sandbox` command calls Pods staging and is documented in the runbook.

## Repository map

- `apps/web/src/components` — wallet, receive/send, bank payment and receipt UI.
- `apps/web/src/lib/ramp` — provider adapters, operation lifecycle, persistence, authentication and reconciliation.
- `apps/web/src/lib/collections` — merchant profiles, immutable collection orders and the guarded CoDi/Pey setup backend.
- `apps/web/src/app/api` — wallet-facing and server integration routes.
- `apps/web/migrations/d1` — Stellar ramp and merchant collection database migrations.
- `apps/web/workers` — scheduled reconciliation Worker.
- `apps/contracts` — legacy Celo contracts, retained separately from the Stellar application.

## Documentation

- [Cloudflare deployment history and setup](docs/DEPLOY-CLOUDFLARE.md)
- [Ramp architecture](docs/architecture/ramp-backend.md)
- [Ramp configuration and operations](docs/architecture/ramp-runbook.md)
- [Completed bank payment receipts](docs/fixes/2026-12-03-spei-completion-receipt.md)
- [Merchant collections and CoDi pilot — design draft](docs/architecture/codi-pilot/architecture-v1.md)
- [CoDi foundation — testnet evidence and remaining gates](docs/architecture/codi-pilot/qualification-report.md)
- [CoDi backend — implementation and local testing](docs/architecture/codi-pilot/implementation-status.md)
- [CoDi merchant, payer and operator screens](docs/architecture/codi-pilot/screens.md)
- [Contribution guidelines](CONTRIBUTING.md)

Some earlier documents describe the original Celo application or historical testnet milestones. This README describes the current Stellar product; use the selected branch's code and explicit environment configuration when working with those documents.
