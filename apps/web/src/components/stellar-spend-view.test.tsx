import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import * as views from "./stellar-spend-view";
const operation:any={id:"id",provider:"tucop",state:"processing",network:"testnet",quote:{sourceAmount:"5",destinationAmount:"25",destinationCurrency:"BRL",totalAmount:"5.025",fees:[{kind:"consumer",amount:"0.025",currency:"USDC",label:"COP By"}],expiresAt:new Date(Date.now()+120000).toISOString(),canFund:false}};
test("spend review names exact debit and distinguishes pending settlement from paid",()=>{
 const View=(views as any).SpendOperationView;assert.equal(typeof View,"function","payment review view must exist");const actions={onAccept:()=>{},onSend:()=>{},onRefresh:()=>{},onNew:()=>{},busy:false,now:Date.now()};
 const pending=renderToStaticMarkup(<View operation={operation} {...actions}/>);assert.match(pending,/Pago en proceso/);assert.doesNotMatch(pending,/Pago completado/);assert.match(pending,/5\.025/);assert.match(pending,/0\.025/);
 const paid=renderToStaticMarkup(<View operation={{...operation,state:"paid"}} {...actions}/>);assert.match(paid,/Pago completado/);assert.doesNotMatch(paid,/Firmar y enviar/);
 const ready=renderToStaticMarkup(<View operation={{...operation,state:"awaiting_funding",quote:{...operation.quote,canFund:true}}} {...actions}/>);assert.match(ready,/Firmar y enviar 5\.025 USDC/);
});

test("an unresolved saved payment blocks a new form, and holder confirmation displays document last four",()=>{
 const allowed=(views as any).canStartNewPayment;assert.equal(typeof allowed,"function");assert.equal(allowed(true,null),false);assert.equal(allowed(false,null),true);assert.equal(allowed(true,operation),false);assert.equal(allowed(true,{...operation,state:"paid"}),true);
 const Holder=(views as any).SpendHolderDetails;assert.equal(typeof Holder,"function");const html=renderToStaticMarkup(<Holder destination={{holder:{name:"Recipient",documentLast4:"4725"},keyMasked:"***",currency:"BRL"}} amount="25" currency="BRL"/>);assert.match(html,/4725/);assert.match(html,/Documento/);
});
test("a signed send awaiting its report does not claim reported status or invite another signature",()=>{
 const View=(views as any).SpendOperationView;const html=renderToStaticMarkup(<View operation={{...operation,state:"awaiting_funding",quote:{...operation.quote,canFund:true}}} submissionPending={true} busy={false} now={Date.now()} onAccept={()=>{}} onSend={()=>{}} onRefresh={()=>{}} onNew={()=>{}}/>);
 assert.match(html,/Envío pendiente de registrar/);assert.doesNotMatch(html,/Firmar y enviar/);assert.doesNotMatch(html,/Envío de USDC reportado/);
});

test("canonical failure and expiry override a pending local report notice",()=>{
 const View=(views as any).SpendOperationView;
 for(const state of ["failed","expired"]){const html=renderToStaticMarkup(<View operation={{...operation,state}} submissionPending={true} busy={false} now={Date.now()} onAccept={()=>{}} onSend={()=>{}} onRefresh={()=>{}} onNew={()=>{}}/>);assert.doesNotMatch(html,/Envío pendiente de registrar/);assert.match(html,state==="failed"?/No se completó el pago/:/Pago vencido/);}
});
