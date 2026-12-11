"use client";
import { useEffect,useRef } from "react";
import { Button } from "@/components/ui/button";
import { formatCollectionMxn } from "@/lib/collection-format";
import type { CollectionOrderView } from "@/lib/collection-client";

export function CollectionPaymentReview({order,now,busy,onRefresh,onOther,onPay}:{order:CollectionOrderView;now:number;busy:boolean;onRefresh:()=>void;onOther:()=>void;onPay?:()=>void}) {
  const heading=useRef<HTMLHeadingElement>(null);
  const expired=order.expiresAt<=now,closed=!["open","reserved"].includes(order.state);
  useEffect(()=>{heading.current?.focus();},[order.id]);
  return <section className="rounded-[8px] border border-wallet-border bg-wallet-card p-4 text-wallet-ink" aria-label="Revisión del cobro">
    <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">{expired?"Cobro vencido":closed?"Cobro no disponible":"Revisar cobro"}</h2>
    <p className="mt-4 break-words text-lg font-semibold">{order.merchantName}</p>
    <p className="mt-1 break-words text-3xl font-bold tabular-nums">{formatCollectionMxn(order.mxnAmount)} <span className="text-base font-semibold">MXN</span></p>
    <p className="mt-2 break-words text-sm leading-6 text-wallet-muted">{order.concept}</p>
    <dl className="mt-5 space-y-3 text-sm">
      <div className="flex flex-wrap justify-between gap-2"><dt className="text-wallet-muted">El comercio recibe</dt><dd className="font-semibold">{order.mode==="USDC"?"USDC en su wallet":"MXN en su cuenta"}</dd></div>
      <div className="flex flex-wrap justify-between gap-2"><dt className="text-wallet-muted">Red</dt><dd>Stellar Testnet</dd></div>
      <div className="flex flex-wrap justify-between gap-2"><dt className="text-wallet-muted">Vigencia</dt><dd>{new Date(order.expiresAt).toLocaleString("es-MX",{dateStyle:"short",timeStyle:"short"})}</dd></div>
    </dl>
    {expired||closed?<p role="status" className="mt-5 text-sm leading-6 text-wallet-negative">Este cobro ya no está disponible para pagar. Pide al comercio un nuevo QR.</p>:<>
      <dl className="mt-5 space-y-3 border-t border-wallet-border pt-5 text-sm">
        <div className="flex flex-wrap justify-between gap-2"><dt className="text-wallet-muted">Equivalente en USDC</dt><dd>Por cotizar</dd></div>
        <div className="flex flex-wrap justify-between gap-2"><dt className="text-wallet-muted">Comisiones externas</dt><dd>Por confirmar</dd></div>
        <div className="flex flex-wrap justify-between gap-2 font-semibold"><dt>Total a pagar en USDC</dt><dd>Aún no disponible</dd></div>
      </dl>
      <p className="mt-4 text-sm leading-6 text-wallet-muted">Esta es una revisión del cobro. Antes de pagar verás la cotización y todos los costos. {onPay?"Solicitarla reserva este cobro para tu cuenta; todavía no envía USDC.":"El envío de USDC todavía no está habilitado."}</p>
      {onPay&&<Button type="button" className="mt-4 min-h-12 w-full bg-wallet-brand text-wallet-on-brand hover:bg-wallet-brand-hover" disabled={busy} onClick={onPay}>Solicitar cotización para pagar</Button>}
    </>}
    <p className="mt-5 text-xs text-wallet-muted">Referencia del cobro</p><p className="mt-1 select-all break-all font-mono text-xs">{order.id}</p>
    {!expired&&!closed&&<Button type="button" variant="outline" className="mt-5 min-h-12 w-full" disabled={busy} onClick={onRefresh}>Actualizar cobro</Button>}
    <Button type="button" className="mt-3 min-h-12 w-full bg-wallet-brand text-wallet-on-brand hover:bg-wallet-brand-hover" disabled={busy} onClick={onOther}>Leer otro QR</Button>
  </section>;
}
