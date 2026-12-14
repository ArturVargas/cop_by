import assert from "node:assert/strict";
import test from "node:test";
import * as spei from "../../spei";
import { parseDestinationInput } from "../tucop/destinations";
import { tucopFixture } from "./tucop-fixtures";
import { Account,Networks,TransactionBuilder } from "@stellar/stellar-sdk";
import { buildRampFunding } from "../funding";
import { publicOperation,RampService } from "../service";
import { MemoryRepository } from "./memory";
import { now } from "./fixtures";
import { tucopAmountError } from "../../tucop-pay-limits";
const clabe="032180000118359719";
test("SPEI preserves leading zeroes, normalizes whitespace and validates 18-digit 3/7/1 checksum",()=>{
 assert.equal((spei as any).normalizeClabe("032 180 000118359719"),clabe);
 assert.equal((spei as any).isValidClabe(clabe),true);
 for(const key of ["032180000118359718",clabe.slice(1),clabe+"1","03218000011835971a"])assert.equal((spei as any).isValidClabe(key),false);
 assert.deepEqual(parseDestinationInput({currency:"MXN",key:"032 \t180 000118359719",ownerName:"Test Recipient"}),{currency:"MXN",key:clabe,ownerName:"Test Recipient"});
 for(const input of [{key:clabe,ownerName:"A B"},{key:clabe,ownerName:"Single"},{key:"032180000118359718",ownerName:"Test Recipient"},{key:clabe,ownerName:"Test Recipient",address:"forbidden"}])assert.throws(()=>parseDestinationInput({currency:"MXN",...input}));
});
test("SPEI creates exact third-party fields, retains only masked CLABE, and confirms current holder locally",async()=>{
 const f=await tucopFixture(now,"MXN");
 const post=f.calls.find(c=>c.path==="/direct/destinations"&&c.method==="POST")!;
 assert.deepEqual(post.body,{ownership:"third_party",rail:"spei",clabe,owner_name:"Test Recipient"});
 assert.equal(f.destinations.view(f.registered).confirmed,false);assert.ok(!JSON.stringify([...f.store.rows.values()]).includes(clabe));
 await assert.rejects(()=>f.destinations.requireConfirmed("bob",f.registered.id,"MXN"));
 await f.confirm();assert.equal(f.calls.some(c=>c.path.endsWith("/confirm")),false);
 assert.equal(f.destinations.view(await f.destinations.get("alice",f.registered.id)).confirmed,true);
 f.setHolder("New Recipient");await assert.rejects(()=>f.confirm(),(e:any)=>e.code==="HOLDER_CHANGED");
});
test("SPEI synthetic destination through completed payment preserves Stellar funding",async()=>{
 const f=await tucopFixture(now,"MXN","50");await f.confirm();
 const service=new RampService(new MemoryRepository(),()=>f.provider,f.codec,()=>now);
 const op=await service.create("alice","spei-lifecycle-key",f.request);assert.equal(op.quote!.destinationCurrency,"MXN");
 const accepted=await service.accept("alice",op.id);assert.equal(accepted.quote!.funding.kind,"stellar_payment");
 if(accepted.quote!.funding.kind==="stellar_payment"){assert.equal(accepted.quote!.funding.memo,"123456789");assert.equal(accepted.quote!.funding.amount,"5");assert.ok(accepted.quote!.funding.memolessDestination?.startsWith("M"));}
 const plan=await service.reserveFunding("alice",op.id,publicOperation(accepted,now).quote!.reviewRevision,value=>buildRampFunding(value,new Account(value.request.sourceAddress,"10"),"100","testnet",now));
 const tx=TransactionBuilder.fromXDR(plan.unsignedXdr,Networks.TESTNET) as any;
 assert.equal(tx.operations[0].amount,"5.0000000");assert.ok(tx.operations[0].destination.startsWith("M"));assert.equal(tx.operations[1].amount,"0.0250000");assert.equal(tx.memo.type,"none");
 assert.equal((await service.reportFunding("alice",op.id,plan.hash)).state,"funding_reported");
 f.mutatePayment(v=>({...v,status:"completed"}));assert.equal((await service.reconcile("alice",op.id)).state,"paid");
});
test("SPEI amount form validates exact cents, 50 MXN floor and shared 35000 cap",()=>{
 const limits={currency:"MXN" as const,minimum:"50"};
 assert.match(tucopAmountError("49.99","MXN",limits)!,/SPEI/);assert.equal(tucopAmountError("50","MXN",limits),null);
 assert.equal(tucopAmountError("35000","MXN",limits),null);assert.match(tucopAmountError("35000.01","MXN",limits)!,/35.000,00 MXN/);
});

test("SPEI local confirmation fails closed if its refreshed destination loses the save race",async()=>{
 const f=await tucopFixture(now,"MXN"),save=f.store.save.bind(f.store);
 f.store.save=async(value,version)=>value.confirmedHash?false:save(value,version);
 await assert.rejects(()=>f.confirm(),(error:any)=>error.code==="DESTINATION_BUSY");
 assert.equal(f.destinations.view(await f.destinations.get("alice",f.registered.id)).confirmed,false);
 assert.equal(f.calls.some(call=>call.path.endsWith("/confirm")),false);
});
