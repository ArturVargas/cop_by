# Local Cavos access check

Prepared December 9, 2026 on `feat/codi`. This check validates the real Cavos login and wallet proof for the merchant Collect screen. It does not validate a payment or escrow funding.

## Prepared environment

- Open `http://localhost:3000/`. Keep this host: the callback and access-message origin use localhost.
- Cavos uses Stellar testnet and the development environment. The application salt is unchanged.
- Use the dedicated test application's App ID in ignored local configuration. The initial attempt reused the production App ID and the user reported `registry lookup failed: 401 Invalid App ID`. The local App ID was replaced with the supplied test ID and the server restarted; successful Cavos login still requires the manual check below. Reload the local page before retrying.
- Only `GANTUVPE7JSXMMZHEOHWAWBJY5BIKDW2KYYI2ELBWBRC2TL7THMT6Z5I` is invited to the local collection pilot.
- Ignored local configuration contains a separate local encryption key. Production configuration is unchanged.
- D1 migrations 0001–0007 were applied to the worktree's local database only. No remote database was migrated.
- Collection setup is enabled. Pey collection requests and both ramp providers are disabled. Collection funding remains unavailable.

Preflight: the root page returned HTTP 200 without a browser page error; collection capabilities returned `enabled: true`, `network: testnet`, and `fundingEnabled: false`; an unauthenticated session returned HTTP 401; a challenge for the invited wallet returned HTTP 201. The challenge was not signed during preflight. Real Cavos authentication remains to be checked by the user.

## Manual check

1. Open the local app, select **Empezar** if onboarding appears, and sign in through Cavos.
2. Check that the network is **Stellar Testnet** and the wallet matches the invited address above. Stop if the address differs.
3. Open **Cobrar**, then **Abrir mi comercio**. Complete Cavos approval if requested. This signs an access message, not a transfer; a separate popup is not guaranteed by the wallet's signing flow.
4. Create **Comercio prueba Cavos** and select **USDC en mi wallet**. Do not select MXN bank settlement for this access check: live Pey requests are disabled.
5. Enter **100 MXN** and concept **Prueba acceso Cavos**, then select **Generar QR**. Expect **Cobro guardado**, a reference, and a QR. This is a stored collection request; it cannot yet be funded.
6. Reload, return to **Cobrar**, and reopen the saved collection. Confirm the same reference and QR remain available without creating another order. Orders expire; an expired collection should hide its QR.

Successful evidence is a real Cavos proof accepted by the API, an owned merchant profile, and a saved/reopened collection with the same reference. A generated QR alone is not proof of settlement or a CoDi bank payment.

If login rejects the local callback, check the Cavos app's allowed web origin `http://localhost:3000` and callback `http://localhost:3000/`. If a later step fails, report the step, visible message and API `error.code`; do not share authentication headers, signed messages or private keys.

The dev server must remain running for this test. After restarting it, use the same ignored local configuration and database state. No deployment is part of this check.
