---
name: COP By Stellar
description: Sistema visual actual de la wallet Stellar.
colors:
  brand: "#0E7C4F"
  brand-hover: "#0A5F3C"
  ink: "#17211B"
  muted: "#66736B"
  purple: "#6D45B8"
  purple-hover: "#56359A"
  border: "#DDE4DC"
  surface: "#F7F8F5"
  card: "#FFFFFF"
  on-brand: "#FFFFFF"
  positive-soft: "#E6F4EE"
  positive-border: "#D5EADF"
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
  control: "8px"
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

## Overview
Wallet de operación, en español. Conservar la identidad actual: superficies claras, texto oscuro, acciones verdes y comprobantes morados. Este documento registra decisiones existentes; no propone otra identidad.

## Colors
Los valores normativos están en el frontmatter. La implementación está en `apps/web/src/app/globals.css` (`--wallet-*`) y Tailwind los expone como `wallet-*`. Verde identifica acciones y resultados; morado identifica compartir y comprobantes. Los errores combinan mensaje y color. Cavos necesita el valor de marca literal en su configuración externa.

## Typography
Inter en la app; system-ui en la imagen del comprobante para exportar sin depender de fuentes remotas. Inputs a 16px. Direcciones y hashes en monospace; montos conservan los siete decimales de Stellar. El label de Usar todo muestra dos decimales con punto; la operación conserva el valor original.

## Layout
Una columna centrada, hasta 448px y 512px desde 640px. Padding de contenido 16px. Comprobante hasta 360px, siempre adaptable al ancho disponible. Onboarding modal con desplazamiento vertical en pantallas bajas.

## Elevation & Depth
Bordes suaves separan superficies. La sombra pequeña se reserva para el onboarding y el desplegable de cuenta.

## Shapes
Controles y superficies con radios de 8px; comprobante de 12px. Cápsulas para cuenta y saldo de cabecera.

## Components
Acciones táctiles de al menos 44px; foco visible con contorno de marca. Usar el componente Button existente. Menú Cuenta con estado expandido y cierre por Escape; pestañas con flechas, Home y End. Comprobante exportado con fondo blanco, direcciones y hash completos. Mantener identificable Stellar Testnet y los fondos de prueba. En Recibir, el QR codifica solo la dirección G completa, se genera localmente en blanco y negro y conserva cuatro módulos de margen; compartir añade la red en el texto.

Gastar usa una sola barra «Forma de pago» con Brasil · PIX, Colombia · Bre-B y México · SPEI, con sus banderas. Los controles conservan radios nativos y foco visible. Debajo aparecen solo los destinatarios del país elegido; seleccionar uno muestra su llave/CLABE protegida y nombre en campos de solo lectura, reutilizando su id. «Nuevo destinatario» limpia esos datos y cambiar de país limpia la selección. El titular se refresca antes de cotizar.

## Do's and Don'ts
Usar tokens en las pantallas Stellar. No introducir colores literales para variantes de estados existentes. No confundir errores de consulta con saldo cero ni reservas reclamables con dinero recibido. No prometer pagos a pesos como disponibles mientras Gastar sea informativo.

On the Pods integration branch, Brasil/PIX can select service TuCOP(default) or Pods when advertised by the server. Pods verifies the wallet holder and reviews gross USDC, net BRL, fees by currency and network XLM before signing. Callback is not KYC approval and a requested PIX is not displayed as delivered before a provider receipt. This variant remains undeployed by user instruction.
