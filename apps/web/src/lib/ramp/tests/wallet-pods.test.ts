import assert from "node:assert/strict";
import test from "node:test";
import { handleWalletRampRequest } from "../wallet-api";
import { PodsKycService } from "../kyc";
import { PodsClient } from "../providers/pods-client";
import { RampCodec } from "../codec";
import { RampService } from "../service";
import { MemoryKyc } from "./memory-kyc";
import { MemoryRepository } from "./memory";
import { address,otherAddress } from "./fixtures";

const origin="https://stellar.example",csrf="c".repeat(64),profileId="550e8400-e29b-41d4-a716-446655440000";
const applicant={cpf:"52998224725",email:"fixture@example.com"};
function setup(config:{enabled?:boolean;allowStellar?:boolean;sandbox?:boolean;network?:"mainnet"|"testnet"}={}){
 const network=config.network??"mainnet",codec=new RampCodec(Buffer.alloc(32,8).toString("base64")),kycRepo=new MemoryKyc(),repository=new MemoryRepository();
 const calls:{path:string;body:any}[]=[];let state="created";
 const client=new PodsClient({apiKey:"fake-pods-key",fetcher:async(input,init)=>{
  const url=new URL(String(input)),body=init?.body?JSON.parse(String(init.body)):undefined;calls.push({path:url.pathname,body});
  if(url.pathname.endsWith("/sessions")){assert.equal(body.walletAddress,address);assert.equal(body.externalUserId,`wallet_${network}_${address}`);assert.equal(body.redirectUrl,"https://stellar.example/");}
  if(url.pathname.endsWith("/reset")){assert.deepEqual(body,{kycUserId:profileId,redirectUrl:"https://stellar.example/"});state="created";}
  if(url.pathname.endsWith("/limits"))return Response.json({provider:"avenia",currency:"BRL",blocked:false,offramp:{remaining:"1000",remainingGlobalUsd:"200"}});
  return Response.json({kycUserId:profileId,status:state,brlaEnabled:state==="approved",walletAddress:address,verificationLink:"https://in.sumsub.com/websdk/fixture-only",verificationLinkExpiresAt:new Date(Date.now()+600000).toISOString()});
 }});
 const kyc=new PodsKycService(kycRepo,client,codec,{enabled:config.enabled??true,allowStellar:config.allowStellar??true,sandbox:config.sandbox,redirectUrl:"https://stellar.example/"});
 const provider={id:"tucop" as const,capability:()=>({id:"tucop" as const,available:false,networks:[]})};
 const options={env:{RAMP_WALLET_ENABLED:"true",RAMP_WEB_ORIGIN:origin,RAMP_INTERNAL_API_TOKEN:"i".repeat(40),NEXT_PUBLIC_CAVOS_NETWORK:network},runtime:async()=>({kyc,repository,service:new RampService(repository,()=>provider as any,codec),providers:{tucop:provider as any},defaultProvider:"tucop" as const,walletSessions:{read:(cookie:string)=>({address:cookie==="bob"?otherAddress:address,network,csrf}),customer:(session:any)=>`wallet_${session.network}_${session.address}`,challenge:async()=>({id:"fixture",message:"sign to authenticate"})} as any})};
 const call=(path:string,body?:unknown,headers:Record<string,string>={})=>handleWalletRampRequest(new Request(origin+"/api/wallet-ramp/"+path,{method:body===undefined?"GET":"POST",headers:{Origin:origin,Cookie:"copby_ramp=alice","Content-Type":"application/json","X-Ramp-CSRF":csrf,"X-Ramp-Customer-Id":"forged",...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),path.split("?")[0].split("/"),options);
 return {call,calls,kycRepo,state:(value:string)=>{state=value;}};
}

test("wallet Pods KYC derives its owner/address and survives disabled TuCOP",async()=>{
 const {call,calls,kycRepo,state}=setup();
 const capability=await call("pods/capabilities",undefined,{Cookie:""});assert.equal(capability.status,200);assert.equal((await capability.json()).enabled,true);
 assert.equal((await call("challenge",{address,network:"mainnet"})).status,201);
 const session=await call("pods/kyc/session",applicant);assert.equal(session.status,201);assert.equal(session.headers.get("Cache-Control"),"no-store");assert.equal((await session.json()).sandbox,false);
 assert.ok(await kycRepo.get(`wallet_mainnet_${address}`));assert.equal(await kycRepo.get("forged"),null);
 assert.equal((await call("pods/kyc/status",undefined,{Cookie:"copby_ramp=bob"})).status,404);
 assert.equal((await call("pods/kyc/status")).status,200);
 state("rejected_retryable");assert.equal((await call("pods/kyc/reset",{})).status,200);
 state("approved");const limits=await call("pods/limits");assert.equal(limits.status,200);assert.equal((await limits.json()).offramp.remaining,"1000");
 assert.equal(calls.filter(call=>call.path.endsWith("/sessions")).length,1);
 assert.equal((await call("quotes",{amount:"25",currency:"BRL",destinationId:"11111111-1111-4111-8111-111111111111"})).status,503);
});

test("wallet KYC rejects forged profile/address/redirect, missing auth and CSRF before provider calls",async()=>{
 const {call,calls}=setup();
 for(const extra of [{walletAddress:otherAddress},{kycUserId:profileId},{customerId:"bob"},{redirectUrl:"https://evil.example"}])assert.equal((await call("pods/kyc/session",{...applicant,...extra})).status,400);
 assert.equal((await call("pods/kyc/session",applicant,{Cookie:""})).status,401);
 assert.equal((await call("pods/kyc/session",applicant,{"X-Ramp-CSRF":"wrong"})).status,403);
 assert.equal((await call("pods/kyc/session",applicant,{Origin:"https://evil.example"})).status,403);
 assert.equal((await call("pods/kyc/status?kycUserId="+profileId)).status,400);
 assert.equal((await call("pods/kyc/reset",{kycUserId:profileId})).status,400);
 assert.equal(calls.length,0);
});

test("wallet KYC never opens Stellar testnet or pBRL sandbox as a mainnet verification",async()=>{
 for(const config of [{enabled:false},{allowStellar:false},{sandbox:true},{network:"testnet" as const}]){
  const {call,calls}=setup(config);const capability=await call("pods/capabilities",undefined,{Cookie:""});assert.equal(capability.status,200);assert.equal((await capability.json()).enabled,false);
  assert.equal((await call("pods/kyc/session",applicant)).status,503);assert.equal(calls.length,0);
 }
});
