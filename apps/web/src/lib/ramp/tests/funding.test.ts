import assert from "node:assert/strict";
import test from "node:test";
import { Account,Networks,TransactionBuilder } from "@stellar/stellar-sdk";
import * as funding from "../funding";
import { publicOperation,RampService } from "../service";
import { MemoryRepository } from "./memory";
import { tucopFixture } from "./tucop-fixtures";
import { now } from "./fixtures";
async function setup(){const f=await tucopFixture();f.setFeeWallet(f.request.sourceAddress);await f.confirm();const service=new RampService(new MemoryRepository(),()=>f.provider,f.codec,()=>now),op=await service.create("alice","funding-plan-key",f.request);return {f,service,op:await service.accept("alice",op.id)};}
function builder(){const fn=(funding as any).buildRampFunding;assert.equal(typeof fn,"function","exact ramp funding builder must exist");return fn;}
test("prepared ramp XDR preserves M destination, exact USDC amount and same-transaction consumer fee",async()=>{
 const {op}=await setup();op.quote!.consumerFeeWallet=op.request.sourceAddress;
 const plan=builder()(op,new Account(op.request.sourceAddress,"10"),"100","testnet",now),tx=TransactionBuilder.fromXDR(plan.unsignedXdr,Networks.TESTNET) as any;
 assert.equal(tx.operations.length,2);assert.equal(tx.operations[0].destination,op.quote!.funding.kind==="stellar_payment"?op.quote!.funding.memolessDestination:"");assert.equal(tx.operations[0].amount,"5.0000000");assert.equal(tx.operations[1].amount,"0.0250000");assert.equal(tx.memo.type,"none");assert.equal(tx.hash().toString("hex"),plan.hash);
});
test("G-only deposit uses exact memo, rejects unsupported fee, wrong network, balance and missing memo",async()=>{
 const {op}=await setup();op.quote!.consumerFeeWallet=op.request.sourceAddress;const fn=builder(),account=new Account(op.request.sourceAddress,"10");
 if(op.quote!.funding.kind!=="stellar_payment")throw Error();delete op.quote!.funding.memolessDestination;
 const plan=fn(op,account,"100","testnet",now),tx=TransactionBuilder.fromXDR(plan.unsignedXdr,Networks.TESTNET) as any;assert.equal(tx.memo.type,"text");assert.equal(tx.memo.value.toString(),"123456789");
 assert.throws(()=>fn(op,account,"100","mainnet",now));assert.throws(()=>fn(op,account,"5","testnet",now));
 op.quote!.consumerFeeWallet="0x"+"4".repeat(40);assert.throws(()=>fn(op,account,"100","testnet",now));op.quote!.consumerFeeWallet=op.request.sourceAddress;
 op.quote!.funding.memo="";assert.throws(()=>fn(op,account,"100","testnet",now));
});
test("concurrent preparation and retries return one encrypted transaction; repricing cannot create another debit",async()=>{
 const {f,op,service}=await setup();const build=(operation:any)=>{return builder()(operation,new Account(operation.request.sourceAddress,"10"),"100","testnet",now);};
 // Use a zero consumer fee for provider fixture; changing a fee wallet changes the review revision.
 const prepare=(service as any).reserveFunding;assert.equal(typeof prepare,"function","funding reservation must exist");
 const revision=publicOperation(op,now).quote!.reviewRevision;
 const plans=await Promise.all([prepare.call(service,"alice",op.id,revision,build),prepare.call(service,"alice",op.id,revision,build)]);assert.equal(plans[0].hash,plans[1].hash);
 const stored=await service.get("alice",op.id);assert.equal(publicOperation(stored,now).quote!.canFund,false);assert.equal(publicOperation(stored,now).fundingAttempt!.hash,plans[0].hash);
 f.setAmount("5.02");await assert.rejects(()=>prepare.call(service,"alice",op.id,revision,build));assert.equal((await service.get("alice",op.id)).fundingAttempt!.hash,plans[0].hash);
});

test("client polling refreshes canonical TuCOP status after funding is reported",async()=>{
 const {f,op,service}=await setup();await service.reportFunding("alice",op.id,"a".repeat(64));
 f.mutatePayment(v=>({...v,status:"processing"}));assert.equal((await service.getForClient("alice",op.id)).state,"processing");
 f.mutatePayment(v=>({...v,status:"completed"}));assert.equal((await service.getForClient("alice",op.id)).state,"paid");
});
