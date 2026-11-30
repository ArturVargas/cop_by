import assert from "node:assert/strict";
import test from "node:test";
import {WalletRampClient} from "./wallet-ramp-client";
test("browser transport uses wallet proof and CSRF, never provider keys or admin authorization",async(t)=>{
 const calls:{path:string;headers:Headers}[]=[];let authenticated=false;const address="GANTUVPE7JSXMMZHEOHWAWBJY5BIKDW2KYYI2ELBWBRC2TL7THMT6Z5I";
 t.mock.method(globalThis,"fetch",async(path:string,init:RequestInit)=>{const headers=new Headers(init.headers);calls.push({path,headers});assert.equal(headers.has("Authorization"),false);assert.equal(headers.has("X-TuCOPRamp-Key"),false);assert.equal(headers.has("X-Ramp-Customer-Id"),false);
  if(path.endsWith("/session")&&init.method==="GET")return authenticated?Response.json({address,network:"testnet",csrf:"csrf-test"}):Response.json({error:{code:"UNAUTHORIZED"}},{status:401});
  if(path.endsWith("/challenge"))return Response.json({id:"challenge",message:"domain-bound challenge"});
  if(path.endsWith("/session")){authenticated=true;return Response.json({address,network:"testnet",csrf:"csrf-test"});}
  if(path.endsWith("/destinations")){assert.equal(headers.get("X-Ramp-CSRF"),"csrf-test");return Response.json({id:"owned"});}
  throw Error("transport interrupted");
 });
 const client=new WalletRampClient();let proofs=0;await client.authenticate({address,signMessage:async(message)=>{assert.equal(message,"domain-bound challenge");proofs++;return {curve:"ed25519",publicKey:address,signature:new Uint8Array(64)};}},"testnet");
 await client.destination({currency:"BRL"},"stable-key");await assert.rejects(()=>client.quote({},"quote-key"));assert.equal(calls.filter(v=>v.path.endsWith("/quotes")).length,1,"unknown outcomes must not automatically create another quote");
 await client.authenticate({address,signMessage:async()=>{throw Error("unnecessary proof");}},"testnet");assert.equal(proofs,1);
});
