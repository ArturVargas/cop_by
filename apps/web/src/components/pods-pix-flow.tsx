"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { useStellarWallet } from "@/hooks/use-stellar-wallet";
import { CAVOS_NETWORK } from "@/lib/cavos-config";
import { PodsWalletClient, type PodsCapability, type PodsProfile, type PodsLimits } from "@/lib/pods-wallet-client";
import { WalletRampError, paymentTerminal, type WalletRampOperation } from "@/lib/wallet-ramp-client";
import { walletSigningGuard } from "@/lib/wallet-signing-guard";
import { submitRampFunding } from "@/lib/submit-ramp-funding";
import { shouldRememberPayment } from "./stellar-spend-view";
import { Button } from "./ui/button";

type Wallet=NonNullable<ReturnType<typeof useStellarWallet>["wallet"]>;
type Props={wallet:Wallet;onBalance:()=>Promise<unknown>;onLockChange?:(locked:boolean)=>void};
const fieldClass="mt-1 min-h-12 w-full rounded-[8px] border border-wallet-muted bg-wallet-card px-3 text-base text-wallet-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand";
export function safePodsVerificationLink(link:string|null){try{const url=new URL(link??"");return url.protocol==="https:"&&!url.username&&!url.password?url.href:null;}catch{return null;}}

export function PodsPixFlow(props:Props){return <PodsPixSession key={`${CAVOS_NETWORK}:${props.wallet.address}`} {...props}/>;}
function PodsPixSession({wallet,onBalance,onLockChange}:Props){
 const [client]=useState(()=>new PodsWalletClient()),[sessionGuard]=useState(walletSigningGuard),id=useId();
 const [cap,setCap]=useState<PodsCapability|null>(null),[capError,setCapError]=useState(false),[authenticated,setAuthenticated]=useState(false);
 const [profile,setProfile]=useState<PodsProfile|null>(null),[profileMissing,setProfileMissing]=useState(false),[sessionPending,setSessionPending]=useState(false),[limits,setLimits]=useState<PodsLimits|null>(null);
 const [cpf,setCpf]=useState(""),[email,setEmail]=useState(""),[amount,setAmount]=useState(""),[pixKey,setPixKey]=useState(""),[ownership,setOwnership]=useState("");
 const [operation,setOperation]=useState<WalletRampOperation|null>(null),[savedId,setSavedId]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [submissionPending,setSubmissionPending]=useState(false),[preparationPending,setPreparationPending]=useState(false),[quoteUncertain,setQuoteUncertain]=useState(false),[now,setNow]=useState(Date.now);
 const active=useRef(true),lock=useRef(false),latest=useRef<WalletRampOperation|null>(null),quoteKey=useRef<string|null>(null),pendingHash=useRef<string|null>(null),uncertainPrepare=useRef<string|null>(null),lockCallback=useRef(onLockChange);
 lockCallback.current=onLockChange;
 const storageKey=`copby-pods-ramp:${CAVOS_NETWORK}:${wallet.address}`;
 const assertActive=()=>{sessionGuard();if(!active.current)throw new WalletRampError("ACCOUNT_CHANGED","La cuenta cambió. Abre el pago de nuevo.",401);};
 const remember=(operationId:string|null)=>{try{if(operationId)localStorage.setItem(storageKey,JSON.stringify({id:operationId}));else localStorage.removeItem(storageKey);}catch{}setSavedId(operationId);};
 const receive=(op:WalletRampOperation)=>{
  assertActive();if(op.provider!=="pods"||op.network!==CAVOS_NETWORK)throw new WalletRampError("WRONG_OPERATION","El pago no corresponde a Pods en esta red.",409);
  if(latest.current?.id===op.id&&op.version<latest.current.version)return;
  latest.current=op;setOperation(op);setQuoteUncertain(false);
  if(op.fundingAttempt||paymentTerminal(op))setPreparationPending(false);
  if(paymentTerminal(op)||["funding_reported","processing"].includes(op.state)){pendingHash.current=null;setSubmissionPending(false);uncertainPrepare.current=null;}
  remember(shouldRememberPayment(op)||uncertainPrepare.current===op.id&&!paymentTerminal(op)?op.id:null);
  if(op.state==="paid"||op.state==="refunded")void onBalance().catch(()=>undefined);
 };
 const run=async(action:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError("");try{assertActive();await action();}catch(e){if(active.current)setError(e instanceof WalletRampError?e.message:"No pudimos confirmar el resultado. Consulta el estado antes de repetir el pago.");}finally{lock.current=false;if(active.current)setBusy(false);}};
 const authenticate=async()=>{await client.authenticate(wallet,CAVOS_NETWORK);assertActive();setAuthenticated(true);};
 const loadLimits=async()=>{const value=await client.limits();assertActive();setLimits(value);};
 const applyProfile=async(value:PodsProfile)=>{
  assertActive();setProfile(value);setProfileMissing(false);setSessionPending(false);
  if(value.status==="approved"&&value.brlaEnabled)await loadLimits();else setLimits(null);
 };
 const loadStatus=async()=>{try{await applyProfile(await client.status());}catch(e){if(e instanceof WalletRampError&&(e.status===404||e.status===409&&e.code==="KYC_SESSION_PENDING")){assertActive();setProfile(null);setProfileMissing(e.status===404);setSessionPending(e.code==="KYC_SESSION_PENDING");setLimits(null);}else throw e;}};
 const connect=()=>run(async()=>{await authenticate();await loadStatus();});
 useEffect(()=>{
  active.current=true;let stored:string|null=null;
  try{const value=JSON.parse(localStorage.getItem(storageKey)??"null");if(typeof value?.id==="string"&&/^[a-f0-9-]{36}$/i.test(value.id)){stored=value.id;setSavedId(stored);}else localStorage.removeItem(storageKey);}catch{}
  void client.capability().then(value=>{if(active.current)setCap(value);}).catch(()=>{if(active.current)setCapError(true);});
  if(stored){const recoveryId=stored;void run(async()=>{await authenticate();try{receive(await client.operation(recoveryId));}catch(e){if(e instanceof WalletRampError&&e.status===404){assertActive();remember(null);}else throw e;}});}
  return()=>{active.current=false;lockCallback.current?.(false);};
 },[client,storageKey]);
 const parentLocked=busy||quoteUncertain||!!savedId||!!operation&&!paymentTerminal(operation);
 useEffect(()=>{lockCallback.current?.(parentLocked);},[parentLocked]);
 useEffect(()=>{if(!profile||!["created","provider_pending"].includes(profile.status))return;let canceled=false,inFlight=false;
  const timer=window.setInterval(()=>{if(lock.current||inFlight||window.document.hidden)return;inFlight=true;void client.status().then(value=>{if(!canceled&&active.current)return applyProfile(value);}).catch(()=>{if(!canceled&&active.current)setError("No pudimos actualizar la verificación. Usa Actualizar verificación para reintentar.");}).finally(()=>{inFlight=false;});},5000);
  return()=>{canceled=true;window.clearInterval(timer);};
 },[client,profile?.kycUserId,profile?.status]);
 useEffect(()=>{if(!operation&&!profile?.verificationLink)return;const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[operation?.id,profile?.verificationLink]);
 useEffect(()=>{if(!operation||paymentTerminal(operation)||operation.state==="quoted")return;let canceled=false,inFlight=false;const operationId=operation.id;
  const timer=window.setInterval(()=>{if(lock.current||inFlight||window.document.hidden)return;inFlight=true;void client.operation(operationId).then(value=>{if(!canceled&&active.current&&latest.current?.id===operationId)receive(value);}).catch(()=>{if(!canceled&&active.current)setError("No pudimos actualizar el pago. Usa Consultar estado para reintentar.");}).finally(()=>{inFlight=false;});},5000);
  return()=>{canceled=true;window.clearInterval(timer);};
 },[client,operation?.id,operation?.state]);
 const approved=profile?.status==="approved"&&profile.brlaEnabled,link=safePodsVerificationLink(profile?.verificationLink??null),linkValid=!!link&&!!profile?.verificationLinkExpiresAt&&Date.parse(profile.verificationLinkExpiresAt)>now;
 const recoverSession=sessionPending||profile?.status==="created"&&!linkValid;
 useEffect(()=>{if(operation)window.document.getElementById(`${id}-review`)?.focus();else if(profileMissing||recoverSession)window.document.getElementById(`${id}-cpf`)?.focus();else if(limits)window.document.getElementById(`${id}-amount`)?.focus();},[operation?.state,profileMissing,recoverSession,!!limits,id]);
 const createSession=()=>run(async()=>{await authenticate();await applyProfile(await client.createSession({cpf:cpf.trim(),email:email.trim()}));assertActive();setCpf("");setEmail("");});
 const quote=()=>run(async()=>{
  if(!limits||limits.blocked||!ownership)return;await authenticate();assertActive();
  if(quoteKey.current){try{receive(await client.findQuote(quoteKey.current));return;}catch(e){if(!(e instanceof WalletRampError)||e.status!==404)throw e;}}
  quoteKey.current??=crypto.randomUUID();setQuoteUncertain(true);receive(await client.quote({amount:amount.replace(",","."),pixKey:pixKey.trim(),thirdParty:ownership==="thirdParty"},quoteKey.current));assertActive();setPixKey("");
 });
 const refresh=()=>run(async()=>{if(!operation)return;await authenticate();if(pendingHash.current){receive(await client.report(operation.id,pendingHash.current));pendingHash.current=null;}receive(await client.reconcile(operation.id));});
 const accept=()=>run(async()=>{if(!operation)return;await authenticate();receive(await client.accept(operation.id));});
 const send=()=>run(async()=>{
  if(!operation)return;await authenticate();const value=await client.operation(operation.id);assertActive();receive(value);
  if(value.state!=="awaiting_funding"||value.quote?.reviewRevision!==operation.quote?.reviewRevision)throw new WalletRampError("FUNDING_CHANGED","El pago cambió. Revisa los datos antes de firmar.",409);
  uncertainPrepare.current=value.id;setPreparationPending(true);remember(value.id);
  const prepared=await client.prepare(value);assertActive();receive(prepared.operation);uncertainPrepare.current=null;setPreparationPending(false);
  const hash=await submitRampFunding(wallet,prepared.transaction,assertActive);assertActive();pendingHash.current=hash;setSubmissionPending(true);void onBalance().catch(()=>undefined);
  receive(await client.report(value.id,hash));pendingHash.current=null;
 });
 const fresh=()=>{if(busy||submissionPending||preparationPending||operation&&shouldRememberPayment(operation)||pendingHash.current||uncertainPrepare.current)return;latest.current=null;setOperation(null);remember(null);quoteKey.current=null;setQuoteUncertain(false);setAmount("");setPixKey("");setOwnership("");setError("");if(authenticated)void run(loadStatus);};
 return <section className="text-wallet-ink" aria-busy={busy} aria-label="Pago PIX con Pods">
  {error&&<p role="alert" className="mb-4 rounded-[8px] bg-wallet-negative-soft p-3 text-sm text-wallet-negative">{error}</p>}
  {operation?<PodsOperationView id={`${id}-review`} operation={operation} busy={busy} now={now} submissionPending={submissionPending} preparationPending={preparationPending} onAccept={accept} onSend={send} onRefresh={refresh} onNew={fresh}/>:savedId?<div className="space-y-4"><h2 className="text-xl font-bold">Comprobar envío de Pods</h2><p className="text-sm text-wallet-muted">Hay un envío pendiente. Consulta su estado antes de crear otro pago.</p><p className="break-all text-xs text-wallet-muted">Referencia COP By: {savedId}</p><Button className="h-12 w-full" disabled={busy} onClick={()=>void run(async()=>{await authenticate();receive(await client.operation(savedId));})}>Comprobar envío</Button></div>:<>
   <h2 className="text-xl font-bold">Pagar por PIX con Pods</h2><p className="mt-2 text-sm text-wallet-muted">Verifica tu identidad para usar USDC de Stellar en Brasil.</p>
   {!cap&&!capError&&<p role="status" className="mt-4 text-sm text-wallet-muted">Consultando disponibilidad…</p>}
   {capError&&<p role="alert" className="mt-4 text-sm text-wallet-negative">No pudimos consultar Pods. Vuelve a abrir Gastar para reintentar.</p>}
   {cap&&!cap.enabled&&<p role="status" className="mt-4 text-sm text-wallet-muted">Pods todavía no está disponible en esta red.</p>}
   {!authenticated&&!capError&&(!cap||cap.enabled)&&<Button className="mt-4 h-12 w-full" disabled={busy||!cap?.enabled} onClick={()=>void connect()}>{busy?"Conectando…":"Conectar con Pods"}</Button>}
   {authenticated&&!profile&&!profileMissing&&!sessionPending&&<Button variant="outline" className="mt-4 h-12 w-full" disabled={busy} onClick={()=>void run(loadStatus)}>Consultar verificación</Button>}
   {authenticated&&(profileMissing||recoverSession)&&<form method="post" action="/api/wallet-ramp/pods/kyc/session" aria-describedby={`${id}-identity-help`} className="mt-6 space-y-4" onSubmit={e=>{e.preventDefault();void createSession();}}>
    <p id={`${id}-identity-help`} className="text-sm text-wallet-muted">{recoverSession?"Ingresa el mismo CPF y correo que usaste antes para recuperar el enlace de verificación de Pods.":"Usa el CPF y correo del titular de esta wallet. La verificación continúa en la página segura de Pods."}</p>
    <div><label htmlFor={`${id}-cpf`} className="text-sm font-semibold">Tu CPF (obligatorio)</label><input id={`${id}-cpf`} name="cpf" required value={cpf} onChange={e=>setCpf(e.target.value)} inputMode="numeric" autoComplete="off" autoCapitalize="none" spellCheck={false} pattern="[0-9.\-]{11,14}" maxLength={14} className={fieldClass}/></div>
    <div><label htmlFor={`${id}-email`} className="text-sm font-semibold">Tu correo (obligatorio)</label><input id={`${id}-email`} type="email" name="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} className={fieldClass}/></div>
    <Button type="submit" disabled={busy||!cap?.enabled} className="h-12 w-full">{busy?"Creando verificación…":recoverSession?"Recuperar enlace de verificación":"Verificar mi identidad"}</Button>
   </form>}
   {profile&&!approved&&<div className="mt-6 space-y-4">
    <h3 className="text-lg font-bold">{profile.status==="blocked"?"Verificación bloqueada":profile.status==="rejected"?"Verificación no aprobada":profile.status==="rejected_retryable"?"Puedes repetir la verificación":profile.status==="approved"?"PIX pendiente de habilitar":"Verificación pendiente"}</h3>
    <p role="status" className="text-sm text-wallet-muted">{profile.status==="created"?"Completa la verificación en Pods y vuelve aquí. Abrir el enlace no confirma la aprobación.":profile.status==="provider_pending"?"Pods está revisando tu identidad. Todavía no puedes cotizar un pago.":profile.status==="approved"?"Tu identidad está aprobada; falta que Pods habilite PIX para esta cuenta.":profile.status==="rejected_retryable"?"Solicita un nuevo intento para continuar en Pods.":"Contacta a soporte de Pods para revisar tu perfil."}</p>
    {profile.status==="created"&&linkValid&&<a className="flex min-h-12 items-center justify-center rounded-[8px] bg-wallet-brand px-4 text-center text-sm font-semibold text-wallet-on-brand hover:bg-wallet-brand-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand" href={link!} target="_blank" rel="noopener noreferrer">Continuar verificación en Pods</a>}
    {profile.status==="created"&&!linkValid&&<p className="text-sm text-wallet-muted">El enlace no está disponible o venció. Ingresa el mismo CPF y correo para obtener uno nuevo.</p>}
    {profile.status==="rejected_retryable"&&<Button className="h-12 w-full" disabled={busy} onClick={()=>void run(async()=>{await authenticate();await applyProfile(await client.reset());})}>Reintentar verificación</Button>}
    <Button variant="outline" className="h-12 w-full" disabled={busy} onClick={()=>void run(async()=>{await authenticate();await loadStatus();})}>Actualizar verificación</Button>
   </div>}
   {approved&&<div className="mt-6 space-y-4"><p role="status" className="text-sm font-semibold text-wallet-brand">Identidad verificada · PIX habilitado</p>
    {!cap?.paymentsEnabled?<p className="text-sm text-wallet-muted">Los pagos con Pods todavía no están disponibles.</p>:!limits?<><p className="text-sm text-wallet-muted">Necesitamos consultar tus límites antes de cotizar.</p><Button variant="outline" className="h-12 w-full" disabled={busy} onClick={()=>void run(loadLimits)}>Consultar límites</Button></>:<>
     <p className="text-sm text-wallet-muted">Disponible para retirar: {limits.offramp.remaining} BRL. Límite global restante: {limits.offramp.remainingGlobalUsd} USD. El monto del pago se indica en USDC.</p>
     {limits.blocked?<p role="status" className="text-sm text-wallet-negative">Tu cuenta no tiene retiros habilitados. Consulta a Pods antes de continuar.</p>:<form method="post" action="/api/wallet-ramp/pods/quotes" className="space-y-5" onSubmit={e=>{e.preventDefault();void quote();}}><fieldset disabled={busy||quoteUncertain} className="space-y-5"><legend className="sr-only">Datos del pago PIX</legend>
      <div><label htmlFor={`${id}-amount`} className="text-sm font-semibold">Monto a convertir (USDC, obligatorio)</label><input id={`${id}-amount`} name="amount" required value={amount} onChange={e=>{setAmount(e.target.value);quoteKey.current=null;}} inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,7})?" maxLength={24} aria-describedby={`${id}-amount-help`} className={fieldClass}/><p id={`${id}-amount-help`} className="mt-2 text-xs text-wallet-muted">Hasta 7 decimales. La cotización mostrará el total bruto a descontar y el BRL neto que recibirá el destinatario.</p></div>
      <div><label htmlFor={`${id}-pix`} className="text-sm font-semibold">Llave PIX (obligatoria)</label><input id={`${id}-pix`} name="pixKey" required value={pixKey} onChange={e=>{setPixKey(e.target.value);quoteKey.current=null;}} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={254} className={fieldClass}/></div>
      <fieldset><legend className="mb-2 text-sm font-semibold">¿De quién es la cuenta PIX? (obligatorio)</legend>{[["own","Es mi cuenta"],["thirdParty","Es la cuenta de otra persona"]].map(([value,label])=><label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 text-sm"><input type="radio" name="pixOwnership" value={value} required checked={ownership===value} onChange={()=>{setOwnership(value);quoteKey.current=null;}} className="h-5 w-5 accent-wallet-brand"/>{label}</label>)}</fieldset>
      <p className="text-sm text-wallet-muted">Necesitas XLM propio para la comisión de red de Stellar.</p><Button type="submit" className="h-12 w-full" disabled={busy}>{busy?"Consultando…":"Ver cotización PIX"}</Button>
     </fieldset>{quoteUncertain&&<div className="space-y-3"><p role="status" className="text-sm text-wallet-muted">Falta confirmar la cotización. Consulta el mismo intento antes de cambiar los datos.</p><Button type="button" variant="outline" className="h-12 w-full" disabled={busy} onClick={()=>void quote()}>Consultar cotización PIX</Button><Button type="button" variant="outline" className="h-12 w-full" disabled={busy} onClick={fresh}>Descartar borrador</Button></div>}</form>}
    </>}
   </div>}
  </>}
 </section>;
}

type ViewProps={id?:string;operation:WalletRampOperation;busy:boolean;now:number;submissionPending?:boolean;preparationPending?:boolean;onAccept:()=>void;onSend:()=>void;onRefresh:()=>void;onNew:()=>void};
export function PodsOperationView({id="pods-review",operation:op,busy,now,submissionPending=false,preparationPending=false,onAccept,onSend,onRefresh,onNew}:ViewProps){
 const q=op.quote,attempt=op.fundingAttempt,terminal=paymentTerminal(op),expired=!!q&&Date.parse(q.expiresAt)<=now,canRetry=!!attempt&&Date.parse(attempt.expiresAt)>now+5000&&op.state==="awaiting_funding";
 submissionPending=submissionPending&&!terminal;
 const fulfilled=op.state==="processing"&&op.providerStatus==="fulfilled";
 const titles:Record<string,string>={quoted:"Revisa la cotización PIX",quoting:"Cotización PIX en proceso",awaiting_funding:attempt?"Envío preparado":"Revisa el envío",funding_reported:"Envío de USDC reportado",processing:fulfilled?"PIX solicitado · comprobante pendiente":"PIX en proceso",paid:"PIX confirmado",refunded:"Fondos devueltos",expired:"Pago vencido",failed:"No se completó el pago",needs_attention:"Estamos verificando el pago"};
 const networkFee=q?.funding?.kind==="stellar_xdr"?q.funding.networkFee:null;
 return <section aria-labelledby={id} className="space-y-5"><div><h2 id={id} tabIndex={-1} className="text-xl font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-wallet-brand">{submissionPending?"Envío pendiente de registrar":titles[op.state]??"Estado del pago PIX"}</h2><p role="status" className="mt-2 text-sm text-wallet-muted">{submissionPending?"Falta confirmar el registro del envío. Consulta el estado antes de repetirlo.":op.state==="paid"?"Pods confirmó el comprobante del pago PIX.":fulfilled?"Pods solicitó el PIX. Falta confirmar el comprobante; todavía no es un pago completado.":op.state==="refunded"?"Pods confirmó la devolución de los fondos.":op.state==="quoted"?"Revisa el monto bruto, el importe neto y las comisiones antes de continuar.":attempt?"Consulta el estado antes de reintentar. Siempre se usa la misma transacción preparada.":"Consulta aquí la confirmación de Pods antes de volver a pagar."}</p></div>
  {q&&<dl className="divide-y divide-wallet-border text-sm">{q.recipientName&&<div className="py-3"><dt className="text-wallet-muted">Destinatario</dt><dd className="break-words font-semibold">{q.recipientName}</dd></div>}{"recipientKeyMasked" in q&&typeof q.recipientKeyMasked==="string"&&<div className="py-3"><dt className="text-wallet-muted">Llave PIX</dt><dd className="break-all">{q.recipientKeyMasked}</dd></div>}<div className="flex justify-between gap-4 py-3"><dt className="text-wallet-muted">{op.state==="paid"?"Recibió (neto)":"Recibirá (neto)"}</dt><dd className="text-right font-semibold tabular-nums">{q.destinationAmount} BRL</dd></div>{q.fees.map((fee,index)=><div key={`${fee.kind}-${index}`} className="flex justify-between gap-4 py-3"><dt className="text-wallet-muted">{fee.label}{fee.feeSettlement==="invoice"&&<span className="mt-1 block text-xs">Facturada a COP By; no se descuenta de tu saldo</span>}</dt><dd className="text-right tabular-nums">{fee.amount} {fee.currency}</dd></div>)}<div className="flex justify-between gap-4 py-3 font-bold"><dt>Total bruto a descontar</dt><dd className="text-right tabular-nums">{q.totalAmount??q.sourceAmount} USDC</dd></div>{networkFee&&<div className="flex justify-between gap-4 py-3"><dt className="text-wallet-muted">Comisión de red Stellar (XLM propio)</dt><dd className="text-right tabular-nums">{networkFee} XLM</dd></div>}</dl>}
  {q&&<p className="text-xs text-wallet-muted">Tus comisiones ya están reflejadas en los importes cotizados. La comisión Stellar se paga por separado en XLM.</p>}
  {q&&expired&&!terminal&&<p role="status" className="text-sm text-wallet-negative">La cotización venció. Consulta el estado antes de continuar.</p>}
  <div className="space-y-3">{op.state==="quoted"&&!expired&&<Button className="h-12 w-full" disabled={busy} onClick={onAccept}>Aceptar cotización PIX</Button>}
   {!submissionPending&&op.state==="awaiting_funding"&&(q?.canFund||canRetry)&&<Button className="h-12 w-full" disabled={busy} onClick={onSend}>{busy?"Confirmando envío…":canRetry?"Reintentar el mismo envío":preparationPending?"Reintentar preparación del mismo envío":`Firmar y enviar ${q?.totalAmount??q?.sourceAmount} USDC`}</Button>}
   {!terminal&&<Button variant="outline" className="h-12 w-full" disabled={busy} onClick={onRefresh}>Consultar estado</Button>}
   {!terminal&&!attempt&&!submissionPending&&!preparationPending&&(["quoted","awaiting_funding"].includes(op.state)||op.state==="needs_attention"&&!q)&&<Button variant="outline" className="h-12 w-full" disabled={busy} onClick={onNew}>Descartar borrador</Button>}
   {terminal&&<Button className="h-12 w-full" disabled={busy} onClick={onNew}>Nuevo pago PIX</Button>}
  </div>{op.receiptId&&<p className="break-all text-xs text-wallet-muted">Comprobante PIX: {op.receiptId}</p>}{op.refundReceiptId&&<p className="break-all text-xs text-wallet-muted">Comprobante de devolución: {op.refundReceiptId}</p>}<p className="break-all text-xs text-wallet-muted">Referencia COP By: {op.id}</p>
 </section>;
}
