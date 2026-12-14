import { pendingMxn } from "./pending-codi.mjs";

// No wallet, bank, or decryption secrets. There is deliberately no fetch handler.
const pending = `SELECT * FROM (${pendingMxn}) p WHERE mxn_cents='100'`;
const claim = `
 INSERT INTO codi_operator_alerts(payment_id,lease_until,attempts)
 SELECT id,?2,1 FROM (${pending}) WHERE id=?1
 ON CONFLICT(payment_id) DO UPDATE SET lease_until=?2,attempts=attempts+1
 WHERE sent_at IS NULL AND lease_until<=?3
 RETURNING attempts`;

async function notify(send,token,chat,id) {
  const text = [
    "COP By · CoDi · Testnet",
    "Depósito de prueba confirmado. Revisa el cobro de $1 MXN · " + id.slice(0,8),
    "El pago bancario es real. Verifica el estado en Pey y en tu banco antes de pagar.",
    "https://codi.copby.money/collections/operator"
  ].join("\n");
  const response=await send(`https://api.telegram.org/bot${token}/sendMessage`,{
    method:"POST", redirect:"error", signal:AbortSignal.timeout(8000),
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({chat_id:chat,text,link_preview_options:{is_disabled:true},protect_content:true})
  });
  if(!response.ok)return false;
  const result=await response.json();
  return result.ok===true&&result.result?.chat?.type==="private"&&String(result.result.chat.id)===chat;
}

export async function monitor(env,send=fetch,clock=Date.now) {
  const { DB, CODI_TELEGRAM_CHAT_ID:chat, CODI_TELEGRAM_BOT_TOKEN:token }=env;
  const ready=/^[1-9]\d{0,15}$/.test(chat??"")&&/^\d+:[\w-]{20,}$/.test(token??"");
  const now=clock();
  const {results}=await DB.prepare(`
    SELECT p.id FROM (${pending}) p
    LEFT JOIN codi_operator_alerts a ON p.id=a.payment_id
    WHERE a.sent_at IS NULL AND COALESCE(a.lease_until,0)<=?1 LIMIT 10`).bind(now).all();
  const stats={configured:ready,pending:results.length,sent:0,failed:0};
  if(!ready)return stats;
  for(const {id} of results){
    if(!/^[a-f0-9-]{36}$/i.test(id))continue;
    const lease=clock()+120000;
    // Re-check eligibility and reserve in a single D1 statement, including on retries.
    const attempt=await DB.prepare(claim).bind(id,lease,clock()).first();
    if(!attempt)continue;
    let ok=false;
    try { ok=await notify(send,token,chat,id); }
    catch { /* Never log a Telegram URL or response containing private data. */ }
    if(ok){
      await DB.prepare("UPDATE codi_operator_alerts SET sent_at=?1 WHERE payment_id=?2 AND lease_until=?3").bind(clock(),id,lease).run();
      stats.sent++;
    }else{
      const backoff=Math.min(900000,60000*2**Math.min(4,attempt.attempts));
      await DB.prepare("UPDATE codi_operator_alerts SET lease_until=?1 WHERE payment_id=?2 AND lease_until=?3").bind(clock()+backoff,id,lease).run();
      stats.failed++;
    }
  }
  return stats;
}
export default {
  async scheduled(_event,env) {
    const stats=await monitor(env);
    if(stats.pending||stats.failed)console.log("CoDi Testnet",stats);
    if(stats.failed)throw Error("CoDi delivery pending retry");
  }
};
