"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type {CollectionPaymentView} from "@/lib/collections/payment-types";
import {CollectionPaymentReceipt} from "./collection-payment-receipt";
import {paymentLabel} from "./collection-payment-panel";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollectionClient, CollectionClientError, clearCollectionIntent, readCollectionIntent, saveCollectionIntent, type CollectionProfile, type CollectionBankView, type CollectionOrderView, type CollectionQrView, type CollectionIntent } from "@/lib/collection-client";
import type { RampSigningWallet } from "@/lib/wallet-ramp-client";
import type { RampNetwork } from "@/lib/ramp/types";
import type { SettlementMode } from "@/lib/collections/types";
import { walletSigningGuard } from "@/lib/wallet-signing-guard";
import { CollectionQrImage } from "./collection-qr";
import { formatCollectionMxn } from "@/lib/collection-format";
export { formatCollectionMxn } from "@/lib/collection-format";

const field="mt-1 min-h-12 w-full rounded-[8px] border border-wallet-muted bg-wallet-card px-3 text-base text-wallet-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand";
const primary="min-h-12 w-full bg-wallet-brand text-wallet-on-brand hover:bg-wallet-brand-hover";
const surface="rounded-[8px] border border-wallet-border bg-wallet-card p-4";
const bankLabel=(bank:CollectionBankView)=>bank.state==="unknown"||bank.state==="registering"?"Registro por confirmar":bank.state==="rejected"||bank.codiStatus==="ERROR"?"Revisar cuenta CoDi":bank.codiStatus==="ACTIVE"?"Cuenta CoDi activa":bank.codiStatus==="PROCESSING"?"Activación en proceso":"Registro pendiente";
const orderLabel=(order:CollectionOrderView,now:number)=>order.bankReceivedAt&&order.state==="settling"?"MXN recibidos · pendiente de liberación":order.expiresAt<=now&&["open","draft"].includes(order.state)?"Vencido":({open:"Abierto",draft:"En preparación",reserved:"Reservado",paid:"Completado",cancelled:"Cancelado",expired:"Vencido",refunded:"Devuelto"} as Record<string,string>)[order.state]??"En seguimiento";

export function MerchantCollectionFlow({wallet,network}:{wallet:RampSigningWallet;network:RampNetwork}) {
  const [paymentDetail,setPaymentDetail]=useState<CollectionPaymentView|null>(null);
  const id=useId(),scope=`${network}:${wallet.address}`;
  const [access,setAccess]=useState<"loading"|"disabled"|"locked"|"ready"|"error">("loading");
  const [profile,setProfile]=useState<CollectionProfile|null>(null),[bank,setBank]=useState<CollectionBankView|null>(null),[orders,setOrders]=useState<CollectionOrderView[]>([]);
  const [name,setName]=useState(""),[mode,setMode]=useState<SettlementMode>("MXN"),[editing,setEditing]=useState(false);
  const [autoMxn,setAutoMxn]=useState(false);
  const fixedAmount=autoMxn&&profile?.defaultMode==="MXN";
  const [amount,setAmount]=useState(""),[concept,setConcept]=useState(""),[pending,setPending]=useState<CollectionIntent|null>(null);
  const [selected,setSelected]=useState<CollectionOrderView|null>(null),[qr,setQr]=useState<CollectionQrView|null>(null),[qrLoading,setQrLoading]=useState(false);
  const [busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[now,setNow]=useState(Date.now),[attempt,setAttempt]=useState(0),[focus,setFocus]=useState(0);
  const [storageIssue,setStorageIssue]=useState("");
  const [bankSetup,setBankSetup]=useState<"new"|"existing">("existing");
  const client=useRef<CollectionClient|null>(null),epoch=useRef(0),lock=useRef(false),currentOrder=useRef<string|null>(null),heading=useRef<HTMLHeadingElement>(null),errorNode=useRef<HTMLParagraphElement>(null);
  const signer=useRef(wallet);signer.current=wallet;
  const activeGuard=useRef<()=>void>(()=>undefined);
  const bankActive=bank?.state==="registered"&&bank.codiStatus==="ACTIVE";
  const errorText=(value:unknown)=>value instanceof Error?value.message:"No pudimos completar la solicitud. Reintenta.";
  const lockChangedSession=(value:unknown)=>{if(value instanceof CollectionClientError&&(value.status===401||["INVALID_CSRF","PILOT_ACCESS_REQUIRED"].includes(value.code))){setAccess("locked");setQr(null);}};
  const continuation=()=>{
    try{const value=readCollectionIntent(window.sessionStorage,scope);setPending(value);setStorageIssue("");}
    catch(value){setStorageIssue(errorText(value));}
  };
  const load=async(c:CollectionClient,guard:()=>void)=>{
    const [merchant,account,list]=await Promise.all([c.merchant(),c.bank(),c.orders()]);guard();
    setProfile(merchant);setName(merchant?.name??"");setMode(merchant?.defaultMode??"MXN");setBank(account);setOrders(list.items);continuation();
    setAccess("ready");
  };
  useEffect(()=>{
    const lease=++epoch.current,c=new CollectionClient();client.current=c;const signing=walletSigningGuard();
    const guard=()=>{signing();if(epoch.current!==lease||signer.current.address!==wallet.address)throw new CollectionClientError("ACCOUNT_CHANGED","La cuenta cambió. Abre Cobrar de nuevo.",409);};activeGuard.current=guard;
    setAccess("loading");
    void(async()=>{try{
      const cap=await c.capability();guard();setAutoMxn(!!cap.autoMxn);if(!cap.enabled||cap.network!==network){setAccess("disabled");return;}
      if(await c.restore(wallet.address,network)){guard();await load(c,guard);}else{guard();setAccess("locked");}
    }catch(value){if(epoch.current===lease){setAccess("error");setError(errorText(value));}}})();
    return()=>{epoch.current++;c.dispose();client.current=null;lock.current=false;};
  },[wallet.address,network,attempt]);
  useEffect(()=>{if(focus)heading.current?.focus();},[focus]);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const perform=async(label:string,action:(c:CollectionClient,guard:()=>void)=>Promise<void>)=>{
    if(lock.current||!client.current)return;lock.current=true;const lease=epoch.current,c=client.current,guard=activeGuard.current;
    setBusy(label);setError("");setNotice("");
    try{guard();await action(c,guard);}catch(value){if(epoch.current===lease){setError(errorText(value));lockChangedSession(value);if(value instanceof CollectionClientError&&value.code==="PEY_BANK_MISMATCH")setBank(old=>old?{...old,state:"rejected",codiStatus:"ERROR",checkedAt:null}:null);requestAnimationFrame(()=>errorNode.current?.focus());}}
    finally{if(epoch.current===lease){lock.current=false;setBusy("");}}
  };
  const refreshSelected=async(c:CollectionClient,order:CollectionOrderView,guard:()=>void)=>{
    try {
    if(order.mode==="MXN"){const fresh=await c.refreshBank();guard();if(currentOrder.current!==order.id)return;setBank(fresh);}
    const [latest,code]=await Promise.all([c.order(order.id),c.qr(order.id)]);guard();if(currentOrder.current!==order.id)return;
    setSelected(latest);setQr(code);setOrders(list=>list.map(value=>value.id===latest.id?latest:value));
    const cap=await c.capability();guard();if(cap.collectionPaymentsEnabled){const payments=await c.payments();guard();if(currentOrder.current===order.id)setPaymentDetail(payments.items.find(p=>p.orderId===order.id)??null);}
    } catch(value) { if(currentOrder.current===order.id)setQr(null);throw value; }
  };
  useEffect(()=>{
    if(!selected||access!=="ready")return;
    const c=client.current,guard=activeGuard.current,order=selected;if(!c)return;let canceled=false,inFlight=false;
    const timer=setInterval(()=>{if(canceled||inFlight||lock.current||document.visibilityState!=="visible"||order.expiresAt<=Date.now()&&["open","draft"].includes(order.state))return;inFlight=true;
      void refreshSelected(c,order,()=>{guard();if(canceled)throw new Error("closed view");}).catch(value=>{if(!canceled){setQr(null);lockChangedSession(value);setNotice("No pudimos actualizar el QR. Consulta su estado antes de compartirlo.");}}).finally(()=>{inFlight=false;});
    },45_000);return()=>{canceled=true;clearInterval(timer);};
  },[selected?.id,access]);
  const choose=async(c:CollectionClient,order:CollectionOrderView,guard:()=>void,issue=false)=>{
    currentOrder.current=order.id;setSelected(order);setPaymentDetail(null);setQr(null);setQrLoading(true);setFocus(value=>value+1);
    try{
      if(issue){const value=await c.issueQr(order.id);guard();if(currentOrder.current===order.id)setQr(value);}
      else await refreshSelected(c,order,guard);
    }finally{if(currentOrder.current===order.id)setQrLoading(false);}
  };
  const create=async(c:CollectionClient,guard:()=>void,intent:CollectionIntent)=>{
    saveCollectionIntent(window.sessionStorage,scope,intent);setPending(intent);
    let order:CollectionOrderView;
    try{order=await c.createOrder(intent.input,intent.key);guard();}
    catch(value){
      if(value instanceof CollectionClientError&&["INVALID_AMOUNT","INVALID_COLLECTION","INVALID_CODI_QR","BANK_ACCOUNT_NOT_READY","REVISION_CONFLICT","MERCHANT_NOT_FOUND"].includes(value.code)){clearCollectionIntent(window.sessionStorage,scope,intent.key);setPending(null);}
      if(value instanceof CollectionClientError&&value.code==="REVISION_CONFLICT")await load(c,guard);
      throw value;
    }
    setOrders(list=>[order,...list.filter(value=>value.id!==order.id)]);
    clearCollectionIntent(window.sessionStorage,scope,intent.key);setPending(null);setAmount("");setConcept("");
    await choose(c,order,guard,true);
  };
  const profileSubmit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();void perform("Guardando comercio…",async(c,guard)=>{
    try{const value=await c.saveMerchant({name:name.trim(),defaultMode:mode},profile);guard();setProfile(value);setEditing(false);setNotice("Configuración guardada. Solo se aplicará a nuevos cobros.");setFocus(value=>value+1);}
    catch(value){if(value instanceof CollectionClientError&&value.code==="REVISION_CONFLICT"){await load(c,guard);setEditing(false);}throw value;}
  });};
  const orderSubmit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();const input=event.currentTarget.elements.namedItem("mxnAmount") as HTMLInputElement;
    const normalized=fixedAmount?"1.00":amount.trim().replace(",",".");
    if(!/^\d{1,14}(?:\.\d{1,2})?$/.test(normalized)||!/[1-9]/.test(normalized)){input.setCustomValidity("Indica un monto mayor a cero, con hasta dos decimales.");input.reportValidity();return;}
    void perform("Guardando cobro…",async(c,guard)=>{
      if(profile?.defaultMode==="MXN"){const account=await c.refreshBank();guard();setBank(account);if(account.codiStatus!=="ACTIVE"||account.state!=="registered")throw new Error("La cuenta CoDi todavía no está activa. Actualiza su estado antes de cobrar.");}
      await create(c,guard,{key:crypto.randomUUID(),input:{mxnAmount:normalized,concept:concept.trim(),expiresInMinutes:15,merchantVersion:profile!.version}});
    });
  };
  const open=()=>void perform("Confirmando acceso…",async(c,guard)=>{await c.authenticate(signer.current,network,guard);guard();await load(c,guard);setFocus(value=>value+1);});
  const footer=<p className="text-xs leading-5 text-wallet-muted">Piloto en Stellar Testnet. Dólares digitales de prueba.{profile?.defaultMode==="MXN"?" CoDi utiliza la cuenta bancaria registrada y pesos reales.":""}</p>;
  if(access!=="ready")return <section className={surface}><h2 className="text-xl font-bold text-wallet-ink">Cobrar</h2>
    {access==="loading"?<p className="mt-3 text-sm text-wallet-muted" role="status">Preparando tu comercio…</p>:access==="disabled"?<p className="mt-3 text-sm text-wallet-muted">Los cobros están en pruebas y todavía no están disponibles en esta cuenta y red.</p>:<>
      <p className="mt-2 text-sm leading-6 text-wallet-muted">Cobra en pesos y elige cómo recibir. Confirma el acceso para gestionar tu comercio; esta firma no envía fondos.</p>
      {error&&<p ref={errorNode} tabIndex={-1} role="alert" className="mt-3 text-sm text-wallet-negative">{error}</p>}
      <Button type="button" className={`mt-4 ${primary}`} disabled={!!busy} onClick={access==="error"?()=>{setError("");setAttempt(value=>value+1);}:open}>{busy||(access==="error"?"Reintentar acceso":"Abrir mi comercio")}</Button>
    </>}
  </section>;
  const expired=!!selected&&selected.expiresAt<=now;
  const closed=expired||!!selected&&!["open","reserved"].includes(selected.state);
  const showQr=!!selected&&!closed&&qr?.shareable&&!!qr.payload&&(selected.mode!=="MXN"||bankActive);
  return <div className="space-y-5 text-wallet-ink">
    {footer}
    {error&&<p ref={errorNode} tabIndex={-1} role="alert" className="rounded-[8px] border border-wallet-negative-border bg-wallet-negative-soft p-3 text-sm">{error}</p>}
    <p role="status" className={notice?"text-sm text-wallet-muted":"sr-only"}>{notice}</p>
    {!profile||editing?<form className={surface} aria-labelledby={`${id}-profile`} onSubmit={profileSubmit}>
      <h2 ref={heading} tabIndex={-1} id={`${id}-profile`} className="text-xl font-bold">{profile?"Editar comercio":"Tu comercio"}</h2>
      <label htmlFor={`${id}-name`} className="mt-4 block text-sm font-semibold">Nombre del comercio</label>
      <input id={`${id}-name`} name="name" autoComplete="organization" required maxLength={100} pattern=".*\S.*" className={field} value={name} onChange={e=>setName(e.target.value)}/>
      <fieldset className="mt-5 space-y-3"><legend className="mb-2 text-sm font-semibold">Cómo recibir tus próximos cobros</legend>
        {([['MXN','MXN en mi cuenta','Recibe pesos en una cuenta CoDi activa.'],['USDC','USDC en mi wallet','El cobro se expresa en pesos; el pago será en USDC.']] as const).map(([value,label,hint])=><label key={value} className="flex min-h-12 cursor-pointer items-start gap-3 py-1"><input type="radio" name="defaultMode" value={value} checked={mode===value} onChange={()=>setMode(value)} className="mt-1 h-5 w-5 shrink-0 accent-wallet-brand"/><span><span className="block font-semibold">{label}</span><span className="mt-1 block text-sm text-wallet-muted">{hint}</span></span></label>)}
      </fieldset>
      <Button type="submit" className={`mt-5 ${primary}`} disabled={!!busy}>{busy||(profile?"Guardar cambios":"Crear comercio")}</Button>
      {profile&&<Button type="button" variant="outline" className="mt-3 min-h-12 w-full" disabled={!!busy} onClick={()=>{setEditing(false);setName(profile.name);setMode(profile.defaultMode);}}>Cancelar edición</Button>}
    </form>:<>
      <section className={surface}><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><h2 className="break-words text-lg font-bold">{profile.name}</h2><p className="mt-1 text-sm text-wallet-muted">Recepción: {profile.defaultMode==="MXN"?"MXN en tu cuenta":"USDC en tu wallet"}</p></div><Button type="button" variant="outline" disabled={!!busy||!!pending} onClick={()=>{setEditing(true);setError("");setFocus(value=>value+1);}}>Editar comercio</Button></div></section>
      {profile.defaultMode==="MXN"&&<section className={surface}>
        <h3 className="text-base font-semibold">Cuenta para recibir pesos</h3>
        {bank?<><p className="mt-2 font-semibold">{bankLabel(bank)}</p><p className="mt-1 text-sm text-wallet-muted">{bank.alias} · CLABE terminada en {bank.clabeLast4}</p>
          {!bankActive&&<p className="mt-2 text-sm leading-6 text-wallet-muted">{bank.state==="unknown"||bank.state==="registering"?"Estamos confirmando el registro. No registres otra cuenta; conserva esta solicitud para revisarla con soporte.":"La activación puede tardar varios días hábiles. Podrás generar cobros CoDi cuando la cuenta esté activa."}</p>}
          {bank.canRefresh&&<Button type="button" variant="outline" className="mt-3 min-h-12 w-full" disabled={!!busy} onClick={()=>void perform("Consultando cuenta…",async(c,guard)=>{if(selected?.mode==="MXN")setQr(null);const value=await c.refreshBank();guard();setBank(value);setNotice(`Estado actualizado: ${bankLabel(value)}.`);})}>Actualizar cuenta CoDi</Button>}
        </>:<form aria-labelledby={`${id}-bank`} onSubmit={event=>{event.preventDefault();const data=new FormData(event.currentTarget);void perform(bankSetup==="existing"?"Vinculando cuenta…":"Registrando cuenta…",async(c,guard)=>{const input={alias:String(data.get("alias")).trim(),name:String(data.get("holder")).trim(),clabe:String(data.get("clabe")).replace(/\s/g,""),entity:data.get("entity")==="PERSON"?"PERSON" as const:"BUSINESS" as const,...(String(data.get("taxId")??"").trim()?{taxId:String(data.get("taxId")).trim()}: {})};const value=bankSetup==="existing"?await c.linkBank(String(data.get("providerId")).trim().toUpperCase(),input):await c.registerBank(input);guard();setBank(value);setNotice(`Estado actualizado: ${bankLabel(value)}.`);});}}>
          <fieldset className="mt-3" aria-describedby={`${id}-bank-demo`}>
            <legend id={`${id}-bank`} className="text-sm font-semibold">Conecta la cuenta de tu comercio</legend>
            <p id={`${id}-bank-demo`} className="mt-2 text-sm leading-6 text-wallet-muted">Si la <a href="https://docs.pey.mx/docs/tutorials/getting-started/create-an-api-key/#2-agrega-una-cuenta-de-pago" className="font-semibold text-wallet-brand underline">cuenta de prueba de Pey</a> ya está activa en el portal, elige «Ya tengo una cuenta en Pey» y usa sus datos registrados. Un pago a esa cuenta usa pesos reales y no se devuelve.</p>
            <div className="mt-2 space-y-1">{([['existing','Ya tengo una cuenta en Pey'],['new','Registrar una cuenta nueva']] as const).map(([value,label])=><label key={value} className="flex min-h-12 items-center gap-3"><input type="radio" name="bankSetup" value={value} checked={bankSetup===value} onChange={()=>setBankSetup(value)} className="h-5 w-5 accent-wallet-brand"/><span>{label}</span></label>)}</div>
          </fieldset>
          {bankSetup==="existing"?<><label htmlFor={`${id}-provider`} className="mt-4 block text-sm font-semibold">Identificador de cuenta bancaria en Pey</label><p id={`${id}-provider-hint`} className="mt-1 text-sm leading-6 text-wallet-muted">Busca el bankAccountId de 26 caracteres en Pey. Si no lo encuentras, pídeselo a Pey.</p><input id={`${id}-provider`} name="providerId" required pattern="[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{26}" maxLength={26} autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-describedby={`${id}-provider-hint`} className={field}/><p className="mt-3 text-sm text-wallet-muted">El titular, la CLABE y el tipo de titular deben coincidir con el registro de Pey.</p></>:<p className="mt-2 text-sm leading-6 text-wallet-muted">Registra una cuenta que todavía no hayas dado de alta en Pey. La activación CoDi puede tardar varios días hábiles.</p>}
          <label htmlFor={`${id}-holder`} className="mt-4 block text-sm font-semibold">Titular de la cuenta</label><input id={`${id}-holder`} name="holder" autoComplete="name" required maxLength={255} className={field}/>
          <label htmlFor={`${id}-clabe`} className="mt-4 block text-sm font-semibold">CLABE</label><p id={`${id}-clabe-hint`} className="mt-1 text-sm text-wallet-muted">18 dígitos de la cuenta del comercio.</p><input id={`${id}-clabe`} name="clabe" inputMode="numeric" autoComplete="off" spellCheck={false} required pattern="[0-9 ]{18,24}" maxLength={24} aria-describedby={`${id}-clabe-hint`} className={field}/>
          <label htmlFor={`${id}-alias`} className="mt-4 block text-sm font-semibold">Alias de la cuenta</label><input id={`${id}-alias`} name="alias" required maxLength={255} className={field}/>
          <fieldset className="mt-4 flex flex-wrap gap-5"><legend className="mb-2 text-sm font-semibold">Tipo de titular</legend><label className="flex min-h-12 items-center gap-2"><input type="radio" name="entity" value="BUSINESS" defaultChecked className="h-5 w-5 accent-wallet-brand"/>Empresa</label><label className="flex min-h-12 items-center gap-2"><input type="radio" name="entity" value="PERSON" className="h-5 w-5 accent-wallet-brand"/>Persona</label></fieldset>
          <label htmlFor={`${id}-tax`} className="mt-4 block text-sm font-semibold">RFC (opcional)</label><input id={`${id}-tax`} name="taxId" autoCapitalize="characters" spellCheck={false} maxLength={13} className={field}/>
          <Button type="submit" className={`mt-5 ${primary}`} disabled={!!busy}>{busy||(bankSetup==="existing"?"Vincular mi cuenta Pey":"Registrar cuenta CoDi")}</Button>
        </form>}
      </section>}
      {pending?<section className={surface}><h2 ref={heading} tabIndex={-1} className="text-xl font-bold">Cobro por confirmar</h2><p className="mt-2 text-sm leading-6 text-wallet-muted">Recupera el intento de {formatCollectionMxn(pending.input.mxnAmount)} MXN. Se usará la misma solicitud para evitar otro cobro.</p><Button type="button" className={`mt-4 ${primary}`} disabled={!!busy} onClick={()=>void perform("Recuperando cobro…",(c,guard)=>create(c,guard,pending))}>{busy||"Recuperar cobro"}</Button></section>:
      selected?<section className={surface}>
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">{expired?"Cobro vencido":"Cobro guardado"}</h2>
        <p className="mt-3 break-words text-3xl font-semibold tracking-tight tabular-nums text-wallet-purple">{formatCollectionMxn(selected.mxnAmount)} <span className="text-base font-semibold">MXN</span></p>
        <p className="mt-1 break-words text-sm text-wallet-muted">{selected.concept}</p><p className="mt-3 text-xs text-wallet-muted">Referencia</p><p className="mt-1 select-all break-all font-mono text-xs text-wallet-ink">{selected.id}</p>
        <dl className="mt-4 space-y-2 text-sm"><div className="flex flex-wrap justify-between gap-2"><dt className="text-wallet-muted">Recepción de este cobro</dt><dd className="font-semibold">{selected.mode==="MXN"?"MXN en tu cuenta":"USDC en tu wallet"}</dd></div><div className="flex flex-wrap justify-between gap-2"><dt className="text-wallet-muted">Estado</dt><dd>{orderLabel(selected,now)}</dd></div></dl>
        {paymentDetail&&<div className="mt-5"><p role="status" className="mb-3 text-sm font-semibold">{paymentLabel(paymentDetail)}</p>{paymentDetail.state==="paid"&&<CollectionPaymentReceipt payment={paymentDetail}/>}</div>}
        {showQr?<><div className="mt-5"><CollectionQrImage payload={qr!.payload!} amount={formatCollectionMxn(selected.mxnAmount)}/></div><p className="mt-3 text-center text-sm text-wallet-muted">Vence a las {new Date(selected.expiresAt).toLocaleTimeString("es-MX",{hour:"2-digit",minute:"2-digit"})}</p><Button type="button" variant="outline" className="mt-4 min-h-12 w-full" disabled={!!busy} onClick={()=>void perform("Copiando…",async(_,guard)=>{if(!navigator.clipboard?.writeText)throw new Error("No pudimos copiar el QR. Puedes escanearlo desde esta pantalla.");await navigator.clipboard.writeText(qr!.payload!);guard();setNotice("Código del cobro copiado.");})}><Copy aria-hidden="true" className="mr-2 h-4 w-4"/>Copiar código</Button></>:<p className="mt-5 text-sm leading-6 text-wallet-muted">{selected.state==="paid"?"El cobro quedó completado. Su comprobante se conserva en este registro.":!["open","reserved"].includes(selected.state)?"El pago está en seguimiento. Conserva este cobro para consultar su resultado.":expired?"Genera un nuevo cobro si necesitas otra vigencia.":qrLoading?"Preparando el QR del cobro…":qr?.state==="unknown"||qr?.state==="creating"?"La generación del QR está por confirmar. Actualiza su estado; no se creará otro código.":"Consulta el estado del QR antes de compartir este cobro."}</p>}
        {!expired&&<Button type="button" variant="outline" className="mt-3 min-h-12 w-full" disabled={!!busy||qrLoading} onClick={()=>void perform("Actualizando cobro…",async(c,guard)=>{await refreshSelected(c,selected,guard);})}>Actualizar estado del QR</Button>}
        {!closed&&!qr&&!qrLoading&&<Button type="button" variant="outline" className="mt-3 min-h-12 w-full" disabled={!!busy} onClick={()=>void perform("Preparando QR…",(c,guard)=>choose(c,selected,guard,true))}>Generar QR de este cobro</Button>}
        <Button type="button" className={`mt-3 ${primary}`} disabled={!!busy} onClick={()=>{currentOrder.current=null;setSelected(null);setQr(null);setError("");setNotice("");setFocus(value=>value+1);}}>Volver a cobrar</Button>
      </section>:profile.defaultMode==="MXN"&&!bankActive?<p className="text-sm text-wallet-muted">Completa la conexión de tu cuenta CoDi para crear un cobro nuevo.</p>:<form className={surface} aria-labelledby={`${id}-order`} onSubmit={orderSubmit}>
        <h2 ref={heading} tabIndex={-1} id={`${id}-order`} className="text-xl font-bold">Cobrar en pesos</h2><p className="mt-2 text-sm leading-6 text-wallet-muted">Indica el precio en MXN.{profile.defaultMode==="MXN"?" Recibirás el importe completo en tu cuenta; los costos externos se mostrarán al pagador.":" La app cotiza el equivalente en USDC y muestra los costos al pagador."}</p>
        <label htmlFor={`${id}-amount`} className="mt-5 block text-sm font-semibold">Monto en MXN</label><input id={`${id}-amount`} name="mxnAmount" required inputMode="decimal" maxLength={17} className={field} readOnly={fixedAmount} value={fixedAmount?"1.00":amount} onChange={event=>{event.target.setCustomValidity("");setAmount(event.target.value);}}/>
        {fixedAmount&&<p className="mt-2 text-sm text-wallet-muted">Demo CoDi · Monto fijo de $1 MXN. El pago bancario es real y los dólares son de prueba.</p>}
        <label htmlFor={`${id}-concept`} className="mt-4 block text-sm font-semibold">Concepto</label><input id={`${id}-concept`} name="concept" required pattern=".*\S.*" maxLength={profile.defaultMode==="MXN"?40:100} className={field} value={concept} onChange={event=>setConcept(event.target.value)}/>
        <p className="mt-3 text-sm text-wallet-muted">Vigencia: 15 minutos. Recibirás {profile.defaultMode==="MXN"?"MXN en tu cuenta":"USDC en tu wallet"}.</p>
        {storageIssue&&<p className="mt-3 text-sm text-wallet-negative">{storageIssue}</p>}
        <Button type="submit" className={`mt-5 ${primary}`} disabled={!!busy||!!storageIssue||profile.defaultMode==="MXN"&&!bankActive}>{busy||"Generar QR"}</Button>
        {profile.defaultMode==="MXN"&&!bankActive&&<p className="mt-2 text-sm text-wallet-muted">Activa la cuenta CoDi para generar el QR.</p>}
      </form>}
      <section aria-labelledby={`${id}-saved`} className={surface}><h3 id={`${id}-saved`} className="text-base font-semibold">Cobros guardados</h3>
        {orders.length?<ul className="mt-3 divide-y divide-wallet-border">{orders.map(order=><li key={order.id} className="py-3"><button type="button" aria-label={`Ver cobro de ${formatCollectionMxn(order.mxnAmount)} MXN`} disabled={!!busy||!!pending} className="min-h-12 w-full rounded-[8px] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand disabled:opacity-60" onClick={()=>void perform("Abriendo cobro…",async(c,guard)=>{const value=await c.order(order.id);guard();await choose(c,value,guard);})}><span className="flex flex-wrap justify-between gap-2"><span className="font-semibold tabular-nums">{formatCollectionMxn(order.mxnAmount)} MXN</span><span className="text-sm text-wallet-muted">{orderLabel(order,now)}</span></span><span className="mt-1 block break-words text-sm text-wallet-muted">{order.concept} · {order.mode}</span></button></li>)}</ul>:<p className="mt-2 text-sm text-wallet-muted">Todavía no tienes cobros. Tu primer QR quedará guardado aquí.</p>}
      </section>
    </>}
  </div>;
}
