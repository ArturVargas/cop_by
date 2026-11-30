import assert from "node:assert/strict";
import test from "node:test";
import { TucopClient } from "../tucop/client";
import { PodsClient } from "../providers/pods-client";
import { checkStellarAccount } from "../tucop/stellar-account";
test("provider clients work in Workers and never follow credential-bearing redirects",async()=>{
 for(const provider of ["tucop","pods"]){
  let calls=0,redirect=false;const modes:unknown[]=[];
  const fetcher:typeof fetch=async(_url,init)=>{calls++;modes.push(init?.redirect);if(init?.redirect==="error")throw new TypeError("Unsupported Workers redirect mode");return redirect?new Response(null,{status:302,headers:{Location:"https://untrusted.example/"}}):Response.json({ok:true});};
  const client=provider==="tucop"?new TucopClient({apiKey:"tcr_test_fixture",environment:"sandbox",fetcher}):new PodsClient({apiKey:"fixture",fetcher});
  assert.deepEqual(await client.request("/consumer"),{ok:true});redirect=true;
  await assert.rejects(()=>client.request("/consumer"));assert.equal(calls,2);assert.deepEqual(modes,["manual","manual"]);
 }
});
test("Stellar account checks reject redirects without following them",async()=>{
 const original=globalThis.fetch;let calls=0;const modes:unknown[]=[];
 globalThis.fetch=async(_url,init)=>{calls++;modes.push(init?.redirect);return new Response(null,{status:302,headers:{Location:"https://untrusted.example/"}});};
 try{await assert.rejects(()=>checkStellarAccount("mainnet","G"+"A".repeat(55)));assert.equal(calls,1);assert.deepEqual(modes,["manual"]);}finally{globalThis.fetch=original;}
});
