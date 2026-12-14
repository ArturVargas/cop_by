import assert from "node:assert/strict";
import test from "node:test";
import {guestRequest} from "./guest-server";
import {collectionSqlite} from "./sqlite.fixture";

test("guest checkout is isolated, sequenced, idempotent, and expires without any real collections",async()=>{
 const {db,close}=collectionSqlite();
 const origin="https://codi.copby.money",now=Date.now();
 const post=(input:object,time=now,source=origin)=>guestRequest(new Request(origin+"/api/guest-collections",{
   method:"POST",headers:{origin:source,"Content-Type":"application/json"},body:JSON.stringify(input)
 }),db,time);
 try{
   const start={action:"create",concept:"coffee"};
   assert.equal((await post(start,now,"https://example.com")).status,403);
   for(const body of [{...start,amount:99},{...start,concept:"__proto__"},{...start,concept:"bank-account"},{action:"read",id:"*"}]){
    assert.equal((await post(body)).status,400);
   }
   const guest=await (await post(start)).json(),id=guest.id;
   assert.equal(guest.simulation,true);
   assert.equal(guest.stage,"open");
   assert.equal(guest.quote.principal,"0.0504355");
   const other=await (await post(start)).json();
   assert.notEqual(id,other.id);
   const advance=async(action:string)=>(await (await post({action,id})).json()).stage;
   assert.equal(await advance("receipt"),"open");
   assert.equal(await advance("deposit"),"deposited");
   assert.equal(await advance("finish"),"deposited");
   assert.equal(await advance("receipt"),"received");
   assert.equal(await advance("receipt"),"received");
   assert.equal(await advance("finish"),"completed");
   assert.equal(await advance("deposit"),"completed");
   assert.equal((await (await post({action:"read",id:other.id})).json()).stage,"open");
   assert.equal((await post({action:"read",id},now+900000)).status,410);
   for(const table of ["collection_orders","collection_payments","codi_operator_alerts"])
    assert.equal((await db.prepare("SELECT * FROM "+table).all()).results.length,0);
 }finally{close();}
});
