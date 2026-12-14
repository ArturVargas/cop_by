// Disposable wallets and an in-memory Stellar/Pey boundary. Never contacts a live provider.
import assert from "node:assert/strict";
import {randomUUID,createHash,createHmac} from "node:crypto";
import {Account,Address,FeeBumpTransaction,Keypair,Networks,Operation,StrKey,TransactionBuilder,nativeToScVal,xdr} from "@stellar/stellar-sdk";
import {RampCodec} from "../ramp/codec";
import {WalletSessions,type WalletChallenge} from "../ramp/wallet-session";
import {collectionSqlite} from "./sqlite.fixture";
import {D1CollectionRepository} from "./repository";
import {CollectionService} from "./service";
import {CollectionQrService} from "./qr";
import {PeyClient} from "./pey/client";
import {CollectionPayments} from "./payment-service";
import {CollectionPaymentRepository} from "./payment-repository";
import {parseMarketReference} from "./pricing";
import {escrowTerms} from "./escrow-terms";
import {isSettlementAction,probeRoles,probeSigner,PROBE_FACTORY,PROBE_SAC,PROBE_ISSUER,type ProbeAction,type ProbeRun} from "./escrow-probe";
import {handleCollectionRequest} from "./api";
import {recordPeyPayment} from "./pey/webhook";
function val(value:any):xdr.ScVal{
 if(typeof value==="string"&&StrKey.isValidEd25519PublicKey(value)||typeof value==="string"&&StrKey.isValidContract(value))return Address.fromString(value).toScVal();
 if(Array.isArray(value))return xdr.ScVal.scvVec(value.map(val));
 if(value&&typeof value==="object")return xdr.ScVal.scvMap(Object.entries(value).sort(([a],[b])=>a<b?-1:1).map(([key,v])=>new xdr.ScMapEntry({key:nativeToScVal(key,{type:"symbol"}),val:val(v)})));
 return nativeToScVal(value,typeof value==="number"?{type:"u32"}:undefined);
}
export async function paymentBrowserFixture(origin:string,cavosOperator=false,agentRelease=false,autoMxn=false){
 const sqlite=collectionSqlite(),codec=new RampCodec(Buffer.alloc(32,24).toString("base64")),keys=[Keypair.random(),Keypair.random(),Keypair.random()];
 const admin=keys[0].publicKey(),operator=keys[1].publicKey(),repository=new D1CollectionRepository(sqlite.db,codec),service=new CollectionService(repository,codec);
 const bankId="01ARZ3NDEKTSV4RRFFQ69G5FAV",bankInput={alias:"Caja",name:"Tienda MXN",clabe:"032180000118359719",entity:"PERSON" as const};
 const pey=new PeyClient({enabled:true,apiKey:"synthetic",fetch:async input=>{
  const path=new URL(String(input)).pathname;
  if(path.startsWith("/bank-account/"))return Response.json({...bankInput,id:bankId,codiStatus:"ACTIVE"});
  if(path.startsWith("/transaction/codi/qr/"))return Response.json({items:[],nextToken:null});
  assert.equal(path,"/codi/qr");
  counts.bankQrCreations++;
  return Response.json({id:"fixture-qr",qrString:"synthetic-codi-payload"});
 }});
 const qr=new CollectionQrService(repository,service,codec,pey),paymentsRepo=new CollectionPaymentRepository(sqlite.db,codec,repository);
 const agent=Keypair.random();
 const config={autoMxn,settlementKey:agentRelease?agent:undefined,payer:admin,operator,operatorAccount:cavosOperator?operator:admin,operatorSigning:cavosOperator?"cavos" as const:"freighter" as const,apiKey:"fixture",treasury:admin,temporaryTreasury:true as const,wasmHash:"a".repeat(64),factoryWasmHash:"b".repeat(64)};
 const accounts=async(id:string)=>({id,sequence:"10",thresholds:{low_threshold:1,med_threshold:1,high_threshold:1},signers:[{key:id,type:"ed25519_public_key",weight:1}],balances:[{asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:PROBE_ISSUER,is_authorized:true,balance:"100"},{asset_type:"native",balance:"20"}]});
 const prepared=new Map<string,{action:ProbeAction;run:ProbeRun;contract:string;escrow:any}>(),chain=new Map<string,any>(),escrows=new Map<string,any>(),balances=new Map<string,bigint>();
 const counts={walletSignatures:0,freighterSignatures:0,relays:0,broadcasts:0,fundingPrepares:0,bankTransfers:0,bankQrCreations:0,agentSettlements:0,agentFailures:0};
 let ledger=100;
 const transfer=(from:string,to:string,units:bigint)=>new xdr.ContractEvent({ext:new xdr.ExtensionPoint(0),contractId:Address.fromString(PROBE_SAC).toScAddress().contractId(),type:xdr.ContractEventType.contract(),body:new xdr.ContractEventBody(0,new xdr.ContractEventV0({topics:[nativeToScVal("transfer",{type:"symbol"}),Address.fromString(from).toScVal(),Address.fromString(to).toScVal()],data:nativeToScVal(units,{type:"i128"})}))});
 const broadcast=async(encoded:string)=>{
  const canonical=TransactionBuilder.fromXDR(encoded,Networks.TESTNET),inner=canonical instanceof FeeBumpTransaction?canonical.innerTransaction:canonical,hash=canonical.hash().toString("hex"),meta=prepared.get(inner.hash().toString("hex"))!;
  assert.ok(meta);const existing=chain.get(hash);if(existing)return existing;
  const stored=(await paymentsRepo.read(meta.run.id))!;
  assert.ok(stored.run.steps.some(s=>s.action===meta.action&&s.state==="submitted"&&s.signedXdr),"Signature must be persisted before broadcast");
  if(agentRelease&&meta.run.collection?.mode==="MXN"&&isSettlementAction(meta.action)){
   assert.ok(stored.manualConfirmation?.evidence);
   assert.equal(stored.manualConfirmation.actor,config.operatorAccount);
   assert.equal(inner.source,agent.publicKey());
   assert.equal(inner.signatures.length,1);
   assert.ok(agent.verify(inner.hash(),inner.signatures[0].signature()));
   assert.equal(meta.run.collection.receiver,operator);
   if(meta.action==="release"&&counts.agentFailures===0){
    counts.agentFailures++;
    const failed={status:"FAILED",ledger:++ledger,envelopeXdr:canonical.toXDR()};
    chain.set(hash,failed);
    return failed;
   }
   counts.agentSettlements++;
  }
  const events:xdr.ContractEvent[]=[],terms=escrowTerms(meta.run);let current=escrows.get(meta.contract);
  if(meta.action==="deploy"){current=structuredClone(meta.escrow);escrows.set(meta.contract,current);balances.set(meta.contract,0n);}
  if(meta.action==="fund"){assert.equal(balances.get(meta.contract),0n);balances.set(meta.contract,terms.amount);events.push(transfer(meta.run.payer,meta.contract,terms.amount));}
  if(meta.action==="complete")current.milestones[0].status="completed";
  if(meta.action==="approve")current.milestones[0].approved=true;
  if(meta.action==="release"){
   assert.equal(current.milestones[0].approved,true);assert.equal(balances.get(meta.contract),terms.amount);
   const fee=terms.amount*30n/10000n;current.flags.released=true;balances.set(meta.contract,0n);
   if(fee>0n)events.push(transfer(meta.contract,admin,fee));events.push(transfer(meta.contract,meta.run.collection!.receiver,terms.amount-fee));
  }
  counts.broadcasts++;const result={status:"SUCCESS",ledger:++ledger,envelopeXdr:canonical.toXDR(),returnValue:Address.fromString(meta.contract).toScVal(),events:{contractEventsXdr:[events]}};
  chain.set(hash,result);chain.set(inner.hash().toString("hex"),result);return result;
 };
 const io={account:accounts,executable:async(id:string)=>id===PROBE_FACTORY?config.factoryWasmHash:config.wasmHash,auth:async()=>[],closedAt:async()=>Date.now(),history:async()=>null,balance:async(run:ProbeRun)=>balances.get(run.contractId!)??0n,escrow:async(run:ProbeRun)=>structuredClone(escrows.get(run.contractId!)),transaction:async(hash:string)=>chain.get(hash)??{status:"NOT_FOUND"},submit:async(encoded:string)=>broadcast(encoded),prepare:async(action:ProbeAction,run:ProbeRun)=>{
  if(agentRelease&&action==="complete"&&run.collection?.mode==="MXN")await receiveBankPayment("01ARZ3NDEKTSV4RRFFQ69G5FAX");
  const signer=probeSigner(action,run);
  const terms=escrowTerms(run),contract=run.contractId??StrKey.encodeContract(createHash("sha256").update(run.id).digest());
  const escrow={amount:terms.amount,description:terms.description,engagement_id:terms.engagementId,flags:{disputed:false,released:false,resolved:false},milestones:[{approved:false,description:terms.milestone,evidence:"",status:"pending"}],platform_fee:0,receiver_memo:0,roles:probeRoles(run),title:terms.title,trustline:{address:PROBE_SAC}};
  const call=action==="deploy"?{contract:PROBE_FACTORY,function:"tw_new_single_release_escrow",args:[Address.fromString(signer).toScVal(),nativeToScVal(Buffer.from(config.wasmHash,"hex")),nativeToScVal(Buffer.alloc(32,1)),nativeToScVal("initialize_escrow",{type:"symbol"}),xdr.ScVal.scvVec([val(escrow)]),xdr.ScVal.scvVec([])]}:action==="fund"?{contract,function:"fund_escrow",args:[Address.fromString(run.payer).toScVal(),val(escrow),nativeToScVal(terms.amount,{type:"i128"})]}:action==="complete"?{contract,function:"change_milestone_status",args:[nativeToScVal(0,{type:"u32"}),nativeToScVal("completed"),nativeToScVal(terms.evidence),Address.fromString(signer).toScVal()]}:action==="approve"?{contract,function:"approve_milestone",args:[nativeToScVal(0,{type:"u32"}),Address.fromString(signer).toScVal()]}:{contract,function:"release_funds",args:[Address.fromString(signer).toScVal(),Address.fromString(admin).toScVal()]};
  if(action==="fund")counts.fundingPrepares++;
  const tx=new TransactionBuilder(new Account(signer,String(ledger)),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.invokeContractFunction(call)).setTimeout(300).build();
  prepared.set(tx.hash().toString("hex"),{action,run,contract,escrow});return tx.toXDR();
 }};
 const payments=new CollectionPayments(paymentsRepo,repository,qr,config,async()=>parseMarketReference({"usd-coin":{mxn:20,last_updated_at:Math.floor(Date.now()/1000)}},Date.now()),Date.now,io);
 const challenges=new Map<string,WalletChallenge>();
 const sessions=new WalletSessions({async put(c){challenges.set(c.id,c);return true;},async get(id){return challenges.get(id)??null;},async consume(id){return challenges.delete(id);}},codec,{origin,network:"testnet",appId:"fixture",environment:"development",loadAccount:async(_,address)=>accounts(address)});
 const webhookKey=Buffer.alloc(32,31);
 const runtime={sessions,service,qr,payments:()=>payments,recordPeyPayment:(event:Parameters<typeof recordPeyPayment>[0])=>recordPeyPayment(event,paymentsRepo,repository)},env={PEY_COLLECTIONS_ENABLED:"true",PEY_WEBHOOK_SECRET:"whsec_"+webhookKey.toString("base64"),COLLECTIONS_ENABLED:"true",COLLECTIONS_PILOT_WALLETS:keys.map(k=>k.publicKey()).join(","),RAMP_WEB_ORIGIN:origin,NEXT_PUBLIC_CAVOS_NETWORK:"testnet"};
 const seeded:any={};
 for(const mode of ["USDC","MXN"] as const){
  const identity={address:mode==="USDC"?admin:keys[2].publicKey(),network:"testnet" as const},profile=await service.createMerchant(identity,{name:`Tienda ${mode}`,defaultMode:mode});
  if(mode==="MXN"){
   const bank={id:randomUUID(),merchantId:profile.id,owner:`wallet_testnet_${identity.address}`,requestHash:"fixture",input:bankInput,providerId:null,codiStatus:null,checkedAt:null,state:"registering" as const,version:0,updatedAt:Date.now()};
   await repository.insertBank(bank);await repository.saveBank({...bank,state:"registered",providerId:bankId,codiStatus:"ACTIVE",checkedAt:Date.now(),version:1},0);
  }
  const order=await service.createOrder(identity,`browser-${mode}`,{mxnAmount:autoMxn&&mode==="MXN"?"1":"100",concept:`Compra ${mode}`,expiresInMinutes:15,merchantVersion:0});
  const code=await qr.issue(identity,order.id);seeded[mode]={orderId:order.id,payload:code.payload};
 }
 const receiveBankPayment=async(transactionId="01ARZ3NDEKTSV4RRFFQ69G5FAW")=>{
  const path="/api/collections/webhooks/pey",timestamp=Math.floor(Date.now()/1000),id=randomUUID();
  const body=JSON.stringify({type:"codi.qr.payment_received",codiQrId:"fixture-qr",bankAccountId:bankId,transactionId,amount:autoMxn?1:100,datePaid:timestamp,metadata:{externalMetadata:{orderId:seeded.MXN.orderId}}});
  const signature=createHmac("sha256",webhookKey).update(`${id}.${timestamp}.`).update(body).digest("base64");
  const result=await handleCollectionRequest(new Request(origin+path,{method:"POST",body,headers:{"webhook-id":id,"webhook-timestamp":String(timestamp),"webhook-signature":"v1,"+signature}}),["webhooks","pey"],{env,runtime:()=>runtime,schedule:()=>assert.fail("The webhook must not schedule a release")});
  assert.equal(result.status,200);
 };
 return{payments,receiveBankPayment,admin,operator,operatorAccount:config.operatorAccount,seeded,counts,close:()=>sqlite.close(),report:async()=>({counts,payments:await payments.list(admin),orders:await Promise.all(Object.values(seeded).map((s:any)=>repository.order(s.orderId)))}),api:async(request:Request,path:string[])=>{const response=await handleCollectionRequest(request,path,{env,runtime:()=>runtime,schedule:task=>{void task();}});if(path.join("/")==="capabilities"&&response.ok)return Response.json({...await response.json(),collectionPaymentsEnabled:true,collectionOperatorAddress:admin});return response;},signMessage:(message:string,operatorLogin=false)=>{const bytes=Buffer.from(message),key=operatorLogin?keys[1]:keys[0];return{curve:"ed25519",publicKey:key.publicKey(),signature:key.sign(Buffer.concat([Buffer.from(`Cavos Signed Message:\n${bytes.length}\n`),bytes])).toString("base64")};},sign:(encoded:string,who:string)=>{const tx=TransactionBuilder.fromXDR(encoded,Networks.TESTNET);tx.sign(who==="payer"?keys[0]:keys[1]);if(who==="payer")counts.walletSignatures++;else counts.freighterSignatures++;return{signedTxXdr:tx.toXDR(),signerAddress:who==="payer"?admin:operator};},relay:async(encoded:string)=>{counts.relays++;await broadcast(encoded);return TransactionBuilder.fromXDR(encoded,Networks.TESTNET).hash().toString("hex");}};
}
