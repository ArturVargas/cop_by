# Cobrar y pagar QR con escrow: prueba local

Branch `feat/codi`. Solo `http://localhost:3000`, desarrollo y Stellar Testnet. Sin deploy ni cambios en bases remotas.

## Qué quedó conectado

Cada QR registrado tiene un pago persistente, un pagador reservado y como máximo un escrow. Cobrar conserva su monto original en MXN y la preferencia de recepción que tenía el comercio al crearlo.

- **USDC:** el escrow entrega al comercio el equivalente completo cotizado, en su wallet.
- **MXN:** el operador paga por fuera de la app, verifica la recepción completa en la cuenta del comercio y registra su confirmación. Solo después puede firmar la condición, aprobación y liberación; los USDC compensan al operador.
- La cotización muestra compra, costo bancario declarado por el operador cuando aplica, comisión del escrow, comisión COP By de cero y total del pagador. La comisión del contrato se suma al total con aritmética entera para conservar el neto. El gas patrocinado no se factura otra vez.
- La tasa USDC/MXN se consulta en CoinGecko. El operador publica y compromete la cotización; el pagador debe aceptarla antes de su vencimiento. Al aceptarla, los importes quedan fijados hasta el plazo de depósito del cobro, sin sustituir su escrow ni cambiar el destinatario.

Sigue usándose la comisión temporal autorizada: cuenta Cavos `…MT6Z5I`. La dirección oficial y las operaciones por la API de Trustless Work continúan sin calificar. Los borradores de despliegue se obtienen del proveedor; las operaciones posteriores se preparan directamente para el contrato de Testnet con firma explícita. Esto no habilita mainnet.

## Cómo probar

1. Entra con la cuenta Cavos de Testnet utilizada en la prueba anterior. Freighter debe estar en Testnet, cuenta `…ZK2PVY`.
2. En **Cobrar**, elige cómo recibirá el comercio y crea un cobro nuevo. El modo MXN requiere la cuenta CoDi del comercio registrada y ACTIVE en Pey. Guarda o copia el QR.
3. En **Gastar → Un cobro con QR**, escanea o pega el código, revisa el comercio/monto y pulsa **Solicitar cotización para pagar**. Esto reserva el cobro; no envía fondos.
4. Abre [Operar cobros de prueba](http://localhost:3000/collections/operator), también accesible desde el inicio para la cuenta Cavos autorizada. Abre la operación, selecciona el cobro y publica su cotización. Para MXN escribe el costo bancario declarado en USDC; escribe `0` si no existe.
5. Vuelve al pago del QR y pulsa **Aceptar total de … USDC**. Si la cotización venció, el operador la actualiza antes de aceptar. Aceptar tampoco mueve fondos.
6. En la operación del cobro, conecta Freighter y crea su escrow: **Preparar este paso → Firmar con Freighter → Enviar firma guardada**.
7. En el pago del QR, prepara el depósito, revisa el total exacto, firma con Cavos y envía la firma guardada. Su relayer patrocina la comisión XLM. El depósito se muestra separado de la liquidación.
8. Para **MXN**, realiza el pago bancario fuera de COP By usando el QR bancario del comercio disponible para el operador. Comprueba la recepción completa; registra referencia/nota y marca la confirmación explícita. La app no envía pesos ni valida un CEP. Pey usa su API pública de producción: los pagos desde una app bancaria utilizan pesos reales aunque el escrow use USDC de Testnet.
9. En ambos modos, Freighter firma por separado la condición, aprobación y liberación. El cobro solo pasa a **Pago completado** al verificar la transacción, el saldo cero del contrato y las transferencias exactas.
10. El comprobante queda en el pago y en Cobrar. Se puede compartir o descargar como imagen completa.

## Recuperación

Los pagos se recuperan desde D1, sin guardar importes, firmas ni estados de pago en el navegador. En Gastar está **Recuperar mis pagos de cobros**, que autentica de nuevo aunque la sesión anterior o el QR hayan vencido.

Si una respuesta se pierde entre guardar el envío y llamar al relayer, **Recuperar el mismo envío** consulta Stellar y, cuando hace falta, reenvía exactamente la firma guardada. No prepara otro depósito. Los borradores sin firma tienen recuperación con control de secuencia y caducidad. Los envíos fallidos/ambiguos conservan el pago para revisión; no prometen una devolución automática.

## Configuración local

Además de los valores existentes de Cavos, D1 y escrow:

```dotenv
COLLECTION_PAYMENTS_TESTNET_ENABLED=true
ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT=<cuenta G autorizada para la comisión temporal>
```

La cuenta Cavos del operador es `ESCROW_TESTNET_PAYER`; sus transacciones las firma `ESCROW_TESTNET_OPERATOR`. El flag no funciona en producción, mainnet ni otro origen. `PEY_COLLECTIONS_ENABLED=true` y la clave existente habilitan el alta/consulta/QR cuando el usuario lo solicita; no habilitan transferencias bancarias automáticas. Las claves permanecen en `.env.local` ignorado.

La migración `0009_collection_payments.sql` se aplicó únicamente con `--local --env staging`. Se conservaron los datos del escrow anterior. CoinGecko respondió con una referencia pública vigente sin clave; no hay una tasa fija o de ejemplo en el flujo real.

## Verificación realizada

- 52 pruebas de colecciones y 60 Stellar/cliente/SSR: permisos, cotización vencida durante consultas y confirmación MXN posterior al depósito.
- SQLite y D1/workerd: reserva concurrente, proyección atómica al cobro, versiones, cifrado y auditoría sin borrados.
- 20 escenarios de navegador existentes conservados.
- Nuevos recorridos con API privada real, SQLite y firmas de wallets desechables: USDC y MXN completos, destinatario igual al receptor temporal de comisión, escrows independientes, respuesta de envío perdida, sesión borrada, reenvío sin depósito duplicado y reapertura del comprobante.
- Descarga real de PNG inspeccionada y anchos 1440/390/320. Stellar y Pey son simulados en esos recorridos; no prueban una transferencia bancaria real.
- Borradores reales sin firmar de ambos modos obtenidos de Trustless Work y verificados mediante simulación RPC independiente con montos variables. No se firmaron ni publicaron contratos durante esa comprobación.
- Tipos y compilación Cloudflare/OpenNext. Permanecen avisos conocidos de dependencias sobre casos duplicados y comparación con `-0`.

Pendiente: repetir el recorrido integrado con las firmas manuales del usuario, confirmar la dirección oficial y calificar el indexado/API del proveedor. La prueba previa independiente sí confirmó depósito, patrocinio, liberación y distribución en Testnet; no sustituye la nueva prueba por cada QR.
