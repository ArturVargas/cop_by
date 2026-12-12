import { test } from "node:test";
import assert from "node:assert/strict";
import { PeyClient, parseBankInput } from "./pey/client";
const bank={ alias:"Negocio", name:"Comercio de prueba", clabe:"032180000118359719", entity:"BUSINESS" as const };
const id="01JBAVWE4NS5TGXHWGMX3KH23Q";

test("Pey bank registration validates CLABE and omits blank optional RFC", async () => {
  let calls=0;
  const client=new PeyClient({ enabled:true, apiKey:"private-test-key", fetch:async (url,init) => {
    calls++;
    assert.equal(url,"https://api.pey.mx/bank-account");
    assert.equal(new Headers(init?.headers).get("authorization"),"Bearer private-test-key");
    assert.deepEqual(JSON.parse(String(init?.body)),bank);
    return Response.json({ id,codiStatus:"PENDING" });
  } });
  assert.deepEqual(await client.registerBank(parseBankInput({...bank,taxId:""})),{ id,codiStatus:"PENDING" });
  assert.equal(calls,1);
  assert.throws(()=>parseBankInput({...bank,clabe:"032180000118359718"}));
  assert.throws(()=>parseBankInput({...bank,taxId:"123"}));
  assert.throws(()=>parseBankInput({...bank,owner:"someone-else"}));
  assert.throws(()=>parseBankInput({...bank,entity:["BUSINESS"]}));
});

test("Pey QR pins the merchant bank account, exact centavos, expiry and opaque order metadata", async () => {
  const client=new PeyClient({ enabled:true, apiKey:"private-test-key", fetch:async (url,init) => {
    if(String(url).includes("bank-account/")) return Response.json({...bank,id,codiStatus:"ACTIVE"});
    assert.equal(url,"https://api.pey.mx/codi/qr");
    assert.deepEqual(JSON.parse(String(init?.body)),{ amount:100.25, concept:"Venta", expiration:600, generateImage:false, bankAccountId:id, metadata:{orderId:"order-test-id"} });
    return Response.json({id:"AB12CD34EF",qrString:'{"TYP":1,"IDC":"AB12CD34EF"}'},{status:201});
  } });
  assert.equal((await client.bank(id)).codiStatus,"ACTIVE");
  assert.equal((await client.createQr({bankAccountId:id,mxnCents:"10025",concept:"Venta",expiration:600,orderId:"order-test-id"})).id,"AB12CD34EF");
  for(const bad of [{bankAccountId:"",expiration:600},{bankAccountId:id,expiration:359}]) await assert.rejects(()=>client.createQr({...bad,mxnCents:"10025",concept:"Venta",orderId:"order-test-id"}));
});

test("Pey rejects redirects, invalid responses and provider errors without leaking bank data", async () => {
  const calls: RequestInit[]=[];
  const client=new PeyClient({enabled:true,apiKey:"private-test-key",fetch:async (_,init)=>{calls.push(init!);return Response.json({error:{message:bank.clabe,requestId:"req/test+123="}},{status:400});}});
  await assert.rejects(()=>client.registerBank(bank),error=>{
    assert.equal((error as {code:string}).code,"PEY_REQUEST_REJECTED");
    assert.ok(!String(error).includes(bank.clabe));
    assert.ok(String(error).includes("req/test+123="));return true;
  });
  assert.equal(calls[0].redirect,"error");
  const invalid=new PeyClient({enabled:true,apiKey:"private-test-key",fetch:async()=>Response.json({id,codiStatus:"READY"})});
  await assert.rejects(()=>invalid.registerBank(bank),{code:"PEY_INVALID_RESPONSE"});
  const disabled=new PeyClient({enabled:false,apiKey:"private-test-key",fetch:async()=>{throw Error("must not call");}});
  await assert.rejects(()=>disabled.registerBank(bank),{code:"PEY_DISABLED"});
});

test("Pey can issue a diagnostic QR to the API-key-linked default account without bankAccountId",async()=>{
  const client=new PeyClient({enabled:true,apiKey:"test-secret",fetch:async(_,init)=>{
    const body=JSON.parse(String(init!.body));
    assert.equal(Object.prototype.hasOwnProperty.call(body,"bankAccountId"),false);
    assert.equal(body.amount,1);
    return Response.json({id:"DEFAULT-QR",qrString:"default-account-test-qr"},{status:201});
  }});
  assert.equal((await client.createQr({mxnCents:"100",concept:"Prueba COP By",expiration:600,orderId:"qualification-test"})).id,"DEFAULT-QR");
});

test("Pey QR renewal can tell an empty transaction history from a payment or an uncertain response",async()=>{
  let payload:unknown={items:[],nextToken:null};
  const client=new PeyClient({enabled:true,apiKey:"fixture",fetch:async(url,init)=>{
    assert.equal(url,"https://api.pey.mx/transaction/codi/qr/AB12CD34EF");
    assert.equal(init?.method,"GET");
    return Response.json(payload);
  }});
  assert.equal(await client.hasQrTransactions("AB12CD34EF"),false);
  payload={items:[{status:"PAID",amount:100}],nextToken:null};
  assert.equal(await client.hasQrTransactions("AB12CD34EF"),true);
  payload={items:[],nextToken:"page"};
  assert.equal(await client.hasQrTransactions("AB12CD34EF"),true);
  payload={unknown:[]};
  await assert.rejects(()=>client.hasQrTransactions("AB12CD34EF"),{code:"PEY_INVALID_RESPONSE"});
});
