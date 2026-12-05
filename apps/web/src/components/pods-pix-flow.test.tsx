import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PodsOperationView, PodsPixFlow, safePodsVerificationLink } from "./pods-pix-flow";

const operation:any={id:"op",provider:"pods",version:1,state:"processing",network:"mainnet",providerStatus:"fulfilled",quote:{reviewRevision:"r",sourceAmount:"5.1234567",totalAmount:"5.1234567",destinationAmount:"25.12",destinationCurrency:"BRL",fees:[{kind:"network",label:"Comisión de red del proveedor",amount:"0.0123456",currency:"USDC"},{kind:"service",label:"Servicio",amount:"0.12",currency:"BRL"}],funding:{kind:"stellar_xdr",networkFee:"0.00001"},expiresAt:new Date(Date.now()+60000).toISOString()}};
const actions={busy:false,now:Date.now(),submissionPending:false,onAccept:()=>{},onSend:()=>{},onRefresh:()=>{},onNew:()=>{}};
test("Pods review preserves gross debit and every fee currency without claiming fulfilled is paid",()=>{
 const html=renderToStaticMarkup(<PodsOperationView operation={operation} {...actions}/>);
 assert.match(html,/PIX solicitado/);assert.match(html,/comprobante pendiente/);assert.doesNotMatch(html,/PIX confirmado/);assert.match(html,/5\.1234567 USDC/);assert.match(html,/25\.12 BRL/);assert.match(html,/0\.0123456 USDC/);assert.match(html,/0\.12 BRL/);assert.match(html,/0\.00001 XLM/);
 assert.doesNotMatch(html,/5\.1358023|Firmar y enviar/);
 const paid=renderToStaticMarkup(<PodsOperationView operation={{...operation,state:"paid",receiptId:"pix-receipt"}} {...actions}/>);assert.match(paid,/PIX confirmado/);assert.match(paid,/pix-receipt/);
});
test("a prepared or locally submitted Pods payment cannot be discarded or signed twice",()=>{
 const op={...operation,state:"awaiting_funding",fundingAttempt:{hash:"a",expiresAt:new Date(Date.now()+60000).toISOString()},quote:{...operation.quote,canFund:false}};
 const uncertain=renderToStaticMarkup(<PodsOperationView operation={op} {...actions} submissionPending/>);assert.match(uncertain,/Consultar estado/);assert.doesNotMatch(uncertain,/Reintentar el mismo envío|Firmar y enviar|Descartar|Nuevo pago/);
 const prepared=renderToStaticMarkup(<PodsOperationView operation={op} {...actions}/>);assert.match(prepared,/Reintentar el mismo envío/);assert.doesNotMatch(prepared,/Descartar/);
});
test("invoice-settled fees are disclosed as paid by COP By rather than charged to the wallet",()=>{
 const op={...operation,quote:{...operation.quote,fees:[...operation.quote.fees,{kind:"sponsor",label:"Comisión patrocinada",amount:"0.01",currency:"USDC",feeSettlement:"invoice"}]}};
 const html=renderToStaticMarkup(<PodsOperationView operation={op} {...actions}/>);
 assert.match(html,/Facturada a COP By; no se descuenta de tu saldo/);assert.match(html,/0\.01 USDC/);assert.match(html,/Tus comisiones ya están reflejadas/);
 assert.doesNotMatch(html,/Las comisiones del proveedor ya están reflejadas/);
});
test("Pods starts with wallet authentication and accepts only HTTPS hosted verification links",()=>{
 const html=renderToStaticMarkup(<PodsPixFlow wallet={{address:"G",signMessage:async()=>({curve:"ed25519",publicKey:"G",signature:new Uint8Array()}),signXdr:async()=>""} as any} onBalance={async()=>{}}/>);
 assert.match(html,/Conectar con Pods/);assert.doesNotMatch(html,/name="cpf"|name="pixKey"/);
 assert.equal(safePodsVerificationLink("javascript:alert(1)"),null);assert.equal(safePodsVerificationLink("http://example.test"),null);assert.equal(safePodsVerificationLink("https://example.test/verify"),"https://example.test/verify");
});

test("only an unfunded Pods operation without a quote can leave needs_attention",()=>{
 const op={...operation,state:"needs_attention",quote:null};
 assert.match(renderToStaticMarkup(<PodsOperationView operation={op} {...actions}/>),/Descartar borrador/);
 for(const state of ["quoting","funding_reported","processing"]){assert.doesNotMatch(renderToStaticMarkup(<PodsOperationView operation={{...op,state}} {...actions}/>),/Descartar borrador/);}
 assert.doesNotMatch(renderToStaticMarkup(<PodsOperationView operation={{...op,quote:operation.quote}} {...actions}/>),/Descartar borrador/);
 assert.doesNotMatch(renderToStaticMarkup(<PodsOperationView operation={{...op,fundingAttempt:{hash:"a"}}} {...actions}/>),/Descartar borrador/);
 assert.doesNotMatch(renderToStaticMarkup(<PodsOperationView operation={op} {...actions} submissionPending/>),/Descartar borrador/);
 assert.doesNotMatch(renderToStaticMarkup(<PodsOperationView operation={op} {...actions} preparationPending/>),/Descartar borrador/);
});
