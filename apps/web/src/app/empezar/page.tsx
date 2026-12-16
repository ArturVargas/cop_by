import { Newsreader } from "next/font/google";
import { WalletChoice } from "../landing/entry";
import { MiniPayEntry } from "../landing/minipay";
import "../landing/landing.css";
import "./selector.css";

const editorial = Newsreader({subsets:["latin"],style:"italic",variable:"--landing-editorial"});
export const metadata = {title:"Elige tu cuenta de dólares o pesos digitales · COP By"};

export default function Start() {
  return <main className={`copby-landing selector ${editorial.variable}`}>
    <MiniPayEntry/>
    <a className="landing-wordmark" href="/" aria-label="COP By, inicio">copby<span>.</span></a>
    <h1>¿Cómo quieres <em>usar tu dinero?</em></h1>
    <p>Elige la opción que mejor se adapte a ti.</p>
    <p className="choice-note">Si ya usabas COP By en MiniPay, elige pesos para ver tu saldo.</p>
    <div className="choices">
      <section>
        <h2>Pesos digitales</h2>
        <p>Recibe pesos colombianos y paga a llaves Bre-B.</p>
        <small>Accede con MiniPay</small>
        <WalletChoice currency="pesos"/>
      </section>
      <section>
        <h2>Dólares digitales</h2>
        <p>Recibe dólares y paga en moneda local en México, Colombia y Brasil.</p>
        <small>Accede con tu correo</small>
        <WalletChoice currency="dolares"/>
      </section>
    </div>
    <p className="choice-note">Cada cuenta tiene su propio saldo. Cambiar de cuenta no mueve tu dinero.</p>
    <p className="choice-note">Este navegador recordará tu elección. Para elegir otra cuenta, pulsa «Cambiar de cuenta» en la portada.</p>
  </main>;
}
