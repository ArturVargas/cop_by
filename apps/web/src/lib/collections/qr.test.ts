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

test("MXN checkout QR uses fresh owned ACTIVE bank data without issuing a bank QR",async()=>{
  const fixture=collectionSqlite(), codec=new RampCodec(Buffer.alloc(32,24).toString("base64"));
  const repo=new D1CollectionRepository(fixture.db,codec);
  let now=Date.now(), registrationCalls=0, bankReads=0, qrCalls=0, status="PENDING";
  const service=new CollectionService(repo,codec,()=>now);
  const pey=new PeyClient({enabled:true,apiKey:"test-secret",fetch:async(url,init)=>{
    if(String(url).endsWith("/bank-account")){registrationCalls++;return Response.json({id:providerId,codiStatus:"PENDING"});}
    if(String(url).includes("/bank-account/")){bankReads++;return Response.json({...bank,id:providerId,codiStatus:status});}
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
    await assert.rejects(()=>service.createOrder(alice,"mxn-pending-key",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15}),{code:"BANK_ACCOUNT_NOT_READY"});
    await assert.rejects(()=>qr.refreshBank(bob),{code:"BANK_ACCOUNT_NOT_FOUND"});
    status="ACTIVE";await qr.refreshBank(alice);
    const order=await service.createOrder(alice,"mxn-active-key",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15});
    assert.equal(order.mode,"MXN");assert.equal(order.destination.kind,"codi");
    await assert.rejects(()=>qr.issue(bob,order.id),{code:"ORDER_NOT_FOUND"});
    const created=await Promise.all(Array.from({length:6},()=>qr.issue(alice,order.id)));
    assert.equal(qrCalls,0);const ready=await qr.issue(alice,order.id);
    assert.equal(ready.state,"ready");assert.equal(ready.payload,`copby:collection:${order.id}`);
    assert.equal((await qr.resolve(bob,ready.payload!)).id,order.id);
    await assert.rejects(()=>qr.resolve(bob,ready.payload!+" "),{code:"UNKNOWN_COLLECTION_QR"});
    assert.equal(bankReads,1,"Fresh verification should be reused");
    now+=61_000;
    const recovered=await qr.resolve(bob,ready.payload!);
    assert.equal(recovered.id,order.id);
    assert.equal(bankReads,2,"Payer rechecks the merchant account after the observation expires");
    assert.equal(qrCalls,0,"Reading a checkout QR cannot issue a bank QR");
    status="ERROR";now+=61_000;
    await assert.rejects(()=>qr.resolve(bob,ready.payload!),{code:"BANK_ACCOUNT_NOT_READY"});
    assert.equal(bankReads,3);
    assert.equal((await qr.read(alice,order.id))?.shareable,false);

    const row=await fixture.db.prepare("SELECT encrypted_data FROM collection_bank_accounts").first();
    assert.ok(!String(row!.encrypted_data).includes(bank.clabe));
    const qrRow=await fixture.db.prepare("SELECT encrypted_data FROM collection_qrs").first();
    assert.ok(!String(qrRow!.encrypted_data).includes("CODI-TEST-1"));
    now+=901_000;
    await assert.rejects(()=>qr.resolve(bob,ready.payload!),{code:"COLLECTION_EXPIRED"});
    assert.equal(bankReads,3,"Expired orders must not recheck the account");
    await assert.rejects(()=>service.createOrder(alice,"stale-bank-key",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15}),{code:"BANK_ACCOUNT_NOT_READY"});
  }finally{fixture.close();}
});

test("uncertain Pey registration remains durable and is never automatically repeated",async()=>{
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

test("disabled Pey does not lock bank registration and an opaque checkout remains stable",async()=>{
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
    const order=await service.createOrder(alice,"unknown-qr-order",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15});
    assert.equal((await qr.issue(alice,order.id)).payload,`copby:collection:${order.id}`);
    assert.equal((await qr.issue(alice,order.id)).payload,`copby:collection:${order.id}`);
    assert.equal(qrCalls,0);
  }finally{fixture.close();}
});

test("canonical identity mismatch invalidates previously ACTIVE bank readiness",async()=>{
  const fixture=collectionSqlite(),codec=new RampCodec(Buffer.alloc(32,28).toString("base64"));
  const repo=new D1CollectionRepository(fixture.db,codec),service=new CollectionService(repo,codec);
  const owner={address:Keypair.random().publicKey(),network:"testnet" as const};
  let mismatch=false,posts=0;
  const pey=new PeyClient({enabled:true,apiKey:"test-secret",fetch:async(url)=>{
    if(String(url).endsWith("/bank-account"))return Response.json({id:providerId,codiStatus:"PENDING"});
    if(String(url).includes("bank-account/"))return Response.json({...bank,name:mismatch?"Unexpected holder":bank.name,id:providerId,codiStatus:"ACTIVE"});
    posts++;return Response.json({id:"MISMATCH-QR",qrString:"mismatch-qr"},{status:201});
  }});
  const qr=new CollectionQrService(repo,service,codec,pey);
  try{
    await service.createMerchant(owner,{name:"Local",defaultMode:"MXN"});await qr.registerBank(owner,bank);await qr.refreshBank(owner);
    const order=await service.createOrder(owner,"mismatch-bank-order",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15});
    mismatch=true;
    await assert.rejects(()=>qr.refreshBank(owner),{code:"PEY_BANK_MISMATCH"});
    await assert.rejects(()=>service.createOrder(owner,"blocked-mismatch-order",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15}),{code:"BANK_ACCOUNT_NOT_READY"});
    await assert.rejects(()=>qr.issue(owner,order.id),{code:"BANK_ACCOUNT_NOT_READY"});
    assert.equal(posts,0);
    mismatch=false;await qr.refreshBank(owner);
    assert.equal((await qr.issue(owner,order.id)).state,"ready");
  }finally{fixture.close();}
});

test("closed orders suppress in-flight QR output and cannot reserve a checkout QR",async()=>{
  const fixture=collectionSqlite(),codec=new RampCodec(Buffer.alloc(32,29).toString("base64"));
  const repo=new D1CollectionRepository(fixture.db,codec),service=new CollectionService(repo,codec);
  const owner={address:Keypair.random().publicKey(),network:"testnet" as const};
  let posts=0;
  const pey=new PeyClient({enabled:true,apiKey:"test-secret",fetch:async(url)=>{
    if(String(url).endsWith("/bank-account"))return Response.json({id:providerId,codiStatus:"PENDING"});
    if(String(url).includes("bank-account/"))return Response.json({...bank,id:providerId,codiStatus:"ACTIVE"});
    posts++;
    return Response.json({id:"CLOSED-QR",qrString:"closed-order-qr"},{status:201});
  }});
  const qr=new CollectionQrService(repo,service,codec,pey);
  try{
    await service.createMerchant(owner,{name:"Local",defaultMode:"MXN"});await qr.registerBank(owner,bank);await qr.refreshBank(owner);
    const first=await service.createOrder(owner,"closing-in-flight",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15});
    const save=repo.saveQr.bind(repo);
    repo.saveQr=async (...args:Parameters<typeof save>)=>{await repo.closeUnfunded(first.id,0,"cancelled",Date.now());return save(...args);};
    const result=await qr.issue(owner,first.id);
    assert.equal(result.payload,null);assert.equal(result.shareable,false);assert.equal(posts,0);
    assert.equal((await qr.read(owner,first.id))!.payload,null);
    assert.equal((await repo.qr(first.id))!.payload,`copby:collection:${first.id}`);
    repo.saveQr=save;
    const second=await service.createOrder(owner,"closing-before-reserve",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15});
    const insert=repo.insertQr.bind(repo);
    repo.insertQr=async (...args:Parameters<typeof insert>)=>{await repo.closeUnfunded(second.id,0,"cancelled",Date.now());return insert(...args);};
    await assert.rejects(()=>qr.issue(owner,second.id),{code:"COLLECTION_EXPIRED"});
    assert.equal(posts,0);
    const third=await service.createOrder(owner,"bank-changed-before-reserve",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15});
    repo.insertQr=async (...args:Parameters<typeof insert>)=>{
      const account=(await qr.bank(owner))!;
      await repo.saveBank({...account,codiStatus:"ERROR",version:account.version+1},account.version);
      return insert(...args);
    };
    await assert.rejects(()=>qr.issue(owner,third.id),{code:"BANK_ACCOUNT_NOT_READY"});
    assert.equal(posts,0);
  }finally{fixture.close();}
});

test("MXN order preflight rejects amounts and lifetimes that cannot produce a usable Pey QR",async()=>{
  const fixture=collectionSqlite(),codec=new RampCodec(Buffer.alloc(32,30).toString("base64"));
  const repo=new D1CollectionRepository(fixture.db,codec),service=new CollectionService(repo,codec);
  const owner={address:Keypair.random().publicKey(),network:"testnet" as const};
  const qr=new CollectionQrService(repo,service,codec,new PeyClient({enabled:true,apiKey:"test-secret",fetch:async(url)=>Response.json(String(url).endsWith("/bank-account")?{id:providerId,codiStatus:"PENDING"}:{...bank,id:providerId,codiStatus:"ACTIVE"})}));
  try{
    await service.createMerchant(owner,{name:"Local",defaultMode:"MXN"});await qr.registerBank(owner,bank);await qr.refreshBank(owner);
    await assert.rejects(()=>service.createOrder(owner,"too-short-order",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:6}),{code:"INVALID_CODI_QR"});
    await assert.rejects(()=>service.createOrder(owner,"too-large-order",{mxnAmount:"100000000000000",concept:"Venta",merchantVersion:0,expiresInMinutes:15}),{code:"INVALID_AMOUNT"});
    assert.equal((await service.orders(owner)).length,0);
  }finally{fixture.close();}
});

test("existing Pey account links only after canonical identity checks, without registering again",async()=>{
 const f=collectionSqlite(),codec=new RampCodec(Buffer.alloc(32,24).toString("base64")),repo=new D1CollectionRepository(f.db,codec),service=new CollectionService(repo,codec);
 let posts=0;
 const pey=new PeyClient({enabled:true,apiKey:"test",fetch:async(url,init)=>{if(init?.method!=="GET")posts++;return Response.json({...bank,id:providerId,codiStatus:"ACTIVE"});}}),qr=new CollectionQrService(repo,service,codec,pey);
 const alice={address:Keypair.random().publicKey(),network:"testnet" as const},bob={address:Keypair.random().publicKey(),network:"testnet" as const};
 try{
  await service.createMerchant(alice,{name:"Existing shop",defaultMode:"MXN"});await service.createMerchant(bob,{name:"Other shop",defaultMode:"MXN"});
  await assert.rejects(qr.linkBank(alice,providerId,{...bank,name:"Wrong holder"}),{code:"PEY_BANK_MISMATCH"});assert.equal(await repo.bank(`wallet_testnet_${alice.address}`),null);
  const linked=await qr.linkBank(alice,providerId,bank);assert.equal(linked.state,"registered");assert.equal(linked.codiStatus,"ACTIVE");assert.equal(linked.providerId,providerId);assert.equal(posts,0);
  assert.equal((await qr.linkBank(alice,providerId,bank)).id,linked.id);
  await assert.rejects(qr.linkBank(bob,providerId,bank),{code:"BANK_ACCOUNT_LOCKED"});assert.equal(await repo.bank(`wallet_testnet_${bob.address}`),null);
  const order=await service.createOrder(alice,"linked-bank-order",{mxnAmount:"100",concept:"Venta",merchantVersion:0,expiresInMinutes:15});assert.equal(order.destination.kind,"codi");
 }finally{f.close();}
});
