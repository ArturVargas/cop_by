import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import * as views from "./stellar-spend-view";
import { BankPaymentStatus } from "./bank-payment-confirmation";
const operation:any={id:"id",provider:"tucop",state:"processing",network:"testnet",quote:{sourceAmount:"5",destinationAmount:"25",destinationCurrency:"BRL",totalAmount:"5.025",fees:[{kind:"consumer",amount:"0.025",currency:"USDC",label:"COP By"}],expiresAt:new Date(Date.now()+120000).toISOString(),canFund:false}};
test("a bank confirmation separates the USDC send from the pending fiat payment",()=>{
 const html=renderToStaticMarkup(<BankPaymentStatus operation={{...operation,state:"funding_reported"}} txHash={"a".repeat(64)}/>);
 assert.match(html,/Pendiente de confirmación/);assert.match(html,/25,00 BRL/);assert.match(html,/5,025/);
 assert.match(html,/El pago bancario todavía no está confirmado/);assert.doesNotMatch(html,/Pago completado|Recibió el destinatario/);
 assert.match(html,new RegExp("/tx/"+"a".repeat(64)));
});
test("processing confirmation says the payout is on its way and canonical completion is immediately visible",()=>{
 const pending=renderToStaticMarkup(<BankPaymentStatus operation={operation}/>);assert.match(pending,/Pago en camino/);assert.doesNotMatch(pending,/Pago completado/);
 const paid=renderToStaticMarkup(<BankPaymentStatus operation={{...operation,state:"paid"}}/>);assert.match(paid,/Pago completado/);assert.match(paid,/Recibió el destinatario/);
 const failed=renderToStaticMarkup(<BankPaymentStatus operation={{...operation,state:"failed"}}/>);assert.match(failed,/Pago no completado/);assert.doesNotMatch(failed,/Pago en camino|USDC enviados/);
});
test("wallet signing and Stellar submission have separate immediate feedback before the confirmation dialog",()=>{
 for(const [sendPhase,text] of [["preparing","Preparando tu pago"],["signing","Confirma el envío en tu wallet"],["submitting","Enviando USDC a Stellar"]]){
  const View=views.SpendOperationView as any;const html=renderToStaticMarkup(<View operation={{...operation,state:"awaiting_funding",quote:{...operation.quote,canFund:true}}} sendPhase={sendPhase} busy={true} now={Date.now()} onSend={()=>{}} onNew={()=>{}} onRefresh={()=>{}} onAccept={()=>{}}/>);
  assert.ok(html.includes(text));assert.doesNotMatch(html,/Pago completado|<dialog/);
 }
});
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
test("payment method selector exposes three native exclusive choices with country flags",()=>{
 const Selector=(views as any).PaymentMethodSelector;assert.equal(typeof Selector,"function");
 const html=renderToStaticMarkup(<Selector id="method" currency="COP" disabled={false} onChange={()=>{}}/>);
 assert.match(html,/<legend[^>]*>Forma de pago<\/legend>/);assert.equal((html.match(/type="radio"/g)||[]).length,3);
 assert.match(html,/Brasil/);assert.match(html,/Colombia/);assert.match(html,/México/);assert.match(html,/🇧🇷/);assert.match(html,/🇨🇴/);assert.match(html,/🇲🇽/);
 assert.match(html.match(/<input(?=[^>]*value="COP")[^>]*>/)![0],/checked=""/);assert.doesNotMatch(html,/role="tab"/);
});
test("saved recipients show only the selected payment method and an explicit new recipient action",()=>{
 const List=(views as any).BankRecipients;
 const recipients=[{id:"cop",currency:"COP",name:"Persona Colombia",keyMasked:"***1111"},{id:"brl",currency:"BRL",name:"Pessoa Brasil",keyMasked:"***2222"},{id:"mxn",currency:"MXN",name:"Persona México",keyMasked:"***3333"}];
 for(const currency of ["COP","BRL","MXN"]){
  const html=renderToStaticMarkup(<List recipients={recipients} currency={currency} selectedId={currency.toLowerCase()} busy={false} onChoose={()=>{}} onNew={()=>{}}/>);
  const shown=recipients.find(r=>r.currency===currency)!;assert.ok(html.includes(shown.name));assert.ok(html.includes(shown.keyMasked));
  for(const hidden of recipients.filter(r=>r.currency!==currency))assert.ok(!html.includes(hidden.name));
  assert.match(html,/Nuevo destinatario/);assert.match(html,/aria-pressed="true"/);assert.doesNotMatch(html,/<details|<summary|documentNumber/);
 }
 const empty=renderToStaticMarkup(<List recipients={[]} currency="MXN" busy={false} onChoose={()=>{}} onNew={()=>{}}/>);assert.match(empty,/SPEI/);assert.match(empty,/Nuevo destinatario/);
});
