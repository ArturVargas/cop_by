import assert from "node:assert/strict";
import test from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import * as sessions from "../wallet-session";
import { RampCodec } from "../codec";
const key=Keypair.random(),other=Keypair.random(),codec=new RampCodec(Buffer.alloc(32,3).toString("base64"));
const prefixed=(message:string)=>Buffer.from(`Cavos Signed Message:\n${Buffer.byteLength(message)}\n${message}`);
function setup(){
 let now=1795800000000;const rows=new Map<string,any>();
 const store={put:async(c:any)=>{rows.set(c.id,structuredClone(c));return true;},get:async(id:string)=>rows.get(id)??null,consume:async(id:string)=>rows.delete(id)};
 const WalletSessions=(sessions as any).WalletSessions;
 assert.equal(typeof WalletSessions,"function","wallet session verifier must exist");
 const service=new WalletSessions(store,codec,{origin:"https://stellar.example",network:"testnet",appId:"app",environment:"development",now:()=>now,loadAccount:async()=>({id:key.publicKey(),thresholds:{low_threshold:1,med_threshold:1,high_threshold:1},signers:[{key:key.publicKey(),type:"ed25519_public_key",weight:1}]})});
 return {service,advance:()=>{now+=901000;}};
}
test("wallet proof verifies Cavos domain bytes, consumes challenge once and binds encrypted session",async()=>{
 const {service}=setup(),challenge=await service.challenge(key.publicKey()),proof={id:challenge.id,publicKey:key.publicKey(),signature:key.sign(prefixed(challenge.message)).toString("base64")};
 const verified=await service.verify(proof);assert.equal(service.read(verified.cookie).address,key.publicKey());assert.ok(!verified.cookie.includes(key.publicKey()));assert.equal(verified.session.network,"testnet");
 await assert.rejects(()=>service.verify(proof));assert.throws(()=>service.read(verified.cookie+"tampered"));
});
test("wrong keys, non-prefixed signatures, expired challenges and sessions cannot authenticate",async()=>{
 const {service,advance}=setup(),challenge=await service.challenge(key.publicKey());
 await assert.rejects(()=>service.verify({id:challenge.id,publicKey:other.publicKey(),signature:other.sign(prefixed(challenge.message)).toString("base64")}));
 await assert.rejects(()=>service.verify({id:challenge.id,publicKey:key.publicKey(),signature:key.sign(Buffer.from(challenge.message)).toString("base64")}));
 const verified=await service.verify({id:challenge.id,publicKey:key.publicKey(),signature:key.sign(prefixed(challenge.message)).toString("base64")});const expired=await service.challenge(key.publicKey());advance();
 assert.throws(()=>service.read(verified.cookie));await assert.rejects(()=>service.verify({id:expired.id,publicKey:key.publicKey(),signature:key.sign(prefixed(expired.message)).toString("base64")}));
});
