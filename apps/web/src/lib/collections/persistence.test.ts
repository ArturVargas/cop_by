import { test } from "node:test";
import { readFileSync } from "node:fs";
import type { RampDatabase } from "../ramp/repository";
import { collectionPersistenceContract } from "./persistence.contract";

test("owned collections preserve terms, enforce concurrent reservations and atomically audit on real SQLite", async () => {
  const { DatabaseSync } = require("node:sqlite");
  const database = new DatabaseSync(":memory:");
  database.exec(readFileSync("migrations/d1/0006_collections.sql", "utf8"));
  const db: RampDatabase = { prepare(sql) {
    let values: (string | number | null)[] = [];
    return {
      bind(...input) { values = input; return this; },
      async first<T>() { return database.prepare(sql).get(...values) as T ?? null; },
      async all<T>() { return { results: database.prepare(sql).all(...values) as T[] }; },
      async run() { return database.prepare(sql).run(...values); },
    };
  } };
  try { await collectionPersistenceContract(db); } finally { database.close(); }
});
