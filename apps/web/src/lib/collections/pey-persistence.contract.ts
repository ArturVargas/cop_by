import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { RampCodec } from "../ramp/codec";
import type { RampDatabase } from "../ramp/repository";
import { D1CollectionRepository } from "./repository";
import { CollectionService } from "./service";
import { CollectionQrService } from "./qr";
import { PeyClient } from "./pey/client";

export async function peyPersistenceContract(db: RampDatabase) {
  const codec=new RampCodec(Buffer.alloc(32,27).toString("base64"));
  const repo=new D1CollectionRepository(db,codec),service=new CollectionService(repo,codec);
  const bank={alias:"D1 test",name:"Private D1 holder",clabe:"032180000118359719",entity:"BUSINESS" as const};
  const id="01JBAVWE4NS5TGXHWGMX3KH23R";
  let registers=0,creates=0;
  const pey=new PeyClient({enabled:true,apiKey:"synthetic-key",fetch:async(url)=>{
    if(String(url).endsWith("/bank-account")){registers++;return Response.json({id,codiStatus:"PENDING"});}
    if(String(url).includes("bank-account/"))return Response.json({...bank,id:String(url).split("/").at(-1),codiStatus:"ACTIVE"});
    creates++;return Response.json({id:"D1-QR-1",qrString:'{"TYP":1,"IDC":"D1-QR-1"}'},{status:201});
  }});
  const qr=new CollectionQrService(repo,service,codec,pey);
  const owner={address:Keypair.random().publicKey(),network:"testnet" as const};
  const merchant=await service.createMerchant(owner,{name:"D1 bank merchant",defaultMode:"MXN"});
  const accounts=await Promise.all(Array.from({length:6},()=>qr.registerBank(owner,bank)));
  assert.equal(registers,1);assert.equal(new Set(accounts.map(a=>a.id)).size,1);
  await qr.refreshBank(owner);
  const second={address:Keypair.random().publicKey(),network:"testnet" as const};await service.createMerchant(second,{name:"Existing bank shop",defaultMode:"MXN"});
  await assert.rejects(qr.linkBank(second,id,bank),{code:"BANK_ACCOUNT_LOCKED"});
  const linked=await qr.linkBank(second,"01JBAVWE4NS5TGXHWGMX3KH23Q",bank);assert.equal(linked.codiStatus,"ACTIVE");assert.equal(registers,1);
  const order=await service.createOrder(owner,"d1-codi-order",{mxnAmount:"100",concept:"D1 sale",merchantVersion:0,expiresInMinutes:15});
  await Promise.all(Array.from({length:6},()=>qr.issue(owner,order.id)));
  const ready=await qr.issue(owner,order.id);assert.equal(creates,0);assert.equal(ready.state,"ready");
  assert.equal(ready.payload,`copby:collection:${order.id}`);
  assert.equal((await qr.resolve(owner,ready.payload!)).id,order.id);
  const encrypted=await db.prepare("SELECT encrypted_data FROM collection_bank_accounts WHERE merchant_id=?1").bind(merchant.id).first();
  assert.ok(!String(encrypted!.encrypted_data).includes(bank.clabe));
  const bankAudit=await db.prepare("SELECT COUNT(*) AS count FROM collection_audit WHERE entity_type='bank' AND entity_id=?1").bind(accounts[0].id).first();
  assert.equal(bankAudit!.count,3);
  const qrAudit=await db.prepare("SELECT COUNT(*) AS count FROM collection_audit WHERE entity_type='qr' AND entity_id=?1").bind(ready.id).first();
  assert.equal(qrAudit!.count,2);
  await assert.rejects(()=>db.prepare("UPDATE collection_bank_accounts SET provider_id='other' WHERE merchant_id=?1").bind(merchant.id).run());
  await assert.rejects(()=>db.prepare("UPDATE collection_qrs SET digest='other' WHERE order_id=?1").bind(order.id).run());
}
