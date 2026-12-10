import test from "node:test";
import assert from "node:assert/strict";
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { RampCodec } from "../ramp/codec";
import { collectionSqlite } from "./sqlite.fixture";
import { EscrowProbeRepository } from "./escrow-probe-repository";
import { EscrowProbeService } from "./escrow-probe-service";
import { PROBE_ISSUER, type ProbeConfig } from "./escrow-probe";
const payer=Keypair.random(),operator=Keypair.random();
const config:ProbeConfig={payer:payer.publicKey(),operator:operator.publicKey(),apiKey:"not-public",treasury:null,wasmHash:"a".repeat(64)};
const account=(id:string)=>({id,thresholds:{low_threshold:0,med_threshold:0,high_threshold:0},signers:[{key:id,weight:1,type:"ed25519_public_key"}],balances:[]});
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
  await service.sign(payer.publicKey(),signed.toXDR());await service.submit(payer.publicKey());
  await assert.rejects(service.reconcile(payer.publicKey(),"d".repeat(64)));
  assert.equal((await service.status(payer.publicKey())).run.steps[0].state,"submitted");
 }finally{fixture.close();}
});
