// Read-only pilot monitor. A funded order can still be waiting for manual
// confirmation after Pey reports an abono. This is NEVER a payment instruction.
import {execFileSync} from "node:child_process";
import {fileURLToPath, pathToFileURL} from "node:url";

export const pendingMxn = `
  SELECT p.id, o.mxn_cents
  FROM collection_payments p JOIN collection_orders o ON o.id=p.order_id
  WHERE o.mode='MXN' AND o.state='settling' AND p.state='settling'
    AND p.accepted_hash IS NOT NULL AND p.contract_id IS NOT NULL
    AND p.contract_id=o.escrow_id AND o.owner_id=p.merchant_owner
    AND o.payer=p.payer
  ORDER BY p.updated_at, p.id`;

export function check() {
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  const out = execFileSync("node_modules/.bin/wrangler", [
    "d1","execute","copby-codi-testnet","--config","wrangler.codi.jsonc",
    "--remote","--command",pendingMxn,"--json"
  ], {cwd,encoding:"utf8",timeout:45000,env:{...process.env,WRANGLER_SEND_METRICS:"false"}});
  const [query] = JSON.parse(out);
  if (!query?.success || !Array.isArray(query.results)) throw Error("No se pudo comprobar CoDi.");
  return query.results.map(({id,mxn_cents:cents}) => {
    if (!/^[a-f0-9-]{36}$/i.test(id) || !/^[1-9][0-9]*$/.test(cents)) throw Error("Cobro inválido.");
    return {id, mxn: (BigInt(cents)/100n)+"."+cents.padStart(2,"0").slice(-2)};
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(check()));
}
