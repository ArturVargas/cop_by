---
name: COP By Stellar
description: Sistema visual actual de la wallet Stellar.
colors:
  brand: "#151516"
  brand-hover: "#343436"
  ink: "#141415"
  muted: "#5C5C61"
  purple: "#6D45B8"
  purple-hover: "#56359A"
  border: "#D9D9DC"
  surface: "#F6F6F5"
  card: "#FFFFFF"
  on-brand: "#FFFFFF"
  positive-soft: "#ECF1ED"
  positive-border: "#C2D4C8"
  negative: "#9B1C1C"
  negative-soft: "#FDECEE"
  negative-border: "#F5C6CB"
  warning: "#F2C94C"
  warning-soft: "#FFF6D8"
typography:
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "16px"
  metadata:
    fontSize: "12px"
  label:
    fontSize: "14px"
  title:
    fontSize: "24px"
    fontWeight: 700
rounded:
  control: "12px"
  receipt: "12px"
spacing:
  compact: "8px"
  content: "16px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.on-brand}"
    rounded: "{rounded.control}"
    height: "44px"
---

## Identidad
La firma copby. y la ilustración del barrio enlazan la wallet con la portada. El violeta une la marca, Enviar y los comprobantes. Recibir usa verde, Gastar azul y Actividad gris. La selección añade un anillo y texto en negrita. Los estados de error mantienen su mensaje y su color.

## Tipografía
Inter para controles, saldos y formularios. Newsreader en cursiva para el saludo. Usar cifras tabulares y conservar la precisión del saldo. Usar todo rellena el campo sin duplicar el saldo en la etiqueta.

## Composición
En móvil se muestra una sola columna. Desde 900 px el saldo y las acciones comparten el espacio con el panel activo en la segunda columna. Fondo gris claro, tarjeta de saldo negra y paneles blancos. Las acciones usan iconos de línea y texto. Actividad navega a una página propia.

## Implementación
Los colores de la wallet se aplican dentro de .cash-shell en apps/web/src/app/(wallet)/wallet.css. Los campos tienen un mínimo de 16 px de letra. Mantener el contraste del saldo y la información de red por encima de la trama del fondo.

## Components
Acciones táctiles de al menos 44px; foco visible con contorno de marca. Usar el componente Button existente. Menú Cuenta con estado expandido y cierre por Escape; pestañas con flechas, Home y End. Comprobante exportado con fondo blanco, direcciones y hash completos. Mantener identificable Stellar Testnet y los fondos de prueba. En Recibir, el QR codifica solo la dirección G completa, se genera localmente en blanco y negro y conserva cuatro módulos de margen; compartir añade la red en el texto.

Gastar usa una sola barra «Forma de pago» con Brasil · PIX, Colombia · Bre-B y México · SPEI, con sus banderas. Los controles conservan radios nativos y foco visible. Debajo aparecen solo los destinatarios del país elegido; seleccionar uno muestra su llave/CLABE protegida y nombre en campos de solo lectura, reutilizando su id. «Nuevo destinatario» limpia esos datos y cambiar de país limpia la selección. El titular se refresca antes de cotizar.

## Do's and Don'ts
Usar tokens en las pantallas Stellar. No introducir colores literales para variantes de estados existentes. No confundir errores de consulta con saldo cero ni reservas reclamables con dinero recibido. No prometer pagos a pesos como disponibles mientras Gastar sea informativo.

## Comprobantes
El estado combina texto, icono y color. Verde para pagos completados, ámbar para pendientes y reservas, morado para devoluciones y rojo para operaciones fallidas o vencidas. Mostrar el monto local primero, la comisión en gris y el total enviado en una fila violeta. Conservar los importes exactos al exportar.
