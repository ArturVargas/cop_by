import assert from "node:assert/strict";
import test from "node:test";
import { Account } from "@stellar/stellar-sdk";
import { handleWalletRampRequest } from "../wallet-api";
import { RampService,publicOperation } from "../service";
import { buildRampFunding } from "../funding";
import { MemoryRepository } from "./memory";
import { tucopFixture } from "./tucop-fixtures";
import { now,otherAddress } from "./fixtures";

test("owned bank history projects the actual funded XDR and only completed reusable recipients",async()=>{
 const f=await tucopFixture();await f.confirm();const repository=new MemoryRepository(),service=new RampService(repository,()=>f.provider,f.codec,()=>now);
 const created=await service.create("alice","history-success-key",f.request),accepted=await service.accept("alice",created.id);
 await service.reserveFunding("alice",created.id,publicOperation(accepted,now).quote!.reviewRevision,op=>buildRampFunding(op,new Account(f.request.sourceAddress,"10"),"100","testnet",now));
 await service.reportFunding("alice",created.id,"b".repeat(64));f.mutatePayment(v=>({...v,status:"completed"}));await service.reconcile("alice",created.id);
 const failed=await service.create("alice","history-failed-key",f.request);failed.state="failed";repository.operations.set(failed.id,failed);
 const paid=await service.get("alice",created.id),foreign={...structuredClone(paid),id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",customerId:"bob",request:{...paid.request,sourceAddress:otherAddress}};repository.operations.set(foreign.id,foreign);
 const origin="https://stellar.example",runtime:any={repository,service,providers:{tucop:f.provider},defaultProvider:"tucop",tucop:{client:f.client,destinations:f.destinations},walletSessions:{read:(cookie:string)=>({address:cookie==="bob"?otherAddress:f.request.sourceAddress,network:"testnet",csrf:"f".repeat(64)}),customer:(s:any)=>s.address===otherAddress?"bob":"alice"}};
 const options={env:{RAMP_WALLET_ENABLED:"true",RAMP_WEB_ORIGIN:origin,NEXT_PUBLIC_CAVOS_NETWORK:"testnet"},runtime:()=>runtime};
 const call=(headers:Record<string,string>={},query="")=>handleWalletRampRequest(new Request(origin+"/api/wallet-ramp/history"+query,{headers:{Origin:origin,Cookie:"copby_ramp=alice",...headers}}),["history"],options);
 const calls=f.calls.length,response=await call();assert.equal(response.status,200);assert.equal(response.headers.get("Cache-Control"),"no-store");const body=await response.json();
 assert.equal(body.payments.length,1);const payment=body.payments[0];assert.equal(payment.id,paid.id);assert.equal(payment.txHash,"b".repeat(64));assert.equal(payment.innerHash,paid.fundingAttempt!.hash);assert.equal(payment.amount,"5");assert.equal(payment.commission,"0.025");assert.equal(payment.total,"5.025");assert.equal(payment.currency,"BRL");assert.equal(payment.fiatAmount,"250");assert.equal(payment.state,"paid");
 assert.equal(body.recipients.length,1);assert.equal(body.recipients[0].id,f.request.destinationId);assert.equal(body.recipients[0].currency,"BRL");assert.equal(f.calls.length,calls,"history must not make provider requests");assert.ok(!JSON.stringify(body).includes("52998224725"));
 assert.equal((await call({Cookie:""})).status,401);assert.equal((await call({Origin:"https://evil.example"})).status,403);assert.equal((await call({},"?customer=alice")).status,400);
 const bob=await call({Cookie:"copby_ramp=bob"});assert.equal(bob.status,200);assert.equal((await bob.json()).payments.length,0,"a source/XDR mismatch cannot become a bank receipt");
});
