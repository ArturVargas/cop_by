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


test("only prepared or submitted funds need a recovery marker; terminal results and unsigned drafts do not",()=>{
 const remember=(views as any).shouldRememberPayment;assert.equal(typeof remember,"function");
 for(const state of ["quoting","quoted","awaiting_funding","paid","failed","expired","refunded"])assert.equal(remember({...operation,state}),false,state);
 for(const state of ["processing","funding_reported"])assert.equal(remember({...operation,state}),true,state);
 assert.equal(remember({...operation,state:"awaiting_funding",fundingAttempt:{hash:"a",expiresAt:new Date().toISOString()}}),true);
 assert.equal(remember({...operation,state:"expired",fundingAttempt:{hash:"a"}}),false);
});
test("successful bank recipients are visibly separated by Bre-B, PIX and SPEI without exposing full documents",()=>{
 const List=(views as any).BankRecipients;assert.equal(typeof List,"function");
 const recipients=[{id:"cop",currency:"COP",name:"Persona Colombia",keyMasked:"***1111"},{id:"brl",currency:"BRL",name:"Pessoa Brasil",keyMasked:"***2222"},{id:"mxn",currency:"MXN",name:"Persona México",keyMasked:"***3333"}];
 const html=renderToStaticMarkup(<List recipients={recipients} busy={false} onChoose={()=>{}}/>);
 assert.match(html,/Bre-B/);assert.match(html,/PIX/);assert.match(html,/SPEI/);assert.doesNotMatch(html,/Próximamente/);assert.match(html,/Persona México/);
 assert.ok(html.indexOf("Persona Colombia")<html.indexOf("PIX"));assert.ok(html.indexOf("Pessoa Brasil")>html.indexOf("PIX"));
 assert.match(html,/type="button"/);assert.doesNotMatch(html,/documentNumber|52998224725/);
});
