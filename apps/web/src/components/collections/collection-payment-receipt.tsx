"use client";
import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {createReceiptImageBlob,downloadReceiptFile,shareReceiptFile} from "@/lib/receipt-share";
import type {CollectionPaymentView} from "@/lib/collections/payment-types";
import {formatCollectionMxn} from "@/lib/collection-format";
export function CollectionPaymentReceipt({payment:p}:{payment:CollectionPaymentView}){
 const ref=useRef<HTMLDivElement>(null),[image,setImage]=useState<Blob|null>(null),[feedback,setFeedback]=useState(""),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setImage(null);setFailed(false);if(ref.current)void createReceiptImageBlob(ref.current).then(blob=>{if(active)setImage(blob);}).catch(()=>{if(active){setFeedback("No pudimos preparar la imagen del comprobante.");setFailed(true);}});return()=>{active=false;};},[p.id,p.state,retry]);
 const share=async()=>{if(!image)return;try{const result=await shareReceiptFile(image,"png");setFeedback(result==="shared"?"Comprobante compartido.":"Comprobante descargado.");}catch(e){if(!(e instanceof Error&&e.name==="AbortError"))setFeedback("No se pudo compartir. Puedes descargar la imagen.");}};
 if(p.state!=="paid"||!p.quote)return null;
 return <div className="space-y-3"><div ref={ref} data-receipt="collection" className="mx-auto w-full max-w-[360px] overflow-hidden rounded-2xl border border-wallet-border bg-wallet-card text-wallet-ink">
  <p className="bg-[#171719] px-4 py-3 text-sm font-semibold text-white">COP By · Comprobante del cobro</p>
  <div className="p-4 [overflow-wrap:anywhere]">
  <h3 className="inline-block rounded-full bg-[#def4e9] px-3 py-1 text-sm font-bold text-[#086844]">Pago completado</h3><p className="mt-3 break-words font-semibold">{p.merchantName}</p><p className="mt-2 text-3xl font-semibold tracking-tight text-wallet-purple">{formatCollectionMxn(p.mxnAmount)} MXN</p><p className="mt-2 text-sm">{p.mode==="MXN"?"Recepción bancaria confirmada manualmente por el operador.":`${p.quote.principalUsdc} USDC recibidos por el comercio.`}</p>
  <dl className="cash-costs mt-5 space-y-2 text-sm"><div className="flex justify-between gap-3"><dt>Comisión del escrow</dt><dd>{p.quote.protocolFeeUsdc} USDC</dd></div><div className="flex justify-between gap-3"><dt>{p.quote.operatorFeeBps===undefined?"Costo bancario histórico":`Operador (${p.quote.operatorFeeBps/100} %)`}</dt><dd>{p.quote.bankFeeUsdc} USDC</dd></div><div className="flex justify-between gap-3"><dt>Comisión COP By</dt><dd>0 USDC</dd></div><div className="cash-total flex justify-between gap-3 font-bold"><dt>Total del pagador</dt><dd>{p.quote.grossUsdc} USDC</dd></div></dl>
  {p.completedAt&&<p className="mt-4 text-sm">{new Date(p.completedAt).toLocaleString("es-MX")}</p>}
  <p className="mt-5 text-xs leading-5 text-wallet-muted">Stellar Testnet · Comisión temporal · Fondos de prueba</p><p className="mt-2 break-all font-mono text-xs">{p.orderId}</p><p className="mt-2 break-all font-mono text-xs">{p.transactions.find(t=>t.action==="release")?.hash}</p>
 </div></div><Button type="button" className="min-h-12 w-full bg-wallet-purple text-wallet-on-brand hover:bg-wallet-purple-hover" disabled={!image} onClick={()=>void share()}>{image?"Compartir comprobante":"Preparando comprobante…"}</Button><Button type="button" variant="outline" className="min-h-12 w-full" disabled={!image} onClick={()=>{if(image)try{downloadReceiptFile(image,"png");setFeedback("Comprobante descargado.");}catch{setFeedback("No se pudo descargar. Reintenta.");}}}>Descargar imagen</Button>{failed&&<Button type="button" variant="outline" className="min-h-12 w-full" onClick={()=>setRetry(v=>v+1)}>Reintentar comprobante</Button>}<p role="status" className="text-sm text-wallet-muted">{feedback}</p></div>;
}
