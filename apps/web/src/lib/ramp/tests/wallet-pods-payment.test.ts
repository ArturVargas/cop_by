import assert from "node:assert/strict";
import test from "node:test";
import {Account,Asset,BASE_FEE,Memo,Networks,Operation,TransactionBuilder} from "@stellar/stellar-sdk";
import { handleWalletRampRequest } from "../wallet-api";
import { PodsKycService } from "../kyc";
import { PodsClient } from "../providers/pods-client";
import { inspectPodsXdr } from "../providers/pods-xdr";
import { RampCodec } from "../codec";
import { RampService } from "../service";
import { MemoryKyc } from "./memory-kyc";
import { MemoryRepository } from "./memory";
import { address,muxed,otherAddress } from "./fixtures";
import { STELLAR_USDC_MAINNET } from "@/lib/cavos-config";
import type { PodsQuoteRequest,RampProvider,RampQuote } from "../types";
const origin="https://stellar.example",csrf="c".repeat(64),profileId="550e8400-e29b-41d4-a716-446655440010";
function setup(){
 const codec=new RampCodec(Buffer.alloc(32,8).toString("base64")),repository=new MemoryRepository(),kycRepo=new MemoryKyc();let approved=true,available=true,quoteInput:PodsQuoteRequest|undefined;
 const client=new PodsClient({apiKey:"fake-pods-key",fetcher:async(input)=>Response.json(String(input).includes("/sessions")?{kycUserId:profileId,status:"created",verificationLink:null}:{kycUserId:profileId,status:approved?"approved":"rejected",brlaEnabled:approved,walletAddress:address})});
 const kyc=new PodsKycService(kycRepo,client,codec,{enabled:true,allowStellar:true,redirectUrl:origin+"/"});
 let unsignedXdr="";
 const provider:RampProvider={id:"pods",capability:()=>({id:"pods",available,networks:["mainnet"]}),createQuote:async input=>{
  assert.equal(input.provider,"pods");quoteInput=input as PodsQuoteRequest;const expiresAt=new Date(Date.now()+120000).toISOString();
  const tx=new TransactionBuilder(new Account(address,"100"),{fee:BASE_FEE,networkPassphrase:Networks.PUBLIC}).addMemo(Memo.id("123456789")).addOperation(Operation.payment({destination:muxed,asset:new Asset("USDC",STELLAR_USDC_MAINNET.issuer),amount:input.amount})).setTimebounds(0,Math.floor(Date.parse(expiresAt)/1000)).build();unsignedXdr=tx.toXDR();
  return {providerQuoteId:"synthetic-pods-quote",sourceAmount:input.amount,totalAmount:input.amount,destinationAmount:"12.5",destinationCurrency:"BRL",expiresAt,fees:[],funding:inspectPodsXdr({unsignedXdr,originAddress:address,destination:muxed,amount:input.amount,expiresAt},Date.now())} as RampQuote;
 },getStatus:async()=>({state:"awaiting_funding",observedAt:Date.now()}),verifyWebhook:()=>{throw Error("unused");}};
 const service=new RampService(repository,()=>provider,codec);
 const options={env:{RAMP_WALLET_ENABLED:"true",RAMP_WEB_ORIGIN:origin,RAMP_INTERNAL_API_TOKEN:"i".repeat(40),NEXT_PUBLIC_CAVOS_NETWORK:"mainnet"},runtime:()=>({kyc,repository,service,providers:{pods:provider},defaultProvider:"tucop" as const,walletSessions:{read:(cookie:string)=>({address:cookie==="bob"?otherAddress:address,network:"mainnet",csrf}),customer:(session:any)=>`wallet_mainnet_${session.address}`,challenge:async()=>({id:"fixture",message:"sign"})} as any})};
 const call=(path:string,body?:unknown,headers:Record<string,string>={})=>handleWalletRampRequest(new Request(origin+"/api/wallet-ramp/"+path,{method:body===undefined?"GET":"POST",headers:{Origin:origin,Cookie:"copby_ramp=alice","Content-Type":"application/json","X-Ramp-CSRF":csrf,"Idempotency-Key":"synthetic-pods-key",...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),path.split("?")[0].split("/"),options);
 return {call,repository,quote:()=>quoteInput,unsigned:()=>unsignedXdr,approve:(v:boolean)=>{approved=v;},available:(v:boolean)=>{available=v;}};
}
test("Pods wallet quote derives approved profile/address and protects route ownership without TuCOP",async()=>{
 const f=setup(),body={amount:"2.5",pixKey:"fixture@example.com",thirdParty:true};
 const cap=await (await f.call("pods/capabilities",undefined,{Cookie:""})).json();assert.equal(cap.paymentsEnabled,true);
 assert.equal((await f.call("pods/kyc/session",{cpf:"52998224725",email:"fixture@example.com"})).status,201);
 for(const forged of [{provider:"tucop"},{sourceAddress:otherAddress},{network:"testnet"},{kycUserId:profileId},{unsignedXdr:"bad"}])assert.equal((await f.call("pods/quotes",{...body,...forged})).status,400);
 assert.equal(f.quote(),undefined);assert.equal((await f.call("pods/quotes",body,{"X-Ramp-CSRF":"wrong"})).status,403);
 const created=await f.call("pods/quotes",body);assert.equal(created.status,201);const op=await created.json();assert.equal(op.provider,"pods");assert.equal(op.quote.recipientKeyMasked,"***.com");assert.equal(f.quote()?.sourceAddress,address);assert.equal(f.quote()?.kycUserId,profileId);assert.equal(f.quote()?.thirdParty,true);
 assert.equal((await f.call("pods/quotes/synthetic-pods-key")).status,200);
 assert.equal((await f.call(`operations/${op.id}`)).status,503);
 assert.equal((await f.call(`pods/operations/${op.id}`,undefined,{Cookie:"copby_ramp=bob"})).status,404);
 const accepted=await (await f.call(`pods/operations/${op.id}/accept`,{})).json();assert.equal(accepted.state,"awaiting_funding");assert.equal(accepted.quote.funding.kind,"stellar_xdr");assert.ok(accepted.quote.funding.networkFee);assert.equal(accepted.quote.funding.unsignedXdr,undefined);assert.ok(!JSON.stringify(accepted).includes(f.unsigned()));
});
test("Pods prepare persists exact XDR once, checks spendable XLM, binds reported hash, and keeps recovery without new KYC",async()=>{
 const f=setup();await f.call("pods/kyc/session",{cpf:"52998224725",email:"fixture@example.com"});
 const op=await (await f.call("pods/quotes",{amount:"2.5",pixKey:"fixture@example.com",thirdParty:false})).json();const accepted=await (await f.call(`pods/operations/${op.id}/accept`,{})).json();
 const oldFetch=globalThis.fetch;let horizonReads=0,nativeBalance="3";
 try{globalThis.fetch=async input=>{horizonReads++;const url=String(input);if(url.includes("/ledgers?"))return Response.json({_embedded:{records:[{base_reserve_in_stroops:5000000}]}});assert.equal(url,`https://horizon.stellar.org/accounts/${address}`);return Response.json({account_id:address,sequence:"100",subentry_count:1,num_sponsoring:0,num_sponsored:0,balances:[{asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:STELLAR_USDC_MAINNET.issuer,balance:"50",selling_liabilities:"0",is_authorized:true},{asset_type:"native",balance:nativeBalance,selling_liabilities:"0"}]});};
 nativeBalance="1.5";const low=await f.call(`pods/operations/${op.id}/prepare`,{reviewRevision:accepted.quote.reviewRevision});assert.equal(low.status,422);assert.equal((await low.json()).error.code,"INSUFFICIENT_XLM");
 nativeBalance="3";const preparedResponse=await f.call(`pods/operations/${op.id}/prepare`,{reviewRevision:accepted.quote.reviewRevision});assert.equal(preparedResponse.status,200);const prepared=await preparedResponse.json();assert.equal(prepared.transaction.unsignedXdr,f.unsigned());assert.equal(prepared.transaction.submission,"horizon");const before=horizonReads;
 const retry=await (await f.call(`pods/operations/${op.id}/prepare`,{reviewRevision:accepted.quote.reviewRevision})).json();assert.equal(retry.transaction.hash,prepared.transaction.hash);assert.equal(horizonReads,before);
 assert.equal((await f.call(`pods/operations/${op.id}/funding`,{txHash:"b".repeat(64)})).status,409);
 f.approve(false);f.available(false);assert.equal((await f.call(`pods/operations/${op.id}/funding`,{txHash:prepared.transaction.hash})).status,200);const read=await f.call(`pods/operations/${op.id}`);assert.equal(read.status,200);assert.equal((await read.json()).state,"funding_reported");
 }finally{globalThis.fetch=oldFetch;}
});
