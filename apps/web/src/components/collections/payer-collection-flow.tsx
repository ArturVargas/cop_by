"use client";
import { lazy,Suspense,useEffect,useId,useRef,useState,type FormEvent } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollectionClient,CollectionClientError,type CollectionOrderView } from "@/lib/collection-client";
import type { RampSigningWallet } from "@/lib/wallet-ramp-client";
import type { RampNetwork } from "@/lib/ramp/types";
import { walletSigningGuard } from "@/lib/wallet-signing-guard";
import type { CollectionPaymentView } from "@/lib/collections/payment-types";
import { CollectionPaymentPanel,paymentLabel } from "./collection-payment-panel";
import { CollectionPaymentReview } from "./payer-collection-review";
const CollectionCamera=lazy(()=>import("./collection-camera").then(module=>({default:module.CollectionCamera})));

export function PayerCollectionFlow({wallet,network}:{wallet:RampSigningWallet;network:RampNetwork}) {
  const id=useId(),[access,setAccess]=useState<"loading"|"enabled"|"disabled"|"error">("loading");
  const [paymentsEnabled,setPaymentsEnabled]=useState(false),[payment,setPayment]=useState<CollectionPaymentView|null>(null),[savedPayments,setSavedPayments]=useState<CollectionPaymentView[]>([]);
  const [payload,setPayload]=useState(""),[review,setReview]=useState<CollectionOrderView|null>(null),[camera,setCamera]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[now,setNow]=useState(Date.now),[attempt,setAttempt]=useState(0);
  const client=useRef<CollectionClient|null>(null),epoch=useRef(0),lock=useRef(false),signer=useRef(wallet),errorNode=useRef<HTMLParagraphElement>(null),input=useRef<HTMLTextAreaElement>(null);
  signer.current=wallet;
  const guard=useRef<()=>void>(()=>undefined);
  useEffect(()=>{
    const lease=++epoch.current,c=new CollectionClient(),signing=walletSigningGuard();client.current=c;
    guard.current=()=>{signing();if(epoch.current!==lease||signer.current.address!==wallet.address)throw new CollectionClientError("ACCOUNT_CHANGED","La cuenta cambió. Abre el cobro de nuevo.",409);};
    setReview(null);setPayment(null);setSavedPayments([]);setPaymentsEnabled(false);setPayload("");setCamera(false);setError("");setAccess("loading");setBusy(false);
    void c.capability().then(async value=>{guard.current();if(epoch.current!==lease)return;setAccess(value.enabled&&value.network===network?"enabled":"disabled");setPaymentsEnabled(value.collectionPaymentsEnabled===true);if(value.collectionPaymentsEnabled&&await c.restore(wallet.address,network)){const list=await c.payments();guard.current();if(epoch.current===lease)setSavedPayments(list.items);}}).catch(()=>{if(epoch.current===lease){setAccess("error");setError("No pudimos consultar los cobros. Revisa tu conexión y reintenta.");}});
    return()=>{epoch.current++;c.dispose();client.current=null;lock.current=false;};
  },[wallet.address,network,attempt]);
  useEffect(()=>{if(!review)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[review?.id]);
  const showError=(message:string)=>{setError(message);requestAnimationFrame(()=>errorNode.current?.focus());};
  const resolve=async(value:string)=>{
    if(lock.current||!client.current||access!=="enabled")return;
    const lease=epoch.current,c=client.current,check=guard.current;
    lock.current=true;setBusy(true);setError("");setNotice("");setCamera(false);setReview(null);
    try{
      check();await c.authenticate(signer.current,network,check);check();
      const order=await c.resolve(value);check();
      if(order.network!==network||!Number.isSafeInteger(order.expiresAt))throw new CollectionClientError("INVALID_COLLECTION_QR","El cobro no corresponde a esta red.");
      setNow(Date.now());setReview(order);
    }catch(value){if(epoch.current===lease)showError(value instanceof Error?value.message:"No pudimos consultar el cobro. Reintenta.");}
    finally{if(epoch.current===lease){lock.current=false;setBusy(false);}}
  };
  const openPayment=async(value?:CollectionPaymentView)=>{
    if(lock.current||!client.current)return;const lease=epoch.current,c=client.current,check=guard.current;
    lock.current=true;setBusy(true);setError("");
    try{check();await c.authenticate(signer.current,network,check);const next=value?await c.payment(value.id):await c.requestPayment(payload);check();setPayment(next);setReview(null);setSavedPayments(list=>[next,...list.filter(p=>p.id!==next.id)]);}
    catch(e){if(epoch.current===lease)showError(e instanceof Error?e.message:"Recupera el mismo pago antes de reintentar.");}
    finally{if(epoch.current===lease){lock.current=false;setBusy(false);}}
  };
  const recoverPayments=async()=>{
    if(lock.current||!client.current)return;const lease=epoch.current,c=client.current,check=guard.current;lock.current=true;setBusy(true);setError("");
    try{check();await c.authenticate(signer.current,network,check);const list=await c.payments();check();setSavedPayments(list.items);setNotice(list.items.length?"Pagos recuperados desde tu cuenta.":"Todavía no hay pagos de cobros guardados.");}
    catch(e){if(epoch.current===lease)showError(e instanceof Error?e.message:"No pudimos recuperar tus pagos.");}
    finally{if(epoch.current===lease){lock.current=false;setBusy(false);}}
  };
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();void resolve(payload);};
  if(access!=="enabled")return <section className="rounded-[8px] border border-wallet-border bg-wallet-card p-4">
    <h2 className="text-xl font-bold text-wallet-ink">Pagar un cobro</h2>
    <p className="mt-3 text-sm leading-6 text-wallet-muted" role="status">{access==="loading"?"Preparando la lectura del cobro…":access==="disabled"?"Los cobros están disponibles solo en el piloto de Stellar Testnet.":error}</p>
    {access==="error"&&<Button type="button" variant="outline" className="mt-4 min-h-12 w-full" onClick={()=>setAttempt(value=>value+1)}>Reintentar</Button>}
  </section>;
  return <div className="space-y-4 text-wallet-ink">
    <p className="text-xs leading-5 text-wallet-muted">Piloto en Stellar Testnet. Revisar un cobro no envía fondos.</p>
    {error&&<p ref={errorNode} tabIndex={-1} role="alert" className="rounded-[8px] border border-wallet-negative-border bg-wallet-negative-soft p-3 text-sm leading-6">{error}</p>}
    <p role="status" className={busy||notice?"text-sm leading-6 text-wallet-muted":"sr-only"}>{busy?"Confirmando acceso y consultando el cobro…":notice}</p>
    {payment&&client.current?<CollectionPaymentPanel key={payment.id+wallet.address} payment={payment} client={client.current} walletAddress={wallet.address} wallet={wallet} operator={false} guard={guard.current} onChange={next=>{setPayment(old=>!old||next.version>=old.version?next:old);setSavedPayments(list=>[next,...list.filter(p=>p.id!==next.id)]);}} onClose={()=>setPayment(null)}/>:review?<CollectionPaymentReview order={review} onPay={paymentsEnabled?()=>void openPayment():undefined} now={now} busy={busy} onRefresh={()=>void resolve(payload)} onOther={()=>{setReview(null);setPayload("");setError("");setNotice("");requestAnimationFrame(()=>input.current?.focus());}}/>:<form aria-labelledby={`${id}-title`} onSubmit={submit} className="rounded-[8px] border border-wallet-border bg-wallet-card p-4">
      <h2 id={`${id}-title`} className="text-xl font-bold">Pagar un cobro</h2>
      <p className="mt-2 text-sm leading-6 text-wallet-muted">Escanea el QR del comercio o pega su código. Verás el monto y los datos guardados antes de pagar.</p>
      {!camera?<Button type="button" variant="outline" className="mt-5 min-h-12 w-full" disabled={busy} onClick={()=>{setError("");setNotice("");setCamera(true);}}><Camera aria-hidden="true" className="mr-2 h-4 w-4"/>Escanear QR</Button>:<Suspense fallback={<div className="mt-4"><p role="status" className="text-sm text-wallet-muted">Preparando cámara…</p><Button type="button" variant="outline" className="mt-3 min-h-12 w-full" onClick={()=>setCamera(false)}>Cancelar cámara</Button></div>}><CollectionCamera onRead={value=>{setCamera(false);setPayload(value);setError("");setNotice("Código leído. Pulsa Revisar cobro para consultar sus datos.");requestAnimationFrame(()=>input.current?.focus());}} onError={message=>{setCamera(false);showError(message);}} onClose={()=>{setCamera(false);requestAnimationFrame(()=>input.current?.focus());}}/></Suspense>}
      <label htmlFor={`${id}-payload`} className="mt-5 block text-sm font-semibold">Código del cobro</label>
      <p id={`${id}-hint`} className="mt-1 text-sm leading-6 text-wallet-muted">Pega el código completo que compartió el comercio.</p>
      <textarea ref={input} id={`${id}-payload`} name="payload" rows={3} required maxLength={8192} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} aria-describedby={`${id}-hint`} disabled={busy||camera} value={payload} onChange={event=>{setPayload(event.target.value);setError("");setNotice("");}} className="mt-2 min-h-24 w-full rounded-[8px] border border-wallet-muted bg-wallet-card px-3 py-2 text-base text-wallet-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand"/>
      <p className="mt-3 text-sm leading-6 text-wallet-muted">Si hace falta, Cavos te pedirá confirmar el acceso. Esa firma no autoriza un pago.</p>
      <Button type="submit" disabled={busy||camera} className="mt-4 min-h-12 w-full bg-wallet-brand text-wallet-on-brand hover:bg-wallet-brand-hover">{busy?"Consultando cobro…":"Revisar cobro"}</Button>
    </form>}
    {!payment&&paymentsEnabled&&<Button type="button" variant="outline" className="min-h-12 w-full" disabled={busy} onClick={()=>void recoverPayments()}>Recuperar mis pagos de cobros</Button>}
    {!payment&&paymentsEnabled&&savedPayments.length>0&&<section aria-label="Pagos de cobros guardados" className="rounded-lg border border-wallet-border p-4"><h3 className="font-semibold">Tus pagos de cobros</h3><ul className="mt-3 divide-y divide-wallet-border">{savedPayments.map(p=><li key={p.id}><button type="button" className="min-h-12 w-full py-3 text-left" disabled={busy} onClick={()=>void openPayment(p)}><span className="block font-semibold">{p.merchantName} · {p.mxnAmount} MXN</span><span className="block text-sm text-wallet-muted">{paymentLabel(p)}</span></button></li>)}</ul></section>}
  </div>;
}
