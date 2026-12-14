"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {ArrowRight,Check,ChevronDown,Copy,RefreshCcw,ShieldCheck} from "lucide-react";
import {guestId,guestMenu,guestPath,type GuestOrder,type GuestConcept} from "@/lib/collections/guest";
import history from "@/lib/collections/guest-history.json";
import {CollectionQrImage} from "./collection-qr";
import css from "./guest-checkout.module.css";

const evidence=[
  [history.created,"El comercio creó el cobro"],
  [history.funded,"Depósito de prueba confirmado en Stellar"],
  [history.bankQr,"Pey generó el QR bancario"],
  [history.webhook,"COP By registró el abono por el webhook de Pey"],
  [history.confirmed,"El operador confirmó la recepción en pesos"],
  [history.released,"Se liberó la garantía de prueba"]
] as const;
const clock=new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mexico_City",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const tabs=["Cobrar","Pagar","Abono","Recibo"];
const phases=["open","deposited","received","completed"];

type GuestInput={action:string;id?:string;concept?:GuestConcept};
type Preview={request:(input:GuestInput)=>Promise<Response>;fragment:(order:GuestOrder)=>string};
export function GuestCheckout({preview}:{preview?:Preview}){
  const [concept,setConcept]=useState<GuestConcept>("coffee");
  const [order,setOrder]=useState<GuestOrder|null>(null);
  const [review,setReview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [copied,setCopied]=useState(false),[loading,setLoading]=useState(true);
  const serial=useRef(0);
  const load=useCallback(async(input:GuestInput,background=false)=>{
    const serialNow=++serial.current;
    if(!background)setBusy(true);
    try{
      const response=preview?await preview.request(input):await fetch("/api/guest-collections",{method:"POST",credentials:"omit",
        headers:{"Content-Type":"application/json"},body:JSON.stringify(input),signal:AbortSignal.timeout(12000)});
      if(serialNow!==serial.current)return;
      if(response.status===410){
        setOrder(null);window.history.replaceState(null,"",guestPath);
        setError("Este enlace venció o no corresponde a una prueba. Crea un nuevo cobro.");return;
      }
      if(!response.ok)throw Error();
      const next:GuestOrder=await response.json();
      if(serialNow!==serial.current||!next.simulation)return;
      setError("");
      if(input.action==="create")window.history.replaceState(null,"",guestPath+"#"+(preview?.fragment(next)??next.id));
      setOrder(previous=>previous?.id===next.id&&phases.indexOf(previous.stage)>phases.indexOf(next.stage)?previous:next);
    }catch{
      if(serialNow===serial.current)setError("No se pudo consultar la prueba. Revisa tu conexión y vuelve a intentarlo.");
    }finally{
      if(serialNow===serial.current){setBusy(false);setLoading(false);}
    }
  },[preview]);
  useEffect(()=>{
    function resume(){
      serial.current++;
      const id=window.location.hash.slice(1).split(".")[0];
      setOrder(null);setReview(true);setBusy(false);setError("");setCopied(false);
      if(!guestId.test(id)){setLoading(false);if(id)setError("Enlace de prueba inválido. Genera otro QR.");return;}
      setLoading(true);void load({action:"read",id});
    }
    resume();window.addEventListener("hashchange",resume);
    return ()=>{serial.current++;window.removeEventListener("hashchange",resume);};
  },[load]);
  const id=order?.id,stage=order?.stage;
  useEffect(()=>{
    if(preview||!id||busy||stage==="completed")return;
    let reading=false;
    const refresh=async()=>{
      if(document.hidden||reading)return;
      reading=true;await load({action:"read",id},true);reading=false;
    };
    const timer=setInterval(refresh,5000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[id,stage,busy,load,preview]);
  const step=stage==="completed"?3:stage==="received"||stage==="deposited"?2:order&&review?1:0;
  const link=order?window.location.origin+guestPath+"#"+(preview?.fragment(order)??order.id):"";
  function reset(){
    serial.current++;window.history.replaceState(null,"",guestPath);
    setOrder(null);setReview(false);setCopied(false);setError("");setBusy(false);setLoading(false);
  }
  const copy=async()=>{
    try{await navigator.clipboard.writeText(link);setCopied(true);}
    catch{window.prompt("Copia el enlace de prueba",link);}
  };
  const cta=(text:string,handler:()=>void)=><button type="button" className={css.primary} onClick={handler} disabled={busy}>
    {busy?"Actualizando…":text}<ArrowRight size={19} aria-hidden/></button>;
  return <div className={css.container}>
    <header><a className="cash-logo" href={guestPath}>copby<span>.</span></a><span className={css.badge}>Modo invitado</span></header>
    <div className={css.tip}><ShieldCheck size={18} aria-hidden/>Prueba sin cuenta ni dinero real</div>
    <ol className={css.steps}>{tabs.map((tab,i)=><li key={tab} aria-current={i===step?"step":undefined}
      className={i<=step?css.active:""}>{tab}</li>)}</ol>
    <section className={css.card} aria-live="polite" aria-busy={busy}>
      {loading?<h1>Abriendo prueba…</h1>:!order?<>
        <small>Comercio · Café del Parque</small>
        <h1>Cobra en pesos</h1>
        <div className={css.value}>$1.00 <span>MXN</span></div>
        <p>Elige un concepto y genera el QR que verá tu cliente.</p>
        <fieldset className={css.options}><legend className="sr-only">Concepto</legend>
          {Object.entries(guestMenu).map(([key,label])=><button key={key} type="button" disabled={busy}
            aria-pressed={concept===key} onClick={()=>setConcept(key as GuestConcept)}>{label}</button>)}
        </fieldset>
        {cta("Generar QR de prueba",()=>{setReview(false);void load({action:"create",concept});})}
      </>:<>
        <small>{step===1?"Cliente":"Comercio"} · {guestMenu[order.concept]}</small>
        {step===0&&<>
          <h1>Tu QR está listo</h1>
          <p>Escanéalo con la cámara de otro celular o continúa aquí como cliente.{preview?" La prueba sigue en el dispositivo que elijas.":""}</p>
          <div className={css.qr}><CollectionQrImage payload={link} amount="1.00"/></div>
          <p className={css.center}>$1.00 MXN · QR de COP By · Válido 15 min</p>
          {cta("Continuar como cliente",()=>setReview(true))}
          <button className={css.link} type="button" onClick={copy}>{copied?<Check size={16}/>:<Copy size={16}/>}{copied?"Enlace copiado":"Copiar enlace de prueba"}</button>
        </>}
        {step===1&&<>
          <h1>Revisa tu pago</h1>
          <p>Café del Parque recibe $1.00 MXN.</p>
          <div className={css.value}>{order.quote.total} <span>USDC</span></div>
          <dl>{[["Compra",order.quote.principal],["Operador (2 %)",order.quote.operator],["Garantía",order.quote.escrow]].map(([label,value])=>
            <div key={label}><dt>{label}</dt><dd>{value} USDC</dd></div>)}</dl>
          <p>Tasa de ejemplo del 12 de diciembre de 2026. El depósito se simula y no requiere firma.</p>
          {cta("Simular depósito",()=>void load({action:"deposit",id}))}
        </>}
        {stage==="deposited"&&<>
          <h1>Abono pendiente</h1>
          <p>Ya simulaste el depósito en garantía. En el piloto, el operador genera el QR bancario con Pey y paga $1 MXN desde su banco.</p>
          <p>Prueba cómo se actualiza el cobro cuando llega el aviso de pago.</p>
          {cta("Simular aviso de Pey",()=>void load({action:"receipt",id}))}
        </>}
        {stage==="received"&&<>
          <h1>Aviso de prueba recibido</h1>
          <p>COP By verificó la firma del aviso simulado y actualizó el cobro. La garantía sigue pendiente hasta que el operador compruebe el abono.</p>
          {cta("Simular confirmación y liberación",()=>void load({action:"finish",id}))}
        </>}
        {step===3&&<>
          <div className={css.check}><Check size={28}/></div>
          <h1>Prueba completada</h1>
          <div className={css.value}>$1.00 <span>MXN</span></div>
          <dl><div><dt>Comercio</dt><dd>Café del Parque</dd></div><div><dt>Total simulado</dt><dd>{order.quote.total} USDC</dd></div>
            <div><dt>Aviso firmado</dt><dd>Prueba verificada</dd></div></dl>
          <p>Este recibo es de demostración. No acredita un pago bancario.</p>
        </>}
        <p className={css.reference}>Prueba · {order.id.slice(0,8)}</p>
      </>}
      {error&&<p role="alert" className={css.error}>{error}</p>}
      {error&&loading===false&&!order&&guestId.test(window.location.hash.slice(1))&&<button className={css.link} onClick={()=>void load({action:"read",id:window.location.hash.slice(1)})}>Reintentar</button>}
    </section>
    {order&&<button disabled={busy} type="button" className={css.link} onClick={reset}><RefreshCcw size={15}/>Crear otra prueba</button>}
    <details className={css.evidence} open={step===3}>
      <summary>Ver cobro real de $50 MXN <ChevronDown size={19}/></summary>
      <p>{history.date} · Ciudad de México</p>
      <p>Registro del piloto con un pago bancario real por CoDi y dólares de prueba en Stellar Testnet.</p>
      <ol>{evidence.map(([time,label])=><li key={time}><time>{clock.format(time)}</time>{label}</li>)}</ol>
      <a href={preview?"/#video":"https://demo-copby-pey-jurado.elartur.workers.dev/#video"} className={css.link}>Ver video de 1:40 <ArrowRight size={16}/></a>
    </details>
  </div>;
}
