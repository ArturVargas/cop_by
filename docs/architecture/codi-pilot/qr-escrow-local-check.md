# Cobrar y pagar QR con escrow: prueba local

Branch `feat/codi`. Solo `http://localhost:3000`, desarrollo y Stellar Testnet. Sin deploy ni cambios en bases remotas.

## Qué quedó conectado

Cada QR registrado tiene un pago persistente, un pagador reservado y como máximo un escrow. Cobrar conserva su monto original en MXN y la preferencia de recepción que tenía el comercio al crearlo.

- **USDC:** el escrow entrega al comercio el equivalente completo cotizado, en su wallet.
- **MXN:** el cobro se comparte con un QR de COP By. Tras confirmar el depósito, el operador genera el QR bancario de Pey, lo paga desde su banco y adjunta el comprobante. Su confirmación activa al agente que firma la liberación Testnet. Los USDC compensan al operador.
- La cotización muestra compra, comisión del operador de 2 % a 6 % cuando hay recepción MXN, comisión del escrow, comisión COP By de cero y total del pagador. La comisión del contrato se suma al total con aritmética entera para conservar el neto. El gas patrocinado no se factura otra vez.
- La tasa USDC/MXN se consulta en CoinGecko. El operador publica y compromete la cotización; el pagador debe aceptarla antes de su vencimiento. Al aceptarla, los importes quedan fijados hasta el plazo de depósito del cobro, sin sustituir su escrow ni cambiar el destinatario.

Sigue usándose la comisión temporal autorizada: cuenta Cavos `…MT6Z5I`. La dirección oficial y las operaciones por la API de Trustless Work continúan sin calificar. Los borradores de despliegue se obtienen del proveedor; las operaciones posteriores se preparan directamente para el contrato de Testnet con firma explícita. Esto no habilita mainnet.

## Rutas y cuentas separadas — 11 de diciembre de 2026

- Cuenta personal: `http://localhost:3000/`. Recibir, Enviar y Gastar; sin enlaces a pruebas ni al operador.
- Comercio: `http://localhost:3000/collections/merchant`. «Quiero cobrar con COP By en mi negocio» abre el alta; después, Cobrar aparece al restaurar el perfil autenticado. El alta guardada representa el consentimiento, sin roles elegidos por el navegador.
- Pagador: `http://localhost:3000/collections/pay`, accesible desde Gastar → Un cobro con QR.
- Operador: `http://localhost:3000/collections/operator`, con su cuenta Cavos autorizada. No aparece en el inicio.

Usa perfiles de navegador diferentes para cada persona. Varias pestañas dentro de un perfil comparten la sesión Cavos y no representan cuentas independientes. Cada ruta muestra la cuenta que actúa. El login puede regresar a una de estas rutas internas permitidas durante diez minutos; no admite dominios externos.

## Cómo probar un cobro nuevo en MXN

1. **Comercio:** entra en Mi comercio con su cuenta invitada a Testnet, habilita el comercio y elige **MXN en mi cuenta**.
2. Si la cuenta ya está activa en Pey, usa **Ya tengo una cuenta en Pey**. Escribe su `bankAccountId` de 26 caracteres y los datos bancarios del titular para verificarlos contra Pey. No uses una CLABE, UUID de otro recurso ni id de tienda como identificador. Si el dashboard no lo muestra, solicítalo a Pey: su API pública no lista cuentas. No registres de nuevo una cuenta activa.
3. Espera **Cuenta CoDi activa**. La app muestra el formulario de cobro después de conectar y activar la cuenta. Genera un cobro **nuevo**, en MXN, y copia su QR; cambiar la preferencia no modifica cobros anteriores.
4. **Pagador:** abre Pagar un cobro, escanea o pega el QR, revisa los datos y pulsa **Solicitar cotización para pagar**. Todavía no envía dinero.
5. **Operador:** abre su ruta, pulsa **Abrir operación de cobros**, selecciona el pendiente y elige una comisión de **2 % a 6 %**; publica la cotización. El servidor consulta la tasa, calcula el equivalente y la comisión. No hay un costo fijo libre adicional. El protocolo del escrow se cobra aparte y COP By cobra cero.
6. **Pagador:** revisa el importe del comercio, porcentaje, costo del escrow y total. Pulsa **Aceptar total de … USDC** antes de que venza la cotización. Si venció, el operador actualiza primero. Una cotización MXN antigua sin porcentaje nuevo debe volver a cotizarse antes de aceptar.
7. **Operador:** pulsa **Crear garantía del pago** y confirma en Cavos. La app prepara, conserva la firma, envía el mismo sobre y verifica su resultado.
8. **Pagador:** pulsa **Pagar … USDC** y confirma en Cavos. El relayer patrocina XLM. Espera **Depósito confirmado · pago en pesos pendiente**; eso todavía no significa que el banco recibió pesos.
9. **Operador:** pulsa **Generar QR CoDi del comercio** y escanéalo desde tu app bancaria. Si vence, revisa en el banco que no se haya pagado y pulsa **Renovar QR CoDi**. La app consulta el QR anterior en Pey y conserva el mismo importe y depósito. Comprueba que el comercio recibió los MXN completos, adjunta el comprobante en PNG, JPG o PDF de hasta 512 KB, escribe la referencia y marca la confirmación. **El banco usa pesos reales aunque el escrow use USDC de Testnet.** La app no envía pesos ni valida un CEP.
10. **Agente:** en cobros nuevos configurados con el agente, el servidor firma la condición, la aprobación y la liberación tras guardar la confirmación. El operador puede pulsar **Reintentar liberación** sobre el mismo escrow si el envío se interrumpe. Los pagos ya creados con firma manual siguen pidiendo las firmas originales.
11. **Ambos:** el pago pasa a **Pago completado** solo después de verificar liberación, saldo cero y transferencias exactas. El comprobante queda en el pago y en Cobrar, con compartir y descargar.

Para recepción USDC del comercio se conserva el recorrido sin pago bancario ni comisión de liquidación del operador. Los escrows anteriores conservan Freighter y sus importes/destinos originales; no se reasignan a la nueva cuenta Cavos.

## Recuperación

Los pagos se recuperan desde D1, sin guardar importes, firmas ni estados de pago en el navegador. En Gastar está **Recuperar mis pagos de cobros**, que autentica de nuevo aunque la sesión anterior o el QR hayan vencido.

Si una respuesta se pierde entre guardar el envío y llamar al relayer, **Recuperar el mismo envío** consulta Stellar y, cuando hace falta, reenvía exactamente la firma guardada. No prepara otro depósito. La recuperación recorre páginas de candidatos antes de limitar los resultados del usuario; cien pagos ajenos nuevos no ocultan su pago. Los borradores sin firma tienen recuperación con control de secuencia y caducidad. Los envíos fallidos/ambiguos conservan el pago para revisión; no prometen una devolución automática.

## Configuración local

Además de los valores existentes de Cavos, D1 y escrow:

```dotenv
COLLECTION_PAYMENTS_TESTNET_ENABLED=true
COLLECTION_OPERATOR_CAVOS_WALLET=<dirección G de la cuenta Cavos del operador>
COLLECTION_SETTLEMENT_AGENT_TESTNET_SECRET=<semilla S de una cuenta Testnet dedicada con XLM de prueba>
ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT=<cuenta G autorizada para la comisión temporal>
```

Para pagos nuevos, `COLLECTION_OPERATOR_CAVOS_WALLET` identifica tanto el acceso como la firma Cavos del operador y debe estar en `COLLECTIONS_PILOT_WALLETS`. La configuración original `ESCROW_TESTNET_PAYER` y `ESCROW_TESTNET_OPERATOR` se conserva para recuperar pagos Freighter anteriores. La identidad y el método de firma quedan fijados por pago. La cuenta del agente paga el gas de sus firmas, y el operador de Cavos conserva el destino de USDC. Si cambias la semilla, los cobros que ya fijaron el firmante anterior necesitan su clave original para finalizar. El flag no funciona en producción, mainnet ni otro origen. `PEY_COLLECTIONS_ENABLED=true` y la clave existente habilitan el alta/consulta/QR cuando el usuario lo solicita; no habilitan transferencias bancarias automáticas. Las claves permanecen en `.env.local` ignorado.

La migración `0009_collection_payments.sql` se aplicó únicamente con `--local --env staging`. Se conservaron los datos del escrow anterior. CoinGecko respondió con una referencia pública vigente sin clave; no hay una tasa fija o de ejemplo en el flujo real.

## Aviso de abono de Pey

`POST /api/collections/webhooks/pey` recibe `codi.qr.payment_received` con firma Standard Webhooks. Para una prueba con Pey, configura la URL HTTPS de la instancia y agrega en el servidor `PEY_WEBHOOK_SECRET` con el secreto `whsec_…` del portal. El flujo de cobros y la conexión Pey deben estar habilitados en el entorno de Stellar Testnet.

El aviso debe corresponder al QR de un cobro con depósito confirmado, a la cuenta registrada del comercio y a su importe exacto. El primer abono queda guardado con el cobro y aparece como **MXN recibidos · pendiente de liberación**. Las entregas repetidas del mismo abono conservan un solo registro. Un segundo abono del mismo cobro se señala al operador para revisión.

El agente comienza después de que el operador adjunta el comprobante y confirma la recepción en la app. El cobro se completa cuando Stellar confirma la liberación. El camino de confirmación manual también está disponible si aún no llega el evento. Las pruebas de navegador cubren el aviso firmado con datos simulados.

## Verificación del rediseño — 11 de diciembre de 2026

- 63 pruebas de colecciones + 60 Stellar/cliente/SSR. Rango 200–600 puntos básicos, redondeo a siete decimales, rechazo del campo libre antiguo y cotizaciones heredadas sin aceptar. Los hashes de cotizaciones ya aceptadas no se modifican.
- Recuperación tras 101 pagos ajenos, identidad/método de firma inmutables y compatibilidad de pagos Freighter al cambiar el operador actual.
- D1/workerd: páginas de recuperación y vínculo único de cuenta Pey existente, sin otra solicitud de alta ni exposición de datos bancarios por id.
- 22 escenarios de interfaz: inicio sin herramientas de prueba, Cobrar solo con perfil autenticado, alta nueva y cuenta Pey existente, lectura/cámara y recuperación.
- Recorridos completos USDC y MXN con API real y Stellar/Pey simulados: Cavos del operador distinto del pagador, cancelación de firma, pérdida de respuesta de despliegue y depósito, recarga, mismo sobre recuperado y comprobante. También pasó la compatibilidad Freighter.
- Permiso de dispositivo Cavos, porcentaje conservado al reabrir la cotización y cambio de 6 % a 2 % confirmado antes de aceptar.
- Capturas móvil/escritorio revisadas, anchos 1440/390/320, tipos y compilación OpenNext/Cloudflare. Siguen los avisos conocidos de dependencias (`duplicate-case`, `equals-negative-zero`).

La dirección Cavos del nuevo operador fue autorizada solo en `.env.local`, ignorado por Git. Esta verificación no firmó acciones reales ni ejecutó pagos bancarios; la calificación física de Cavos para el operador y la prueba MXN con la cuenta Pey vinculada siguen siendo manuales.

## Verificación anterior

- 52 pruebas de colecciones y 60 Stellar/cliente/SSR: permisos, cotización vencida durante consultas y confirmación MXN posterior al depósito.
- SQLite y D1/workerd: reserva concurrente, proyección atómica al cobro, versiones, cifrado y auditoría sin borrados.
- 20 escenarios de navegador existentes conservados.
- Nuevos recorridos con API privada real, SQLite y firmas de wallets desechables: USDC y MXN completos, destinatario igual al receptor temporal de comisión, escrows independientes, respuesta de envío perdida, sesión borrada, reenvío sin depósito duplicado y reapertura del comprobante.
- Descarga real de PNG inspeccionada y anchos 1440/390/320. Stellar y Pey son simulados en esos recorridos; no prueban una transferencia bancaria real.
- Borradores reales sin firmar de ambos modos obtenidos de Trustless Work y verificados mediante simulación RPC independiente con montos variables. No se firmaron ni publicaron contratos durante esa comprobación.
- Tipos y compilación Cloudflare/OpenNext. Permanecen avisos conocidos de dependencias sobre casos duplicados y comparación con `-0`.

## Validación real del QR USDC — 10 de diciembre de 2026

El usuario completó el flujo integrado con firmas reales de Cavos y Freighter. La revisión posterior de D1, los sobres canónicos, los eventos del token y el contrato confirmó:

- Cobro: **100 MXN**, modo **USDC**; orden `a4ea682b-9eb5-407c-974e-cb95c607f8a6` y pago `ee361d00-7e5c-41cf-8312-9b02954c40ea`.
- Estado del pago y del cobro: `paid`. Escrow `CAPTFAHSAWME5VVWQAM5DN43RBCS54GVU5EUQA3H7WOOLKN5BXXMMHBI`, liberado y con saldo **0 USDC**.
- Tasa aceptada: **20.07379445 MXN por USDC**.
- Depósito bruto: **4.9966091 USDC**; neto del comercio: **4.9816193 USDC**; comisión temporal: **0.0149898 USDC**. Costo bancario y comisión propia: cero en este modo.
- [Depósito confirmado](https://stellar.expert/explorer/testnet/tx/a878d6a039dc466fee33557259499c2adce8fed1520798cd3f85f21071eaedfa); la cuenta del relayer pagó **0.0255596 XLM**, sin cobrar XLM a la cuenta Cavos del pagador.
- [Liberación confirmada](https://stellar.expert/explorer/testnet/tx/7c6aea0e406e1f5ba6dc9827efcf091308e261351165613941c651a020e746e1); se comprobaron las transferencias exactas al destinatario y al receptor temporal de comisión.
- **30 versiones de auditoría**; las firmas quedaron persistidas antes de los envíos.

El comercio y el receptor temporal de comisión usaron la misma wallet Cavos en esta prueba. La evidencia acredita este recorrido USDC; una prueba con otro comercio/wallet amplía la validación de participantes.

Pendiente: probar el modo MXN con recepción bancaria confirmada manualmente, confirmar la dirección oficial de comisión y calificar el indexado/API del proveedor. La liquidación bancaria no se deduce de los eventos de Stellar. No hubo deploy durante esta revisión.
