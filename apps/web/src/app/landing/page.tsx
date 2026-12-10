import type { Metadata } from "next";
import Image from "next/image";
import { Newsreader } from "next/font/google";
import { ArrowDown,ArrowDownLeft,ArrowUpRight,Check,CheckCheck,ChevronDown,MoveRight,ScanLine } from "lucide-react";
import { PaymentDemo } from "@/components/landing/payment-demo";
import "./landing.css";

const editorial=Newsreader({subsets:["latin"],style:["normal","italic"],variable:"--landing-editorial",display:"swap"});

export const metadata:Metadata={
  title:"COP By · Dólares digitales, pagos de todos los días",
  description:"Recibe y envía dólares digitales con COP By. Revisa el monto local, las comisiones y el estado de tus pagos desde una wallet en Stellar.",
  robots:{index:false,follow:false},
};

const questions=[
  {question:"¿Qué son los dólares digitales?",answer:"COP By utiliza USDC en Stellar. USDC es un activo digital emitido por Circle y diseñado para mantener un valor equivalente a un dólar estadounidense. No es efectivo ni un depósito en una cuenta bancaria; está sujeto a los riesgos del activo, su emisor y la red."},
  {question:"¿Necesito otra wallet o una extensión?",answer:"Puedes entrar con Google, Apple o correo. COP By integra una wallet mediante Cavos para recibir y enviar USDC en Stellar, sin instalar una extensión. Debes completar la preparación de tu cuenta antes de operar."},
  {question:"¿Cuánto cuesta hacer un pago?",answer:"Cada operación muestra su cotización, las comisiones aplicables y el total antes de confirmar. Los costos y mínimos dependen de la ruta. El ejemplo de esta página es una demostración, no una cotización vigente."},
  {question:"¿La otra persona necesita tener COP By?",answer:"Para recibir USDC necesita una cuenta Stellar compatible y habilitada para ese activo. En los pagos bancarios habilitados, el destinatario recibe moneda local mediante su llave o cuenta; no necesita una wallet de criptomonedas."},
  {question:"¿Un envío confirmado ya significa que llegó al banco?",answer:"No. La confirmación de Stellar verifica el movimiento de dólares digitales. La entrega bancaria tiene su propio estado. COP By distingue ambos pasos para que puedas seguir el pago hasta su resultado."},
  {question:"¿Puedo cobrar en mi comercio con un QR?",answer:"Estamos validando un piloto para crear cobros en pesos y elegir recepción en USDC o MXN. La creación y revisión del QR se prueban en Stellar Testnet; el pago con dólares digitales aún no está habilitado en ese piloto."},
];

export default function LandingPage() {
  return <div className={`copby-landing ${editorial.variable}`}>
    <a className="landing-skip" href="#contenido">Saltar al contenido</a>
    <header className="landing-header">
      <div className="landing-container landing-header-inner">
        <a href="#inicio" className="landing-wordmark" aria-label="COP By, inicio">copby<span>.</span></a>
        <nav className="landing-nav" aria-label="Navegación principal"><a href="#como-funciona">Cómo funciona</a><a href="#control">Tu dinero</a><a href="#preguntas">Preguntas</a></nav>
        <a className="landing-button landing-button-small" href="/">Abrir COP By<ArrowUpRight aria-hidden="true"/></a>
      </div>
    </header>
    <main id="contenido">
      <section className="landing-hero" id="inicio" aria-labelledby="landing-title">
        <div className="landing-container landing-hero-grid">
          <div className="landing-hero-copy">
            <h1 id="landing-title">Recibe <em>dólares digitales.</em><span>Paga en moneda local.</span></h1>
            <p className="landing-lead">Tus dólares digitales, más cerca de lo que haces cada día. Recibe, envía y paga a cuentas bancarias en los países habilitados.</p>
            <div className="landing-actions"><a className="landing-button" href="/">Abrir COP By<ArrowUpRight aria-hidden="true"/></a><a className="landing-text-link" href="#como-funciona">Ver cómo funciona<ArrowDown aria-hidden="true"/></a></div>
            <p className="landing-hero-detail"><Check aria-hidden="true"/>Sin instalar una extensión. Tú autorizas tus movimientos.</p>
          </div>
          <PaymentDemo/>
        </div>
        <figure className="landing-container landing-illustration">
          <Image src="/landing/barrio-copby.webp" width={1983} height={793} alt="Ilustración de una compra cotidiana en una cafetería de barrio latinoamericana, junto a una plaza y un mercado." sizes="(max-width: 760px) 100vw, 1200px" priority/>
          <figcaption>De una wallet a la vida de todos los días.</figcaption>
        </figure>
      </section>

      <section className="landing-how landing-section" id="como-funciona" aria-labelledby="how-title">
        <div className="landing-container">
          <div className="landing-section-heading"><h2 id="how-title">Tu dinero tiene<br/><em>cosas que hacer.</em></h2><p>Una sola app para recibir dólares digitales y decidir cómo usarlos. Sin perder de vista el monto ni el recorrido.</p></div>
          <ol className="landing-steps">
            <li><ArrowDownLeft aria-hidden="true"/><h3>Recibe dólares digitales</h3><p>Comparte tu dirección o tu QR de Stellar para recibir USDC en tu wallet.</p><a href="/">Abrir mi wallet<MoveRight aria-hidden="true"/></a></li>
            <li><ArrowUpRight aria-hidden="true"/><h3>Revisa y paga</h3><p>Elige el destinatario y revisa cuánto recibe en moneda local, la comisión y tu total antes de firmar.</p><a href="#rutas">Ver formas de pago<MoveRight aria-hidden="true"/></a></li>
            <li><CheckCheck aria-hidden="true"/><h3>Sigue cada movimiento</h3><p>Consulta el estado, revisa el historial y comparte el comprobante del pago.</p><a href="#demo">Explorar el ejemplo<MoveRight aria-hidden="true"/></a></li>
          </ol>
        </div>
      </section>

      <section className="landing-routes landing-section" id="rutas" aria-labelledby="routes-title">
        <div className="landing-container landing-routes-grid">
          <div><h2 id="routes-title">Elige a dónde.<br/><em>Revisa cuánto llega.</em></h2><p className="landing-section-copy">El saldo de tu wallet está en dólares digitales. En los pagos locales, el destinatario recibe la moneda de su cuenta.</p><p className="landing-route-note">Estamos ampliando las rutas paso a paso. La disponibilidad, los mínimos y las condiciones se consultan en la app.</p></div>
          <div className="landing-route-list">
            <div className="landing-route"><span className="landing-country" aria-hidden="true">CO</span><div><h3>Colombia</h3><p>Bre-B · pesos colombianos</p></div><span className="landing-route-status">Pagos probados</span></div>
            <div className="landing-route"><span className="landing-country" aria-hidden="true">MX</span><div><h3>México</h3><p>SPEI · pesos mexicanos</p></div><span className="landing-route-status">Pagos probados</span></div>
            <div className="landing-route"><span className="landing-country" aria-hidden="true">BR</span><div><h3>Brasil</h3><p>PIX · reales brasileños</p></div><span className="landing-route-status is-testing">En validación</span></div>
            <p className="landing-route-footnote">Bre-B y SPEI tienen pruebas controladas completadas en Stellar Mainnet. PIX sigue en validación.</p>
          </div>
        </div>
      </section>

      <section className="landing-control landing-section" id="control" aria-labelledby="control-title">
        <div className="landing-container">
          <div className="landing-control-heading"><h2 id="control-title">Que se mueva tu dinero.<br/><em>No tu tranquilidad.</em></h2><p>La claridad también es parte del pago.</p></div>
          <div className="landing-control-grid">
            <article><h3>El total,<br/> sin adivinar.</h3><p>El monto que recibe la otra persona y el costo de la operación, juntos en la revisión. Tú decides después de verlos.</p></article>
            <article><h3>Tu firma<br/> es la que cuenta.</h3><p>Una wallet no custodial integrada en la app. Los movimientos requieren tu autorización; las entregas bancarias las ejecutan los proveedores de la ruta.</p></article>
            <article><h3>Cada paso,<br/> a la vista.</h3><p>La confirmación en Stellar y la entrega al banco tienen estados distintos. El historial y el comprobante te ayudan a seguir el resultado.</p></article>
          </div>
          <p className="landing-control-detail">Dólares digitales con USDC de Circle, en Stellar. Una wallet, no una cuenta bancaria.</p>
        </div>
      </section>

      <section className="landing-pilot landing-section" aria-labelledby="pilot-title">
        <div className="landing-container landing-pilot-grid">
          <div className="landing-pilot-icon" aria-hidden="true"><ScanLine/></div>
          <div><h2 id="pilot-title">Cobrar también<br/><em>puede empezar con un QR.</em></h2><p>Estamos probando una forma de crear cobros en pesos y elegir cómo recibir: dólares digitales o pesos en una cuenta.</p></div>
          <div className="landing-pilot-state"><span>Piloto en Testnet</span><p>La creación y revisión del QR están en pruebas. El pago con USDC todavía no está habilitado.</p><a className="landing-text-link" href="#preguntas">Conoce el alcance<MoveRight aria-hidden="true"/></a></div>
        </div>
      </section>

      <section className="landing-faq landing-section" id="preguntas" aria-labelledby="faq-title">
        <div className="landing-container landing-faq-grid"><div><h2 id="faq-title">Es tu dinero.<br/><em>Pregunta lo que necesites.</em></h2><p className="landing-section-copy">Lo esencial para empezar con las cosas claras.</p></div><div className="landing-faq-list">{questions.map(item=><details key={item.question}><summary>{item.question}<ChevronDown aria-hidden="true"/></summary><p>{item.answer}</p></details>)}</div></div>
      </section>

      <section className="landing-final" aria-labelledby="final-title"><div className="landing-container"><h2 id="final-title">Tus dólares digitales.<br/><em>Tu próximo movimiento.</em></h2><a className="landing-button" href="/">Abrir COP By<ArrowUpRight aria-hidden="true"/></a><p>Recibe, envía y consulta tus movimientos desde la app.</p></div></section>
    </main>
    <footer className="landing-footer"><div className="landing-container"><a href="#inicio" className="landing-wordmark" aria-label="COP By, volver al inicio">copby<span>.</span></a><p>Dólares digitales en Stellar.</p><nav aria-label="Enlaces del pie de página"><a href="#como-funciona">Cómo funciona</a><a href="#preguntas">Preguntas frecuentes</a><a href="/">Ir a la app<ArrowUpRight aria-hidden="true"/></a></nav><small>© {new Date().getFullYear()} COP By</small></div></footer>
  </div>;
}

