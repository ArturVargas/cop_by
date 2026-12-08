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

const origin = "https://copby.test";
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
  return { ...sqlite, key, env, call, login };
}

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
