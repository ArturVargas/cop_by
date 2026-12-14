import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {pendingMxn} from "./check-codi-settlements.mjs";

test("only funded MXN orders pending operator review, even after checkout expiry", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE collection_orders(id,mode,mxn_cents,state,escrow_id,owner_id,payer,expires_at);
      CREATE TABLE collection_payments(id,order_id,merchant_owner,payer,state,accepted_hash,contract_id,updated_at);
      INSERT INTO collection_orders VALUES ('o','MXN','5000','settling','contract','merchant','payer',0);
      INSERT INTO collection_payments VALUES ('p','o','merchant','payer','settling','hash','contract',1);`);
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
