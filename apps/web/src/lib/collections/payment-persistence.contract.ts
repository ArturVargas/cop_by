import assert from "node:assert/strict";
import {Keypair} from "@stellar/stellar-sdk";
import type {RampDatabase} from "../ramp/repository";
import {RampCodec} from "../ramp/codec";
import {D1CollectionRepository} from "./repository";
import {CollectionService} from "./service";
import {CollectionPaymentRepository,newPayment} from "./payment-repository";
export async function collectionPaymentPersistenceContract(db:RampDatabase){
 const codec=new RampCodec(Buffer.alloc(32,27).toString("base64")),orders=new D1CollectionRepository(db,codec),setup=new CollectionService(orders,codec);
 const owner={address:Keypair.random().publicKey(),network:"testnet" as const},payer=Keypair.random().publicKey(),operator=Keypair.random().publicKey();
 await setup.createMerchant(owner,{name:"Payment D1",defaultMode:"USDC"});
 const order=await setup.createOrder(owner,"workerd-payment-test",{mxnAmount:"100",concept:"D1 payment",expiresInMinutes:15,merchantVersion:0});
 const repo=new CollectionPaymentRepository(db,codec,orders);
 const attempts=await Promise.all([repo.insert(newPayment(order,payer,operator,owner.address,"a".repeat(64),"b".repeat(64)),order),repo.insert(newPayment(order,operator,operator,owner.address,"a".repeat(64),"b".repeat(64)),order)]);
 assert.equal(attempts.filter(Boolean).length,1);
 const p=(await repo.byOrder(order.id))!,projected=(await orders.order(order.id))!;
 assert.equal(projected.payer,p.payer);assert.equal(projected.state,"reserved");assert.equal(projected.version,1);
 const next=await repo.save({...p,manualConfirmation:{actor:owner.address,at:Date.now(),reference:"fixture audit"}},p.version);
 assert.equal(next.version,1);assert.equal((await orders.order(order.id))!.version,2);
 await assert.rejects(repo.save({...next,payer:Keypair.random().publicKey()},next.version));
 const audit=await db.prepare("SELECT * FROM collection_payment_audit WHERE payment_id=?1").bind(p.id).all();assert.equal(audit.results.length,2);
 await assert.rejects(db.prepare("DELETE FROM collection_payment_audit WHERE payment_id=?1").bind(p.id).run());
 const list=await repo.list(p.payer);assert.ok(list.some(value=>value.id===p.id));
 assert.ok((await repo.list()).some(value=>value.id===p.id));
 const page=await repo.page();assert.ok(page.items.some(value=>value.id===p.id));assert.ok(page.cursor);assert.equal((await repo.page(page.cursor)).items.length,0);
}
