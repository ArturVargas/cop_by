import { AppEntry } from "./entry";
import { MiniPayEntry } from "./minipay";
import type { Metadata } from "next";
import Image from "next/image";
import { Newsreader } from "next/font/google";
import { ArrowDownLeft,ArrowUpRight,Check,CheckCheck,ChevronDown,MoveRight } from "lucide-react";
import { PaymentDemo } from "@/components/landing/payment-demo";
import "./landing.css";

const editorial=Newsreader({subsets:["latin"],style:["normal","italic"],variable:"--landing-editorial",display:"swap"});


export const metadata:Metadata={
  title:"COP By | Dólares y pesos digitales en tu wallet",
  description:"Recibe, envía y paga con dólares y pesos digitales. Haz pagos a cuentas bancarias en Colombia, México y Brasil desde COP By.",
  robots:{index:false,follow:false},
};

const questions=[
  {question:"¿Qué son los dólares digitales?",answer:"Son activos digitales diseñados para mantener el valor de un dólar estadounidense. Puedes recibirlos, enviarlos y usarlos para pagar desde COP By."},
  {question:"¿Qué son los pesos digitales?",answer:"Son activos digitales diseñados para mantener el valor de un peso colombiano. Puedes recibirlos y pagar a llaves Bre-B en Colombia."},
  {question:"¿Puedo tener dólares y pesos digitales?",answer:"Sí. Cada cuenta tiene su propio saldo. Puedes elegir otra desde «Cambiar de cuenta» en la portada. Cambiar de cuenta no convierte ni transfiere tu dinero."},
  {question:"¿Cómo empiezo?",answer:"Pulsa «Ir a la app» y elige tu cuenta. Para usar dólares digitales, entra con tu correo electrónico. Para usar pesos colombianos digitales, abre COP By desde MiniPay."},
  {question:"¿Cuánto cuesta hacer un pago?",answer:"Antes de confirmar verás las comisiones, el total y la tasa de cambio cuando corresponda. Los montos de los ejemplos son ilustrativos."},
  {question:"¿La otra persona necesita tener COP By?",answer:"No. Puede recibir pesos colombianos, pesos mexicanos o reales brasileños en su cuenta bancaria. Si prefiere recibir dólares o pesos digitales, también puede usar COP By."},
  {question:"¿Cuánto tarda en llegar el pago?",answer:"Puedes seguir el estado de tu pago desde la app. En promedio, el abono se refleja en unos 15 minutos. El tiempo puede variar según el banco y la forma de pago."},
  {question:"¿Qué hay detrás de mi saldo?",answer:"COP By usa USDC de Circle para los dólares digitales y COPm para los pesos colombianos digitales. Su valor puede variar y depende del activo, de su emisor y de la infraestructura que permite transferirlo. No son depósitos bancarios."},
];

export default function LandingPage() {
  return <div className={`copby-landing ${editorial.variable}`}>
    <MiniPayEntry/>
    <a className="landing-skip" href="#contenido">Saltar al contenido</a>
    <header className="landing-header">
      <div className="landing-container landing-header-inner">
        <a href="#inicio" className="landing-wordmark" aria-label="COP By, inicio">copby<span>.</span></a>
        <nav className="landing-nav" aria-label="Navegación principal"><a href="#como-funciona">Cómo funciona</a><a href="/empezar">Cambiar de cuenta</a><a href="#preguntas">Preguntas</a></nav>
        <AppEntry className="landing-button landing-button-small" />
      </div>
    </header>
    <main id="contenido">
      <section className="landing-hero" id="inicio" aria-labelledby="landing-title">
        <div className="landing-container landing-hero-grid">
          <div className="landing-hero-copy">
            <h1 id="landing-title">Dólares y pesos digitales. <span><em>Paga en moneda local.</em></span></h1>
            <p className="landing-lead">Recibe, envía y usa tu dinero para pagar a cuentas bancarias en Colombia, México y Brasil.</p>
            <p className="landing-hero-detail"><Check aria-hidden="true"/>Tú decides cuándo y cómo mover tu dinero.</p>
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
          <div className="landing-section-heading"><h2 id="how-title">Tu dinero tiene<br/><em>cosas que hacer.</em></h2><p>Recibe dinero en la moneda que prefieras y úsalo para tus pagos de todos los días.</p></div>
          <ol className="landing-steps">
            <li><ArrowDownLeft aria-hidden="true"/><h3>Recibe tu dinero</h3><p>Elige dólares o pesos digitales y comparte los datos de tu wallet para recibir dinero.</p><AppEntry label="Abrir mi wallet"/></li>
            <li><ArrowUpRight aria-hidden="true"/><h3>Revisa y paga</h3><p>Elige a quién pagar y revisa cuánto recibe, las comisiones y el total antes de confirmar.</p><a href="#rutas">Ver formas de pago<MoveRight aria-hidden="true"/></a></li>
            <li><CheckCheck aria-hidden="true"/><h3>Sigue cada movimiento</h3><p>Consulta el estado de tus pagos, revisa tu historial y comparte tus comprobantes.</p><a href="#demo">Explorar los ejemplos<MoveRight aria-hidden="true"/></a></li>
          </ol>
        </div>
      </section>

      <section className="landing-routes landing-section" id="rutas" aria-labelledby="routes-title">
        <div className="landing-container landing-routes-grid">
          <div><h2 id="routes-title">Elige a dónde.<br/><em>Revisa cuánto llega.</em></h2><p className="landing-section-copy">Elige desde qué cuenta pagar. La otra persona recibe el dinero en la moneda de su cuenta bancaria.</p><p className="landing-route-note">Las formas de pago disponibles dependen de la cuenta que elijas. Consulta los mínimos en la app.</p></div>
          <div className="landing-route-list">
            <div className="landing-route"><span className="landing-country" aria-hidden="true">CO</span><div><h3>Colombia</h3><p>Bre-B · pesos colombianos</p></div></div>
            <div className="landing-route"><span className="landing-country" aria-hidden="true">MX</span><div><h3>México</h3><p>SPEI · pesos mexicanos</p></div></div>
            <div className="landing-route"><span className="landing-country" aria-hidden="true">BR</span><div><h3>Brasil</h3><p>Pix · reales brasileños</p></div></div>
          </div>
        </div>
      </section>

      <section className="landing-control landing-section" id="control" aria-labelledby="control-title">
        <div className="landing-container">
          <div className="landing-control-heading"><h2 id="control-title">Que se mueva tu dinero.<br/><em>No tu tranquilidad.</em></h2><p>La claridad también es parte del pago.</p></div>
          <div className="landing-control-grid">
            <article><h3>El total,<br/> sin adivinar.</h3><p>Antes de confirmar, sabes cuánto pagas, cuánto cuesta y cuánto recibe la otra persona.</p></article>
            <article><h3>Tú tienes<br/> el control.</h3><p>Solo tú autorizas los movimientos de tu wallet. Tú decides cuándo y a quién enviar dinero.</p></article>
            <article><h3>Cada paso,<br/> a la vista.</h3><p>Sigue tu pago desde que lo envías hasta que llega a su destino. Guarda y comparte el comprobante cuando lo necesites.</p></article>
          </div>
          <p className="landing-control-detail">COP By es una wallet de activos digitales. Tu saldo no es un depósito bancario.</p>
        </div>
      </section>

      <section className="landing-faq landing-section" id="preguntas" aria-labelledby="faq-title">
        <div className="landing-container landing-faq-grid"><div><h2 id="faq-title">Es tu dinero.<br/><em>Pregunta lo que necesites.</em></h2><p className="landing-section-copy">Lo esencial para empezar con las cosas claras.</p></div><div className="landing-faq-list">{questions.map(item=><details key={item.question}><summary>{item.question}<ChevronDown aria-hidden="true"/></summary><p>{item.answer}</p></details>)}</div></div>
      </section>

      <section className="landing-final" aria-labelledby="final-title"><div className="landing-container"><h2 id="final-title">Tu dinero.<br/><em>Tu próximo movimiento.</em></h2><AppEntry className="landing-button" /><p>Recibe, envía y paga con dólares o pesos digitales.</p></div></section>
    </main>
    <footer className="landing-footer"><div className="landing-container"><a href="#inicio" className="landing-wordmark" aria-label="COP By, volver al inicio">copby<span>.</span></a><p>Dólares y pesos digitales en tu wallet.</p><nav aria-label="Enlaces del pie de página"><a href="#como-funciona">Cómo funciona</a><a href="#preguntas">Preguntas frecuentes</a><a href="/empezar">Cambiar de cuenta</a></nav><small>© {new Date().getFullYear()} COP By</small></div></footer>
  </div>;
}
