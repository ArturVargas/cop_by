"use client";
import { lazy,Suspense,useEffect,useRef,useState,type RefObject } from "react";
import { AlertCircle,Check,Clock3,RotateCcw,X } from "lucide-react";
import { paymentTerminal,type WalletRampOperation } from "@/lib/wallet-ramp-client";
import type { BankPayment } from "@/lib/bank-payment-history";
import { formatTucopAmount } from "@/lib/tucop-pay-limits";
import { formatUsdcAmount } from "@/lib/format-usdc";
import { stellarTransactionUrl } from "@/lib/stellar-activity";
import type { StellarReceiptData } from "./shareable-receipt";
import { Button } from "./ui/button";

const StellarReceipt=lazy(()=>import("./stellar-receipt").then(module=>({default:module.StellarReceipt})));
export function bankConfirmationTitle(op:WalletRampOperation){
 if(op.state==="paid")return "Pago completado";
 if(op.state==="refunded")return "Fondos devueltos";
 if(op.state==="failed"||op.state==="expired")return "Pago no completado";
 if(op.state==="processing")return "Pago en camino";
 return "Pendiente de confirmación";
}
export function BankPaymentStatus({operation:op,txHash,payment}:{operation:WalletRampOperation;txHash?:string;payment?:BankPayment}) {
 const q=op.quote,paid=op.state==="paid",refunded=op.state==="refunded",failed=op.state==="failed"||op.state==="expired";
 const recipient=q?.recipientName??payment?.recipientName,currency=q?.destinationCurrency??payment?.currency,amount=q?.destinationAmount??payment?.fiatAmount,total=q?.totalAmount??payment?.total;
 const fee=q?.fees.find(value=>value.kind==="consumer")?.amount??payment?.commission;
 const Icon=paid?Check:refunded?RotateCcw:failed?AlertCircle:Clock3;
 const recorded=!!op.txHash||op.state==="funding_reported"||op.state==="processing",SendIcon=recorded?Check:Clock3;
 return <div data-receipt="bank-status" className="space-y-5">
  <div role="status" aria-live="polite"><span className={`mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full ${paid?"bg-wallet-positive-soft text-wallet-brand":failed?"bg-wallet-negative-soft text-wallet-negative":"bg-wallet-warning-soft text-wallet-ink"}`}><Icon aria-hidden="true" className="h-6 w-6"/></span>
   <h2 className="text-2xl font-bold text-wallet-ink">{bankConfirmationTitle(op)}</h2>
   <p className="mt-2 text-sm text-wallet-muted">{paid?"El proveedor confirmó el pago al destinatario.":refunded?"El proveedor confirmó la devolución de los fondos.":failed?"Revisa el estado de los fondos antes de intentar otro pago.":op.state==="processing"?"El proveedor está procesando el pago bancario. Te mostraremos aquí su confirmación.":"Recibimos tu envío de USDC. El pago bancario todavía no está confirmado."}</p>
  </div>
  {amount&&currency&&<div><p className="text-sm text-wallet-muted">{paid?"Recibió el destinatario":"Monto del pago"}</p><p className="mt-1 break-words text-3xl font-bold tabular-nums text-wallet-ink">{formatTucopAmount(amount,currency)}</p>{recipient&&<p className="mt-2 break-words text-sm font-semibold text-wallet-ink">Para {recipient}</p>}{payment?.keyMasked&&<p className="mt-1 text-sm text-wallet-muted">{payment.keyMasked}</p>}</div>}
  {!paymentTerminal(op)&&<ol aria-label="Progreso del pago" className="space-y-3 border-y border-wallet-border py-4 text-sm">
   <li className="flex items-start gap-3"><SendIcon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${recorded?"text-wallet-brand":"text-wallet-muted"}`}/><div><p className="font-semibold">Envío de USDC {recorded?"registrado":"recibido"}</p><p className="mt-1 text-wallet-muted">{op.state==="processing"?"El proveedor ya está procesando tu pago.":"Pendiente de confirmación del proveedor."}</p></div></li>
   <li className="flex items-start gap-3"><Clock3 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-wallet-muted"/><div><p className="font-semibold">Pago {currency==="MXN"?"SPEI":currency==="COP"?"Bre-B":"PIX"} al destinatario</p><p className="mt-1 text-wallet-muted">En espera de confirmación bancaria.</p></div></li>
  </ol>}
  {total&&<dl className="space-y-2 text-sm"><div className="flex justify-between gap-4"><dt className="text-wallet-muted">Total enviado</dt><dd className="text-right font-semibold tabular-nums">{formatUsdcAmount(total)} USDC</dd></div>{fee&&<div className="flex justify-between gap-4 text-xs text-wallet-muted"><dt>Comisión COP By incluida</dt><dd className="text-right tabular-nums">{formatUsdcAmount(fee)} USDC</dd></div>}</dl>}
  {q?.settlementTime&&!paymentTerminal(op)&&<p className="text-sm text-wallet-muted">Tiempo estimado: {q.settlementTime.minMinutes}–{q.settlementTime.maxMinutes} minutos después del depósito.</p>}
  <p className="text-xs text-wallet-muted">Stellar {op.network==="testnet"?"Testnet · Fondos de prueba":"Mainnet"}</p>
  {txHash&&<a href={stellarTransactionUrl(txHash)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center text-sm font-semibold text-wallet-brand underline underline-offset-4">Ver envío de USDC en Stellar Expert</a>}
  <p className="break-all text-xs text-wallet-muted">Referencia COP By: {op.id}</p>
 </div>;
}

type ConfirmationProps={open:boolean;operation:WalletRampOperation;triggerRef:RefObject<HTMLButtonElement>;txHash?:string;payment?:BankPayment;receipt:StellarReceiptData|null;busy:boolean;error:string;historyLoading:boolean;historyError:boolean;onRefresh:()=>void;onRetryReceipt:()=>void;onNew:()=>void;onClose:()=>void};
export function BankPaymentConfirmation({open,operation,triggerRef,txHash,payment,receipt,busy,error,historyLoading,historyError,onRefresh,onRetryReceipt,onNew,onClose}:ConfirmationProps){
 const dialogRef=useRef<HTMLDialogElement>(null),titleRef=useRef<HTMLHeadingElement>(null),bodyRef=useRef<HTMLDivElement>(null),terminal=paymentTerminal(operation),[visible,setVisible]=useState(false);
 useEffect(()=>{const dialog=dialogRef.current;if(!dialog)return;if(open&&!dialog.open){triggerRef.current?.focus({preventScroll:true});dialog.showModal();}else if(!open&&dialog.open)dialog.close();setVisible(open&&dialog.open);if(open){titleRef.current?.focus({preventScroll:true});if(bodyRef.current)bodyRef.current.scrollTop=0;}},[open,terminal,receipt,triggerRef]);
 return <dialog ref={dialogRef} aria-labelledby="payment-receipt-title" onClose={()=>{setVisible(false);onClose();}} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-[12px] border border-wallet-border bg-wallet-card p-0 text-wallet-ink shadow-lg backdrop:bg-wallet-ink/40">
  <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
  <div className="flex shrink-0 items-center justify-between gap-3 bg-wallet-purple px-5 py-3 text-wallet-on-brand"><h1 ref={titleRef} id="payment-receipt-title" tabIndex={-1} className="text-lg font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-on-brand">Comprobante de pago</h1><button type="button" aria-label="Cerrar comprobante" className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[8px] hover:bg-wallet-on-brand/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-wallet-on-brand" onClick={()=>dialogRef.current?.close()}><X aria-hidden="true" className="h-5 w-5"/></button></div>
  <div ref={bodyRef} data-confirmation-body className="min-h-0 space-y-5 overflow-y-auto overscroll-contain p-5">
   {error&&<p role="alert" className="rounded-[8px] bg-wallet-negative-soft p-3 text-sm text-wallet-negative">{error}</p>}
   {receipt?(open&&visible?<Suspense fallback={<p role="status" className="text-sm text-wallet-muted">Cargando comprobante…</p>}><StellarReceipt data={receipt} onDone={onNew} doneLabel="Nuevo pago"/></Suspense>:null):<>
    <BankPaymentStatus operation={operation} txHash={txHash} payment={payment}/>
    {operation.state==="paid"&&<div><p role="status" className="text-sm text-wallet-muted">{historyError?"El pago está completado. No pudimos cargar la imagen del comprobante.":historyLoading?"Preparando el comprobante para compartir…":"El pago está completado. Carga el comprobante para compartirlo."}</p><Button type="button" variant="outline" disabled={busy||historyLoading} className="mt-3 h-12 w-full" onClick={onRetryReceipt}>Reintentar comprobante</Button></div>}
    {!terminal&&<Button type="button" variant="outline" disabled={busy} onClick={onRefresh} className="h-12 w-full">{busy?"Confirmando estado…":"Consultar estado"}</Button>}
    {terminal&&<Button type="button" variant="outline" disabled={busy} onClick={onNew} className="h-12 w-full">Nuevo pago</Button>}
    <Button type="button" className="h-12 w-full" onClick={()=>dialogRef.current?.close()}>Entendido</Button>
   </>}
  </div>
  </div>
 </dialog>;
}
