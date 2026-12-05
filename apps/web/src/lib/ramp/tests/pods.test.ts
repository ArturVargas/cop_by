import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { PodsRampProvider } from "../providers/pods";
import { address, muxed, now, otherAddress, podsResponse, podsUnsignedXdr, request, token } from "./fixtures";

function fixture(change?: (value: ReturnType<typeof podsResponse>) => unknown, configuredToken=token) {
  const calls: URL[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input)); calls.push(url);
    assert.equal(new Headers(init?.headers).get("x-api-key"), "test-secret");
    const body = url.pathname.includes("/kyc/") ? { kycUserId: request.kycUserId, status: "approved", brlaEnabled: true, walletAddress: address } : url.pathname.includes("/limits") ? {provider:"avenia",currency:"BRL",blocked:false,offramp:{remaining:"10000",remainingGlobalUsd:"10000"}} : (change ? change(podsResponse()) : podsResponse());
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const provider = new PodsRampProvider({ apiKey: "test-secret", enabled: true, stellarToken: configuredToken, fetcher, now: () => now });
  return { provider, calls };
}
test("Pods uses approved wallet KYC and the exact seven-decimal PIX quote contract", async () => {
  const { provider, calls } = fixture(); const quote = await provider.createQuote(request);
  assert.equal(calls.length, 3); assert.equal(calls[2].pathname, "/v2/swap/quote");
  for (const [key,value] of Object.entries({ originChain:"stellar", destinationChain:"fiat", tokenIn:token, tokenOut:"BRL", amountIn:"150000000", originAddress:address, pixKey:request.pixKey, thirdParty:"true" })) assert.equal(calls[2].searchParams.get(key), value);
  assert.equal(quote.destinationAmount, "75"); assert.equal(quote.fees[0].amount,"0.2");
  assert.equal(quote.funding.kind,"stellar_xdr"); if(quote.funding.kind==="stellar_xdr") { assert.equal(quote.funding.destination,muxed); assert.equal(quote.funding.unsignedXdr,podsResponse().xdrUnsigned); }
});
test("wrong network, amounts and route metadata cannot authorize funding", async () => {
  const { provider }=fixture(); await assert.rejects(()=>provider.createQuote({...request,network:"testnet"}));
  for(const change of [ (v:ReturnType<typeof podsResponse>)=>{v.quote.tokenIn.decimals=6;return v;},(v:ReturnType<typeof podsResponse>)=>{v.quote.tokenIn.amount="150000001";return v;},(v:ReturnType<typeof podsResponse>)=>{v.quote.originChain="base";return v;} ]) await assert.rejects(()=>fixture(change).provider.createQuote(request));
  for(const destination of [address,"0x0000000000000000000000000000000000000001",""]) {
    await assert.rejects(()=>fixture(v=>({...v,depositAddress:destination})).provider.createQuote(request));
  }
  await assert.rejects(()=>fixture(v=>({...v,transactionData:[{to:"0x123"}]})).provider.createQuote(request));
});
test("KYC mismatches stop before a quote is created and disabled providers stay unavailable", async () => {
  let calls=0;const provider=new PodsRampProvider({apiKey:"test-secret",enabled:true,stellarToken:token,fetcher:async()=>{calls++;return new Response(JSON.stringify({kycUserId:request.kycUserId,status:"approved",brlaEnabled:true,walletAddress:"other"}));}});
  await assert.rejects(()=>provider.createQuote(request));assert.equal(calls,1);
  assert.equal(new PodsRampProvider({}).capability().available,false);
});
test("webhook signature matches the published Pods fixture and rejects replay/tampering", () => {
  const secret="whsec_0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const body=new TextEncoder().encode('{"messageType":"ACTION_UPDATE","data":{"status":"confirmed"}}');
  const headers=new Headers({"X-Deframe-Webhook-Id":"674a1b2c3d4e5f60718293a4","X-Deframe-Webhook-Timestamp":"1783512000","X-Deframe-Webhook-Signature":"v1=b33e9026df818bb669129d01390c580f4097efcdaaca0a2c2bb03493e7c9c5f2"});
  const provider=new PodsRampProvider({webhookSecret:secret,now:()=>1783512000000});
  assert.equal(provider.verifyWebhook(body,headers).id,"674a1b2c3d4e5f60718293a4");
  assert.throws(()=>provider.verifyWebhook(new TextEncoder().encode('{}'),headers));
  assert.throws(()=>new PodsRampProvider({webhookSecret:secret,now:()=>1783512400000}).verifyWebhook(body,headers));
  const raw=new TextEncoder().encode('{"messageType":"ACTION_UPDATE","data":{"id":"action-1","status":"SUCCESS"}}');
  headers.set("X-Deframe-Webhook-Signature","v1="+createHmac("sha256",secret).update("1783512000.674a1b2c3d4e5f60718293a4.").update(raw).digest("hex"));
  assert.equal(provider.verifyWebhook(raw,headers).actionId,"action-1");
});
test("only canonical PIX fulfillment becomes paid and quote metadata survives config changes", async () => {
  const quote=await fixture().provider.createQuote(request);
  let body:Record<string,unknown>={...podsResponse().quote,status:"fulfilled",updatedAt:new Date(now).toISOString(),fiatSettlement:{method:"PIX",endToEndId:"E-test"}};
  const provider=new PodsRampProvider({apiKey:"test-secret",stellarToken:"changed",now:()=>now,fetcher:async()=>new Response(JSON.stringify(body))});
  assert.equal((await provider.getStatus(request,quote)).state,"paid");
  body={...body,fiatSettlement:undefined};assert.equal((await provider.getStatus(request,quote)).state,"processing"); assert.equal((await provider.getStatus(request,quote)).providerStatus,"fulfilled");
  body={...body,fiatSettlement:{method:"WIRE"}};await assert.rejects(()=>provider.getStatus(request,quote));
  body={...body,status:"SUCCESS"};await assert.rejects(()=>provider.getStatus(request,quote));
});
test("provider timeouts and private error payloads stay safe", async () => {
  const provider=new PodsRampProvider({apiKey:"secret",enabled:true,stellarToken:token,timeoutMs:5,fetcher:async(_input,init)=>new Promise((_resolve,reject)=>init!.signal!.addEventListener("abort",()=>reject(new Error("private data"))))});
  await assert.rejects(()=>provider.createQuote(request),(error:unknown)=>error instanceof Error && error.message.includes("consultar Pods") && !error.message.includes("private"));
  const failed=new PodsRampProvider({apiKey:"secret",enabled:true,stellarToken:token,fetcher:async()=>new Response(JSON.stringify({error:{code:"RATE_LIMIT",message:"private PIX value"}}),{status:429})});
  await assert.rejects(()=>failed.createQuote(request),(error:unknown)=>error instanceof Error && !error.message.includes("private PIX"));
});
test("settlement for a different BRL amount is rejected",async()=>{
  const quote=await fixture().provider.createQuote(request);const body={...podsResponse().quote,tokenOut:{...podsResponse().quote.tokenOut,amount:"7600",expectedAmountOut:"7600"},status:"fulfilled",updatedAt:new Date(now).toISOString(),fiatSettlement:{method:"PIX"}};
  const provider=new PodsRampProvider({apiKey:"secret",now:()=>now,fetcher:async()=>new Response(JSON.stringify(body))});
  await assert.rejects(()=>provider.getStatus(request,quote));
});
test("blocked limits stop before a quote and deprecated aliases cannot bypass them",async()=>{
 let quotes=0;const provider=new PodsRampProvider({apiKey:"fake-key",enabled:true,stellarToken:token,fetcher:async(input)=>{const path=new URL(String(input)).pathname;if(path.includes("/kyc/"))return Response.json({kycUserId:request.kycUserId,status:"approved",brlaEnabled:true,walletAddress:address});if(path.includes("/limits"))return Response.json({provider:"avenia",currency:"BRL",blocked:true,remaining:"1000000",offramp:{remaining:"0",remainingGlobalUsd:"0"}});quotes++;return Response.json(podsResponse());}});
 await assert.rejects(()=>provider.createQuote(request));assert.equal(quotes,0);
});

test("Pods binds quote-level deposit, Stellar chain and exact original XDR", async () => {
  for (const change of [
    (v: ReturnType<typeof podsResponse>) => ({...v, type:"evm"}),
    (v: ReturnType<typeof podsResponse>) => ({...v, chainId:1}),
    (v: ReturnType<typeof podsResponse>) => ({...v, quote:{...v.quote,tokenIn:{...v.quote.tokenIn,chainId:1}}}),
    (v: ReturnType<typeof podsResponse>) => ({...v, quote:{...v.quote,depositAddress:otherAddress}}),
    (v: ReturnType<typeof podsResponse>) => ({...v, xdrUnsigned:podsUnsignedXdr({amount:"15.0000001"})}),
    (v: ReturnType<typeof podsResponse>) => ({...v, xdrUnsigned:podsUnsignedXdr({extraPayment:true})}),
    (v: ReturnType<typeof podsResponse>) => ({...v, xdrUnsigned:"not an xdr"}),
    (v: ReturnType<typeof podsResponse>) => ({...v, userOperation:{callData:"0x123"}}),
  ]) await assert.rejects(()=>fixture(change).provider.createQuote(request));
  const quote = await fixture(v=>{ const {depositAddress,...body}=v; return body; }).provider.createQuote(request);
  assert.equal(quote.funding.kind,"stellar_xdr");
});
test("fees preserve authoritative units, asset and invoice without increasing gross USDC", async () => {
  const quote=await fixture(v=>({...v,quote:{...v.quote,feeBreakdown:{charges:[
    {kind:"pods",label:"Sponsored",amountRaw:"1234567",decimals:7,symbol:"USDC",asset:"tokenIn",feeSettlement:"invoice",amountHumanized:"9999"},
    {kind:"paymentRail",label:"PIX",amountRaw:"20",decimals:2,symbol:"BRL",asset:"tokenOut"}
  ]}}})).provider.createQuote(request);
  assert.equal(quote.sourceAmount,"15");
  assert.deepEqual(quote.fees[0],{kind:"pods",label:"Sponsored",amountRaw:"1234567",amount:"0.1234567",decimals:7,currency:"USDC",asset:"tokenIn",feeSettlement:"invoice"});
  for(const charge of [{asset:"tokenOut",symbol:"USDC",decimals:7},{asset:"tokenIn",symbol:"BRL",decimals:2},{asset:"tokenIn",symbol:"USDC",decimals:6}])
    await assert.rejects(()=>fixture(v=>({...v,quote:{...v.quote,feeBreakdown:{charges:[{kind:"pods",label:"fee",amountRaw:"1",...charge}]}}})).provider.createQuote(request));
});
test("status omits fee breakdown and preserves receipt IDs and provider state", async () => {
  const quote=await fixture().provider.createQuote(request);
  const {feeBreakdown,...metadata}=podsResponse().quote;
  let status:Record<string,unknown>={...metadata,status:"fulfilled",updatedAt:new Date(now).toISOString(),fiatSettlement:{method:"PIX"}};
  const provider=new PodsRampProvider({apiKey:"fake-key",now:()=>now,fetcher:async()=>Response.json(status)});
  assert.equal((await provider.getStatus(request,quote)).state,"paid");
  status={...status,status:"refunded",fiatSettlement:{method:"PIX",endToEndId:"eOriginal",refundEndToEndId:"Drefund"},failure:{code:"THIRD_PARTY_PAYER"}};
  assert.deepEqual(await provider.getStatus(request,quote),{state:"refunded",providerStatus:"refunded",observedAt:now,receiptId:"eOriginal",refundReceiptId:"Drefund",failureCode:"THIRD_PARTY_PAYER"});
});

test("Pods accepts canonical token aliases and optional BRL contract but rejects foreign issuers",async()=>{
  for(const configToken of ["USDC",token]) for(const returnedToken of ["USDC",token]) {
    const quote=await fixture(v=>{const {contract,...tokenOut}=v.quote.tokenOut;return {...v,quote:{...v.quote,tokenIn:{...v.quote.tokenIn,contract:returnedToken},tokenOut}};},configToken).provider.createQuote(request);
    assert.equal(quote.providerTokenId,returnedToken);assert.equal(quote.funding.kind,"stellar_xdr");
  }
  assert.equal(fixture(undefined,`USDC:${otherAddress}`).provider.capability().available,false);
  await assert.rejects(()=>fixture(v=>({...v,quote:{...v.quote,tokenIn:{...v.quote.tokenIn,contract:`USDC:${otherAddress}`}}})).provider.createQuote(request));
});
test("canonical state survives an early PIX receipt; testnet status cannot authorize mainnet",async()=>{
  const quote=await fixture().provider.createQuote(request);
  let body={...podsResponse().quote,status:"processing",updatedAt:new Date(now).toISOString(),fiatSettlement:{method:"PIX"}};
  const provider=new PodsRampProvider({apiKey:"fake",now:()=>now,fetcher:async()=>Response.json(body)});
  for(const [status,state] of [["pending","awaiting_funding"],["confirmed","processing"],["processing","processing"],["failed","failed"],["refunded","refunded"],["fulfilled","paid"]]) {
    body={...body,status};assert.equal((await provider.getStatus(request,quote)).state,state);
  }
  await assert.rejects(()=>provider.getStatus({...request,network:"testnet"},quote));
});

test("unknown and inherited status names never become canonical observations",async()=>{
  const quote=await fixture().provider.createQuote(request);
  for(const status of ["SUCCESS","constructor","toString","__proto__"]) {
    const provider=new PodsRampProvider({apiKey:"fake",now:()=>now,fetcher:async()=>Response.json({...podsResponse().quote,status,updatedAt:new Date(now).toISOString()})});
    await assert.rejects(()=>provider.getStatus(request,quote));
  }
});


test("PIX payout uses the authoritative tokenOut.amount rather than an expected estimate",async()=>{
 const quote=await fixture(v=>{v.quote.tokenOut.expectedAmountOut="7600";return v;}).provider.createQuote(request);assert.equal(quote.destinationAmount,"75");
});
