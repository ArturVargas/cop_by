"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {Button} from "@/components/ui/button";
import type {RampSigningWallet} from "@/lib/wallet-ramp-client";
import {CollectionClient} from "@/lib/collection-client";
import {connectProbeFreighter,signFreighterProbe,signCavosProbe,relayCavosProbe} from "@/lib/escrow-probe-client";
import type {CollectionPaymentView} from "@/lib/collections/payment-types";
import {formatCollectionMxn} from "@/lib/collection-format";
import {CollectionQrImage} from "./collection-qr";
import {CollectionPaymentReceipt} from "./collection-payment-receipt";
import {BANK_EVIDENCE_MAX_BYTES} from "@/lib/collections/bank-evidence";
export const paymentLabel=(p:CollectionPaymentView)=>p.state==="paid"?"Pago completado":p.state==="recovery_required"?"Pago por revisar":p.state==="settling"?(p.bankReceivedAt?"MXN recibidos · pendiente de liberación":"Depósito confirmado · pago en pesos pendiente"):p.transactions.some(s=>s.action==="fund"&&s.state==="confirmed")?"Depósito confirmado · liberación pendiente":p.state==="funding_pending"?"Depósito en proceso":!p.quote?"Esperando cotización":!p.acceptedAt?"Revisa el total":!p.contractId?"Preparando el escrow":"Listo para depositar";
const primary="min-h-12 w-full whitespace-normal bg-wallet-brand text-wallet-on-brand hover:bg-wallet-brand-hover";
const field="mt-2 min-h-12 w-full rounded-lg border border-wallet-muted bg-wallet-card px-3 text-base text-wallet-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand";
const txLink=(hash:string)=>`https://stellar.expert/explorer/testnet/tx/${hash}`;
export function CollectionPaymentPanel({payment:p,client,walletAddress,wallet,operator,guard,onChange,onClose}:{payment:CollectionPaymentView;client:CollectionClient;walletAddress:string;wallet:RampSigningWallet;operator:boolean;guard:()=>void;onChange:(p:CollectionPaymentView)=>void;onClose:()=>void}){
 const latest=useRef(p);if(p.version>=latest.current.version)latest.current=p;
 const signingWallet=wallet as RampSigningWallet&Parameters<typeof signCavosProbe>[0];
 const id=useId(),lock=useRef(false),alive=useRef(true),heading=useRef<HTMLHeadingElement>(null);
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[connected,setConnected]=useState(false),[operatorPercent,setOperatorPercent]=useState(String((p.quote?.operatorFeeBps??200)/100)),[reference,setReference]=useState(""),[now,setNow]=useState(Date.now);
 useEffect(()=>{alive.current=true;heading.current?.focus();return()=>{alive.current=false;};},[p.id]);
 useEffect(()=>{heading.current?.focus();},[p.id,p.state,p.action,!!p.quote,!!p.acceptedAt]);
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
 const check=()=>{guard();if(!alive.current||wallet.address!==walletAddress)throw Error("La cuenta cambió. Recupera el pago con la cuenta original.");};
 const update=(next:CollectionPaymentView)=>{check();if(next.id!==latest.current.id||next.version<latest.current.version)return;latest.current=next;onChange(next);};
 const perform=async(label:string,fn:()=>Promise<CollectionPaymentView>)=>{
  if(lock.current)return;lock.current=true;setBusy(label);setError("");setNotice("");
  try{check();await client.authenticate(wallet,"testnet",check);update(await fn());setNotice("Estado guardado. Puedes volver a abrir este mismo pago.");}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:"Consulta el mismo pago antes de reintentar.");}
  finally{lock.current=false;if(alive.current)setBusy("");}
 };
 useEffect(()=>{
  if(p.state==="paid"||p.state==="recovery_required"&&!p.agentSettlement)return;
  let cancelled=false,reading=false;
  const timer=setInterval(()=>{if(cancelled||reading||lock.current||document.visibilityState!=="visible")return;reading=true;
   void client.paymentAction(p.id,"refresh",{}).then(next=>{if(!cancelled)update(next);}).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:"Actualiza el mismo pago para continuar.");}).finally(()=>{reading=false;});
  },5000);
  return()=>{cancelled=true;clearInterval(timer);};
 },[p.id,p.state,client,walletAddress]);
 const act=(method:"prepare"|"sign"|"submit"|"retry",extra:Record<string,unknown>={})=>client.paymentAction(p.id,method,{version:p.version,action:p.action,...extra});
 const intent={runId:p.id,hash:p.step?.hash??null};
 const quoteSubmit=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();void perform("Publicando cotización…",()=>client.quotePayment(p.id,p.version,p.mode==="MXN"?Number(operatorPercent)*100:0));};
 const confirmSubmit=(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  const file=new FormData(e.currentTarget).get("bankReceipt");
  if(!(file instanceof File)||file.size===0||file.size>BANK_EVIDENCE_MAX_BYTES){setError("Adjunta un comprobante PNG, JPG o PDF de hasta 512 KB.");return;}
  void perform("Guardando confirmación y comprobante…",async()=>{
   const bytes=new Uint8Array(await file.arrayBuffer());check();
   return client.confirmPaymentMxn(p.id,p.version,reference,btoa(Array.from(bytes,byte=>String.fromCharCode(byte)).join("")));
  });
 };
 const downloadBankEvidence=()=>perform("Consultando comprobante bancario…",async()=>{
  const evidence=await client.paymentBankEvidence(p.id);check();
  const bytes=Uint8Array.from(atob(evidence.data),byte=>byte.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:"application/octet-stream"}));
  const link=document.createElement("a");link.href=url;link.download=`comprobante-bancario.${evidence.kind}`;link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  return p;
 });
 const sign=()=>perform(p.action==="fund"?"Confirma la firma en Cavos…":"Confirma la firma en Freighter…",async()=>{
  if(!p.step?.unsignedXdr)throw Error("Prepara el mismo paso antes de firmarlo.");
  const signed=p.action==="fund"?await signCavosProbe(signingWallet,p.step.unsignedXdr,p.payer,check):await signFreighterProbe(await import("@stellar/freighter-api"),p.step.unsignedXdr,p.operator,check);
  check();return act("sign",{signedXdr:signed});
 });
 const submit=()=>perform("Enviando la firma guardada…",async()=>{
  if(!p.step?.signedXdr)throw Error("Falta guardar la firma.");
  const next=await act("submit",intent);check();onChange(next);
  const relayHash=p.action==="fund"?await relayCavosProbe(signingWallet,p.step.signedXdr,p.payer,check):undefined;
  check();return client.paymentAction(p.id,"refresh",relayHash?{relayHash}:{});
 });
 const resend=()=>perform("Consultando y recuperando el mismo envío…",async()=>{
  const current=await client.paymentAction(p.id,"refresh",{});check();update(current);
  if(current.step?.state!=="submitted"||!current.step.signedXdr||!current.action)return current;
  await client.paymentAction(p.id,"submit",{version:current.version,action:current.action,runId:current.id,hash:current.step.hash});check();
  const relayHash=current.action==="fund"||current.operatorSigning==="cavos"?await relayCavosProbe(signingWallet,current.step.signedXdr,current.action==="fund"?current.payer:current.operator,check):undefined;
  return client.paymentAction(p.id,"refresh",relayHash?{relayHash}:{});
 });
 const cavosAction=p.action==="fund"||p.operatorSigning==="cavos";
 const actionLabel=p.action==="fund"?`Pagar ${p.quote?.grossUsdc} USDC`:({deploy:"Crear garantía del pago",complete:"Autorizar confirmación del pago",approve:"Autorizar liberación",release:"Liberar USDC al destinatario",trustline:"Habilitar dólares digitales"}[p.action??"trustline"]);
 const authorize=()=>perform("Revisa y confirma en Cavos…",async()=>{
  let current=latest.current;
  const call=(method:"prepare"|"sign"|"submit",extra:Record<string,unknown>={})=>client.paymentAction(current.id,method,{version:current.version,action:current.action,...extra});
  if(!current.step){current=await call("prepare");update(current);}
  if(current.step?.state==="prepared"){
   const signer=current.action==="fund"?current.payer:current.operator;
   const signed=await signCavosProbe(signingWallet,current.step.unsignedXdr!,signer,check);check();
   current=await call("sign",{signedXdr:signed});update(current);
  }
  if(current.step?.state!=="signed"||!current.step.signedXdr)throw Error("Consulta el mismo envío antes de continuar.");
  const signed=current.step.signedXdr,signer=current.action==="fund"?current.payer:current.operator;
  current=await call("submit",{runId:current.id,hash:current.step.hash});update(current);
  const relayHash=await relayCavosProbe(signingWallet,signed,signer,check);check();
  return client.paymentAction(current.id,"refresh",{relayHash});
 });
 const bankNotice=p.bankReceivedAt&&!p.manualConfirmation?"Pey registró el abono. Falta la confirmación del operador.":"";
 const done=p.state==="paid",funded=p.transactions.some(s=>s.action==="fund"&&s.state==="confirmed"),fundingExpired=p.fundingDeadline<=now&&!funded;
 return <section aria-label="Pago del cobro" className="space-y-5 rounded-lg border border-wallet-border bg-wallet-card p-4 text-wallet-ink">
  <header><h2 ref={heading} tabIndex={-1} className={`text-xl font-semibold tracking-tight ${done?"text-[#086844]":p.state==="recovery_required"?"text-wallet-negative":"text-[#865005]"}`}>{paymentLabel(p)}</h2><p className="mt-3 text-lg font-semibold">{p.merchantName}</p><p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-wallet-purple">{formatCollectionMxn(p.mxnAmount)} <span className="text-base">MXN</span></p><p className="mt-2 break-words text-sm text-wallet-muted">{p.concept}</p></header>
  <p className="text-sm leading-6 text-wallet-muted">{p.mode==="MXN"?"El comercio recibe el importe completo en pesos. El operador confirma la recepción bancaria antes de liberar el escrow.":"El comercio recibe el equivalente cotizado en USDC en su wallet."}</p>
  <p className="text-xs leading-5 text-wallet-muted">Stellar Testnet · Fondos de prueba · Comisión temporal.{p.mode==="MXN"?" El operador envía los pesos desde su banco.":""}</p>
  {error&&<p role="alert" className="break-words text-sm leading-6 text-wallet-negative">{error}</p>}
  <p role="status" className={busy||notice||bankNotice?"text-sm text-wallet-muted":"sr-only"}>{busy||bankNotice||notice}</p>
  {p.quote&&<dl className="cash-costs space-y-3 border-y border-wallet-border py-4 text-sm">
   <div className="flex justify-between gap-3"><dt>Compra</dt><dd className="tabular-nums">{p.quote.principalUsdc} USDC</dd></div>
   {p.mode==="MXN"&&<div className="flex justify-between gap-3"><dt>{p.quote.operatorFeeBps===undefined?"Costo bancario histórico":`Comisión del operador (${p.quote.operatorFeeBps/100} %)`}</dt><dd>{p.quote.bankFeeUsdc} USDC</dd></div>}
   <div className="flex justify-between gap-3"><dt>Comisión del escrow</dt><dd>{p.quote.protocolFeeUsdc} USDC</dd></div>
   <div className="flex justify-between gap-3"><dt>Comisión COP By</dt><dd>0 USDC</dd></div>
   <div className="cash-total flex justify-between gap-3 text-base font-bold"><dt>Total del pagador</dt><dd className="tabular-nums">{p.quote.grossUsdc} USDC</dd></div>
   <div><dt className="text-wallet-muted">Tasa de la cotización</dt><dd>1 USDC = {p.quote.rate.mxnPerUsdc} MXN · CoinGecko</dd></div>
  </dl>}
  {!p.acceptedAt&&operator&&!p.autoMxn&&!fundingExpired&&<form aria-labelledby={`${id}-quote`} onSubmit={quoteSubmit}>
   <h3 id={`${id}-quote`} className="font-semibold">Cotización del operador</h3><p className="mt-2 text-sm text-wallet-muted">Publicar fija tu compromiso de liquidación al total que el pagador acepte.</p>
   {p.mode==="MXN"&&<fieldset className="mt-4"><legend className="text-sm font-semibold">Tu comisión (obligatoria)</legend><div className="mt-2 grid grid-cols-5 gap-1">{[2,3,4,5,6].map(percent=><label key={percent} className="relative flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-wallet-border text-sm font-semibold has-[:checked]:border-wallet-purple has-[:checked]:bg-[#f2edfb] has-[:checked]:text-wallet-purple has-[:focus-visible]:outline"><input type="radio" name="operatorPercent" value={percent} checked={operatorPercent===String(percent)} onChange={e=>setOperatorPercent(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"/><span>{percent} %</span></label>)}</div><p className="mt-2 text-sm text-wallet-muted">Se calcula sobre el importe del cobro. El comercio recibe sus pesos completos; el costo del escrow se muestra aparte.</p></fieldset>}
   <Button type="submit" disabled={!!busy} className={`mt-4 ${primary}`}>{p.quote?"Actualizar cotización":"Publicar cotización"}</Button>
  </form>}
  {p.autoMxn&&!p.acceptedAt&&p.quote&&p.quote.expiresAt<=now&&walletAddress===p.payer&&!fundingExpired&&<Button type="button" disabled={!!busy} className={primary} onClick={()=>void perform("Actualizando cotización…",()=>client.quotePayment(p.id,p.version,200))}>Actualizar cotización al 2 %</Button>}
  {!p.acceptedAt&&p.quote&&walletAddress===p.payer&&!fundingExpired&&<div><p className="text-sm text-wallet-muted">{p.quote.expiresAt<=now?p.autoMxn?"La cotización venció. Actualízala para revisar el nuevo total.":"La cotización venció. El operador debe actualizarla.":`Acepta antes de ${new Date(p.quote.expiresAt).toLocaleTimeString("es-MX")}. Al aceptar, el total se conserva hasta el plazo de depósito del cobro.`}</p><Button type="button" disabled={!!busy||p.quote.expiresAt<=now} className={`mt-3 ${primary}`} onClick={()=>void perform("Aceptando el total…",()=>client.acceptPayment(p.id,p.version,p.quote!.id))}>Aceptar total de {p.quote.grossUsdc} USDC</Button><p className="mt-2 text-sm text-wallet-muted">Aceptar no envía fondos. Después prepararás y firmarás el depósito.</p></div>}
  {p.mode==="MXN"&&funded&&!p.manualConfirmation&&operator&&!p.bankReceivedAt&&now>=(p.bankQrRetryAt??Infinity)&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();void perform("Renovando el QR…",()=>client.renewPaymentBankQr(p.id,p.version,true));}}>
   <label className="flex min-h-12 items-start gap-3 text-sm"><input type="checkbox" required className="mt-1 h-5 w-5 shrink-0 accent-wallet-brand"/><span>Revisé en mi banco que el QR anterior no se pagó.</span></label>
   <Button type="submit" className={primary} disabled={!!busy}>Renovar QR CoDi</Button>
  </form>}
  {p.mode==="MXN"&&funded&&!p.manualConfirmation&&operator&&<form aria-labelledby={`${id}-mxn`} onSubmit={confirmSubmit} className="space-y-3">
   <h3 id={`${id}-mxn`} className="font-semibold">{p.bankReceivedAt?"Confirmar la recepción":"Pagar al comercio por CoDi"}</h3>
   {p.bankReceivedAt?null:p.bankQrRetryAt===undefined?<Button type="button" className={primary} disabled={!!busy} onClick={()=>void perform("Generando QR CoDi…",()=>client.renewPaymentBankQr(p.id,p.version))}>Generar QR CoDi del comercio</Button>:p.bankQrPayload&&now<(p.bankQrExpiresAt??0)?<>
    <p className="text-sm leading-6">Escanea el QR desde tu app bancaria y verifica que {p.merchantName} reciba {formatCollectionMxn(p.mxnAmount)} MXN completos.</p>
    <CollectionQrImage payload={p.bankQrPayload} amount={p.mxnAmount}/>
    <p className="text-center text-sm text-wallet-muted">Vence a las {new Date(p.bankQrExpiresAt!).toLocaleTimeString("es-MX",{hour:"2-digit",minute:"2-digit"})}.</p>
   </>:<p role="status" className="text-sm text-wallet-muted">{now<(p.bankQrRetryAt??0)?"El QR está por confirmar. Actualiza este pago antes de intentar generarlo de nuevo.":"Venció el QR bancario. Puedes renovarlo en este mismo cobro."}</p>}
   {p.bankQrExpiresAt&&<>
   <label htmlFor={`${id}-reference`} className="block text-sm font-semibold">Referencia o nota del pago (obligatoria)</label><input id={`${id}-reference`} name="reference" required minLength={4} maxLength={120} value={reference} onChange={e=>setReference(e.target.value)} className={field}/>
   <label htmlFor={`${id}-evidence`} className="block text-sm font-semibold">Comprobante de tu banco</label>
   <p id={`${id}-evidence-hint`} className="text-sm text-wallet-muted">Adjunta el archivo del pago. PNG, JPG o PDF de hasta 512 KB.</p>
   <input id={`${id}-evidence`} name="bankReceipt" type="file" required accept="image/png,image/jpeg,application/pdf" aria-describedby={`${id}-evidence-hint`} className={`${field} py-2 file:mr-2`}/>
   <label className="flex min-h-12 items-start gap-3 text-sm leading-6"><input type="checkbox" name="received" required className="mt-1 h-5 w-5 shrink-0 accent-wallet-brand"/><span>Confirmo que el comercio recibió {formatCollectionMxn(p.mxnAmount)} MXN. El depósito en Stellar por sí solo no confirma este pago.</span></label>
   <Button type="submit" disabled={!!busy} className={primary}>Registrar recepción de {formatCollectionMxn(p.mxnAmount)} MXN</Button>
   </>}
  </form>}
  {operator&&p.bankPaymentNeedsReview&&<p className="text-sm font-semibold">Pey registró más de un abono. Revisa los movimientos en tu banco.</p>}
  {operator&&p.bankEvidenceAttached&&<Button type="button" variant="outline" className="min-h-12 w-full" disabled={!!busy} onClick={downloadBankEvidence}>Descargar comprobante bancario</Button>}
  {operator&&p.agentSettlement&&p.manualConfirmation&&!done&&<div className="space-y-2" aria-label="Liberación automática de USDC">
   <p className="text-sm text-wallet-muted">{p.agentAvailable?"La recepción quedó registrada. El agente firma la liberación del escrow; aquí verás la confirmación de Stellar.":"La recepción quedó registrada. El pago espera a que vuelva a estar disponible el agente del escrow."}</p>
   {p.agentAvailable&&<Button type="button" variant="outline" className="min-h-12 w-full" disabled={!!busy} onClick={()=>void perform("Recuperando la liberación…",()=>client.resumeMxnRelease(p.id))}>Reintentar liberación</Button>}
  </div>}
  {fundingExpired&&<p role="status" className="text-sm text-wallet-negative">El plazo para un nuevo depósito venció. Conserva este pago y consulta cualquier envío ya firmado.</p>}
  {p.autoMxn&&p.action==="deploy"&&!fundingExpired&&<div role="status" className="space-y-2 text-sm">
   <p>{p.transactions.some(t=>t.action==="deploy"&&t.state==="failed")?"No se pudo crear la garantía. Reintenta en este mismo cobro.":"Estamos creando la garantía en Testnet. Después, el pagador autoriza el depósito en su wallet."}</p>
   {walletAddress===p.payer&&p.quote&&now-(p.acceptedAt??now)>30000&&<Button type="button" variant="outline" disabled={!!busy} onClick={()=>void perform("Revisando la garantía…",()=>client.acceptPayment(p.id,p.version,p.quote!.id))}>Recuperar garantía</Button>}
  </div>}
  {p.canAct&&!done&&<div className="space-y-3">
   {cavosAction&&(!p.step||p.step.state==="prepared"||p.step.state==="signed")&&!fundingExpired&&<><p className="text-sm leading-6 text-wallet-muted">{p.action==="fund"?"Cavos te pedirá autorizar este importe. Después enviaremos tu pago y mostraremos su estado.":"Revisa esta acción en Cavos. La app prepara y envía únicamente la transacción que autorices."}</p><Button type="button" className={primary} disabled={!!busy} onClick={()=>void authorize()}>{p.step?.state==="signed"?"Enviar autorización guardada":actionLabel}</Button></>}
   {!cavosAction&&<>
   {p.action!=="fund"&&<><p className="font-semibold">{{deploy:"Crear escrow del cobro",complete:"Registrar condición de liquidación",approve:"Aprobar liberación",release:"Liberar fondos",trustline:"Habilitar USDC"}[p.action!]}</p><Button type="button" variant="outline" disabled={!!busy} className="min-h-12 w-full" onClick={()=>void perform("Conectando Freighter…",async()=>{await connectProbeFreighter(await import("@stellar/freighter-api"),p.operator);check();setConnected(true);return p;})}>{connected?"Comprobar cuenta Freighter":"Conectar Freighter"}</Button></>}
   {!p.step&&!fundingExpired&&<Button type="button" className={primary} disabled={!!busy} onClick={()=>void perform("Preparando el mismo paso…",()=>act("prepare"))}>{p.action==="fund"?`Preparar depósito de ${p.quote!.grossUsdc} USDC`:"Preparar este paso"}</Button>}
   {p.step?.state==="prepared"&&<Button type="button" className={primary} disabled={!!busy||p.action!=="fund"&&!connected||p.action==="fund"&&fundingExpired} onClick={()=>void sign()}>{p.action==="fund"?`Firmar ${p.quote!.grossUsdc} USDC con Cavos`:"Firmar con Freighter"}</Button>}
   {p.step?.state==="signed"&&<Button type="button" className={primary} disabled={!!busy||p.action==="fund"&&fundingExpired} onClick={()=>void submit()}>Enviar firma guardada</Button>}
   </>}
   {p.step?.state==="submitted"&&<><p role="status" className="text-sm leading-6">Enviado, pendiente de confirmación. Se consultará el mismo envío; no prepares otro depósito.</p><Button type="button" variant="outline" className="min-h-12 w-full" disabled={!!busy} onClick={()=>void resend()}>Recuperar el mismo envío</Button></>}
   {p.step&&!p.step.signedXdr&&(p.step.state==="failed"||p.step.state==="preparing"||p.step.state==="prepared"&&error)&&<Button type="button" variant="outline" className="min-h-12 w-full" disabled={!!busy} onClick={()=>void perform("Recuperando borrador sin firma…",()=>act("retry",intent))}>Recuperar borrador sin firma</Button>}
  </div>}
  {done&&<CollectionPaymentReceipt payment={p}/>}
  {p.contractId&&<a className="inline-flex min-h-12 items-center text-sm font-semibold text-wallet-brand underline" href={`https://stellar.expert/explorer/testnet/contract/${p.contractId}`} target="_blank" rel="noreferrer">Ver escrow en Stellar</a>}
  <details className="text-sm"><summary className="flex min-h-12 cursor-pointer items-center font-semibold">Movimientos y referencia</summary><p className="break-all font-mono text-xs">{p.id}</p><ul>{p.transactions.filter(t=>t.hash).map(t=><li key={t.action}><a className="inline-flex min-h-12 items-center text-wallet-brand underline" href={txLink(t.hash!)} target="_blank" rel="noreferrer">{{trustline:"Cuenta USDC",deploy:"Creación del escrow",fund:"Depósito",complete:"Condición de pago",approve:"Aprobación",release:"Liberación"}[t.action]} · {t.state==="confirmed"?"confirmado":t.state==="failed"?"falló":"por confirmar"}</a></li>)}</ul></details>
  <Button type="button" variant="outline" className="min-h-12 w-full" disabled={!!busy} onClick={()=>void perform("Consultando el mismo pago…",()=>client.paymentAction(p.id,"refresh",{}))}>Actualizar pago</Button>
  <Button type="button" variant="outline" className="min-h-12 w-full" disabled={!!busy} onClick={onClose}>Volver</Button>
 </section>;
}
