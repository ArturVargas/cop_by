import test from "node:test";
import assert from "node:assert/strict";
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";
import { RampCodec } from "../ramp/codec";
import { collectionSqlite } from "./sqlite.fixture";
import { EscrowProbeRepository } from "./escrow-probe-repository";
import { EscrowProbeService, liveIO } from "./escrow-probe-service";
import { PROBE_ISSUER, PROBE_SAC, probeRoles, validateProbeEnvelope, type ProbeConfig, type ProbeRun } from "./escrow-probe";
const payer=Keypair.random(),operator=Keypair.random();
const config:ProbeConfig={payer:payer.publicKey(),operator:operator.publicKey(),apiKey:"not-public",treasury:null,wasmHash:"a".repeat(64)};
const account=(id:string)=>({id,thresholds:{low_threshold:0,med_threshold:0,high_threshold:0},signers:[{key:id,weight:1,type:"ed25519_public_key"}],balances:[]});
test("temporary fees keep the existing escrow and cannot be relabeled or redirected after funding",async()=>{
 const fixture=collectionSqlite();try{
  const repo=new EscrowProbeRepository(fixture.db,new RampCodec(Buffer.alloc(32,15).toString("base64")));
  const original=await repo.open(config),temporary={...config,treasury:payer.publicKey(),temporaryTreasury:true};
  const view=await new EscrowProbeService(repo,temporary).status(payer.publicKey());
  assert.equal(view.run.id,original.id);assert.equal(view.temporaryTreasury,true);assert.equal(view.blockers.some(b=>b.includes("cuenta oficial")),false);
  await repo.save({...original,treasury:temporary.treasury,temporaryTreasury:true,steps:[{action:"fund",state:"confirmed"}]});
  assert.equal((await new EscrowProbeService(repo,temporary).status(payer.publicKey())).temporaryTreasury,true);
  await assert.rejects(new EscrowProbeService(repo,{...temporary,temporaryTreasury:false}).status(payer.publicKey()));
  await assert.rejects(new EscrowProbeService(repo,{...temporary,treasury:Keypair.random().publicKey()}).status(payer.publicKey()));
 }finally{fixture.close();}
});
test("temporary release prepares only the pinned Testnet contract call with the explicit fee recipient and no API broadcast",async(t)=>{
 const temporary={...config,treasury:payer.publicKey(),temporaryTreasury:true};
 const run:ProbeRun={id:"temporary-release",payer:payer.publicKey(),operator:operator.publicKey(),contractId:"CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47",version:1,steps:[],createdAt:0,treasury:temporary.treasury,temporaryTreasury:true};
 let simulations=0;
 t.mock.method(globalThis,"fetch",()=>{throw Error("Temporary release must not call provider or submit");});
 t.mock.method(rpc.Server.prototype,"getAccount",async(address:string)=>{assert.equal(address,operator.publicKey());return new Account(address,"10");});
 t.mock.method(rpc.Server.prototype,"prepareTransaction",async(tx:any)=>{simulations++;return tx;});
 const draft=await liveIO(temporary).prepare("release",run);
 validateProbeEnvelope(draft,"release",run,temporary);assert.equal(simulations,1);
 assert.throws(()=>validateProbeEnvelope(draft,"release",run,{...temporary,treasury:Keypair.random().publicKey()}));
 assert.equal(TransactionBuilder.fromXDR(draft,Networks.TESTNET).signatures.length,0);
});
test("temporary funding and milestone drafts use on-chain escrow terms and remain unsigned without the provider index",async(t)=>{
 const temporary={...config,treasury:payer.publicKey(),temporaryTreasury:true};
 const run:ProbeRun={id:"temporary-funding",payer:payer.publicKey(),operator:operator.publicKey(),contractId:"CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47",version:1,steps:[],createdAt:0};
 const escrow={amount:10_000_000n,platform_fee:0,trustline:{address:PROBE_SAC},engagement_id:`copby-wallet-test-${run.id}`,title:"COP By real wallet test",description:"Testnet only. No bank payment.",receiver_memo:0,roles:probeRoles(run),flags:{disputed:false,released:false,resolved:false},milestones:[{description:"Wallet signing qualification; no CoDi payment",approved:false,status:"pending",evidence:""}]};
 const terms=xdr.ScVal.scvMap(Object.entries(escrow).sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>new xdr.ScMapEntry({key:nativeToScVal(key,{type:"symbol"}),val:key==="platform_fee"||key==="receiver_memo"?nativeToScVal(value,{type:"u32"}):nativeToScVal(value)})));let simulations=0;
 t.mock.method(globalThis,"fetch",()=>{throw Error("Temporary draft must not call provider or submit");});
 t.mock.method(rpc.Server.prototype,"getAccount",async(address:string)=>new Account(address,"10"));
 t.mock.method(rpc.Server.prototype,"simulateTransaction",async()=>({transactionData:{},result:{retval:terms,auth:[]}} as any));
 t.mock.method(rpc.Server.prototype,"prepareTransaction",async(tx:any)=>{simulations++;return tx;});
 for(const action of ["fund","complete","approve"] as const){
  const draft=await liveIO(temporary).prepare(action,run);
  const tx=validateProbeEnvelope(draft,action,run,temporary);
  assert.equal(tx.source,action==="fund"?payer.publicKey():operator.publicKey());assert.equal(tx.signatures.length,0);
 }
 assert.equal(simulations,3);
});
test("live deployment uses the provider platformAddress field while retaining the configured roles",async(t)=>{
 let calls=0;
 t.mock.method(globalThis,"fetch",async(url:string,options:RequestInit)=>{
  calls++;
  assert.equal(url,"https://dev.api.trustlesswork.com/deployer/single-release");
  assert.equal(options.method,"POST");
  const body=JSON.parse(options.body as string);
  assert.deepEqual(body.roles,{approver:operator.publicKey(),serviceProvider:operator.publicKey(),releaseSigner:operator.publicKey(),receiver:operator.publicKey(),platformAddress:payer.publicKey(),disputeResolver:payer.publicKey()});
  assert.equal(body.amount,1);assert.equal(body.platformFee,0);
  assert.deepEqual(body.trustline,{address:PROBE_ISSUER,symbol:"USDC"});
  return Response.json({unsignedTransaction:"provider-draft"});
 });
 const draft=await liveIO(config).prepare("deploy",{id:"same-probe",payer:payer.publicKey(),operator:operator.publicKey(),contractId:null,version:1,steps:[{action:"trustline",state:"confirmed"}],createdAt:0});
 assert.equal(draft,"provider-draft");assert.equal(calls,1);
});
test("durable preparation is reused; another owner and mainnet cannot access it",async()=>{
 const fixture=collectionSqlite();try{
  const repo=new EscrowProbeRepository(fixture.db,new RampCodec(Buffer.alloc(32,1).toString("base64")));
  let prepared=0;
  const io={account:async(a:string)=>account(a),prepare:async()=>{prepared++;return new TransactionBuilder(new Account(operator.publicKey(),"1"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:new Asset("USDC",PROBE_ISSUER),limit:"100"})).setTimeout(300).build().toXDR();},transaction:async()=>({status:"NOT_FOUND"}),submit:async()=>({status:"PENDING"}),escrow:async()=>null};
  const service=new EscrowProbeService(repo,config,io as any);
  await assert.rejects(service.status(Keypair.random().publicKey()));
  const first=await service.prepare(payer.publicKey());assert.equal(prepared,1);
  const second=await service.prepare(payer.publicKey());assert.equal(prepared,1);assert.equal(first.run.id,second.run.id);assert.equal(first.run.steps[0].hash,second.run.steps[0].hash);
  const tx=TransactionBuilder.fromXDR(first.run.steps[0].unsignedXdr!,Networks.TESTNET);tx.sign(operator);
  await service.sign(payer.publicKey(),tx.toXDR());
  const resumed=await new EscrowProbeService(repo,config,io as any).status(payer.publicKey());assert.equal(resumed.run.steps[0].state,"signed");
  assert.equal(JSON.stringify(resumed).includes("not-public"),false);
 }finally{fixture.close();}
});
test("competing probe preparations have one winner and persist an unknown result without retry",async()=>{
 const fixture=collectionSqlite();try{
  const repo=new EscrowProbeRepository(fixture.db,new RampCodec(Buffer.alloc(32,2).toString("base64")));
  let calls=0;
  const io={account:async(a:string)=>account(a),prepare:async()=>{calls++;throw Error("unknown provider result");}};
  const service=new EscrowProbeService(repo,config,io as any);
  await Promise.allSettled([service.prepare(payer.publicKey()),service.prepare(payer.publicKey())]);
  assert.equal(calls,1);const before=await service.status(payer.publicKey());assert.equal(before.run.steps[0].state,"failed");
  await service.prepare(payer.publicKey());assert.equal(calls,1);
  const audits=await fixture.db.prepare("SELECT * FROM collection_escrow_probe_audit").all();assert.ok(audits.results.length>=3);
  await assert.rejects(fixture.db.prepare("DELETE FROM collection_escrow_probe_audit").run());
 }finally{fixture.close();}
});
test("a forged relay receipt cannot confirm the stored transaction or advance the probe",async()=>{
 const fixture=collectionSqlite();try{
  const repo=new EscrowProbeRepository(fixture.db,new RampCodec(Buffer.alloc(32,3).toString("base64")));
  const build=(limit:string)=>new TransactionBuilder(new Account(operator.publicKey(),"1"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:new Asset("USDC",PROBE_ISSUER),limit})).setTimeout(300).build();
  const forged=build("99");forged.sign(operator);
  const io={account:async(a:string)=>account(a),prepare:async()=>build("100").toXDR(),transaction:async()=>({status:"SUCCESS",ledger:100,envelopeXdr:forged.toXDR()}),submit:async()=>({status:"PENDING"})};
  const service=new EscrowProbeService(repo,config,io as any),ready=await service.prepare(payer.publicKey());
  const signed=TransactionBuilder.fromXDR(ready.run.steps[0].unsignedXdr!,Networks.TESTNET);signed.sign(operator);
  await service.sign(payer.publicKey(),signed.toXDR());await service.submit(payer.publicKey(),{runId:ready.run.id,action:"trustline",hash:ready.run.steps[0].hash!});
  await assert.rejects(service.reconcile(payer.publicKey(),"d".repeat(64)));
  assert.equal((await service.status(payer.publicKey())).run.steps[0].state,"submitted");
 }finally{fixture.close();}
});
test("a stale tab cannot submit a step other than its displayed action and hash",async()=>{
 const fixture=collectionSqlite();try{
  const repo=new EscrowProbeRepository(fixture.db,new RampCodec(Buffer.alloc(32,4).toString("base64")));let broadcasts=0;
  const draft=new TransactionBuilder(new Account(operator.publicKey(),"1"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:new Asset("USDC",PROBE_ISSUER),limit:"100"})).setTimeout(300).build();
  const io={account:async(a:string)=>account(a),prepare:async()=>draft.toXDR(),submit:async()=>{broadcasts++;return {status:"PENDING"};}};
  const service=new EscrowProbeService(repo,config,io as any),ready=await service.prepare(payer.publicKey());draft.sign(operator);await service.sign(payer.publicKey(),draft.toXDR());
  await assert.rejects(service.submit(payer.publicKey(),{runId:ready.run.id,action:"deploy",hash:draft.hash().toString("hex")}));assert.equal(broadcasts,0);
 }finally{fixture.close();}
});
test("draft-only provider errors can be explicitly retried in the same audited run",async()=>{
 const fixture=collectionSqlite();try{
  const repo=new EscrowProbeRepository(fixture.db,new RampCodec(Buffer.alloc(32,5).toString("base64")));let calls=0;
  const io={account:async(a:string)=>account(a),prepare:async()=>{calls++;if(calls===1)throw Error("temporary outage");return new TransactionBuilder(new Account(operator.publicKey(),"1"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:new Asset("USDC",PROBE_ISSUER),limit:"100"})).setTimeout(300).build().toXDR();}};
  const service=new EscrowProbeService(repo,config,io as any);await assert.rejects(service.prepare(payer.publicKey()));const old=await service.status(payer.publicKey());
  await service.retryPreparation(payer.publicKey(),{runId:old.run.id,action:"trustline",hash:null});const next=await service.prepare(payer.publicKey());assert.equal(next.run.id,old.run.id);assert.equal(calls,2);assert.equal(next.run.steps[0].state,"prepared");
 }finally{fixture.close();}
});
test("unverified outer hash survives reload and a different contract executable blocks funding",async()=>{
 const fixture=collectionSqlite();try{
  const repo=new EscrowProbeRepository(fixture.db,new RampCodec(Buffer.alloc(32,6).toString("base64")));
  const draft=new TransactionBuilder(new Account(operator.publicKey(),"1"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:new Asset("USDC",PROBE_ISSUER),limit:"100"})).setTimeout(300).build();
  const io={account:async(a:string)=>account(a),prepare:async()=>draft.toXDR(),submit:async()=>({status:"PENDING"}),transaction:async()=>({status:"NOT_FOUND"}),history:async()=>null,executable:async()=>"b".repeat(64)};
  const service=new EscrowProbeService(repo,config,io as any),ready=await service.prepare(payer.publicKey());draft.sign(operator);await service.sign(payer.publicKey(),draft.toXDR());
  await service.submit(payer.publicKey(),{runId:ready.run.id,action:"trustline",hash:draft.hash().toString("hex")});await service.reconcile(payer.publicKey(),"d".repeat(64));
  assert.equal((await service.status(payer.publicKey())).run.steps[0].candidateHash,"d".repeat(64));
  let value=(await repo.read(payer.publicKey()))!;value.steps[0].state="confirmed";value.steps.push({action:"deploy",state:"confirmed",hash:"e".repeat(64)});value.contractId="CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47";await repo.save(value);
  const funded=new EscrowProbeService(repo,{...config,treasury:operator.publicKey()},io as any);await assert.rejects(funded.prepare(payer.publicKey()),{code:"ESCROW_PROBE_CODE_CHANGED"});
 }finally{fixture.close();}
});
test("expired unsigned drafts recover only after ledger expiry with the sequence still unused",async()=>{
 const fixture=collectionSqlite();try{
  const repo=new EscrowProbeRepository(fixture.db,new RampCodec(Buffer.alloc(32,7).toString("base64")));
  const expired=new TransactionBuilder(new Account(operator.publicKey(),"1"),{fee:"1000",networkPassphrase:Networks.TESTNET,timebounds:{minTime:0,maxTime:Math.floor(Date.now()/1000)-120}}).addOperation(Operation.changeTrust({asset:new Asset("USDC",PROBE_ISSUER),limit:"100"})).build();
  let run=await repo.open(config);run.steps=[{action:"trustline",state:"prepared",unsignedXdr:expired.toXDR(),hash:expired.hash().toString("hex")}];run=await repo.save(run);
  let sequence="2";const io={account:async(a:string)=>({...account(a),sequence}),closedAt:async()=>Date.now(),transaction:async()=>({status:"NOT_FOUND"})};
  const service=new EscrowProbeService(repo,config,io as any),intent={runId:run.id,action:"trustline" as const,hash:expired.hash().toString("hex")};
  await assert.rejects(service.retryPreparation(payer.publicKey(),intent));sequence="1";
  const restored=await service.retryPreparation(payer.publicKey(),intent);assert.equal(restored.run.id,run.id);assert.equal(restored.run.steps.length,0);
 }finally{fixture.close();}
});
test("a saved pending fee-bump candidate reconciles success or failure after reload",async()=>{
 for(const finalStatus of ["SUCCESS","FAILED"]){
  const fixture=collectionSqlite();try{
   const repo=new EscrowProbeRepository(fixture.db,new RampCodec(Buffer.alloc(32,8).toString("base64")));
   const inner=new TransactionBuilder(new Account(operator.publicKey(),"1"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:new Asset("USDC",PROBE_ISSUER),limit:"100"})).setTimeout(300).build();
   let confirmed=false;
   const io={account:async(a:string)=>({...account(a),balances:confirmed?[{asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:PROBE_ISSUER,balance:"0.0000000",is_authorized:true}]:[]}),prepare:async()=>inner.toXDR(),transaction:async(hash:string)=>confirmed&&hash===outer.hash().toString("hex")?{status:finalStatus,ledger:200,envelopeXdr:outer.toXDR()}:{status:"NOT_FOUND"},submit:async()=>({status:"PENDING"}),history:async()=>null};
   const service=new EscrowProbeService(repo,config,io as any),ready=await service.prepare(payer.publicKey());inner.sign(operator);const outer=TransactionBuilder.buildFeeBumpTransaction(payer.publicKey(),"1000",inner,Networks.TESTNET);
   await service.sign(payer.publicKey(),inner.toXDR());await service.submit(payer.publicKey(),{runId:ready.run.id,action:"trustline",hash:inner.hash().toString("hex")});
   await service.reconcile(payer.publicKey(),outer.hash().toString("hex"));confirmed=true;
   const result=await new EscrowProbeService(repo,config,io as any).reconcile(payer.publicKey());assert.equal(result.run.steps[0].state,finalStatus==="SUCCESS"?"confirmed":"failed");assert.equal(result.run.steps[0].relayHash,outer.hash().toString("hex"));
  }finally{fixture.close();}
 }
});

test("Cavos operator submission persists before relay without a direct RPC broadcast",async()=>{
 const f=collectionSqlite();try{
  const repo=new EscrowProbeRepository(f.db,new RampCodec(Buffer.alloc(32,15).toString("base64")));
  const c={...config,operatorSponsored:true};
  const draft=new TransactionBuilder(new Account(operator.publicKey(),"1"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:new Asset("USDC",PROBE_ISSUER),limit:"100"})).setTimeout(300).build();draft.sign(operator);
  const run=await repo.open(c);await repo.save({...run,steps:[{action:"trustline",state:"signed",hash:draft.hash().toString("hex"),signedXdr:draft.toXDR()}]});let direct=0;
  const service=new EscrowProbeService(repo,c,{submit:async()=>{direct++;return{status:"PENDING"};}} as any);
  const intent={runId:run.id,action:"trustline" as const,hash:draft.hash().toString("hex")};
  await service.submit(payer.publicKey(),intent);await service.submit(payer.publicKey(),intent);
  assert.equal(direct,0);assert.equal((await service.status(payer.publicKey())).run.steps[0].state,"submitted");
 }finally{f.close();}
});
