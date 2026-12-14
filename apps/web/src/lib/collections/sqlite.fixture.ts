import { readFileSync } from "node:fs";
import type { RampDatabase } from "../ramp/repository";
export function collectionSqlite() {
  const { DatabaseSync } = require("node:sqlite");
  const database = new DatabaseSync(":memory:");
  database.exec(readFileSync("migrations/d1/0006_collections.sql", "utf8"));
  database.exec(readFileSync("migrations/d1/0007_collection_qr.sql", "utf8"));
  database.exec(readFileSync("migrations/d1/0008_escrow_probe.sql", "utf8"));
  database.exec(readFileSync("migrations/d1/0009_collection_payments.sql", "utf8"));
  database.exec(readFileSync("migrations/d1/0010_codi_alerts.sql", "utf8"));
  database.exec(readFileSync("migrations/d1/0011_guest_collections.sql", "utf8"));
  const db: RampDatabase = { prepare(sql) {
    let values: (string | number | null)[] = [];
    return {
      bind(...input) { values = input; return this; },
      async first<T>() { return database.prepare(sql).get(...values) as T ?? null; },
      async all<T>() { return { results: database.prepare(sql).all(...values) as T[] }; },
      async run() { return database.prepare(sql).run(...values); },
    };
  } };
  return { db, close: () => database.close() };
}
