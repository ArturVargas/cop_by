import test from "node:test";
import assert from "node:assert/strict";
import {Keypair} from "@stellar/stellar-sdk";
import {RampCodec} from "../ramp/codec";
import {collectionSqlite} from "./sqlite.fixture";
import {D1CollectionRepository} from "./repository";
import {CollectionService} from "./service";
import {CollectionPaymentRepository,newPayment} from "./payment-repository";

test("a collection reserves exactly one durable payment, atomically projects its state and rejects another payer",async()=>{
 const f=collectionSqlite();try{
  const codec=new RampCodec(Buffer.alloc(32,17).toString("base64")),orders=new D1CollectionRepository(f.db,codec),service=new CollectionService(orders,codec);
  const merchant={address:Keypair.random().publicKey(),network:"testnet" as const};
  await service.createMerchant(merchant,{name:"Café",defaultMode:"USDC"});
  const order=await service.createOrder(merchant,"payment-persistence-test",{mxnAmount:"10",concept:"Café",expiresInMinutes:15,merchantVersion:0});
  const repo=new CollectionPaymentRepository(f.db,codec,orders),payer=Keypair.random().publicKey(),operator=Keypair.random().publicKey();
  const proposed=newPayment(order,payer,operator,payer,"a".repeat(64),"b".repeat(64));
  const races=await Promise.all([repo.insert(proposed,order),repo.insert(newPayment(order,Keypair.random().publicKey(),operator,payer,"a".repeat(64),"b".repeat(64)),order)]);
  assert.equal(races.filter(Boolean).length,1);
  const saved=(await repo.byOrder(order.id))!;
  assert.equal(saved.payer,payer);assert.equal((await orders.order(order.id))!.state,"reserved");assert.equal((await orders.order(order.id))!.payer,payer);
  const next=await repo.save({...saved,manualConfirmation:{actor:"operator",at:Date.now(),reference:"test bank receipt"}},saved.version);
  assert.equal(next.version,1);assert.equal(next.run.version,1);assert.equal((await orders.order(order.id))!.version,2);
  await assert.rejects(repo.save({...saved,payer:operator},saved.version));
  const audit=await f.db.prepare("SELECT * FROM collection_payment_audit").all();assert.equal(audit.results.length,2);
  await assert.rejects(f.db.prepare("DELETE FROM collection_payment_audit").run());
 }finally{f.close();}
});
