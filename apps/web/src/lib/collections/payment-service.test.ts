import test from "node:test";
import assert from "node:assert/strict";
import {createHmac,randomUUID} from "node:crypto";
import {Keypair} from "@stellar/stellar-sdk";
import {RampCodec} from "../ramp/codec";
import {collectionSqlite} from "./sqlite.fixture";
import {D1CollectionRepository} from "./repository";
import {CollectionService} from "./service";
import {newPayment,CollectionPaymentRepository} from "./payment-repository";
import {CollectionPayments,collectionPaymentConfig,type PaymentConfig} from "./payment-service";
import {parseMarketReference} from "./pricing";
import {PROBE_ISSUER} from "./escrow-probe";
import {handleCollectionRequest} from "./api";
import {recordPeyPayment} from "./pey/webhook";
async function fixture(mode:"USDC"|"MXN"="USDC",amount="100"){
 const f=collectionSqlite(),codec=new RampCodec(Buffer.alloc(32,18).toString("base64")),orders=new D1CollectionRepository(f.db,codec),setup=new CollectionService(orders,codec);
 const merchant={address:Keypair.random().publicKey(),network:"testnet" as const},payer=Keypair.random().publicKey(),operator=Keypair.random().publicKey(),admin=Keypair.random().publicKey();
 const profile=await setup.createMerchant(merchant,{name:"Tienda",defaultMode:mode});
 if(mode==="MXN"){
  const bank={id:randomUUID(),merchantId:profile.id,owner:`wallet_testnet_${merchant.address}`,requestHash:"test-bank",input:{alias:"Caja",name:"Merchant",clabe:"032180000118359719",entity:"PERSON" as const},providerId:null,codiStatus:null,checkedAt:null,state:"registering" as const,version:0,updatedAt:Date.now()};
  await orders.insertBank(bank);await orders.saveBank({...bank,providerId:"01ARZ3NDEKTSV4RRFFQ69G5FAV",state:"registered",codiStatus:"ACTIVE",checkedAt:Date.now(),version:1},0);
 }
 const order=await setup.createOrder(merchant,"service-payment-test",{mxnAmount:amount,concept:"Venta",expiresInMinutes:15,merchantVersion:0});
 const repo=new CollectionPaymentRepository(f.db,codec,orders);let now=Date.now();
 const config:PaymentConfig={payer:admin,operator,operatorAccount:admin,apiKey:"fixture",treasury:admin,temporaryTreasury:true,wasmHash:"a".repeat(64),factoryWasmHash:"b".repeat(64)};
 const qr={resolve:async()=>orders.order(order.id),refreshBank:async()=>orders.bank(order.owner),createFundedQr:async()=>({id:"first-qr",qrString:"first-code"}),assertBankQrUnpaid:async(_id:string)=>{}};
 const io={account:async(id:string)=>({id,balances:[{asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:PROBE_ISSUER,is_authorized:true,balance:"50"},{asset_type:"native",asset_code:"",asset_issuer:"",is_authorized:true,balance:"5"}],thresholds:{},signers:[]})};
 const payments=new CollectionPayments(repo,orders,qr as any,config,async()=>parseMarketReference({"usd-coin":{mxn:20,last_updated_at:Math.floor(now/1000)}},now),()=>now,io as any);
 return{...f,qr,setup,orders,repo,payments,order,payer,merchant,admin,operator,io,advance:(ms:number)=>{now+=ms;}};
}
test("collection payments require the local probe or the configured CoDi Testnet host",()=>{
 const payer=Keypair.random().publicKey(),operator=Keypair.random().publicKey();
 const env={NODE_ENV:"development",NEXT_PUBLIC_CAVOS_NETWORK:"testnet",ESCROW_TESTNET_ENABLED:"true",COLLECTION_PAYMENTS_TESTNET_ENABLED:"true",ESCROW_TESTNET_PAYER:payer,ESCROW_TESTNET_OPERATOR:operator,ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT:payer,ESCROW_TESTNET_WASM_HASH:"a".repeat(64),ESCROW_TESTNET_FACTORY_WASM_HASH:"b".repeat(64),TRUSTLESS_WORK_TESTNET_API_KEY:"fixture"};
 assert.equal(collectionPaymentConfig(env,"http://localhost:3000").operatorAccount,payer);
 for(const change of [{NODE_ENV:"production"},{NEXT_PUBLIC_CAVOS_NETWORK:"mainnet"},{COLLECTION_PAYMENTS_TESTNET_ENABLED:"false"},{ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT:""}])assert.throws(()=>collectionPaymentConfig({...env,...change},"http://localhost:3000"));
 const host="https://codi.copby.money";
 const hosted={...env,NODE_ENV:"production",RAMP_WEB_ORIGIN:host,COLLECTIONS_ENABLED:"true",ESCROW_TESTNET_ENABLED:"false",COLLECTION_OPERATOR_CAVOS_WALLET:operator};
 assert.equal(collectionPaymentConfig(hosted,host).operatorAccount,operator);
 for(const change of [{NEXT_PUBLIC_CAVOS_NETWORK:"mainnet"},{COLLECTIONS_ENABLED:"false"},{COLLECTION_PAYMENTS_TESTNET_ENABLED:"false"},{RAMP_WEB_ORIGIN:"https://stellar.copby.money"}])assert.throws(()=>collectionPaymentConfig({...hosted,...change},host));
 for(const origin of ["http://localhost:3000","https://stellar.copby.money","https://codi.copby.money.example.com"])assert.throws(()=>collectionPaymentConfig(hosted,origin));
});
test("payer accepts an exact operator quote and cannot change its recipient, net or fees afterward",async()=>{
 const f=await fixture();try{
  const requested=await f.payments.request({address:f.payer,network:"testnet"},"registered-code");
  await assert.rejects(f.payments.status(Keypair.random().publicKey(),requested.id),{code:"PAYMENT_NOT_FOUND"});
  await assert.rejects(f.payments.quote(f.payer,requested.id,requested.version,0),{code:"OPERATOR_REQUIRED"});
  const quoted=await f.payments.quote(f.admin,requested.id,requested.version,0);
  assert.equal(quoted.quote!.principalUsdc,"5");assert.equal(BigInt(quoted.quote!.grossUnits)-BigInt(quoted.quote!.protocolFeeUnits),50_000_000n);
  await assert.rejects(f.payments.accept(f.admin,requested.id,quoted.version,quoted.quote!.id),{code:"PAYER_REQUIRED"});
  const accepted=await f.payments.accept(f.payer,requested.id,quoted.version,quoted.quote!.id);
  assert.equal(accepted.receiver,f.merchant.address);assert.equal(accepted.action,"deploy");assert.equal(accepted.canAct,false);
  await assert.rejects(f.payments.quote(f.admin,requested.id,accepted.version,0));
  await assert.rejects(f.payments.act(f.payer,requested.id,"prepare",{version:accepted.version,action:"deploy"}),{code:"OPERATOR_REQUIRED"});
  const p=(await f.repo.read(requested.id))!;
  await assert.rejects(f.repo.save({...p,quote:{...p.quote!,grossUnits:"1"}},p.version));
  assert.equal((await f.payments.list(f.payer)).length,1);assert.equal((await f.payments.list(Keypair.random().publicKey())).length,0);
 }finally{f.close();}
});
test("an expired quote cannot be accepted and cannot reserve a second payer",async()=>{
 const f=await fixture();try{
  const p=await f.payments.request({address:f.payer,network:"testnet"},"code"),q=await f.payments.quote(f.admin,p.id,p.version,0);
  await assert.rejects(f.payments.request({address:Keypair.random().publicKey(),network:"testnet"},"code"),{code:"COLLECTION_ALREADY_RESERVED"});
  f.advance(61000);await assert.rejects(f.payments.accept(f.payer,p.id,q.version,q.quote!.id),{code:"QUOTE_EXPIRED"});
  assert.equal((await f.repo.read(p.id))!.run.steps.length,0);
 }finally{f.close();}
});
test("MXN deposit is pending settlement, never paid, until the operator records receipt and Stellar confirms release",async()=>{
 const f=await fixture("MXN");try{
  let view=await f.payments.request({address:f.payer,network:"testnet"},"code");
  await assert.rejects(f.payments.confirmMxn(f.admin,view.id,view.version,"bank reference"));
  view=await f.payments.quote(f.admin,view.id,view.version,200);assert.equal(view.quote!.netUsdc,"5.1");
  view=await f.payments.accept(f.payer,view.id,view.version,view.quote!.id);assert.equal(view.receiver,f.operator);
  let p=(await f.repo.read(view.id))!;
  p=await f.repo.save({...p,run:{...p.run,contractId:"CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47",steps:[...p.run.steps,{action:"deploy",state:"confirmed"},{action:"fund",state:"confirmed"}]}},p.version);
  view=await f.payments.status(f.payer,p.id);assert.equal(view.state,"settling");assert.equal(view.manualConfirmation,null);
  await assert.rejects(f.payments.act(f.admin,p.id,"prepare",{version:p.version,action:"complete"}),{code:"MXN_CONFIRMATION_REQUIRED"});
  await assert.rejects(f.payments.confirmMxn(f.payer,p.id,p.version,"bank reference"),{code:"OPERATOR_REQUIRED"});
  await assert.rejects(f.payments.confirmMxn(f.admin,p.id,p.version,"bank reference"),{code:"MXN_RECEIPT_REQUIRED"});
  await assert.rejects(f.payments.confirmMxn(f.admin,p.id,p.version,"bank reference",Buffer.from("not a receipt").toString("base64")),{code:"MXN_RECEIPT_INVALID"});
  const receipt="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==";
  await assert.rejects(f.payments.confirmMxn(f.admin,p.id,p.version,"bank reference",receipt),{code:"BANK_QR_REQUIRED"});
  view=await f.payments.renewBankQr(f.admin,p.id,p.version);
  view=await f.payments.confirmMxn(f.admin,p.id,view.version,"bank reference",receipt);assert.equal(view.state,"funded");assert.equal(view.manualConfirmation!.reference,"bank reference");
  assert.equal(view.bankEvidenceAttached,true);assert.equal(JSON.stringify(view).includes(receipt),false);
  assert.deepEqual(await f.payments.bankEvidence(f.admin,p.id),{kind:"png",data:receipt});
  await assert.rejects(f.payments.bankEvidence(f.payer,p.id),{code:"OPERATOR_REQUIRED"});
  assert.notEqual((await f.orders.order(f.order.id))!.state,"paid");
 }finally{f.close();}
});

test("quote expiry during wallet prerequisite reads cannot persist an acceptance",async()=>{
 const f=await fixture();try{
  const p=await f.payments.request({address:f.payer,network:"testnet"},"code"),q=await f.payments.quote(f.admin,p.id,p.version,0);
  const account=f.io.account;f.io.account=async(address:string)=>{f.advance(61000);return account(address);};
  await assert.rejects(f.payments.accept(f.payer,p.id,q.version,q.quote!.id),{code:"QUOTE_EXPIRED"});
  assert.equal((await f.repo.read(p.id))!.acceptedAt,null);
 }finally{f.close();}
});

test("MXN quotes compute only an operator percentage between 2 and 6 percent",async()=>{
 const f=await fixture("MXN");try{
  let p=await f.payments.request({address:f.payer,network:"testnet"},"code");
  for(const bps of [199,601,250.5,NaN,Infinity,-200,0,"200",null])await assert.rejects(f.payments.quote(f.admin,p.id,p.version,bps as any),{code:"INVALID_OPERATOR_FEE"});
  p=await f.payments.quote(f.admin,p.id,p.version,200);assert.equal(p.quote!.bankFeeUsdc,"0.1");assert.equal(p.quote!.operatorFeeBps,200);assert.equal(p.quote!.netUsdc,"5.1");
  p=await f.payments.quote(f.admin,p.id,p.version,600);assert.equal(p.quote!.bankFeeUsdc,"0.3");assert.equal(p.quote!.netUsdc,"5.3");
 }finally{f.close();}
});
test("direct USDC receipts cannot add an operator liquidation fee",async()=>{
 const f=await fixture();try{
  const p=await f.payments.request({address:f.payer,network:"testnet"},"code");
  await assert.rejects(f.payments.quote(f.admin,p.id,p.version,200),{code:"INVALID_OPERATOR_FEE"});
 }finally{f.close();}
});

test("operator fee floors at seven USDC decimals without changing principal",async()=>{
 const f=await fixture("MXN","100.01");try{
  const p=await f.payments.request({address:f.payer,network:"testnet"},"code"),q=await f.payments.quote(f.admin,p.id,p.version,201);
  assert.equal(q.quote!.principalUsdc,"5.0005");assert.equal(q.quote!.bankFeeUsdc,"0.10051");assert.equal(q.quote!.netUsdc,"5.10101");
 }finally{f.close();}
});

test("operator access and signing are frozen per payment across config changes",async()=>{
 const f=await fixture();try{
  const p=await f.payments.request({address:f.payer,network:"testnet"},"code");
  assert.equal(p.operatorAccount,f.admin);assert.equal(p.operatorSigning,"freighter");
  f.payments.config.operator=Keypair.random().publicKey();f.payments.config.operatorAccount=Keypair.random().publicKey();
  assert.equal((await f.payments.status(f.admin,p.id)).operator,f.operator);
  assert.equal((await f.payments.list(f.admin)).length,1);
  const quoted=await f.payments.quote(f.admin,p.id,p.version,0);assert.equal(quoted.quote!.principalUsdc,"5");
  await assert.rejects(f.payments.quote(f.payments.config.operatorAccount,p.id,quoted.version,0),{code:"PAYMENT_NOT_FOUND"});
  const stored=(await f.repo.read(p.id))!;await assert.rejects(f.repo.save({...stored,operatorSigning:"cavos"},stored.version),{code:"PAYMENT_CONFLICT"});
 }finally{f.close();}
});
test("Cavos operator config uses a distinct authorized account without replacing the legacy payer",()=>{
 const payer=Keypair.random().publicKey(),legacy=Keypair.random().publicKey(),operator=Keypair.random().publicKey();
 const env={NODE_ENV:"development",NEXT_PUBLIC_CAVOS_NETWORK:"testnet",ESCROW_TESTNET_ENABLED:"true",COLLECTION_PAYMENTS_TESTNET_ENABLED:"true",ESCROW_TESTNET_PAYER:payer,ESCROW_TESTNET_OPERATOR:legacy,COLLECTION_OPERATOR_CAVOS_WALLET:operator,ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT:payer,ESCROW_TESTNET_WASM_HASH:"a".repeat(64),ESCROW_TESTNET_FACTORY_WASM_HASH:"b".repeat(64),TRUSTLESS_WORK_TESTNET_API_KEY:"fixture"};
 const config=collectionPaymentConfig(env,"http://localhost:3000");assert.equal(config.operator,operator);assert.equal(config.operatorAccount,operator);assert.equal(config.payer,payer);assert.equal(config.operatorSigning,"cavos");
 assert.throws(()=>collectionPaymentConfig({...env,COLLECTION_OPERATOR_CAVOS_WALLET:payer},"http://localhost:3000"));
});

test("historical accepted Freighter quotes recover unchanged after enabling a new Cavos operator",async()=>{
 const f=await fixture();try{
  const legacy=newPayment(f.order,f.payer,f.operator,f.admin,"a".repeat(64),"b".repeat(64));
  const stored=await f.repo.insert(legacy,f.order);let q=await f.payments.quote(f.admin,legacy.id,stored!.version,0);
  let raw=(await f.repo.read(legacy.id))!;const quote={...raw.quote!};delete quote.operatorFeeBps;
  raw=await f.repo.save({...raw,quote},raw.version);
  const accepted=await f.payments.accept(f.payer,raw.id,raw.version,quote.id),before=JSON.stringify((await f.repo.read(raw.id))!.quote);
  f.payments.config.operatorAccount=Keypair.random().publicKey();f.payments.config.operator=f.payments.config.operatorAccount;f.payments.config.operatorSigning="cavos";f.payments.config.treasury=Keypair.random().publicKey();
  const recovered=await f.payments.act(f.admin,raw.id,"refresh",{});
  assert.equal(recovered.operator,f.operator);assert.equal(recovered.operatorSigning,"freighter");assert.equal(recovered.operatorAccount,f.admin);assert.equal(recovered.acceptedAt,accepted.acceptedAt);
  assert.equal(JSON.stringify((await f.repo.read(raw.id))!.quote),before);
 }finally{f.close();}
});

test("funded payment remains recoverable after more than 100 unrelated newer payments",async()=>{
 const f=await fixture();try{
  const old=await f.payments.request({address:f.payer,network:"testnet"},"code");
  const quoted=await f.payments.quote(f.admin,old.id,old.version,0);await f.payments.accept(f.payer,old.id,quoted.version,quoted.quote!.id);
  const funded=(await f.repo.read(old.id))!;await f.repo.save({...funded,run:{...funded.run,steps:[...funded.run.steps,{action:"deploy",state:"confirmed"},{action:"fund",state:"confirmed"}]}},funded.version);
  for(let i=0;i<101;i++){
   const order=await f.setup.createOrder(f.merchant,`unrelated-payment-${i}`,{mxnAmount:"1",concept:"Other",expiresInMinutes:15,merchantVersion:0});
   await f.repo.insert(newPayment(order,Keypair.random().publicKey(),f.operator,f.admin,"a".repeat(64),"b".repeat(64)),order);
  }
  const recovered=await f.payments.list(f.payer);assert.equal(recovered.length,1);assert.equal(recovered[0].id,old.id);
 }finally{f.close();}
});
test("an unaccepted historical MXN fixed fee requires a new percentage quote",async()=>{
 const f=await fixture("MXN");try{
  const p=await f.payments.request({address:f.payer,network:"testnet"},"code");await f.payments.quote(f.admin,p.id,p.version,200);
  let raw=(await f.repo.read(p.id))!,quote={...raw.quote!,bankFeeUnits:"100000000"};delete quote.operatorFeeBps;
  raw=await f.repo.save({...raw,quote},raw.version);
  await assert.rejects(f.payments.accept(f.payer,p.id,raw.version,quote.id),{code:"OPERATOR_REQUOTE_REQUIRED"});assert.equal((await f.repo.read(p.id))!.acceptedAt,null);
 }finally{f.close();}
});

test("only the assigned operator renews an expired CoDi QR on the same funded payment",async()=>{
 const f=await fixture("MXN");try{
  let p=await f.payments.request({address:f.payer,network:"testnet"},"code");
  p=await f.payments.quote(f.admin,p.id,p.version,200);
  p=await f.payments.accept(f.payer,p.id,p.version,p.quote!.id);
  await assert.rejects(f.payments.renewBankQr(f.admin,p.id,p.version),{code:"MXN_SETTLEMENT_NOT_READY"});
  const stored=(await f.repo.read(p.id))!;
  const funded=await f.repo.save({...stored,run:{...stored.run,contractId:"CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47",steps:[...stored.run.steps,{action:"deploy",state:"confirmed"},{action:"fund",state:"confirmed"}]}},stored.version);
  assert.equal((await f.payments.status(f.admin,p.id)).bankQrPayload,undefined);
  const first=await f.payments.renewBankQr(f.admin,p.id,funded.version);
  assert.equal(first.bankQrPayload,"first-code");
  let requests=0;
  Object.assign(f.qr,{createFundedQr:async(order:typeof f.order)=>{requests++;assert.deepEqual(order.destination,f.order.destination);assert.equal(order.mxnCents,f.order.mxnCents);return {id:"new-qr",qrString:"new-code"};}});
  await assert.rejects(f.payments.renewBankQr(f.admin,p.id,first.version,true),{code:"BANK_QR_STILL_ACTIVE"});
  f.advance(901000);
  assert.equal((await f.payments.status(f.admin,p.id)).bankQrPayload,undefined);
  await assert.rejects(f.payments.renewBankQr(f.payer,p.id,first.version,true),{code:"OPERATOR_REQUIRED"});
  await assert.rejects(f.payments.renewBankQr(f.admin,p.id,first.version),{code:"BANK_QR_UNPAID_REQUIRED"});
  const assertBankQrUnpaid=f.qr.assertBankQrUnpaid;
  f.qr.assertBankQrUnpaid=async id=>{assert.equal(id,"first-qr");throw Object.assign(Error("Pago encontrado"),{code:"BANK_QR_PAYMENT_RECORDED"});};
  await assert.rejects(f.payments.renewBankQr(f.admin,p.id,first.version,true),{code:"BANK_QR_PAYMENT_RECORDED"});
  assert.equal(requests,0);
  f.qr.assertBankQrUnpaid=assertBankQrUnpaid;
  const attempts=await Promise.allSettled([f.payments.renewBankQr(f.admin,p.id,first.version,true),f.payments.renewBankQr(f.admin,p.id,first.version,true)]);
  assert.equal(requests,1);assert.equal(attempts.filter(a=>a.status==="fulfilled").length,1);
  const renewed=await f.payments.status(f.admin,p.id);
  assert.equal(renewed.bankQrPayload,"new-code");assert.equal(renewed.contractId,funded.run.contractId);assert.equal(renewed.quote?.id,p.quote?.id);assert.equal(renewed.state,"settling");
  assert.equal((await f.payments.status(f.payer,p.id)).bankQrPayload,undefined);
  assert.deepEqual((await f.repo.read(p.id))?.run.steps,funded.run.steps);
 }finally{f.close();}
});

test("agent settles only a funded order with an operator's bank evidence, using a separate signer",async()=>{
 const f=await fixture("MXN");try{
  const agent=Keypair.random();f.payments.config.settlementKey=agent;
  let p=await f.payments.request({address:f.payer,network:"testnet"},"code");
  assert.equal(p.agentSettlement,true);
  assert.equal((await f.repo.read(p.id))?.run.settlementSigner,agent.publicKey());
  await assert.rejects(f.payments.advanceMxnRelease(f.admin,p.id),{code:"MXN_CONFIRMATION_REQUIRED"});
  p=await f.payments.quote(f.admin,p.id,p.version,200);
  p=await f.payments.accept(f.payer,p.id,p.version,p.quote!.id);
  assert.equal(p.receiver,f.operator);
  const stored=(await f.repo.read(p.id))!;
  const funded=await f.repo.save({...stored,run:{...stored.run,contractId:"CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47",steps:[...stored.run.steps,{action:"deploy",state:"confirmed"},{action:"fund",state:"confirmed"}]}},stored.version);
  const receipt="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==";
  const withBankQr=await f.payments.renewBankQr(f.admin,p.id,funded.version);
  p=await f.payments.confirmMxn(f.admin,p.id,withBankQr.version,"test bank reference",receipt);
  assert.equal(p.canAct,false);
  await assert.rejects(f.payments.act(f.admin,p.id,"prepare",{version:p.version,action:"complete"}),{code:"AGENT_SETTLEMENT_REQUIRED"});
  await assert.rejects(f.payments.advanceMxnRelease(f.payer,p.id),{code:"OPERATOR_REQUIRED"});
 }finally{f.close();}
});

test("a signed Pey payment updates the exact order once and never confirms the escrow on the operator's behalf",async()=>{
 const f=await fixture("MXN");
 try{
  f.payments.config.settlementKey=Keypair.random();
  let p=await f.payments.request({address:f.payer,network:"testnet"},"code");
  p=await f.payments.quote(f.admin,p.id,p.version,200);
  p=await f.payments.accept(f.payer,p.id,p.version,p.quote!.id);
  const stored=(await f.repo.read(p.id))!;
  const funded=await f.repo.save({...stored,run:{...stored.run,contractId:"CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47",steps:[...stored.run.steps,{action:"deploy",state:"confirmed"},{action:"fund",state:"confirmed"}]}},stored.version);
  const qr=await f.payments.renewBankQr(f.admin,p.id,funded.version);
  const due=()=>f.db.prepare("SELECT liquidation_due FROM collection_payments WHERE id=?1").bind(p.id).first();
  assert.deepEqual({...await due()},{liquidation_due:1});
  const key=Buffer.alloc(32,27),secret="whsec_"+key.toString("base64");
  const event={type:"codi.qr.payment_received",codiQrId:"first-qr",bankAccountId:"01ARZ3NDEKTSV4RRFFQ69G5FAV",transactionId:"01ARZ3NDEKTSV4RRFFQ69G5FAW",amount:100,datePaid:Math.floor(Date.now()/1000),metadata:{clabe:"private bank data",externalMetadata:{orderId:f.order.id}}};
  let scheduled=0;
  const post=(patch:Record<string,unknown>={},signatureValid=true,age=0)=>{
   const path=["webhooks","pey"],raw=JSON.stringify({...event,...patch}),id=randomUUID(),timestamp=Math.floor(Date.now()/1000)-age;
   const signature=createHmac("sha256",key).update(`${id}.${timestamp}.`).update(signatureValid?raw:"tampered").digest("base64");
   const req=new Request("http://localhost:3000/api/collections/webhooks/pey",{method:"POST",headers:{"webhook-id":id,"webhook-timestamp":String(timestamp),"webhook-signature":"v1,"+signature},body:raw});
   return handleCollectionRequest(req,path,{env:{COLLECTIONS_ENABLED:"true",PEY_COLLECTIONS_ENABLED:"true",NEXT_PUBLIC_CAVOS_NETWORK:"testnet",PEY_WEBHOOK_SECRET:secret},runtime:()=>({recordPeyPayment:event=>recordPeyPayment(event,f.repo,f.orders)} as import("./runtime").CollectionRuntime),schedule:()=>{scheduled++;}});
  };
  assert.equal((await post({},false)).status,401);
  assert.equal((await post({},true,301)).status,401);
  for(const mismatch of [{amount:99.99},{bankAccountId:"01ARZ3NDEKTSV4RRFFQ69G5FAW"},{codiQrId:"another-qr"}])assert.equal((await post(mismatch)).status,200);
  assert.equal((await f.repo.read(p.id))!.version,qr.version);
  f.advance(901_000);
  f.qr.createFundedQr=async()=>{
   const retries=await Promise.all([post(),post(),post()]);
   assert.deepEqual(retries.map(response=>response.status),[200,200,200]);
   return {id:"renewed-qr",qrString:"renewed-code"};
  };
  const renewed=await f.payments.renewBankQr(f.admin,p.id,qr.version,true);
  assert.equal(renewed.bankQrPayload,undefined);
  assert.deepEqual((await f.repo.read(p.id))!.bankQrIds,["first-qr","renewed-qr"]);
  const reported=await f.payments.status(f.payer,p.id);
  assert.equal(reported.bankReceivedAt,event.datePaid*1000);
  assert.equal(reported.version,qr.version+3);
  assert.equal((await f.orders.order(f.order.id))!.bankReceivedAt,reported.bankReceivedAt);
  assert.equal(reported.state,"settling");
  assert.deepEqual({...await due()},{liquidation_due:0});
  assert.equal(reported.manualConfirmation,null);
  assert.equal(reported.canAct,false);
  assert.equal(JSON.stringify(reported).includes(event.transactionId),false);
  assert.equal((await post()).status,200);
  assert.equal((await f.repo.read(p.id))!.version,reported.version);
  assert.equal(scheduled,0);
  await assert.rejects(f.payments.renewBankQr(f.admin,p.id,reported.version,true),{code:"BANK_QR_PAYMENT_RECORDED"});
  await assert.rejects(f.payments.advanceMxnRelease(f.admin,p.id),{code:"MXN_CONFIRMATION_REQUIRED"});
  const receipt="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==";
  await assert.rejects(f.payments.confirmMxn(f.payer,p.id,reported.version,"receipt reference",receipt),{code:"OPERATOR_REQUIRED"});
  const confirmed=await f.payments.confirmMxn(f.admin,p.id,reported.version,"receipt reference",receipt);
  assert.equal(confirmed.state,"funded");
  assert.equal(confirmed.bankReceivedAt,reported.bankReceivedAt);
  const later=await post({transactionId:"01ARZ3NDEKTSV4RRFFQ69G5FAX"});
  assert.equal(later.status,200);
  assert.equal((await f.payments.status(f.admin,p.id)).bankPaymentNeedsReview,true);
  assert.equal((await f.payments.status(f.payer,p.id)).bankPaymentNeedsReview,false);
  assert.equal((await f.payments.status(f.payer,p.id)).bankReceivedAt,reported.bankReceivedAt);
  assert.equal(scheduled,0);
 }finally{f.close();}
});

test("Testnet pilot fixes MXN to one peso, auto-quotes 2% and requires explicit acceptance of refreshed totals",async()=>{
 const f=await fixture("MXN","1");
 try{
  Object.assign(f.payments.config,{autoMxn:true,settlementKey:Keypair.random()});
  const setup=new CollectionService(f.orders,new RampCodec(Buffer.alloc(32,18).toString("base64")),Date.now,true);
  await assert.rejects(setup.createOrder(f.merchant,"different-price",{mxnAmount:"1.01",concept:"Test",expiresInMinutes:15,merchantVersion:0}),{code:"DEMO_AMOUNT_REQUIRED"});
  const p=await f.payments.request({address:f.payer,network:"testnet"},"qr");
  assert.equal(p.quote?.operatorFeeBps,200);
  assert.equal(p.quote?.principalUsdc,"0.05");assert.equal(p.quote?.bankFeeUsdc,"0.001");
  assert.equal(p.quote?.operator,f.admin);assert.equal(p.acceptedAt,null);
  await assert.rejects(f.payments.quote(f.admin,p.id,p.version,600),{code:"DEMO_QUOTE_LOCKED"});
  f.advance(61000);
  await assert.rejects(f.payments.accept(f.payer,p.id,p.version,p.quote!.id),{code:"QUOTE_EXPIRED"});
  const refreshed=await f.payments.quote(f.payer,p.id,p.version,200);
  assert.notEqual(refreshed.quote?.id,p.quote?.id);
  assert.equal(refreshed.acceptedAt,null);
 }finally{f.close();}
});

import {paymentBrowserFixture} from "./payment-browser.fixture";
test("agent can deploy exactly once for an accepted demo quote but cannot fund or settle it",async()=>{
 const f=await paymentBrowserFixture("http://localhost:3000",true,true,true);
 try{
  const service=f.payments;
  const p=await service.request({address:f.admin,network:"testnet"},f.seeded.MXN.payload);
  await assert.rejects(service.deployMxn(f.admin,p.id),{code:"DEMO_ACCEPTANCE_REQUIRED"});
  const accepted=await service.accept(f.admin,p.id,p.version,p.quote!.id);
  assert.equal(accepted.receiver,f.operator);
  assert.equal((await service.status(f.operator,p.id)).canAct,false);
  await assert.rejects(service.act(f.operator,p.id,"prepare",{version:accepted.version,action:"deploy"}),{code:"DEMO_AGENT_REQUIRED"});
  await Promise.all([service.deployMxn(f.admin,p.id),service.deployMxn(f.admin,p.id)]);
  await service.deployMxn(f.admin,p.id,true);
  const fundedNext=await service.status(f.admin,p.id);
  assert.ok(fundedNext.contractId);assert.equal(fundedNext.action,"fund");assert.equal(fundedNext.canAct,true);
  assert.equal(f.counts.broadcasts,1);assert.equal(f.counts.fundingPrepares,0);assert.equal(f.counts.walletSignatures,0);
  await assert.rejects(service.advanceMxnRelease(f.operator,p.id),{code:"MXN_CONFIRMATION_REQUIRED"});
  assert.equal(f.counts.bankQrCreations,0);
 }finally{f.close();}
});
