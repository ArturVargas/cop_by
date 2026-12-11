"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useStellarWallet } from "@/hooks/use-stellar-wallet";
import { CollectionClient } from "@/lib/collection-client";
import { connectProbeFreighter, relayCavosProbe, signCavosProbe, signFreighterProbe, type ProbeView } from "@/lib/escrow-probe-client";
import type { ProbeAction } from "@/lib/collections/escrow-probe";

const actions:Record<ProbeAction,{title:string;description:string}>={
 trustline:{title:"Habilitar USDC en Freighter",description:"Freighter autoriza recibir USDC de Circle en Testnet. No envía USDC; usa XLM de prueba para la reserva y la comisión."},
 deploy:{title:"Crear el escrow",description:"Freighter crea el contrato de prueba con los roles y el activo que aparecen aquí. Todavía no deposita USDC."},
 fund:{title:"Depositar 1 USDC con Cavos",description:"Cavos deposita exactamente 1 USDC de Circle en el contrato. Su relayer patrocina la comisión XLM de Soroban."},
 complete:{title:"Marcar la condición de prueba",description:"Freighter registra que estamos probando las firmas. Esto no confirma un pago CoDi ni un movimiento bancario."},
 approve:{title:"Aprobar la condición",description:"Freighter aprueba la condición del escrow de prueba."},
 release:{title:"Liberar el escrow",description:"Freighter autoriza la liberación a su cuenta, con la comisión del protocolo separada. El saldo final se confirma en Stellar."},
};
const primary="min-h-12 w-full whitespace-normal bg-wallet-brand text-wallet-on-brand hover:bg-wallet-brand-hover";
const outline="min-h-12 w-full whitespace-normal border-wallet-border bg-wallet-card text-wallet-ink";
const link=(hash:string)=>`https://stellar.expert/explorer/testnet/tx/${hash}`;
export function EscrowTestnet({payer,operator}:{payer:string;operator:string}){
 const account=useStellarWallet();
 const scope=useMemo(()=>({client:null as CollectionClient|null,address:account.address,busy:false}),[account.address]);
 const active=useRef(scope);active.current=scope;
 const [view,setView]=useState<ProbeView|null>(null),[connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 useEffect(()=>{scope.client=new CollectionClient();setView(null);setConnected(false);setBusy(false);setMessage("");setError("");return()=>{scope.client?.dispose();scope.client=null;};},[scope]);
 const guard=()=>{if(active.current!==scope||!scope.client||scope.address!==payer)throw Error("La cuenta cambió. Abre la prueba con Cavos de nuevo.");};
 const perform=async(fn:()=>Promise<void>)=>{if(scope.busy)return;scope.busy=true;setBusy(true);setError("");try{guard();await fn();}catch(e){if(active.current===scope&&scope.client)setError(e instanceof Error?e.message:"No pudimos completar este paso. Consulta su estado antes de continuar.");}finally{scope.busy=false;if(active.current===scope&&scope.client)setBusy(false);}};
 const update=(next:ProbeView)=>{guard();setView(next);};
 const open=()=>perform(async()=>{if(!account.wallet)throw Error("Inicia sesión con Cavos.");setMessage("Confirma el acceso a la prueba. Esta firma no envía fondos.");await scope.client!.authenticate(account.wallet,"testnet",guard);update(await scope.client!.probePrerequisites());setMessage("Prueba recuperada. Preparar un paso todavía no lo firma ni lo envía.");});
 const action=view?.action??null,step=view?.run.steps.find(s=>s.action===action),isCavos=action==="fund";
 const prepare=()=>perform(async()=>{setMessage("Preparando el paso y verificando sus datos…");update(await scope.client!.prepareProbe());setMessage("Revisa el paso antes de firmarlo.");});
 const connect=()=>perform(async()=>{const api=await import("@stellar/freighter-api");await connectProbeFreighter(api,operator);guard();setConnected(true);setMessage("Freighter conectado a la cuenta de operador en Testnet.");});
 const sign=()=>perform(async()=>{
  if(!step?.unsignedXdr)throw Error("Primero prepara el paso.");setMessage(`Confirma la firma en ${isCavos?"Cavos":"Freighter"}. Todavía no se enviará la transacción.`);
  const signed=isCavos&&account.wallet?await signCavosProbe(account.wallet,step.unsignedXdr,payer,guard):await signFreighterProbe(await import("@stellar/freighter-api"),step.unsignedXdr,operator,guard);
  guard();update(await scope.client!.saveProbeSignature(signed));setMessage("Firma guardada. Pulsa Enviar firma guardada para publicarla en Testnet.");
 });
 const submit=()=>perform(async()=>{
  if(!view||!action||!step?.signedXdr||!step.hash)throw Error("Falta guardar la firma.");setMessage("Enviando la misma transacción firmada. Conserva esta prueba si la respuesta tarda.");
  update(await scope.client!.submitProbe({runId:view.run.id,action,hash:step.hash}));let hash:string|undefined;
  if(isCavos){if(!account.wallet)throw Error("Vuelve a abrir Cavos para consultar el envío.");hash=await relayCavosProbe(account.wallet,step.signedXdr,payer,guard);}
  update(await scope.client!.reconcileProbe(hash));setMessage("Envío registrado. Si sigue pendiente, consulta el mismo paso hasta confirmar su resultado.");
 });
 const refresh=()=>perform(async()=>{setMessage("Consultando el resultado en Stellar Testnet…");update(await scope.client!.reconcileProbe());setMessage("Estado actualizado. Solo continúa cuando el paso esté confirmado.");});
 const recover=()=>perform(async()=>{if(!view||!action)throw Error("Consulta la prueba primero.");update(await scope.client!.retryProbePreparation({runId:view.run.id,action,hash:step?.hash??null}));setMessage("Preparación recuperada en la misma prueba. Puedes preparar este paso de nuevo; no se repite ninguna firma guardada.");});
 return <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 text-wallet-ink">
  <header><h1 className="text-2xl font-bold">Prueba de escrow en Testnet</h1><p className="mt-3 text-sm leading-6 text-wallet-muted">Validamos firmas reales de Cavos y Freighter con 1 USDC de prueba. No se cobra a un comercio ni se paga un CoDi. Cada firma y cada envío requieren una acción tuya.</p><a className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-wallet-brand underline" href="/">Volver a COP By</a></header>
  <section aria-labelledby="probe-wallets" className="border-y border-wallet-border py-5">
   <h2 id="probe-wallets" className="text-lg font-semibold">Cuentas de la prueba</h2>
   <dl className="mt-4 space-y-4 text-sm"><div><dt className="text-wallet-muted">Pagador · Cavos · Stellar Testnet</dt><dd className="mt-1 select-all break-all font-mono text-xs">{payer}</dd></div><div><dt className="text-wallet-muted">Operador y receptor · Freighter · Stellar Testnet</dt><dd className="mt-1 select-all break-all font-mono text-xs">{operator}</dd></div></dl>
   <p className="mt-4 text-sm leading-6 text-wallet-muted">En esta prueba Freighter también aprueba y libera. Cavos figura como plataforma y responsable de recuperación; la comisión propia de COP By es 0. Estos roles no definen todavía la operación de producción.</p>
   {view?.accounts&&<p className="mt-4 text-sm leading-6">Saldo consultado: Cavos {view.accounts.payer.usdc??"sin trustline"} USDC · Freighter {view.accounts.operator.usdc??"sin trustline USDC"}. Las firmas de Freighter usan su XLM de Testnet.</p>}
  </section>
  {view?.temporaryTreasury&&<section aria-label="Comisión temporal de Testnet" className="rounded-lg border border-wallet-border bg-wallet-card p-4 text-sm leading-6"><p className="font-semibold">Prueba con comisión temporal</p><p className="mt-2 text-wallet-muted">Al liberar, Freighter recibirá 0,997 USDC y la cuenta temporal indicada recibirá 0,003 USDC. Esta prueba valida las firmas y los movimientos en Testnet; la dirección oficial de comisión y las operaciones por la API de Trustless Work siguen pendientes.</p></section>}
  {account.status!=="ready"?<div><p className="mb-3 text-sm">Inicia sesión con tu cuenta Cavos de Testnet. Si hace falta, prepara la cuenta desde el inicio de COP By.</p><Button className={primary} onClick={()=>account.openModal()}>Entrar con Cavos</Button></div>:account.address!==payer?<p role="alert" className="text-sm text-wallet-negative">La cuenta Cavos activa no es la autorizada. Cambia a la cuenta de pagador indicada arriba.</p>:<>
   {!view&&<Button className={primary} disabled={busy} onClick={open}>Abrir prueba con Cavos</Button>}
   <Button className={outline} variant="outline" disabled={busy} onClick={connect}>{connected?"Comprobar cuenta de Freighter":"Conectar Freighter"}</Button>
   {view&&<>
    {view.blockers.length>0&&<div className="space-y-2 rounded-lg border border-wallet-border bg-wallet-card p-4 text-sm leading-6">{view.blockers.map(text=><p key={text}>{text}</p>)}<p>La preparación de Freighter puede probarse mientras el depósito continúa bloqueado.</p></div>}
    <ol aria-label="Pasos del escrow" className="space-y-3">{(Object.entries(actions) as [ProbeAction,typeof actions.trustline][]).map(([name,item])=>{const saved=view.run.steps.find(s=>s.action===name);return <li key={name} className="border-b border-wallet-border pb-3 text-sm"><span className="font-semibold">{item.title}</span><span className="mt-1 block text-wallet-muted">{saved?.state==="confirmed"?"Confirmado en Testnet":saved?.state==="submitted"?"Enviado · por confirmar":saved?.state==="signed"?"Firma guardada":saved?.state==="prepared"?"Preparado · sin firma":saved?.state==="failed"?"Requiere revisión":saved?.state==="preparing"?"Preparación pendiente":"Por hacer"}</span>{saved?.hash&&<a className="mt-1 inline-flex min-h-11 items-center break-all font-mono text-xs text-wallet-brand underline" href={link(saved.relayHash??saved.hash)} target="_blank" rel="noreferrer">Ver transacción</a>}</li>;})}</ol>
    {view.run.contractId&&<p className="break-all text-sm"><a className="inline-flex min-h-11 items-center text-wallet-brand underline" href={`https://stellar.expert/explorer/testnet/contract/${view.run.contractId}`} target="_blank" rel="noreferrer">Ver contrato en Stellar Expert</a></p>}
    {action?<section aria-labelledby="probe-step" className="space-y-4 rounded-lg border border-wallet-border bg-wallet-card p-4">
     <h2 id="probe-step" className="text-lg font-semibold">{actions[action].title}</h2><p className="text-sm leading-6 text-wallet-muted">{actions[action].description}</p>
     <p className="text-sm font-semibold">Firma: {isCavos?"Cavos · pagador":"Freighter · operador"}</p>
     {action==="fund"&&<p className="text-sm leading-6">Depósito: 1.0000000 USDC. El contrato de referencia aplica 0,3 % de comisión del protocolo al liberar; el resultado y el destinatario deben verificarse en la transacción final. COP By no cobra comisión propia.</p>}
     {view.protocolTreasury&&<details className="text-sm"><summary className="flex min-h-11 cursor-pointer items-center">{view.temporaryTreasury?"Receptor temporal de la comisión":"Cuenta de comisión del protocolo"}</summary><p className="select-all break-all font-mono text-xs">{view.protocolTreasury}</p></details>}
     {!step&&<Button className={primary} disabled={busy||(action==="fund"&&view.blockers.length>0)} onClick={prepare}>Preparar este paso</Button>}
     {step?.state==="prepared"&&<><p className="text-sm leading-6">Revisa la cuenta y la red en la ventana de firma. Cavos puede aplicar su política de confirmación sin abrir un popup adicional.</p><Button className={primary} disabled={busy||(!isCavos&&!connected)} onClick={sign}>Firmar con {isCavos?"Cavos":"Freighter"}</Button></>}
     {step?.state==="signed"&&<Button className={primary} disabled={busy} onClick={submit}>Enviar firma guardada</Button>}
     {step?.state==="submitted"&&<><p className="text-sm leading-6">El envío está pendiente. Consulta su resultado; no crees otro escrow ni vuelvas a depositar. Si falló la conexión, puedes reenviar exactamente la misma firma: su secuencia impide un segundo débito.</p><Button className={outline} variant="outline" disabled={busy} onClick={refresh}>Consultar este envío</Button><Button className={outline} variant="outline" disabled={busy} onClick={submit}>Reenviar esta misma firma</Button></>}
     {(step?.state==="failed"||step?.state==="preparing")&&<p className="text-sm leading-6 text-wallet-negative">{step.error??"El resultado de la preparación necesita revisión. Conserva esta prueba antes de intentar otra."}</p>}
     {step&&!step.signedXdr&&(step.state==="failed"||step.state==="preparing"||step.state==="prepared"&&error)&&<><p className="text-sm leading-6">Si la preparación falló o venció antes de firmar, recupera solo este borrador. La app verificará que no exista un envío y conservará la referencia de la prueba.</p><Button className={outline} variant="outline" disabled={busy} onClick={recover}>Recuperar borrador sin firma</Button></>}
    </section>:<p role="status" className="text-lg font-semibold text-wallet-brand">Recorrido confirmado en Testnet. Revisa el contrato y las transacciones antes de registrar el resultado de la prueba.</p>}
    <Button className={outline} variant="outline" disabled={busy} onClick={refresh}>Actualizar la misma prueba</Button>
   </>}
  </>}
  {busy&&<progress aria-label="Procesando el paso de Testnet" className="h-2 w-full accent-wallet-brand"/>}
  <p role="status" className="text-sm leading-6 text-wallet-muted">{message}</p>{error&&<p role="alert" className="break-words text-sm leading-6 text-wallet-negative">{error}</p>}
  {view&&<p className="break-all font-mono text-xs text-wallet-muted">Prueba: {view.run.id}</p>}
 </div>;
}
