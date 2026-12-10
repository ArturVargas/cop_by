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
  landing-paper: "#f6f3ec"
  landing-paper-light: "#fdfbf7"
  landing-ink: "#17211b"
  landing-muted: "#59675d"
  landing-green: "#0e7c4f"
  landing-green-dark: "#0a5f3c"
  landing-purple: "#6d45b8"
  landing-line: "#dcded4"
  landing-selection: "#dcebd9"
  landing-header-line: "#e6e5dc"
  landing-on-accent: "#fff"
  landing-receipt-shadow: "#273c2a40"
  landing-lilac: "#e6d9ff"
  landing-success-soft: "#e5efe6"
  landing-pending-ink: "#76530a"
  landing-pending-soft: "#f7edcc"
  landing-control: "#183d2c"
  landing-control-focus: "#c8dfba"
  landing-control-muted: "#cbd9cf"
  landing-control-line: "#42604e"
  landing-pilot-soft: "#f3e9cd"
  landing-final: "#e9eddf"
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
  landing-display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "clamp(3rem, 1.2rem + 4.3vw, 4.5rem)"
    fontWeight: 500
    lineHeight: 1.02
    letterSpacing: "-.035em"
  landing-editorial:
    fontFamily: "Newsreader, Georgia, serif"
    fontWeight: 400
    letterSpacing: "-.035em"
  landing-body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "16px"
    lineHeight: 1.6
  landing-wordmark:
    fontSize: "31px"
    fontWeight: 750
    lineHeight: 1
    letterSpacing: "-.055em"
  landing-receipt-amount:
    fontSize: "50px"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "-.04em"
  landing-size-16:
    fontSize: "16px"
  landing-size-31:
    fontSize: "31px"
  landing-size-14:
    fontSize: "14px"
  landing-size-15:
    fontSize: "15px"
  landing-fluid-1:
    fontSize: "clamp(3rem, 1.2rem + 4.3vw, 4.5rem)"
  landing-size-17:
    fontSize: "17px"
  landing-size-12:
    fontSize: "12px"
  landing-size-20:
    fontSize: "20px"
  landing-size-10:
    fontSize: "10px"
  landing-size-22:
    fontSize: "22px"
  landing-size-50:
    fontSize: "50px"
  landing-fraction:
    fontSize: ".6em"
  landing-size-11:
    fontSize: "11px"
  landing-fluid-2:
    fontSize: "clamp(2.25rem, 1.25rem + 2.6vw, 3.75rem)"
  landing-size-21:
    fontSize: "21px"
  landing-size-13:
    fontSize: "13px"
  landing-size-19:
    fontSize: "19px"
  landing-size-30:
    fontSize: "30px"
  landing-fluid-3:
    fontSize: "clamp(2rem, 1.4rem + 1.7vw, 3rem)"
  landing-fluid-4:
    fontSize: "clamp(2.5rem, 1.5rem + 3vw, 4.5rem)"
  landing-size-25:
    fontSize: "25px"
  landing-fluid-5:
    fontSize: "clamp(2.8rem, 1rem + 4.2vw, 3.6rem)"
  landing-size-28:
    fontSize: "28px"
  landing-fluid-6:
    fontSize: "clamp(2.9rem, 1.5rem + 6vw, 4rem)"
  landing-fluid-7:
    fontSize: "clamp(2.15rem, 1.2rem + 4.2vw, 3rem)"
  landing-size-9:
    fontSize: "9px"
  landing-fluid-8:
    fontSize: "clamp(2.5rem, 1.3rem + 5vw, 3.25rem)"
rounded:
  control: "8px"
  receipt: "12px"
  landing-sheet: "14px"
  landing-pilot: "4px"
  landing-round: "50%"
  landing-square: "0"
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
  landing-button-primary:
    backgroundColor: "{colors.landing-green}"
    textColor: "{colors.landing-on-accent}"
    rounded: "{rounded.control}"
    padding: "12px 23px"
    height: "54px"
  landing-button-primary-hover:
    backgroundColor: "{colors.landing-green-dark}"
  landing-receipt:
    backgroundColor: "{colors.landing-paper-light}"
    rounded: "{rounded.landing-sheet}"
  landing-pilot-label:
    backgroundColor: "{colors.landing-pilot-soft}"
    textColor: "{colors.landing-pending-ink}"
    rounded: "{rounded.landing-pilot}"
    padding: "6px 10px"
---

## Overview
Wallet de operación, en español. Conservar la identidad actual: superficies claras, texto oscuro, acciones verdes y comprobantes morados. Este documento registra decisiones existentes; no propone otra identidad.

### Extensión de marketing: /landing

**Creative North Star: "De la wallet a la vida cotidiana"**

La dirección aprobada combina papel cálido, tipografía editorial y una ilustración original de barrio con un comprobante interactivo como prueba central del producto. Es una extensión pública de marketing, acotada a `/landing`; la identidad, densidad operativa y configuración de la wallet se conservan.

**Key Characteristics:**
- Papel cálido y verde COP By con morado reservado al comprobante.
- Inter operativo con Newsreader en énfasis y notas editoriales de la landing.
- Controles HTML reales; arte raster solo para la escena de barrio.

La composición y la evidencia de esta superficie se registran en `docs/design/digital-dollars-landing.md`. Los tokens `landing-*` solo autorizan esta extensión; no sustituyen los tokens existentes de la wallet.

## Colors
Los valores normativos están en el frontmatter. La implementación está en `apps/web/src/app/globals.css` (`--wallet-*`) y Tailwind los expone como `wallet-*`. Verde identifica acciones y resultados; morado identifica compartir y comprobantes. Los errores combinan mensaje y color. Cavos necesita el valor de marca literal en su configuración externa.

### Paleta de marketing (solo /landing)

Los tokens `landing-*` del frontmatter conservan los literales de `landing.css`, incluso los tonos compartidos con la wallet. Primarios: verde de acción, verde profundo y bosque de control. Secundarios: morado de comprobante y lila de marca. Terciarios: ocre de validación y sus fondos. Neutrales: papel, tinta, líneas y tonos de lectura sobre bosque. El blanco de texto y la sombra con alfa también están declarados; no reemplazar estos valores por los estados operativos de la wallet.

**The Scope Rule.** La paleta cálida vive dentro de la landing; ningún token de marketing cambia la wallet.

## Typography
Inter en la app; system-ui en la imagen del comprobante para exportar sin depender de fuentes remotas. Inputs a 16px. Direcciones y hashes en monospace; montos conservan los siete decimales de Stellar. El label de Usar todo muestra dos decimales con punto; la operación conserva el valor original.

### Tipografía de marketing (solo /landing)

Inter se hereda de la aplicación. Newsreader se carga mediante `next/font` únicamente en la landing, con variable CSS local y fallback Georgia; se usa en cursiva para énfasis de títulos y pies editoriales. Los títulos usan peso 500 y tracking `-.035em`; el énfasis serif usa 400. El tracking `-.055em` se reserva al wordmark y la marca del recibo, como excepción local de logo.

La rampa `landing-size-*` registra todos los tamaños fijos observados (9–50px, sin rellenar pasos inexistentes). Los tamaños de 9–12px son metadatos y notas de la maqueta, no una regla nueva para inputs. `landing-fluid-*` conserva cada fórmula `clamp()` usada por hero, h2, piloto y cierre, incluidas sus variantes a 1000px y 760px. `landing-fraction` conserva el decimal del importe a `.6em`. El importe usa numerales tabulares, peso 650 y tracking `-.04em`; su estado usa `-.02em`, y los títulos de pasos/control `-.025em`. No normalizar esta rampa editorial a la rampa compacta de la wallet.

## Layout
Una columna centrada, hasta 448px y 512px desde 640px. Padding de contenido 16px. Comprobante hasta 360px, siempre adaptable al ancho disponible. Onboarding modal con desplazamiento vertical en pantallas bajas.

### Layout de marketing (solo /landing)

Contenedor de hasta 1200px con un margen lateral mínimo de 40px, ampliado a 1280px con un margen mínimo de 60px desde 1600px. A 1000px conserva 24px laterales; a 760px, 20px. Hero de dos columnas (1.35:1, separación 84px), recibo hasta 405px; a 1000px pasa a 1.15:1 y 38px, y a 760px se apila. Secciones de 100px verticales, 64px en móvil. La cabecera sticky mide al menos 88px en escritorio y 104px en móvil, con navegación en segunda fila; las anclas de secciones y demo reservan 110px de desplazamiento.

Pasos y control pasan de tres columnas a una; rutas y FAQ pasan de dos a una. Bajo 359px las dos acciones del hero se apilan. El panorama se conserva continuo y ocupa el ancho completo en móvil; no se recorta para simular una composición diferente.

## Elevation & Depth
Bordes suaves separan superficies. La sombra pequeña se reserva para el onboarding y el desplegable de cuenta.

### Profundidad de marketing (solo /landing)

El papel y los cambios de tono separan las secciones. Solo el recibo central se eleva, con `0 14px 40px -18px #273c2a40`; las filas de disponibilidad y la FAQ conservan líneas planas. La sombra es prueba de objeto de producto, no un patrón de tarjetas para cada sección.

## Shapes
Controles y superficies con radios de 8px; comprobante de 12px. Cápsulas para cuenta y saldo de cabecera.

### Formas de marketing (solo /landing)

Botones conservan el radio de control existente. Recibo y panorama usan `landing-sheet`; la etiqueta de piloto usa `landing-pilot`; iconos de estado y pequeños puntos usan `landing-round`. El panorama pierde sus esquinas en móvil (`landing-square`); el recibo mantiene las suyas. La cabecera morada del recibo redondea solo las esquinas superiores. No promover estos radios al comprobante exportado de la wallet.

## Components
Acciones táctiles de al menos 44px; foco visible con contorno de marca. Usar el componente Button existente. Menú Cuenta con estado expandido y cierre por Escape; pestañas con flechas, Home y End. Comprobante exportado con fondo blanco, direcciones y hash completos. Mantener identificable Stellar Testnet y los fondos de prueba. En Recibir, el QR codifica solo la dirección G completa, se genera localmente en blanco y negro y conserva cuatro módulos de margen; compartir añade la red en el texto.

Gastar usa una sola barra «Forma de pago» con Brasil · PIX, Colombia · Bre-B y México · SPEI, con sus banderas. Los controles conservan radios nativos y foco visible. Debajo aparecen solo los destinatarios del país elegido; seleccionar uno muestra su llave/CLABE protegida y nombre en campos de solo lectura, reutilizando su id. «Nuevo destinatario» limpia esos datos y cambiar de país limpia la selección. El titular se refresca antes de cotizar.

### Componentes de marketing (solo /landing)

Botón verde de entrada a la app con 54px mínimos, variante de cabecera de 48px y 44px en móvil. Enlace secundario subrayado al hover. Foco visible de 2px, separado 5px, con tono claro sobre bosque. Las transiciones de color y giro duran .18s y se eliminan con `prefers-reduced-motion`.

El recibo demostrativo tiene tres botones de etapa con `aria-pressed`, estado de lectura `aria-live`, importes tabulares y desglose semántico. Siempre conserva las etiquetas de ilustración y ausencia de cotización vigente. La FAQ usa `details`/`summary`; la navegación usa anclas reales y existe un enlace para saltar al contenido. No convertir controles, textos financieros ni diagramas en una imagen.

## Do's and Don'ts
Usar tokens en las pantallas Stellar. No introducir colores literales para variantes de estados existentes. No confundir errores de consulta con saldo cero ni reservas reclamables con dinero recibido. No prometer pagos a pesos como disponibles mientras Gastar sea informativo.

### Guardrails de marketing (solo /landing)

- **Do** mantener la paleta y los radios de marketing dentro de `/landing`.
- **Do** mantener Newsreader local a la landing e Inter en la wallet.
- **Do** conservar la etiqueta ilustrativa y la distinción entre confirmación Stellar y entrega bancaria.
- **Don't** copiar assets de Conta ni convertir la UI interactiva en raster.
- **Don't** presentar importes de ejemplo, validación o piloto Testnet como operación real o disponibilidad general.
- **Don't** cambiar la identidad ni la configuración de la wallet para acomodar esta superficie.
