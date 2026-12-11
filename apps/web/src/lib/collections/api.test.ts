import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { RampCodec } from "../ramp/codec";
import { WalletSessions, type WalletChallenge } from "../ramp/wallet-session";
import { D1CollectionRepository } from "./repository";
import { CollectionService } from "./service";
import { handleCollectionRequest } from "./api";
import { collectionSqlite } from "./sqlite.fixture";
import { CollectionQrService } from "./qr";
import { PeyClient } from "./pey/client";
import {CollectionPaymentRepository} from "./payment-repository";
import {CollectionPayments} from "./payment-service";
import {parseMarketReference} from "./pricing";
import {PROBE_ISSUER} from "./escrow-probe";

const origin = "https://copby.test";
test("payment API derives terms from the registered QR, requires versions and refuses caller totals",async()=>{
 const f=fixture();try{
  const codec=new RampCodec(Buffer.alloc(32,19).toString("base64")),repository=new D1CollectionRepository(f.db,codec);
  const config={payer:f.key.publicKey(),operator:Keypair.random().publicKey(),operatorAccount:f.key.publicKey(),treasury:f.key.publicKey(),temporaryTreasury:true as const,apiKey:"fixture",wasmHash:"a".repeat(64),factoryWasmHash:"b".repeat(64)};
  const io={account:async(id:string)=>({id,balances:[{asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:PROBE_ISSUER,is_authorized:true,balance:"100"}]})};
  const payments=new CollectionPayments(new CollectionPaymentRepository(f.db,codec,repository),repository,f.runtime.qr,config,async()=>parseMarketReference({"usd-coin":{mxn:20,last_updated_at:Math.floor(Date.now()/1000)}},Date.now()),Date.now,io as any);
  Object.assign(f.runtime,{payments:()=>payments});await f.login();
  await f.call("merchant","POST",{name:"Tienda QR",defaultMode:"USDC"});
  const created=await f.call("orders","POST",{mxnAmount:"100",concept:"Venta",expiresInMinutes:15,merchantVersion:0},{"idempotency-key":"api-payment-test"}),order=await created.json();
  const qr=await(await f.call(`orders/${order.id}/qr`,"POST",{})).json();
  assert.equal((await f.call("payments","POST",{payload:qr.payload,grossUsdc:"0.01"})).status,400);
  assert.equal((await f.call("payments","POST",{payload:"copby:collection:unknown"})).status,404);
  const p=await(await f.call("payments","POST",{payload:qr.payload})).json();assert.equal(p.orderId,order.id);assert.equal(p.state,"reserved");
  assert.equal((await f.call(`payments/${p.id}/quote`,"POST",{version:p.version,bankFeeUsdc:"10"})).status,400);
  const quoted=await(await f.call(`payments/${p.id}/quote`,"POST",{version:p.version,operatorFeeBps:0})).json();assert.equal(quoted.quote.principalUsdc,"5");
  const accepted=await(await f.call(`payments/${p.id}/accept`,"POST",{version:quoted.version,quoteId:quoted.quote.id})).json();assert.equal(accepted.action,"deploy");
  assert.equal((await f.call(`payments/${p.id}/prepare`,"POST",{version:quoted.version,action:"deploy"})).status,409);
  assert.equal((await f.call(`payments/${p.id}/sign`,"POST",{version:accepted.version,action:"deploy",signedXdr:"fake",receiver:config.operator})).status,400);
  const stored=await(await f.call(`orders/${order.id}`)).json();assert.equal(stored.state,"reserved");assert.equal(stored.fundingEnabled,false);
 }finally{f.close();}
});
test("escrow shortcut is advertised only for a configured local Testnet probe without opening a runtime",async()=>{
  const local="http://localhost:3000";
  const env:Record<string,string|undefined>={NODE_ENV:"development",RAMP_WEB_ORIGIN:local,COLLECTIONS_ENABLED:"true",NEXT_PUBLIC_CAVOS_NETWORK:"testnet",ESCROW_TESTNET_ENABLED:"true",ESCROW_TESTNET_PAYER:Keypair.random().publicKey(),ESCROW_TESTNET_OPERATOR:Keypair.random().publicKey(),TRUSTLESS_WORK_TESTNET_API_KEY:"fixture-not-a-real-key"};
  for(const change of [{},{NODE_ENV:"production"},{NEXT_PUBLIC_CAVOS_NETWORK:"mainnet"},{ESCROW_TESTNET_ENABLED:"false"},{COLLECTIONS_ENABLED:"false"},{TRUSTLESS_WORK_TESTNET_API_KEY:undefined},{RAMP_WEB_ORIGIN:origin}]){
    const config={...env,...change};
    const result=await handleCollectionRequest(new Request(config.RAMP_WEB_ORIGIN+"/api/collections/capabilities"),["capabilities"],{env:config,runtime:()=>{throw Error("Capability must not initialize a provider or database");}});
    assert.equal(result.status,200);
    const value=await result.json();
    assert.equal(value.escrowProbeEnabled,Object.keys(change).length===0);
    assert.equal(value.fundingEnabled,false);
    assert.equal(JSON.stringify(value).includes(env.TRUSTLESS_WORK_TESTNET_API_KEY!),false);
  }
});
function fixture() {
  const sqlite = collectionSqlite(), key = Keypair.random();
  const codec = new RampCodec(Buffer.alloc(32, 19).toString("base64"));
  const challenges = new Map<string, WalletChallenge>();
  const sessions = new WalletSessions({
    async put(c) { challenges.set(c.id,c); return true; },
    async get(id) { return challenges.get(id) ?? null; },
    async consume(id) { return challenges.delete(id); },
  }, codec, { origin, network: "testnet", appId: "app-test", environment: "development", loadAccount: async (_,address) => ({ id: address, thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 }, signers: [{ key: key.publicKey(), type: "ed25519_public_key", weight: 1 }] }) });
  const repository = new D1CollectionRepository(sqlite.db,codec);
  const service=new CollectionService(repository,codec);
  const runtime = { sessions, service, qr:new CollectionQrService(repository,service,codec,new PeyClient({enabled:false})) };
  const env = { COLLECTIONS_ENABLED: "true", COLLECTIONS_PILOT_WALLETS: key.publicKey(), RAMP_WEB_ORIGIN: origin, NEXT_PUBLIC_CAVOS_NETWORK: "testnet" };
  let cookie = "", csrf = "";
  const call = (path: string, method = "GET", body?: unknown, extra: Record<string,string> = {}) => handleCollectionRequest(new Request(origin+"/api/collections/"+path, { method, headers: { origin, ...(cookie ? { cookie } : {}), ...(csrf ? { "x-collections-csrf": csrf } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }), ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), path.split("/"), { env, runtime: () => runtime });
  const login = async () => {
    const challenge = await (await call("challenge","POST",{ address: key.publicKey(), network: "testnet" })).json();
    const bytes = Buffer.from(challenge.message);
    const signature = key.sign(Buffer.concat([Buffer.from(`Cavos Signed Message:\n${bytes.length}\n`),bytes])).toString("base64");
    const response = await call("session","POST",{ id: challenge.id, publicKey: key.publicKey(), signature });
    assert.equal(response.status,200);
    assert.match(response.headers.get("set-cookie")!, /Path=\/api\/collections; HttpOnly; SameSite=Strict; Max-Age=900; Secure/);
    cookie = response.headers.get("set-cookie")!.split(";")[0];
    csrf = (await response.json()).csrf;
  };
  return { ...sqlite, key, env, call, login, runtime };
}

test("QR review resolves stored terms without accepting a payer or exposing private destinations",async()=>{
  const f=fixture();
  try{
    await f.login();
    await f.call("merchant","POST",{name:"Café del Parque",defaultMode:"USDC"});
    const order=await (await f.call("orders","POST",{mxnAmount:"100.25",concept:"Desayuno",merchantVersion:0,expiresInMinutes:15},{"idempotency-key":"review-order-key"})).json();
    const qr=await (await f.call(`orders/${order.id}/qr`,"POST",{})).json();
    const result=await f.call("resolve","POST",{payload:qr.payload});assert.equal(result.status,200);
    const review=await result.json();
    assert.equal(review.id,order.id);assert.equal(review.mxnAmount,"100.25");assert.equal(review.merchantName,"Café del Parque");assert.equal(review.mode,"USDC");assert.equal(review.fundingEnabled,false);
    for(const privateField of ["address","owner","destination","payer","escrowId","idempotencyKey","requestHash"])assert.equal(privateField in review,false);
    const stored=await f.runtime.service.order({address:f.key.publicKey(),network:"testnet"},order.id);assert.equal(stored.state,"open");assert.equal(stored.payer,null);
    for(const payload of [qr.payload+"x","https://untrusted.test/qr",`copby:collection:00000000-0000-4000-8000-000000000000`])assert.equal((await f.call("resolve","POST",{payload})).status,404);
    await f.runtime.service.repository.closeUnfunded(order.id,0,"cancelled",Date.now());
    assert.equal((await f.call("resolve","POST",{payload:qr.payload})).status,409);
    assert.equal((await f.call(`orders/${order.id}/accept`,"POST",{})).status,503);
  }finally{f.close();}
});

test("collection API derives ownership from cryptographic wallet proof and blocks forged fields", async () => {
  const f=fixture();
  try {
    assert.equal((await f.call("merchant")).status,401);
    await f.login();
    assert.equal((await f.call("merchant","GET",undefined,{"x-collections-csrf":"another-tab-session"})).status,403);
    assert.equal((await f.call("merchant","POST",{ name:"Local", defaultMode:"USDC", owner:"victim" })).status,400);
    const merchant=await (await f.call("merchant","POST",{ name:"Local", defaultMode:"USDC" })).json();
    assert.equal(merchant.address,f.key.publicKey());
    assert.equal(merchant.owner,undefined);
    assert.equal((await f.call("orders","POST",{ mxnAmount:"100", concept:"Venta", merchantVersion:0,expiresInMinutes:15 },{"idempotency-key":"api-collection-key"})).status,201);
    const orders=await (await f.call("orders")).json();
    assert.equal(orders.items.length,1);
    assert.equal(orders.items[0].mxnAmount,"100");
    assert.equal(orders.items[0].requestHash,undefined);
    const id=orders.items[0].id;
    const qr=await (await f.call(`orders/${id}/qr`,"POST",{})).json();
    assert.equal(qr.state,"ready");
    assert.equal(qr.payload,`copby:collection:${id}`);
    const scanned=await (await f.call("resolve","POST",{payload:qr.payload})).json();
    assert.equal(scanned.id,id);
    assert.equal(scanned.owner,undefined);
    assert.equal((await f.call("resolve","POST",{payload:qr.payload+"tampered"})).status,404);
    assert.equal((await f.call("bank-account","POST",{alias:"Test",name:"Test",clabe:"032180000118359719",entity:"BUSINESS"})).status,503);
    assert.equal((await f.call(`orders/${id}/prepare`,"POST",{})).status,503);
    assert.equal((await f.call(`orders/${id}`)).status,200);
    assert.equal((await f.call("merchant","PATCH",{ id:merchant.id, version:0, name:"Local", defaultMode:"MXN" })).status,200);
    const reloaded=await (await f.call(`orders/${id}`)).json();
    assert.equal(reloaded.mode,"USDC");
    assert.equal((await f.call("merchant","PATCH",{ id:merchant.id, version:0, name:"Viejo", defaultMode:"USDC" })).status,409);
  } finally { f.close(); }
});

test("collection API rejects cross-site requests, missing CSRF, revoked invites and mainnet enablement", async () => {
  const f=fixture();
  try {
    assert.equal((await f.call("challenge","POST",{ address:f.key.publicKey(), network:"testnet" },{ origin:"https://evil.test" })).status,403);
    assert.equal((await f.call("merchant","GET",undefined,{ "sec-fetch-site":"cross-site" })).status,403);
    await f.login();
    assert.equal((await f.call("merchant","POST",{ name:"Local", defaultMode:"USDC" },{"x-collections-csrf":"bad"})).status,403);
    f.env.COLLECTIONS_PILOT_WALLETS=Keypair.random().publicKey();
    assert.equal((await f.call("merchant")).status,403);
    f.env.NEXT_PUBLIC_CAVOS_NETWORK="mainnet";
    const capabilities=await (await f.call("capabilities")).json();
    assert.equal(capabilities.enabled,false);
    assert.equal(capabilities.fundingEnabled,false);
    assert.equal((await f.call("challenge","POST",{})).status,503);
    f.env.COLLECTIONS_ENABLED="false";
    assert.equal((await f.call("merchant")).status,503);
    const signout=await f.call("session","DELETE");
    assert.equal(signout.status,200);
    assert.match(signout.headers.get("set-cookie")!,/copby_collections=;.*Max-Age=0/);
  } finally { f.close(); }
});
