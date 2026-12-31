import assert from "node:assert/strict";
import test from "node:test";
import * as api from "../wallet-api";
import { RampService } from "../service";
import { RampCodec } from "../codec";
import { MemoryRepository } from "./memory";
import { address,otherAddress } from "./fixtures";
const origin="https://stellar.example",csrf="f".repeat(64);
function setup(){
 const handler=(api as any).handleWalletRampRequest;assert.equal(typeof handler,"function","browser facade must exist");
 const repository=new MemoryRepository(),codec=new RampCodec(Buffer.alloc(32,3).toString("base64"));let input:any;
 const provider={id:"tucop",capability:()=>({available:true,networks:["testnet"]}),createQuote:async(r:any)=>{input=r;return {providerQuoteId:"q",expiresAt:new Date(Date.now()+120000).toISOString(),sourceAmount:"5",destinationAmount:"25",fees:[],funding:{kind:"unavailable",reason:"accept"}};}};
 const service=new RampService(repository,()=>provider as any,codec);
 const sessions={config:{origin,network:"testnet"},read:(v:string)=>({address:v==="bob"?otherAddress:address,network:"testnet",csrf}),customer:(s:any)=>`wallet_${s.network}_${s.address}`};
 const options={env:{RAMP_WALLET_ENABLED:"true",RAMP_WEB_ORIGIN:origin,RAMP_INTERNAL_API_TOKEN:"x".repeat(40),NEXT_PUBLIC_CAVOS_NETWORK:"testnet"},runtime:async()=>({repository,service,providers:{tucop:provider},defaultProvider:"tucop",walletSessions:sessions})};
 const call=(path:string,body?:any,headers?:Record<string,string>)=>handler(new Request(origin+"/api/wallet-ramp/"+path,{method:body?"POST":"GET",headers:{Origin:origin,Cookie:"copby_ramp=alice","Content-Type":"application/json","X-Ramp-CSRF":csrf,"Idempotency-Key":"browser-quote-key","X-Ramp-Customer-Id":"forged-customer",...headers},...(body?{body:JSON.stringify(body)}:{})}),path.split("/"),options);
 return {call,repository,input:()=>input};
}
test("browser quotes derive wallet/customer/network and reject spoofed source or admin paths",async()=>{
 const {call,repository,input}=setup();const result=await call("quotes",{destinationId:"11111111-1111-4111-8111-111111111111",currency:"BRL",amount:"25.00"});assert.equal(result.status,201);const op=await result.json();assert.equal(input().sourceAddress,address);assert.equal(input().network,"testnet");assert.equal(input().provider,"tucop");
 assert.equal((await call("quotes/browser-quote-key")).status,200);
 assert.ok(await repository.get(`wallet_testnet_${address}`,op.id));assert.equal(await repository.get("forged-customer",op.id),null);
 assert.equal((await call("quotes",{sourceAddress:otherAddress,amount:"25",currency:"BRL",destinationId:"11111111-1111-4111-8111-111111111111"})).status,400);
 assert.equal((await call("reconcile",{})).status,404);
 assert.equal((await call("operations/"+op.id,undefined,{Cookie:"copby_ramp=bob"})).status,404);
});
test("browser mutations require configured origin and CSRF before provider calls",async()=>{
 const {call,input}=setup();const body={amount:"25",currency:"BRL",destinationId:"11111111-1111-4111-8111-111111111111"};
 assert.equal((await call("quotes",body,{Origin:"https://attacker.example"})).status,403);
 assert.equal((await call("quotes",body,{"X-Ramp-CSRF":"wrong"})).status,403);assert.equal(input(),undefined);
});

test("wallet logout clears the browser cookie even when payments are disabled",async()=>{
 const handler=(api as any).handleWalletRampRequest;
 const result=await handler(new Request(origin+"/api/wallet-ramp/session",{method:"DELETE",headers:{Origin:origin}}),["session"],{env:{RAMP_WALLET_ENABLED:"false",RAMP_WEB_ORIGIN:origin}});
 assert.equal(result.status,200);assert.match(result.headers.get("Set-Cookie")??"",/Max-Age=0/);
});

test("browser origin validation uses the incoming host when Next normalizes the internal request URL",async()=>{
 const handler=(api as any).handleWalletRampRequest,env={RAMP_WALLET_ENABLED:"false",RAMP_WEB_ORIGIN:origin};
 const normalized=new Request("http://localhost:3017/api/wallet-ramp/capabilities",{headers:{Host:"stellar.example"}});
 assert.equal((await handler(normalized,["capabilities"],{env})).status,200);
 const forged=new Request(origin+"/api/wallet-ramp/capabilities",{headers:{Host:"attacker.example"}});assert.equal((await handler(forged,["capabilities"],{env})).status,403);
 const crossOrigin=new Request("http://localhost:3017/api/wallet-ramp/session",{method:"DELETE",headers:{Host:"stellar.example",Origin:"https://attacker.example"}});assert.equal((await handler(crossOrigin,["session"],{env})).status,403);
});

test("SPEI quota is authenticated, wallet-scoped, current and never query-controlled",async()=>{
 const {call,repository}=setup();let calls=0;
 (repository as any).speiQuota=async(customer:string,at:number)=>{calls++;assert.equal(customer,`wallet_testnet_${address}`);assert.ok(Math.abs(Date.now()-at)<1000);return {month:"2026-12",limit:"35000",used:"50",reserved:"25",remaining:"34925"};};
 assert.equal((await call("spei-quota",undefined,{Cookie:""})).status,401);assert.equal(calls,0);
 const result=await call("spei-quota");assert.equal(result.status,200);assert.match(result.headers.get("Cache-Control")??"",/no-store/);assert.equal((await result.json()).remaining,"34925");assert.equal(calls,1);
 const handler=(api as any).handleWalletRampRequest;
 // Keep the actual router path separate from the URL query, as Next does.
 const response=await handler(new Request(origin+"/api/wallet-ramp/spei-quota?month=2025-01",{headers:{Cookie:"copby_ramp=alice"}}),["spei-quota"],{env:{RAMP_WALLET_ENABLED:"true",RAMP_WEB_ORIGIN:origin},runtime:()=>({providers:{tucop:{capability:()=>({available:true,networks:["testnet"]})}},walletSessions:{read:()=>({address,network:"testnet",csrf}),customer:()=>"alice"},repository})});
 assert.equal(response.status,400);assert.equal(calls,1);
});

test("private SPEI-only client rejects direct attempts for disabled rails and other wallets",async()=>{
 const host="two.copby.money",url="https://"+host;
 const sessions={read:()=>({address,network:"testnet",csrf}),customer:()=>"wallet_testnet_"+address};
 let customer="";
 const runtime={walletSessions:sessions,providers:{tucop:{capability:()=>({available:true,networks:["testnet"]})}},
   tucop:{client:{payLimits:()=>({currency:"MXN"})},destinations:{get:()=>({snapshot:{currency:"BRL"}})}},
   repository:{speiQuota:(id:string)=>{customer=id;return {};}},
   service:{get:()=>({provider:"tucop",request:{provider:"tucop",currency:"COP",sourceAddress:address,network:"testnet"}})}};
 const call=(path:string,body?:object,bound=address)=>api.handleWalletRampRequest(new Request(url+"/"+path,{
   method:body?"POST":"GET",headers:{Host:host,Origin:url,Cookie:"copby_ramp=ok","Content-Type":"application/json","X-Ramp-CSRF":csrf},body:JSON.stringify(body)
 }),path.split("?")[0].split("/"),{
   env:{RAMP_WEB_ORIGIN:origin,RAMP_WALLET_ENABLED:"true"},runtime:()=>runtime as any,
   authorize:async()=>({id:"two",address:bound,bind:async()=>{},view:{email:"ana@example.org",name:"Two",origin:url,send:true,receive:true,currencies:["MXN"]}})
 });
 for(const rail of ["BRL","COP"]){
   assert.equal((await call("limits?currency="+rail)).status,403);
   assert.equal((await call("destinations",{currency:rail})).status,403);
   assert.equal((await call("quotes",{currency:rail})).status,403);
 }
 for(const action of ["accept","prepare"])assert.equal((await call("operations/11111111-1111-4111-8111-111111111111/"+action,{})).status,403);
 assert.equal((await call("destinations/id")).status,403);
 assert.equal((await call("session",undefined,otherAddress)).status,403);
 assert.equal((await call("limits?currency=MXN")).status,200);
 assert.equal((await call("spei-quota")).status,200);
 assert.equal(customer,"wl-two_wallet_testnet_"+address);
});
