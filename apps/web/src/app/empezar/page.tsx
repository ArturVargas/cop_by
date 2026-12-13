import { Newsreader } from "next/font/google";
import { WalletChoice } from "../landing/entry";
import { MiniPayEntry } from "../landing/minipay";
import "../landing/landing.css";
import "./selector.css";

const editorial = Newsreader({subsets:["latin"],style:"italic",variable:"--landing-editorial"});
export const metadata = {title:"Elige tu cuenta · COP By"};

export default function Start() {
  return <main className={`copby-landing selector ${editorial.variable}`}>
    <MiniPayEntry/>
    <a className="landing-wordmark" href="/" aria-label="COP By, inicio">copby<span>.</span></a>
    <h1>¿Qué cuenta <em>quieres usar?</em></h1>
    <p>Si ya usabas COP By en MiniPay, elige pesos para ver tu saldo.</p>
    <div className="choices">
      <section>
        <h2>Pesos colombianos</h2>
        <p>Recibe pesos y paga con Bre‑B en Colombia.</p>
        <small>MiniPay · Celo</small>
        <WalletChoice currency="pesos"/>
      </section>
      <section>
        <h2>Dólares digitales</h2>
        <p>Recibe dólares y paga en moneda local en México, Colombia y Brasil.</p>
        <small>Acceso con tu correo · Stellar</small>
        <WalletChoice currency="dolares"/>
      </section>
    </div>
    <p className="choice-note">Cada cuenta tiene su propio saldo. Cambiar de versión no mueve tu dinero.</p>
    <p className="choice-note">Recordaremos tu elección en este navegador. Puedes cambiarla desde la portada.</p>
  </main>;
}
