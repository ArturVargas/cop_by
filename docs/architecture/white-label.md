# Wallets privadas por invitación

La misma compilación sirve la wallet pública en stellar.copby.money y las instancias privadas. La lista de correos, las funciones y el nombre de cada cliente se leen en D1. La landing, Celo y CoDi conservan sus servicios separados.

## Preparación en un entorno de prueba

1. Usa Stellar Testnet y una D1 aislada con el binding RAMP_DB. Ejecuta las migraciones en orden, incluidas 0006 y 0007, antes de activar esta versión. El cálculo del límite SPEI también usa la columna nueva en la wallet pública.
2. Crea una aplicación Cloudflare Access por host exacto, con audiencia única y cobertura de todas las rutas. Habilita verificación por correo para las direcciones invitadas. Evita reglas Bypass. Configura WHITE_LABEL_ACCESS_ISSUER en el servidor con el origen del equipo, por ejemplo `https://mi-equipo.cloudflareaccess.com` sin barra final. El servidor verifica firma, emisor, vencimiento, audiencia y membresía. La dirección de correo de una cabecera sin firma se ignora.
3. Mantén RAMP_WEB_ORIGIN y NEXT_PUBLIC_CAVOS_REDIRECT_URI para la wallet pública. Registra el origen de cada cliente en Cavos y su callback con barra final. Conserva los orígenes existentes. Esta fase comparte la aplicación de Cavos y la red del Worker. Confirma la disponibilidad del acceso por código de correo.
4. Registra los clientes en D1. Los ejemplos son ficticios. Usa parámetros para datos reales y evita guardar correos personales en Git. Cada cliente tiene un identificador estable de 1 a 32 letras minúsculas, números o guiones. No reutilices identificadores ni audiencias.
5. Asocia solo los subdominios previstos al Worker después de preparar Access. No uses comodines ni reemplaces rutas existentes. Evita cachear HTML o respuestas privadas. Conserva webhooks y reconciliación en el host público.

## Ejemplo de configuración

```sql
INSERT INTO wallet_clients
  (id,host,name,access_aud,enabled,can_receive,can_send,spei,breb,pix)
VALUES
  ('user1','user1.copby.money','Cliente 1','REEMPLAZAR_AUD_1',1,1,1,1,1,1),
  ('user2','user2.copby.money','Cliente 2','REEMPLAZAR_AUD_2',1,1,1,1,0,0);

INSERT INTO wallet_members (client_id,email,enabled) VALUES
  ('user1','ana@example.org',1),
  ('user2','luis@example.org',1);

-- Revocación de ejemplo. Retira también el permiso de Cloudflare Access.
UPDATE wallet_members SET enabled=0 WHERE client_id='user2' AND email='luis@example.org';

-- Ejemplo para habilitar Pix sin recompilar.
UPDATE wallet_clients SET pix=1 WHERE id='user2';
```

## Prueba de aceptación

- Comprueba que una visita sin credenciales se detenga en Access. Un token de otra instancia o un correo fuera de la lista de D1 debe impedir el montaje de Cavos. Verifica que no haya creación de cuenta ni consumo de gas.
- Entra con el correo invitado. El primer acceso puede requerir dos códigos, uno de Access y otro de Cavos. Prueba otra sesión de Cavos y comprueba que se rechaza si el correo difiere.
- En user1 revisa las tres formas de pago. En user2 comprueba que solo aparece SPEI, que el primer límite consultado sea MXN y que las solicitudes directas en COP o BRL reciban 403.
- La primera firma válida de acceso bancario vincula la dirección a la invitación. Es posible precargar address con una dirección G conocida. Comprueba que otra wallet no puede sustituirla. Mantén la vinculación al revocar y reactivar. Los destinatarios e historiales bancarios se separan por cliente. El límite mensual SPEI se comparte por red y dirección.
- Revoca la invitación durante una sesión. La API verifica cada solicitud. La interfaz revisa al recuperar foco y cada minuto mientras está visible. Vuelve a entrar tras cambiar permisos. Conserva una vía de recuperación de fondos antes de revocar acceso real.

## Alcance y límites

La lista protege el acceso a estas instancias. La aplicación pública sigue abierta. Los permisos de enviar y recibir controlan la interfaz. No congelan fondos, impiden transferencias externas ni ocultan operaciones públicas en Stellar. El servidor exige permisos para pagos bancarios nuevos y mantiene el seguimiento de operaciones ya enviadas.

El correo verificado por Access identifica al invitado. La aplicación usa ese mismo correo en el OTP de Cavos. La prueba de firma acredita control de la wallet, pero por sí sola no acredita que Cavos haya emitido esa dirección para ese correo. Antes de financiar gas en producción, confirmar controles de registro y patrocinio directamente con Cavos. No hay altas públicas en el flujo privado de COP By.

Esta fase no incluye on-ramp, tarifas por cliente, personalización completa de comprobantes ni panel de administración.

Pruebas locales desde apps/web con Node 22 y pnpm 8.10.0: `pnpm test:ramp`, `pnpm test:ramp:d1`, `pnpm test:stellar`, `pnpm test:wallet-state`, `pnpm type-check` y `pnpm build`.
