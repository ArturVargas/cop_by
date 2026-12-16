"use client";

import { useState } from "react";
import { ArrowRight,Check,CheckCheck,Clock3 } from "lucide-react";

const stages=["Revisar","En camino","Comprobante"];

const examples = [
  { label:"Dólares", destination:"México · transferencia SPEI", amount:"100", fraction:".00", currency:"MXN", payment:"5.00 USD", fee:"0.05 USD", total:"5.05 USD" },
  { label:"Pesos", destination:"Colombia · llave Bre-B", amount:"20.000", fraction:"", currency:"COP", payment:"20.000 COP", fee:"200 COP", total:"20.200 COP" },
];

export function PaymentDemo() {
  const [selected,setSelected]=useState(0);
  const example=examples[selected];
  const [stage,setStage]=useState(2);
  return <div className="landing-demo" id="demo">
    <div className="landing-examples" role="group" aria-label="Saldo del ejemplo">
      {examples.map(({label},index)=><button key={label} type="button" aria-pressed={selected===index} onClick={()=>setSelected(index)}>Desde {label.toLowerCase()}</button>)}
    </div>
    <div className="landing-demo-tabs" role="group" aria-label="Etapas de la demostración">
      {stages.map((label,index)=><button key={label} type="button" aria-pressed={stage===index} onClick={()=>setStage(index)}>{label}</button>)}
    </div>
    <div className="landing-receipt" aria-live="polite" aria-atomic="true">
      <div className="landing-receipt-top"><span className="landing-receipt-brand">copby<span>.</span></span><span>Ejemplo ilustrativo</span></div>
      <div className="landing-receipt-body">
        <div className={`landing-receipt-icon ${stage===1?"is-pending":""}`} aria-hidden="true">{stage===2?<CheckCheck/>:stage===1?<Clock3/>:<ArrowRight/>}</div>
        <p className="landing-receipt-state">{stage===2?"Pago completado":stage===1?"Tu pago va en camino":"Todo claro antes de pagar"}</p>
        <p className="landing-receipt-label">{stage===2?"Recibió Café del Parque":stage===1?"Para Café del Parque":"Recibe Café del Parque"}</p>
        <p className="landing-receipt-amount">{example.amount}<span>{example.fraction}</span> <small>{example.currency}</small></p>
        <p className="landing-receipt-method">{example.destination}</p>
        {stage===1?<ol className="landing-demo-progress">
          <li><Check aria-hidden="true"/><span>Pago enviado</span></li>
          <li><Clock3 aria-hidden="true"/><span>Entrega bancaria en proceso</span></li>
        </ol>:<dl className="landing-demo-costs">
          <div><dt>Importe del pago</dt><dd>{example.payment}</dd></div>
          <div><dt>Comisión de ejemplo</dt><dd>{example.fee}</dd></div>
          <div className="landing-demo-total"><dt>{stage===2?"Total enviado":"Total a enviar"}</dt><dd>{example.total}</dd></div>
        </dl>}
        <p className="landing-demo-note">{stage===2?"Un solo comprobante, con el pago y su comisión.":stage===1?"Tu pago está en camino. Consulta su estado en la app.":"El monto local, la comisión y el total antes de confirmar."}</p>
      </div>
      <div className="landing-receipt-bottom"><span aria-hidden="true"/><p>Demostración · no representa una operación real.<br/>Los montos y costos reales se consultan en la app.</p><span aria-hidden="true"/></div>
    </div>
    <p className="landing-demo-caption">Elige una moneda y recorre las etapas del pago.</p>
  </div>;
}
