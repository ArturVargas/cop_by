# Cobros QR: separar personas y simplificar la operación

Estado: aprobado por el usuario el 11 de diciembre de 2026; implementado y verificado localmente. Branch `feat/codi`. Solo local y Stellar Testnet; sin despliegue.

## Intención y decisiones del usuario

La demo debe distinguir a quien paga, al comercio y al operador. El comercio cobra en MXN y recibe su importe completo. El pagador ve la conversión y los costos antes de autorizar. El operador liquida los pesos y recibe los USDC del escrow después de confirmar la recepción bancaria.

El usuario confirmó una comisión del operador de **2 % a 6 %**. Sustituye al importe bancario libre; no se permite sumar otro costo fijo arbitrario. La validación debe existir en el servidor, además del formulario.

El operador usará Cavos con un correo diferente. No se muestran accesos a pruebas de escrow ni a operación en el inicio de la wallet. Cobrar solo aparece cuando la persona habilita su comercio.

## Enfoque

Mantener la misma app y backend con rutas dedicadas. Es la opción propuesta porque conserva el escrow, la recuperación de envíos y los comprobantes ya validados. Mantener todo dentro de pestañas no resuelve la confusión; construir aplicaciones separadas duplica sesiones y pantallas sin aportar al piloto.

La identidad visual existente se conserva: modo Operate, una columna, acciones verdes, comprobantes morados, estados con texto y foco visible. No se incorpora un mercado de operadores.

## Pantallas y permisos

- `/`: cuenta personal con Recibir, Enviar y Gastar. Opción secundaria «Tengo un comercio» para comenzar el alta. Cobrar es un acceso al espacio del comercio únicamente después de habilitarlo. Sin herramientas del operador o de pruebas.
- `/collections/merchant`: espacio «Mi comercio». Alta explícita, cuenta de recepción, preferencia MXN/USDC, nuevo cobro y cobros anteriores. La preferencia se guarda en el backend por wallet y red. Habilitar el comercio no registra una cuenta bancaria ni solicita una firma financiera automáticamente.
- `/collections/pay`: espacio «Pagar un cobro». Lectura del QR, comercio e importe, cotización, aceptación, firma Cavos, seguimiento y comprobante. Gastar enlaza aquí. Un QR identifica una orden guardada, sin confiar en importes o beneficiarios aportados por el navegador.
- `/collections/operator`: espacio «Operador», login Cavos y cuenta autorizada propia. Bandeja de pendientes y una operación seleccionada. Sin navegación hacia tareas de comercio/pagador ni acceso visible desde el inicio personal. Visitar la ruta o declarar un rol no otorga permisos.

La existencia del perfil de comercio guardado representa el alta voluntaria. Se usa un botón de alta, sin añadir un sistema genérico de roles ni un interruptor que borre o desactive cobros pendientes.

En todas las rutas se indica la tarea actual y la cuenta que la ejecuta. Cavos comparte sesión dentro del mismo perfil del navegador: para probar personas distintas se usarán perfiles de navegador separados. Las rutas separadas por sí solas no aíslan el login. El regreso del login conserva únicamente una ruta interna permitida, sin redirecciones a dominios externos.

## Comisión y cotización

Para recepción MXN, el operador elige su porcentaje entre 2 y 6, con 2 predeterminado. El servidor obtiene la referencia USDC/MXN vigente y calcula el principal. La comisión se calcula sobre ese principal, con enteros de siete decimales y regla de redondeo explícita. El neto del operador es principal más su comisión; el comercio recibe los MXN completos.

Decisión de implementación: almacenar el porcentaje en puntos básicos enteros de 200 a 600 y calcular `principalUnits * operatorFeeBps / 10000`, redondeando hacia abajo a la unidad mínima de USDC. La recepción directa USDC utiliza cero. No se modifica el redondeo existente del principal ni el cálculo del costo del protocolo.

El costo del protocolo del escrow se muestra por separado y se suma al total, preservando el neto. El tope de 6 % corresponde a la comisión del operador, no a una promesa de que todos los costos externos estén incluidos en ese porcentaje. Comisión propia de COP By: cero. Recepción directa en USDC: sin comisión de liquidación bancaria del operador.

Ejemplo ilustrativo: cobro 100 MXN y tasa 20 MXN/USDC = principal 5 USDC. Operador al 2 %: 0,10 USDC; al 6 %: 0,30 USDC. Al subtotal se añade el costo del escrow calculado según el contrato. El usuario ve el porcentaje, su importe y el total exacto antes de aceptar.

Porcentaje y desglose se guardan en la cotización. Una cotización aceptada no puede cambiar. Las cotizaciones anteriores se conservan con su desglose histórico; una cotización nueva debe cumplir el rango. Un cliente antiguo no puede seguir publicando un importe fijo mediante la API.

No se añaden campos ni se normalizan cotizaciones históricas aceptadas: el hash de aceptación incluye la cotización completa. La presentación distingue el desglose anterior del nuevo sin alterar los datos firmados o aceptados.

## Cavos y menos pasos para el operador

Para operaciones nuevas se configura una wallet Cavos de operador distinta a la del pagador; su dirección pública queda autorizada en el servidor y fijada en cada pago. No se obtiene autorización del correo introducido ni de un toggle del cliente. La wallet debe existir en Testnet y tener la trustline de USDC.

Cada acción principal prepara el borrador, solicita la firma Cavos, guarda la firma y envía el mismo sobre. La interfaz muestra «Crear garantía», «Autorizar depósito» o «Confirmar pago y continuar», según la persona y la etapa. Los controles técnicos de preparar/firmar/enviar dejan de competir en el recorrido normal. Una cancelación no envía nada; una respuesta ambigua ofrece consultar o recuperar el mismo envío.

Las transacciones del contrato siguen requiriendo las firmas que exige su diseño. No se simula que tres transacciones sean una; cada autorización se explica y se pide explícitamente. Las operaciones se serializan, se concilian y se conserva su firma antes del envío. El patrocinio de Cavos para las acciones del operador debe calificarse en Testnet, sin cambiar el cuerpo firmado ni sus destinatarios.

El método de envío queda fijado por pago: en modo Cavos, guardar el paso como enviado no debe publicarlo primero mediante el RPC directo que usa hoy Freighter. Se transmite por el relayer una sola envoltura y se verifica su transacción interna canónica. La recuperación no puede alternar entre ambos métodos. La lista de wallets invitadas del piloto debe incluir explícitamente a las nuevas personas; habilitar «Tengo un comercio» no omite esa restricción.

Los pagos existentes mantienen sus direcciones, importes, firmas y método de firma (incluido Freighter). Cambiar la configuración del operador no puede invalidar, reasignar ni recrear un escrow ya registrado. No se reutiliza un contrato antiguo para otra wallet.

La identidad de acceso del operador y el método de firma se guardan por pago nuevo; los registros anteriores utilizan una compatibilidad explícita con la identidad original. Listado, autorizaciones y motor de escrow usan la identidad fijada en ese pago, sin rechazarlo por una comparación con la dirección global nueva.

## Pey y recepción MXN

El alta del comercio precede a la configuración de recepción. Si elige MXN, debe poder vincular una cuenta Pey existente además de registrar una nueva. La cuenta activa del dashboard no aparece automáticamente en D1. No se obliga a registrarla por duplicado.

Para vincular se usa un identificador verificable y se consultan los datos y estado canónicos del proveedor. La API pública no lista cuentas. El QR por cuenta predeterminada ya funcionó como diagnóstico, pero ese resultado no demuestra por sí solo qué comercio es titular de esa cuenta. No se convierte en un destino de cobro multiusuario sin verificarlo y vincularlo explícitamente. Si falta el identificador, se explica qué dato debe proporcionar Pey, sin sustituirlo por el id de tienda o una CLABE.

Conocer el identificador no acredita propiedad. Se contrastan los datos bancarios aportados por el titular con la respuesta de Pey, o se usa una asociación explícita configurada para este comercio del piloto. Introducir un id no permite consultar datos bancarios privados ni vincular la cuenta de otro comercio.

Tras confirmar el depósito, el operador ve monto MXN y QR bancario, paga desde su banco, registra referencia y confirma recepción completa. Solo entonces puede autorizar la liberación. USDC de Testnet y pesos bancarios reales se distinguen en pantalla.

## Verificación y entrega

- Pruebas de límites 2/6 %, fuera de rango, valores vacíos/no numéricos, redondeo, manipulación API y aceptación inmutable.
- Separación de permisos de pagador, comercio y operador; cambio de cuenta; acceso directo a rutas; regreso seguro del login.
- Compatibilidad con los escrows ya guardados y recuperación de un envío sin segundo depósito.
- Recorridos USDC y MXN manual con wallets diferentes; cancelar firma, recargar y retomar. Validación física de firmas Cavos a cargo del usuario.
- Revisión visual en móvil y escritorio, teclado, estados de espera y comprobantes completos.
- Commits por cambio lógico, push a `feat/codi`, sin deploy. No se firman transacciones ni se hacen transferencias bancarias automáticamente durante la implementación.

Orden de entrega: (1) rutas, alta voluntaria y porcentaje; (2) Cavos del operador y recuperación compatible; (3) vinculación de la cuenta Pey existente. La falta del identificador bancario no bloquea las dos primeras partes.

## Datos pendientes para la prueba real

Dirección pública de la nueva cuenta Cavos del operador; no se requiere su llave privada. Identificador verificable de la cuenta bancaria Pey existente, o una respuesta de Pey que permita vincular su cuenta predeterminada sin inventar identidad bancaria. Estos datos no impiden preparar los cambios de interfaz y las pruebas aisladas, pero sí la validación real completa.
