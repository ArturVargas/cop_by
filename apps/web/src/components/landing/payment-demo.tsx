"use client";

import { useState } from "react";
import { ArrowRight,Check,CheckCheck,Clock3 } from "lucide-react";

const stages=["Revisar","En camino","Comprobante"];

export function PaymentDemo() {
  const [stage,setStage]=useState(2);
  return <div className="landing-demo" id="demo">
    <div className="landing-demo-tabs" role="group" aria-label="Etapas de la demostración">
      {stages.map((label,index)=><button key={label} type="button" aria-pressed={stage===index} onClick={()=>setStage(index)}>{label}</button>)}
    </div>
    <div className="landing-receipt" aria-live="polite" aria-atomic="true">
      <div className="landing-receipt-top"><span className="landing-receipt-brand">copby<span>.</span></span><span>Ejemplo ilustrativo</span></div>
      <div className="landing-receipt-body">
        <div className={`landing-receipt-icon ${stage===1?"is-pending":""}`} aria-hidden="true">{stage===2?<CheckCheck/>:stage===1?<Clock3/>:<ArrowRight/>}</div>
        <p className="landing-receipt-state">{stage===2?"Pago completado":stage===1?"Tu pago va en camino":"Todo claro antes de pagar"}</p>
        <p className="landing-receipt-label">{stage===2?"Recibió Café del Parque":stage===1?"Para Café del Parque":"Recibe Café del Parque"}</p>
        <p className="landing-receipt-amount">100<span>.00</span> <small>MXN</small></p>
        <p className="landing-receipt-method">México · transferencia SPEI</p>
        {stage===1?<ol className="landing-demo-progress">
          <li><Check aria-hidden="true"/><span>Dólares digitales enviados</span></li>
          <li><Clock3 aria-hidden="true"/><span>Entrega bancaria en proceso</span></li>
        </ol>:<dl className="landing-demo-costs">
          <div><dt>Importe del pago</dt><dd>5.00 USDC</dd></div>
          <div><dt>Comisión de ejemplo</dt><dd>0.05 USDC</dd></div>
          <div className="landing-demo-total"><dt>{stage===2?"Total enviado":"Total a enviar"}</dt><dd>5.05 USDC</dd></div>
        </dl>}
        <p className="landing-demo-note">{stage===2?"Un solo comprobante, con el pago y su comisión.":stage===1?"Enviar en Stellar y recibir en el banco son pasos distintos.":"El monto local, la comisión y el total antes de tu firma."}</p>
      </div>
      <div className="landing-receipt-bottom"><span aria-hidden="true"/><p>Demostración · no representa una operación real.<br/>Los montos y costos reales se consultan en la app.</p><span aria-hidden="true"/></div>
    </div>
    <p className="landing-demo-caption">Toca las etapas para conocer el recorrido.</p>
  </div>;
}
