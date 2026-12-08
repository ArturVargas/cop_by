import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { RampCodec } from "../ramp/codec";
import { D1CollectionRepository } from "./repository";
import { CollectionService } from "./service";
import { PeyClient } from "./pey/client";
import { CollectionQrService } from "./qr";
import { collectionSqlite } from "./sqlite.fixture";
const bank={alias:"Local",name:"Titular privado",clabe:"032180000118359719",entity:"BUSINESS" as const};
const providerId="01JBAVWE4NS5TGXHWGMX3KH23Q";

test("MXN collection QR uses fresh owned ACTIVE bank data and one durable provider request",async()=>{
  const fixture=collectionSqlite(), codec=new RampCodec(Buffer.alloc(32,24).toString("base64"));
  const repo=new D1CollectionRepository(fixture.db,codec);
  let now=Date.now(), registrationCalls=0, qrCalls=0, status="PENDING";
  const service=new CollectionService(repo,codec,()=>now);
  const pey=new PeyClient({enabled:true,apiKey:"test-secret",fetch:async(url,init)=>{
    if(String(url).endsWith("/bank-account")){registrationCalls++;return Response.json({id:providerId,codiStatus:"PENDING"});}
    if(String(url).includes("/bank-account/"))return Response.json({...bank,id:providerId,codiStatus:status});
    qrCalls++;const body=JSON.parse(String(init!.body));assert.equal(body.bankAccountId,providerId);assert.equal(body.amount,100);
    return Response.json({id:"CODI-TEST-1",qrString:'{"TYP":1,"IDC":"CODI-TEST-1"}'},{status:201});
  }});
  const qr=new CollectionQrService(repo,service,codec,pey,()=>now);
  const alice={address:Keypair.random().publicKey(),network:"testnet" as const};
  const bob={address:Keypair.random().publicKey(),network:"testnet" as const};
  try{
    await service.createMerchant(alice,{name:"Local",defaultMode:"MXN"});
    const accounts=await Promise.all(Array.from({length:6},()=>qr.registerBank(alice,bank)));
    assert.equal(new Set(accounts.map(a=>a.id)).size,1);assert.equal(registrationCalls,1);
    await assert.rejects(()=>service.createOrder(alice,"mxn-pending-key",{mxnAmount:"100",concept:"Venta",expiresInMinutes:15}),{code:"BANK_ACCOUNT_NOT_READY"});
    await assert.rejects(()=>qr.refreshBank(bob),{code:"BANK_ACCOUNT_NOT_FOUND"});
    status="ACTIVE";await qr.refreshBank(alice);
    const order=await service.createOrder(alice,"mxn-active-key",{mxnAmount:"100",concept:"Venta",expiresInMinutes:15});
    assert.equal(order.mode,"MXN");assert.equal(order.destination.kind,"codi");
    await assert.rejects(()=>qr.issue(bob,order.id),{code:"ORDER_NOT_FOUND"});
    const created=await Promise.all(Array.from({length:6},()=>qr.issue(alice,order.id)));
    assert.equal(qrCalls,1);const ready=await qr.issue(alice,order.id);
    assert.equal(ready.state,"ready");assert.equal(ready.payload,'{"TYP":1,"IDC":"CODI-TEST-1"}');
    assert.equal((await qr.resolve(bob,ready.payload!)).id,order.id);
    await assert.rejects(()=>qr.resolve(bob,ready.payload!+" "),{code:"UNKNOWN_COLLECTION_QR"});
    const row=await fixture.db.prepare("SELECT encrypted_data FROM collection_bank_accounts").first();
    assert.ok(!String(row!.encrypted_data).includes(bank.clabe));
    const qrRow=await fixture.db.prepare("SELECT encrypted_data FROM collection_qrs").first();
    assert.ok(!String(qrRow!.encrypted_data).includes("CODI-TEST-1"));
    now+=901_000;
    await assert.rejects(()=>qr.resolve(bob,ready.payload!),{code:"COLLECTION_EXPIRED"});
    await assert.rejects(()=>service.createOrder(alice,"stale-bank-key",{mxnAmount:"100",concept:"Venta",expiresInMinutes:15}),{code:"BANK_ACCOUNT_NOT_READY"});
  }finally{fixture.close();}
});

test("uncertain Pey registration and QR results remain durable and are never automatically repeated",async()=>{
  const fixture=collectionSqlite(),codec=new RampCodec(Buffer.alloc(32,25).toString("base64"));
  const repo=new D1CollectionRepository(fixture.db,codec),service=new CollectionService(repo,codec);
  let calls=0;
  const pey=new PeyClient({enabled:true,apiKey:"test-secret",fetch:async()=>{calls++;throw new Error("timeout after possible creation");}});
  const qr=new CollectionQrService(repo,service,codec,pey);
  const alice={address:Keypair.random().publicKey(),network:"testnet" as const};
  try{
    await service.createMerchant(alice,{name:"Local",defaultMode:"MXN"});
    assert.equal((await qr.registerBank(alice,bank)).state,"unknown");
    assert.equal((await qr.registerBank(alice,bank)).state,"unknown");
    assert.equal(calls,1);
    await assert.rejects(()=>qr.registerBank(alice,{...bank,alias:"Cuenta distinta"}),{code:"BANK_ACCOUNT_LOCKED"});
    assert.equal((await service.orders(alice)).length,0);
  }finally{fixture.close();}
});

test("disabled Pey does not lock bank registration and an uncertain QR is not regenerated",async()=>{
  const fixture=collectionSqlite(),codec=new RampCodec(Buffer.alloc(32,26).toString("base64"));
  const repo=new D1CollectionRepository(fixture.db,codec),service=new CollectionService(repo,codec);
  const alice={address:Keypair.random().publicKey(),network:"testnet" as const};
  let qrCalls=0;
  try{
    await service.createMerchant(alice,{name:"Local",defaultMode:"MXN"});
    const disabled=new CollectionQrService(repo,service,codec,new PeyClient({enabled:false}));
    await assert.rejects(()=>disabled.registerBank(alice,bank),{code:"PEY_DISABLED"});
    assert.equal(await disabled.bank(alice),null);
    const pey=new PeyClient({enabled:true,apiKey:"test-secret",fetch:async(url)=>{
      if(String(url).endsWith("/bank-account"))return Response.json({id:providerId,codiStatus:"PENDING"});
      if(String(url).includes("bank-account/"))return Response.json({...bank,id:providerId,codiStatus:"ACTIVE"});
      qrCalls++;throw new Error("timeout after QR creation");
    }});
    const qr=new CollectionQrService(repo,service,codec,pey);
    await qr.registerBank(alice,bank);await qr.refreshBank(alice);
    const order=await service.createOrder(alice,"unknown-qr-order",{mxnAmount:"100",concept:"Venta",expiresInMinutes:15});
    assert.equal((await qr.issue(alice,order.id)).state,"unknown");
    assert.equal((await qr.issue(alice,order.id)).state,"unknown");
    assert.equal(qrCalls,1);
  }finally{fixture.close();}
});
