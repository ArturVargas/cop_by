import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
const require = createRequire(import.meta.url), root = resolve(import.meta.dirname, "..");
const { buildSync } = createRequire(require.resolve("wrangler/package.json"))("esbuild");
const { getPlatformProxy } = require("wrangler");
const directory = mkdtempSync(join(tmpdir(), "copby-collections-d1-"));
symlinkSync(join(root, "node_modules"), join(directory, "node_modules"), "dir");
const configPath = join(directory, "wrangler.json");
writeFileSync(configPath, JSON.stringify({ name: "copby-collections-d1-test", compatibility_date: "2026-11-25", d1_databases: [{ binding: "DB", database_name: "collections-test", database_id: "00000000-0000-0000-0000-000000000006" }] }));
let proxy;
try {
  proxy = await getPlatformProxy({ configPath, persist: false });
  const db = proxy.env.DB;
  for (const name of ["0006_collections.sql","0007_collection_qr.sql","0008_escrow_probe.sql","0009_collection_payments.sql","0010_codi_alerts.sql"]) for (const sql of readFileSync(join(root, "migrations/d1",name), "utf8").split("-- statement-breakpoint").filter(s => s.trim())) await db.prepare(sql).run();
  const out = join(directory, "contract.cjs");
  buildSync({ entryPoints: [join(root, "src/lib/collections/persistence.contract.ts")], outfile: out, bundle: true, platform: "node", format: "cjs", packages: "external", logLevel: "silent" });
  await require(out).collectionPersistenceContract(db);
  const peyOut=join(directory,"pey-contract.cjs");
  buildSync({entryPoints:[join(root,"src/lib/collections/pey-persistence.contract.ts")],outfile:peyOut,bundle:true,platform:"node",format:"cjs",packages:"external",logLevel:"silent"});
  await require(peyOut).peyPersistenceContract(db);
  const paymentOut=join(directory,"payment-contract.cjs");
  buildSync({entryPoints:[join(root,"src/lib/collections/payment-persistence.contract.ts")],outfile:paymentOut,bundle:true,platform:"node",format:"cjs",packages:"external",logLevel:"silent"});
  await require(paymentOut).collectionPaymentPersistenceContract(db);
  console.log("Collection D1 workerd contracts passed: owner/network isolation, immutable terms, idempotency, concurrent reservation, encryption, atomic append-only audit and durable deduplicated Pey bank/QR operations.");
} finally {
  if (proxy) await proxy.dispose();
  rmSync(directory, { recursive: true, force: true });
}
