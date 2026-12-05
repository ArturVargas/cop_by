import assert from "node:assert/strict";
import test from "node:test";
import { PodsSandboxClient, PBRL_TOKEN, isSandboxKycLink } from "../providers/pods-sandbox";
const wallet="0x0000000000000000000000000000000000000001";
function fixture(){const calls:{path:string;body:unknown}[]=[];const fetcher:typeof fetch=async(input,init)=>{const url=new URL(String(input)),body=init?.body?JSON.parse(String(init.body)):undefined;calls.push({path:url.pathname,body});if(url.pathname.endsWith("/confirmed")&&!body?.quoteId)return Response.json({error:{code:"VALIDATION_ERROR"}},{status:422});const amount=url.searchParams.get("amountIn")??"1000000000000000000000";return Response.json({quote:{id:"550e8400-e29b-41d4-a716-446655440000",quoteId:"550e8400-e29b-41d4-a716-446655440000",originChain:"base-sepolia",destinationChain:"fiat",tokenIn:{contract:PBRL_TOKEN,symbol:"pBRL",decimals:18,amount},tokenOut:{contract:"BRL",symbol:"BRL",decimals:2,amount:"100000"},deadlineDate:new Date(Date.now()+900000).toISOString(),feeBreakdown:{charges:[]}},transactionData:[]});};return {client:new PodsSandboxClient({enabled:true,apiKey:"fake-key",baseUrl:"https://staging.example.test",fetcher}),calls};}
test("sandbox accepts 18-decimal pBRL through 1000 BRL and a fifteen-minute quote",async()=>{const {client,calls}=fixture();await client.preflight();const quote=await client.quote("offramp",wallet,"1000.00","test@example.com");assert.equal(quote.rawInput,"1000000000000000000000");assert.equal(quote.amountBrl,"1000");assert.equal(calls[1].path,"/v2/swap/quote");await assert.rejects(()=>client.quote("offramp",wallet,"1000.01","test@example.com"));});
test("production-like 404 blocks sandbox before any profile or quote creation",async()=>{let calls=0;const client=new PodsSandboxClient({enabled:true,apiKey:"fake",baseUrl:"https://api.pods.finance",fetcher:async()=>{calls++;return Response.json({error:{code:"NOT_FOUND"}},{status:404});}});await assert.rejects(()=>client.preflight(),/sandbox/);await assert.rejects(()=>client.quote("offramp",wallet,"1","test@example.com"));assert.equal(calls,1);});
test("sandbox cannot silently reuse the live Stellar provider or run without explicit config",async()=>{assert.throws(()=>new PodsSandboxClient({enabled:false,apiKey:"fake",baseUrl:"https://staging.example.test"}));const {client}=fixture();await assert.rejects(()=>client.quote("offramp",wallet,"1","test@example.com"));});

test("published hosted sandbox link uses the reserved .invalid domain",()=>{assert.equal(isSandboxKycLink("https://not-a-real-verification-link.invalid/hosted/123"),true);assert.equal(isSandboxKycLink("https://sandbox.example.com/hosted/123"),false);assert.equal(isSandboxKycLink("https://in.sumsub.com/hosted/123"),false);});

test("sandbox runner selects the dedicated key and confirmed staging host without live-key fallback",async()=>{
 const module=await import("../providers/pods-sandbox");const config=(module as any).sandboxSettings;assert.equal(typeof config,"function");
 const result=config({PODS_SANDBOX_API_KEY:"sandbox-key",PODS_API_KEY:"live-key",PODS_SANDBOX_ENABLED:"true"},false);assert.equal(result.apiKey,"sandbox-key");assert.equal(result.baseUrl,"https://staging-api.pods.finance");assert.equal(result.enabled,true);
 assert.throws(()=>config({PODS_API_KEY:"live-key",PODS_SANDBOX_ENABLED:"true"},false));
 assert.throws(()=>config({PODS_SANDBOX_API_KEY:"sandbox-key",PODS_SANDBOX_API_BASE_URL:"https://api.pods.finance",PODS_SANDBOX_ENABLED:"true"},false));
});

test("a staging customer restriction stops the sandbox without attempting settlement or a live fallback",async()=>{
 const calls:string[]=[];const client=new PodsSandboxClient({enabled:true,apiKey:"sandbox-fixture",baseUrl:"https://staging-api.pods.finance",fetcher:async(input)=>{
  const url=new URL(String(input));assert.equal(url.origin,"https://staging-api.pods.finance");calls.push(url.pathname);
  return url.pathname.endsWith("/confirmed")?Response.json({error:{code:"VALIDATION_ERROR"}},{status:422}):Response.json({error:{code:"SANDBOX_CUSTOMER_RESTRICTED"}},{status:403});
 }});await client.preflight();await assert.rejects(()=>client.quote("onramp",wallet,"1"),(error:any)=>error.code==="PODS_SANDBOX_CUSTOMER_RESTRICTED");assert.deepEqual(calls,["/v2/swap/status/sandbox/confirmed","/v2/swap/quote"]);
});
