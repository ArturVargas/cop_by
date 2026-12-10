import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CollectionPaymentReview } from "./payer-collection-review";
import type { CollectionOrderView } from "@/lib/collection-client";

const order:CollectionOrderView={id:"80ff7472-4d9e-4693-a6a4-abd41bc923af",merchantName:"Café del Parque",mode:"USDC",network:"testnet",mxnAmount:"100.25",concept:"Desayuno",state:"open",version:0,createdAt:1000,expiresAt:900000,fundingEnabled:false};
const actions={busy:false,onRefresh:()=>{},onOther:()=>{}};
test("collection review shows merchant terms and unquoted costs without offering a payment signature",()=>{
  const html=renderToStaticMarkup(<CollectionPaymentReview order={order} now={2000} {...actions}/>);
  assert.match(html,/Café del Parque/);assert.match(html,/100\.25/);assert.match(html,/Desayuno/);assert.match(html,/USDC en su wallet/);assert.match(html,/Stellar Testnet/);assert.match(html,/Por cotizar/);assert.match(html,/Por confirmar/);assert.match(html,/Aún no disponible/);
  assert.doesNotMatch(html,/Firmar y|Confirmar pago|Pagar ahora|0\.00 USDC|Pago completado/);
  assert.match(html,/80ff7472-4d9e-4693-a6a4-abd41bc923af/);
});
test("expired or closed collections are marked unavailable even if a stale response says funding is enabled",()=>{
  for(const value of [{...order,expiresAt:1000},{...order,state:"cancelled" as const}]){
    const html=renderToStaticMarkup(<CollectionPaymentReview order={{...value,fundingEnabled:true} as unknown as CollectionOrderView} now={2000} {...actions}/>);
    assert.match(html,/Cobro vencido|Cobro no disponible/);assert.doesNotMatch(html,/Firmar|Pagar ahora|Confirmar pago/);
  }
  const fiat=renderToStaticMarkup(<CollectionPaymentReview order={{...order,mode:"MXN"}} now={2000} {...actions}/>);
  assert.match(fiat,/MXN en su cuenta/);
});
