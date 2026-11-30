import { Button } from "./ui/button";
import type { RampDestination,WalletRampOperation } from "@/lib/wallet-ramp-client";
import { paymentTerminal } from "@/lib/wallet-ramp-client";
const titles:Record<string,string>={quoting:"Cotización en proceso",quoted:"Revisa la cotización",awaiting_funding:"Revisa el depósito",funding_reported:"Envío de USDC reportado",processing:"Pago en proceso",paid:"Pago completado",refunded:"Fondos devueltos",expired:"Pago vencido",failed:"No se completó el pago",needs_attention:"Estamos verificando el pago"};
export function canStartNewPayment(saved:boolean,operation:WalletRampOperation|null){return !saved||!!operation&&paymentTerminal(operation);}
export function SpendHolderDetails({destination,amount,currency}:{destination:Pick<RampDestination,"holder"|"keyMasked">;amount:string;currency:string}){
 return <dl className="space-y-3 text-sm text-wallet-ink"><div><dt className="text-wallet-muted">Titular</dt><dd className="mt-1 break-words font-semibold">{destination.holder?.name??"Verificación pendiente"}</dd></div>{destination.holder?.bank&&<div><dt className="text-wallet-muted">Entidad</dt><dd>{destination.holder.bank}</dd></div>}{destination.holder?.documentLast4&&<div><dt className="text-wallet-muted">Documento · últimos 4 dígitos</dt><dd>{destination.holder.documentLast4}</dd></div>}{destination.keyMasked&&<div><dt className="text-wallet-muted">Llave</dt><dd className="break-all">{destination.keyMasked}</dd></div>}<div><dt className="text-wallet-muted">Recibirá</dt><dd className="font-semibold tabular-nums">{amount} {currency}</dd></div></dl>;
}
export function SpendOperationView({operation:op,busy,now,onAccept,onSend,onRefresh,onNew,submissionPending=false}:{operation:WalletRampOperation;submissionPending?:boolean;busy:boolean;now:number;onAccept:()=>void;onSend:()=>void;onRefresh:()=>void;onNew:()=>void}){
 submissionPending=submissionPending&&!paymentTerminal(op);
 const q=op.quote,attempt=op.fundingAttempt,terminal=paymentTerminal(op),expired=!!q&&Date.parse(q.expiresAt)<=now;
 const canRetry=!!attempt&&Date.parse(attempt.expiresAt)>now+5000&&op.state==="awaiting_funding";
 return <section aria-labelledby="payment-review-title" className="space-y-5">
  <div><h2 id="payment-review-title" tabIndex={-1} className="text-xl font-bold text-wallet-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand">{submissionPending?"Envío pendiente de registrar":attempt&&op.state==="awaiting_funding"?"Envío preparado":titles[op.state]??"Estado del pago"}</h2>
   <p className="mt-2 text-sm text-wallet-muted" role="status">{submissionPending?"La firma se envió al servicio de red. Falta registrar el resultado: consulta el estado antes de repetir el pago.":op.state==="paid"?"El proveedor confirmó el pago al destinatario.":op.state==="refunded"?"El proveedor confirmó la devolución de USDC a la cuenta de origen.":op.state==="processing"?"El proveedor está procesando el pago bancario. Consulta aquí su confirmación.":op.state==="funding_reported"?"El envío se reportó. Esperamos la confirmación del proveedor; todavía no es un pago bancario completado.":attempt?"Si se interrumpió la conexión, puedes consultar el estado o reintentar la misma transacción. No se prepara un segundo envío.":op.state==="quoted"?"Al continuar se prepara el pago. Todavía no se envía USDC.":op.state==="awaiting_funding"?"Comprueba el monto y el destinatario antes de autorizar el envío en tu wallet.":"Consulta el estado antes de volver a pagar."}</p>
  </div>
  {q&&<dl className="divide-y divide-wallet-border text-sm">
   {q.recipientName&&<div className="flex justify-between gap-4 py-3"><dt className="text-wallet-muted">Destinatario</dt><dd className="break-words text-right font-semibold text-wallet-ink">{q.recipientName}</dd></div>}
   <div className="flex justify-between gap-4 py-3"><dt className="text-wallet-muted">{op.state==="paid"?"Recibió":"Recibirá"}</dt><dd className="text-right font-semibold tabular-nums text-wallet-ink">{q.destinationAmount} {q.destinationCurrency}</dd></div>
   <div className="flex justify-between gap-4 py-3"><dt className="text-wallet-muted">Depósito</dt><dd className="text-right tabular-nums text-wallet-ink">{q.sourceAmount} USDC</dd></div>
   {q.fees.filter(f=>f.kind==="consumer").map(f=><div key={f.kind} className="flex justify-between gap-4 py-3"><dt className="text-wallet-muted">Comisión COP By</dt><dd className="text-right tabular-nums text-wallet-ink">{f.amount} USDC</dd></div>)}
   <div className="flex justify-between gap-4 py-3 text-base font-bold text-wallet-ink"><dt>{op.state==="paid"?"Total descontado":"Total a descontar"}</dt><dd className="text-right tabular-nums">{q.totalAmount} USDC</dd></div>
  </dl>}
  {q?.settlementTime&&!terminal&&<p className="text-sm text-wallet-muted">Tiempo estimado después del depósito: {q.settlementTime.minMinutes}–{q.settlementTime.maxMinutes} min.</p>}
  {q?.funding?.kind==="stellar_payment"&&<details className="text-sm text-wallet-muted"><summary className="min-h-11 cursor-pointer py-3 font-semibold text-wallet-ink">Detalles del depósito Stellar</summary><dl className="space-y-2 break-all"><dt>Red</dt><dd>{q.funding.network}</dd><dt>Cuenta</dt><dd className="font-mono text-xs">{q.funding.memolessDestination??q.funding.destination}</dd><dt>Memo de referencia</dt><dd className="font-mono">{q.funding.memo}</dd></dl></details>}
  {op.state==="quoted"&&expired&&<p className="text-sm text-wallet-negative" role="status">La cotización venció. Solicita otra antes de continuar.</p>}
  {attempt&&!canRetry&&op.state==="awaiting_funding"&&<p className="text-sm text-wallet-negative" role="status">El envío preparado ya no puede firmarse. Consulta el estado y contacta a soporte si sigue pendiente.</p>}
  <div className="space-y-3">
   {op.state==="quoted"&&!expired&&<Button disabled={busy} onClick={onAccept} className="h-12 w-full">{busy?"Preparando pago…":"Preparar pago"}</Button>}
   {!submissionPending&&op.state==="awaiting_funding"&&(q?.canFund||canRetry)&&<Button disabled={busy} onClick={onSend} className="h-12 w-full">{busy?"Confirmando envío…":canRetry?"Reintentar el mismo envío":`Firmar y enviar ${q?.totalAmount} USDC`}</Button>}
   {op.state==="needs_attention"&&q&&!attempt&&<Button disabled={busy} onClick={onAccept} className="h-12 w-full">Recuperar el mismo pago</Button>}
   {!terminal&&<Button variant="outline" disabled={busy} onClick={onRefresh} className="h-12 w-full">Consultar estado</Button>}
   {(terminal||op.state==="quoted"&&expired)&&<Button disabled={busy} onClick={onNew} className="h-12 w-full">{op.state==="quoted"?"Solicitar otra cotización":"Nuevo pago"}</Button>}
  </div>
  <p className="break-all text-xs text-wallet-muted">Referencia COP By: {op.id}</p>
 </section>;
}
