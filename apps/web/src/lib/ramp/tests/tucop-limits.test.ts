import assert from "node:assert/strict";
import test from "node:test";
import * as tucopProvider from "../providers/tucop";
import { TucopClient } from "../tucop/client";
import { tucopFixture } from "./tucop-fixtures";
import { handleWalletRampRequest } from "../wallet-api";
import { tucopAmountError } from "../../tucop-pay-limits";
const money=(amount:string,asset="COP")=>({amount,asset});
test("TuCOP uses direct limits and keeps shared resources at the API root in both environments",async()=>{
 for(const environment of ["sandbox","production"] as const){
  const host=environment==="sandbox"?"https://sandbox.api.ramp.tucop.xyz":"https://api.ramp.tucop.xyz";
  const urls:string[]=[];
  const client=new TucopClient({
   environment,apiKey:environment==="sandbox"?"tcr_test_fixture":"tcr_live_fixture",
   fetcher:async input=>{
    urls.push(String(input));
    return Response.json({pay:{minimum_per_operation:money("4000.00")}});
   },
  });
  await client.payLimits("COP");
  for(const path of ["/consumer","/events","/webhook-endpoints"]) await client.request(path);
  assert.deepEqual(urls,[`${host}/direct/limits?currency=COP`,`${host}/consumer`,`${host}/events`,`${host}/webhook-endpoints`]);
 }
});
test("TuCOP exposes effective per-operation bounds without integrator usage",async()=>{
 const client=new TucopClient({apiKey:"tcr_test_fixture",environment:"sandbox",fetcher:async(input)=>{assert.equal(new URL(String(input)).searchParams.get("currency"),"COP");return Response.json({pay:{minimum_per_operation:money("4000.00"),maximum_per_operation:money("1000000.00"),integrator_month:{used:money("48000.00")}}});}});
 assert.equal(typeof (client as any).payLimits,"function");
 assert.deepEqual(await (client as any).payLimits("COP"),{currency:"COP",minimum:"4000",maximum:"1000000"});
 const invalid=new TucopClient({apiKey:"tcr_test_fixture",environment:"sandbox",fetcher:async()=>Response.json({pay:{minimum_per_operation:money("20.00","BRL")}})});
 await assert.rejects(()=>(invalid as any).payLimits("COP"));
});
test("TuCOP rejects below-minimum amounts before creating a provider quote and accepts the exact minimum",async()=>{
 const f=await tucopFixture();await f.confirm();const fetcher=f.client.config.fetcher!;let minimum="300.00";
 f.client.config.fetcher=async(input,init)=>new URL(String(input)).pathname==="/direct/limits"?Response.json({pay:{minimum_per_operation:money(minimum,"BRL")}}):fetcher(input,init);
 const context={customerId:"alice",operationId:"id",idempotencyKey:"quote:test-limits"};
 await assert.rejects(()=>f.provider.createQuote(f.request,context),(error:any)=>error.code==="TUCOP_AMOUNT_BELOW_MINIMUM"&&error.message.includes("300,00 BRL"));
 assert.equal(f.calls.filter(c=>c.path==="/direct/quotes").length,0);
 minimum="250.00";await f.provider.createQuote(f.request,context);assert.equal(f.calls.filter(c=>c.path==="/direct/quotes").length,1);
});
test("a TuCOP minimum changed after lookup yields a useful sanitized error",async()=>{
 const client=new TucopClient({apiKey:"tcr_test_fixture",environment:"sandbox",fetcher:async()=>Response.json({code:"amount_below_minimum",minimum:money("4000.00"),detail:"private provider detail"},{status:422})});
 await assert.rejects(()=>client.request("/direct/quotes",{body:{},idempotencyKey:"quote:test-minimum"}),(error:any)=>error.code==="TUCOP_AMOUNT_BELOW_MINIMUM"&&error.message.includes("4.000 COP")&&!error.message.includes("private"));
});
test("wallet limits are read-only and currency-scoped without requiring a signing session",async()=>{
 let calls=0;const options:any={env:{RAMP_WALLET_ENABLED:"true",RAMP_WEB_ORIGIN:"https://stellar.example",NEXT_PUBLIC_CAVOS_NETWORK:"mainnet"},runtime:()=>({providers:{tucop:{capability:()=>({available:true,networks:["mainnet"]})}},tucop:{client:{payLimits:async(currency:string)=>{calls++;return {currency,minimum:"4000"};}}}})};
 const call=(currency:string)=>handleWalletRampRequest(new Request("https://stellar.example/api/wallet-ramp/limits?currency="+currency),["limits"],options);
 const response=await call("COP");assert.equal(response.status,200);assert.deepEqual(await response.json(),{currency:"COP",minimum:"4000"});assert.equal(calls,1);
 assert.equal((await call("USD")).status,400);assert.equal(calls,1);const mxn=await call("MXN");assert.equal(mxn.status,200);assert.equal((await mxn.json()).currency,"MXN");assert.equal(calls,2);
});

test("fiat amount boundaries use exact cents and retain currency precision",()=>{
 const cop={currency:"COP" as const,minimum:"4000"};assert.match(tucopAmountError("3999","COP",cop)!,/4\.000 COP/);assert.equal(tucopAmountError("4000","COP",cop),null);assert.ok(tucopAmountError("4000.01","COP",cop));assert.ok(tucopAmountError("4000.001","COP",cop));
 const brl={currency:"BRL" as const,minimum:"20",maximum:"90071992547409.91"};assert.ok(tucopAmountError("19,99","BRL",brl));assert.equal(tucopAmountError("20,00","BRL",brl),null);assert.equal(tucopAmountError(brl.maximum,"BRL",brl),null);assert.match(tucopAmountError("90071992547409.92","BRL",brl)!,/máximo/);assert.ok(tucopAmountError("4000","COP",brl));
});


test("Stellar minimum errors preserve safe USDC units instead of assuming fiat",async()=>{
 const client=new TucopClient({apiKey:"tcr_test_fixture",environment:"sandbox",fetcher:async()=>Response.json({code:"amount_below_minimum",source_chain:"stellar",minimum:money("2.0000000","USDC"),detail:"private provider detail"},{status:422})});
 await assert.rejects(()=>client.request("/direct/payments",{body:{},idempotencyKey:"payment:test-usdc-minimum"}),(error:any)=>error.code==="TUCOP_AMOUNT_BELOW_MINIMUM"&&error.message.includes("2 USDC")&&error.message.includes("Stellar")&&!error.message.includes("private"));
});
test("Stellar net minima use exact ledger units after the TuCOP fee for each payout currency",()=>{
 const check=(tucopProvider as any).assertTucopStellarMinimum;assert.equal(typeof check,"function");
 const fees=[{kind:"tucop",label:"TuCOP",amount:"0.01",currency:"USDC"},{kind:"consumer",label:"COP By",amount:"0.05",currency:"USDC"}];
 for(const [currency,below,exact] of [["COP","1.0099999","1.01"],["BRL","2.0099999","2.01"],["MXN","2.0099999","2.01"]]){
  assert.throws(()=>check(currency,below,fees),(error:any)=>error.code==="TUCOP_AMOUNT_BELOW_MINIMUM");
  assert.doesNotThrow(()=>check(currency,exact,fees));
 }
});
test("a new underfunded Stellar payout is rejected before POST while exact net minimum passes",async()=>{
 const f=await tucopFixture();await f.confirm();const context={customerId:"alice",operationId:"id",idempotencyKey:"payment:test-net-limit"};
 const quote=await f.provider.createQuote(f.request,context);
 quote.sourceAmount="2.01";quote.totalAmount="2.035";quote.fees=quote.fees.map(fee=>fee.kind==="tucop"?{...fee,amount:"0.02"}:fee);
 await assert.rejects(()=>f.provider.prepareFunding(f.request,quote,context),(error:any)=>error.code==="TUCOP_AMOUNT_BELOW_MINIMUM");
 assert.equal(f.creations(),0);
 quote.sourceAmount="2.02";quote.totalAmount="2.045";
 await f.provider.prepareFunding(f.request,quote,context);assert.equal(f.creations(),1);
 // Unknown outcomes must recover the same provider key even if old pricing is below today's floor.
 quote.sourceAmount="1";quote.totalAmount="1.025";
 await f.provider.prepareFunding(f.request,quote,{...context,recovery:true});assert.equal(f.creations(),1);
});
