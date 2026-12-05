import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { MemoryRepository } from "./memory";
import { RampService, quoteRevision } from "../service";
import { RampCodec } from "../codec";
import { handleRampRequest } from "../api";
import type { FundingAttempt, RampOperation, RampProvider, TucopQuoteRequest } from "../types";

const now=Date.parse("2026-12-02T18:00:00Z"),month="2026-12";
const owner="wallet_testnet_GSYNTHETIC",otherNetwork="wallet_mainnet_GSYNTHETIC";
const request:TucopQuoteRequest={provider:"tucop",network:"testnet",sourceAddress:"GANTUVPE7JSXMMZHEOHWAWBJY5BIKDW2KYYI2ELBWBRC2TL7THMT6Z5I",amount:"35000",currency:"MXN",destinationId:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",returnMemo:"synthetic"};
const codec=new RampCodec(Buffer.alloc(32,7).toString("base64"));
function operation(amount:string,state:RampOperation["state"]="awaiting_funding",customerId=owner,acceptedAt=new Date(now).toISOString()):RampOperation {
 const id=randomUUID();return {id,customerId,provider:"tucop",idempotencyKey:id,requestHash:id,request:{...request,amount},state,version:0,createdAt:"2026-11-30T23:59:59Z",updatedAt:new Date(now).toISOString(),...(state!=="quoted"?{acceptedAt}:{}),quote:{providerQuoteId:id,expiresAt:new Date(now+120000).toISOString(),sourceAmount:"5",destinationAmount:amount,destinationCurrency:"MXN",fees:[],funding:{kind:"simulation"}}};
}
function plan(op:RampOperation):FundingAttempt {return {unsignedXdr:"synthetic-xdr-"+op.id,hash:op.id.replace(/-/g,"").padEnd(64,"0"),expiresAt:new Date(now+60000).toISOString(),reviewRevision:quoteRevision(op.quote!),source:op.request.sourceAddress,network:op.request.network};}
async function seed(repo:MemoryRepository,op:RampOperation){await repo.reserve({...op,state:"quoting",acceptedAt:undefined,quote:undefined,fundingAttempt:undefined});op.version++;await repo.save(op,0);return op;}
function setup(repo=new MemoryRepository()) {
 let creations=0,preparations=0;
 const provider:RampProvider={id:"tucop",capability:()=>({id:"tucop",available:true,networks:["testnet"]}),createQuote:async r=>{creations++;return operation(r.amount).quote!;},prepareFunding:async(_r,q)=>{preparations++;return {...q,providerPaymentId:"payment-synthetic",paymentState:"awaiting_funding"};},getStatus:async()=>({state:"awaiting_funding",observedAt:now}),verifyWebhook:()=>{throw Error("unused");}};
 return {repo,provider,service:new RampService(repo,()=>provider,codec,()=>now),creations:()=>creations,preparations:()=>preparations};
}
async function quota(repo:MemoryRepository,customer=owner,at=now){assert.equal(typeof (repo as any).speiQuota,"function","repository must expose the monthly SPEI quota");return (repo as any).speiQuota(customer,at);}
function exceeded(error:any){return error.code==="SPEI_MONTHLY_LIMIT"&&error.status===422;}

test("SPEI counts processing and paid as used, held attempts separately, and excludes unsigned drafts",async()=>{
 const repo=new MemoryRepository();
 for(const [amount,state] of [["100","quoted"],["200","awaiting_funding"],["300","processing"],["400","paid"],["500","funding_reported"]] as const)await seed(repo,operation(amount,state));
 const held=operation("600","needs_attention");held.fundingAttempt=plan(held);await seed(repo,held);
 const brl=operation("900","paid");(brl.request as TucopQuoteRequest).currency="BRL";await seed(repo,brl);
 assert.deepEqual(await quota(repo),{month,limit:"35000",used:"700",reserved:"1100",remaining:"33200"});
});
test("SPEI exact 35000 boundary, one cent rejection, same-operation replay and CAS do not double reserve",async()=>{
 const {repo,service}=setup(),op=await seed(repo,operation("35000")),revision=quoteRevision(op.quote!);
 const plans=await Promise.all([service.reserveFunding(owner,op.id,revision,plan),service.reserveFunding(owner,op.id,revision,plan)]);assert.equal(plans[0].hash,plans[1].hash);
 assert.deepEqual(await quota(repo),{month,limit:"35000",used:"0",reserved:"35000",remaining:"0"});
 const next=await seed(repo,operation("0.01"));await assert.rejects(()=>service.reserveFunding(owner,next.id,quoteRevision(next.quote!),plan),exceeded);assert.equal((await repo.get(owner,next.id))!.fundingAttempt,undefined);
 const stale=structuredClone(op);stale.version++;assert.equal(await repo.save(stale,op.version-1),false);
});
test("SPEI concurrent distinct preparation grants only one affordable first funding reservation",async()=>{
 const {repo,service}=setup(),ops=await Promise.all([seed(repo,operation("20000")),seed(repo,operation("20000"))]);
 const results=await Promise.allSettled(ops.map(op=>service.reserveFunding(owner,op.id,quoteRevision(op.quote!),plan)));
 assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal(results.filter(r=>r.status==="rejected"&&exceeded(r.reason)).length,1);assert.equal((await quota(repo)).reserved,"20000");
});
test("SPEI owner, network and accepted UTC month are isolated, with creation-month fallback",async()=>{
 const repo=new MemoryRepository();await seed(repo,operation("100","paid"));await seed(repo,operation("200","paid","bob"));await seed(repo,operation("300","paid",otherNetwork));
 await seed(repo,operation("400","paid",owner,"2026-11-30T23:59:59Z"));const fallback=operation("500","processing");delete fallback.acceptedAt;await seed(repo,fallback);
 assert.equal((await quota(repo)).used,"100");assert.equal((await quota(repo,"bob")).used,"200");assert.equal((await quota(repo,otherNetwork)).used,"300");assert.equal((await quota(repo,owner,Date.parse("2026-11-30T23:59:59Z"))).used,"900");assert.equal((await quota(repo,owner,Date.parse("2027-01-01T00:00:00Z"))).remaining,"35000");
});
test("SPEI prepared unknown outcomes stay held; terminal failure, expiry and refund release allowance",async()=>{
 for(const state of ["failed","expired","refunded"] as const){const repo=new MemoryRepository(),op=operation("35000");op.fundingAttempt=plan(op);await seed(repo,op);assert.equal((await quota(repo)).reserved,"35000");op.state="needs_attention";op.version++;await repo.save(op,op.version-1);assert.equal((await quota(repo)).remaining,"0");op.state=state;op.version++;await repo.save(op,op.version-1);assert.equal((await quota(repo)).remaining,"35000");}
});
test("SPEI truthful late actual paid observations persist above policy and block only new funding",async()=>{
 const {repo,service}=setup(),first=await seed(repo,operation("35000","failed")),second=operation("35000");second.fundingAttempt=plan(second);await seed(repo,second);
 first.state="paid";first.version++;assert.equal(await repo.save(first,first.version-1),true);assert.deepEqual(await quota(repo),{month,limit:"35000",used:"35000",reserved:"35000",remaining:"0"});
 second.state="paid";second.version++;assert.equal(await repo.save(second,second.version-1),true);assert.equal((await quota(repo)).used,"70000");
 const next=await seed(repo,operation("0.01"));await assert.rejects(()=>service.reserveFunding(owner,next.id,quoteRevision(next.quote!),plan),exceeded);
});
test("SPEI first acceptance rechecks quota before creating payment, while known and pending recoveries remain possible",async()=>{
 const f=setup();await seed(f.repo,operation("35000","paid"));const fresh=await seed(f.repo,operation("50","quoted"));await assert.rejects(()=>f.service.accept(owner,fresh.id),exceeded);assert.equal(f.preparations(),0);
 for(const known of [false,true]){const pending=operation("50","needs_attention");delete pending.acceptedAt;pending.acceptancePending=true;pending.acceptanceStartedAt=new Date(now).toISOString();if(known)pending.quote!.providerPaymentId="payment-synthetic";await seed(f.repo,pending);assert.equal((await f.service.accept(owner,pending.id)).state,"awaiting_funding");}
 assert.equal(f.preparations(),2);assert.equal((await quota(f.repo)).used,"35000");
});
test("private fresh MXN quotes check current quota before provider work but existing idempotency replay survives a full month",async()=>{
 const f=setup(),env={RAMP_INTERNAL_API_TOKEN:"synthetic-"+"a".repeat(40)},options={env,runtime:()=>({service:f.service,repository:f.repo,providers:{tucop:f.provider},defaultProvider:"tucop" as const})};
 const body={...request,amount:"50"},headers={authorization:`Bearer ${env.RAMP_INTERNAL_API_TOKEN}`,"x-ramp-customer-id":owner,"content-type":"application/json","idempotency-key":"spei-replay-key"};
 const invoke=(key="spei-replay-key",amount="50")=>handleRampRequest(new Request("https://synthetic.test/api/ramp/quotes",{method:"POST",headers:{...headers,"idempotency-key":key},body:JSON.stringify({...body,amount})}),"quotes",undefined,options);
 const first=await invoke();assert.equal(first.status,201);const id=(await first.json()).id;await seed(f.repo,operation("35000","paid",owner,new Date().toISOString()));
 assert.equal((await invoke("spei-new-key")).status,422);assert.equal(f.creations(),1);
 const replay=await invoke();assert.equal(replay.status,201);assert.equal((await replay.json()).id,id);assert.equal(f.creations(),1);
 assert.equal((await invoke("spei-replay-key","51")).status,409);
});
