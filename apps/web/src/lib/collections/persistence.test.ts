import { test } from "node:test";
import { collectionPersistenceContract } from "./persistence.contract";
import { collectionSqlite } from "./sqlite.fixture";
import { peyPersistenceContract } from "./pey-persistence.contract";

test("owned collections preserve terms, enforce concurrent reservations and atomically audit on real SQLite", async () => {
  const fixture = collectionSqlite();
  try { await collectionPersistenceContract(fixture.db); } finally { fixture.close(); }
});

test("bank registration and QR creation are durable and deduplicated on real SQLite",async()=>{
  const fixture=collectionSqlite();
  try{await peyPersistenceContract(fixture.db);}finally{fixture.close();}
});
