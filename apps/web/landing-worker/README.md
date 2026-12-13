# Landing de COP By

Desde `apps/web`, ejecuta `node landing-worker/build.mjs`. La exportación incluye solo la landing y el selector. El Worker reserva `/_copby/` para los archivos estáticos y conserva las demás rutas del VPS. Para probarlo localmente usa `pnpm exec wrangler dev --local --config landing-worker/wrangler.jsonc --host copby.money --ip 127.0.0.1 --port 8492`.

En otra terminal, con Playwright disponible y Chrome instalado, ejecuta ambos comandos.

    LANDING_TEST_URL=http://127.0.0.1:8492/ node scripts/test-entry.mjs
    LANDING_TEST_URL=http://127.0.0.1:8492/ node scripts/test-landing.mjs

La preferencia vive en el almacenamiento local de la portada. Solo se guarda `pesos` o `dolares`. MiniPay tiene prioridad y no modifica la preferencia. Verifica también en MiniPay real la conexión de la cuenta en celo.copby.money antes del lanzamiento.
