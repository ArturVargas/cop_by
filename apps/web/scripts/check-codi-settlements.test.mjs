import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {pendingMxn} from "./check-codi-settlements.mjs";

test("only funded MXN orders pending operator review, even after checkout expiry", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE collection_orders(id,mode,mxn_cents,state,escrow_id,owner_id,payer,expires_at);
      CREATE TABLE collection_payments(id,order_id,merchant_owner,payer,state,accepted_hash,contract_id,updated_at,liquidation_due);
      INSERT INTO collection_orders VALUES ('o','MXN','5000','settling','contract','merchant','payer',0);
      INSERT INTO collection_payments VALUES ('p','o','merchant','payer','settling','hash','contract',1,1);`);
    const read=()=>db.prepare(pendingMxn).all().map(row=>({...row}));
    assert.deepEqual(read(), [{id:"p",mxn_cents:"5000"}]);
    for (const change of ["mode='USDC'","payer='other'","escrow_id=NULL","owner_id='other'"]) {
      db.exec("BEGIN; UPDATE collection_orders SET "+change);
      assert.deepEqual(read(),[]);
      db.exec("ROLLBACK");
    }
    for (const state of ["reserved","funding_pending","funded","paid","release_pending","recovery_required"]) {
      db.prepare("UPDATE collection_payments SET state=?").run(state);
      db.prepare("UPDATE collection_orders SET state=?").run(state);
      assert.deepEqual(read(),[]);
    }
  } finally {db.close();}
});

import {monitor} from "../workers/codi-alerts.mjs";
import {readFileSync} from "node:fs";

test("private operator alerts require configuration, skip paid orders, retry and deduplicate concurrent cron runs", async()=>{
 const db=new DatabaseSync(":memory:");
 try {
  db.exec(`
   CREATE TABLE collection_orders(id,mode,mxn_cents,state,escrow_id,owner_id,payer);
   CREATE TABLE collection_payments(id TEXT PRIMARY KEY,order_id,merchant_owner,payer,state,accepted_hash,contract_id,updated_at);
   INSERT INTO collection_orders VALUES ('o','MXN','100','settling','contract','merchant','payer');
   INSERT INTO collection_payments VALUES ('12345678-1234-4123-8123-123456789012','o','merchant','payer','settling','hash','contract',1);`);
  db.exec(readFileSync(new URL("../migrations/d1/0010_codi_alerts.sql",import.meta.url),"utf8"));
  const DB={prepare(sql){const statement=db.prepare(sql);return {bind(...args){return {
   first:()=>statement.get(...args),run:()=>statement.run(...args),all:()=>({results:statement.all(...args)})
  };}};}};
  const env={DB,CODI_TELEGRAM_BOT_TOKEN:"1234:"+"x".repeat(30),CODI_TELEGRAM_CHAT_ID:"123"};
  let time=1000;const calls=[];
  const run=(settings=env)=>monitor(settings,async(_url,options)=>{
   calls.push(JSON.parse(options.body));
   if(calls.length===1)throw Error("delivery failed");
   return Response.json({ok:true,result:{chat:{type:"private",id:123}}});
  },()=>time);
  assert.equal((await run()).pending,0);
  db.exec("UPDATE collection_payments SET liquidation_due=1");
  assert.equal((await run({DB})).pending,1);
  assert.equal((await run({...env,CODI_TELEGRAM_CHAT_ID:"-12"})).configured,false);
  assert.equal(calls.length,0);
  assert.equal((await run()).failed,1);
  assert.equal((await run()).pending,0);
  time+=121000;
  db.exec("UPDATE collection_payments SET liquidation_due=0");
  assert.equal((await run()).pending,0);
  db.exec("UPDATE collection_payments SET liquidation_due=1");
  await Promise.all([run(),run(),run()]);
  assert.equal(calls.length,2);
  assert.match(calls[1].text,/\$1 MXN/);
  assert.doesNotMatch(calls[1].text,/merchant|payer|contract|123456789012/);
  time+=3600000;assert.equal((await run()).pending,0);
 }finally{db.close();}
});
