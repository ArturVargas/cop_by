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
