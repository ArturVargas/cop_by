"use client";
import { useId } from "react";
import { create } from "qrcode";

export function CollectionQrImage({payload,amount}:{payload:string;amount:string}) {
  const id=useId();let modules;
  try { modules=create(payload,{errorCorrectionLevel:"M"}).modules; }
  catch { return <p role="alert" className="text-sm text-wallet-negative">No pudimos dibujar el QR. Puedes copiar el código o volver a tus cobros.</p>; }
  const side=modules.size+8;
  let path="";
  for(let row=0;row<modules.size;row++)for(let column=0;column<modules.size;column++)if(modules.get(row,column))path+=`M${column+4} ${row+4}h1v1h-1z`;
  return <svg role="img" aria-labelledby={id} viewBox={`0 0 ${side} ${side}`} width={256} height={256} shapeRendering="crispEdges" className="mx-auto block h-auto w-full max-w-[256px]">
    <title id={id}>QR del cobro de {amount} MXN</title><rect width={side} height={side} fill="#fff"/><path d={path} fill="#000"/>
  </svg>;
}
