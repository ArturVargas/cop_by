import { test } from "node:test";
import { collectionPersistenceContract } from "./persistence.contract";
import { collectionSqlite } from "./sqlite.fixture";

test("owned collections preserve terms, enforce concurrent reservations and atomically audit on real SQLite", async () => {
  const fixture = collectionSqlite();
  try { await collectionPersistenceContract(fixture.db); } finally { fixture.close(); }
});
