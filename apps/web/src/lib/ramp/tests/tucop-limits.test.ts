import assert from "node:assert/strict";
import test from "node:test";
import { TucopClient } from "../tucop/client";
import { tucopFixture } from "./tucop-fixtures";
import { handleWalletRampRequest } from "../wallet-api";
import { tucopAmountError } from "../../tucop-pay-limits";
const money=(amount:string,asset="COP")=>({amount,asset});
test("TuCOP exposes effective per-operation bounds without integrator usage",async()=>{
 const client=new TucopClient({apiKey:"tcr_test_fixture",environment:"sandbox",fetcher:async(input)=>{assert.equal(new URL(String(input)).searchParams.get("currency"),"COP");return Response.json({pay:{minimum_per_operation:money("4000.00"),maximum_per_operation:money("1000000.00"),integrator_month:{used:money("48000.00")}}});}});
 assert.equal(typeof (client as any).payLimits,"function");
 assert.deepEqual(await (client as any).payLimits("COP"),{currency:"COP",minimum:"4000",maximum:"1000000"});
 const invalid=new TucopClient({apiKey:"tcr_test_fixture",environment:"sandbox",fetcher:async()=>Response.json({pay:{minimum_per_operation:money("20.00","BRL")}})});
 await assert.rejects(()=>(invalid as any).payLimits("COP"));
});
test("TuCOP rejects below-minimum amounts before creating a provider quote and accepts the exact minimum",async()=>{
 const f=await tucopFixture();await f.confirm();const fetcher=f.client.config.fetcher!;let minimum="300.00";
 f.client.config.fetcher=async(input,init)=>new URL(String(input)).pathname==="/ramp/limits"?Response.json({pay:{minimum_per_operation:money(minimum,"BRL")}}):fetcher(input,init);
 const context={customerId:"alice",operationId:"id",idempotencyKey:"quote:test-limits"};
 await assert.rejects(()=>f.provider.createQuote(f.request,context),(error:any)=>error.code==="TUCOP_AMOUNT_BELOW_MINIMUM"&&error.message.includes("300,00 BRL"));
 assert.equal(f.calls.filter(c=>c.path==="/ramp/quotes").length,0);
 minimum="250.00";await f.provider.createQuote(f.request,context);assert.equal(f.calls.filter(c=>c.path==="/ramp/quotes").length,1);
});
test("a TuCOP minimum changed after lookup yields a useful sanitized error",async()=>{
 const client=new TucopClient({apiKey:"tcr_test_fixture",environment:"sandbox",fetcher:async()=>Response.json({code:"amount_below_minimum",minimum:money("4000.00"),detail:"private provider detail"},{status:422})});
 await assert.rejects(()=>client.request("/ramp/quotes",{body:{},idempotencyKey:"quote:test-minimum"}),(error:any)=>error.code==="TUCOP_AMOUNT_BELOW_MINIMUM"&&error.message.includes("4.000 COP")&&!error.message.includes("private"));
});
test("wallet limits are read-only and currency-scoped without requiring a signing session",async()=>{
 let calls=0;const options:any={env:{RAMP_WALLET_ENABLED:"true",RAMP_WEB_ORIGIN:"https://stellar.example",NEXT_PUBLIC_CAVOS_NETWORK:"mainnet"},runtime:()=>({providers:{tucop:{capability:()=>({available:true,networks:["mainnet"]})}},tucop:{client:{payLimits:async(currency:string)=>{calls++;return {currency,minimum:"4000"};}}}})};
 const call=(currency:string)=>handleWalletRampRequest(new Request("https://stellar.example/api/wallet-ramp/limits?currency="+currency),["limits"],options);
 const response=await call("COP");assert.equal(response.status,200);assert.deepEqual(await response.json(),{currency:"COP",minimum:"4000"});assert.equal(calls,1);
 assert.equal((await call("USD")).status,400);assert.equal(calls,1);
});

test("fiat amount boundaries use exact cents and retain currency precision",()=>{
 const cop={currency:"COP" as const,minimum:"4000"};assert.match(tucopAmountError("3999","COP",cop)!,/4\.000 COP/);assert.equal(tucopAmountError("4000","COP",cop),null);assert.ok(tucopAmountError("4000.01","COP",cop));assert.ok(tucopAmountError("4000.001","COP",cop));
 const brl={currency:"BRL" as const,minimum:"20",maximum:"90071992547409.91"};assert.ok(tucopAmountError("19,99","BRL",brl));assert.equal(tucopAmountError("20,00","BRL",brl),null);assert.equal(tucopAmountError(brl.maximum,"BRL",brl),null);assert.match(tucopAmountError("90071992547409.92","BRL",brl)!,/máximo/);assert.ok(tucopAmountError("4000","COP",brl));
});
