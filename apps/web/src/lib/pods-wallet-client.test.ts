import assert from "node:assert/strict";
import test from "node:test";
import { PodsWalletClient } from "./pods-wallet-client";

test("Pods wallet facade keeps identity and PIX data in POST bodies and reuses wallet CSRF",async(t)=>{
 const calls:{path:string;init:RequestInit;body:any}[]=[];
 const address="GANTUVPE7JSXMMZHEOHWAWBJY5BIKDW2KYYI2ELBWBRC2TL7THMT6Z5I";
 t.mock.method(globalThis,"fetch",async(path:string,init:RequestInit)=>{
  const body=init.body?JSON.parse(String(init.body)):undefined;calls.push({path,init,body});
  if(path==="/api/wallet-ramp/session")return Response.json({address,network:"mainnet",csrf:"owned-session"});
  return Response.json({id:"operation",quote:{reviewRevision:"review"}});
 });
 const client=new PodsWalletClient();
 await client.authenticate({address,signMessage:async()=>{throw Error("existing wallet session needs no proof");}},"mainnet");
 await client.createSession({cpf:"12345678909",email:"owner@example.test"});
 await client.quote({amount:"1.2345678",pixKey:"recipient@example.test",thirdParty:true},"stable-quote");
 await client.prepare({id:"operation",quote:{reviewRevision:"review"}} as any);
 await client.reset();await client.status();await client.limits();await client.findQuote("stable-quote");await client.report("operation","a".repeat(64));
 for(const call of calls.filter(c=>c.init.method==="POST"))assert.equal(new Headers(call.init.headers).get("X-Ramp-CSRF"),"owned-session");
 const session=calls.find(c=>c.path.endsWith("kyc/session"))!;assert.deepEqual(session.body,{cpf:"12345678909",email:"owner@example.test"});
 const quote=calls.find(c=>c.path.endsWith("pods/quotes"))!;assert.deepEqual(quote.body,{amount:"1.2345678",pixKey:"recipient@example.test",thirdParty:true});assert.equal(new Headers(quote.init.headers).get("Idempotency-Key"),"stable-quote");
 assert.deepEqual(calls.find(c=>c.path.endsWith("/prepare"))!.body,{reviewRevision:"review"});
 assert.deepEqual(calls.find(c=>c.path.endsWith("/funding"))!.body,{txHash:"a".repeat(64)});
 assert.ok(calls.every(c=>!c.path.includes("example")&&!c.path.includes("12345678909")&&!c.path.includes("?")));
});
