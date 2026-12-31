import { speiBudget, speiLimitError, speiMonth, speiQuotaFromCents } from "./spei-limit";
import type { RampCodec } from "./codec";
import { RampError } from "./errors";
import type { ProviderEvent, RampOperation, RampProviderId, RampRepository } from "./types";

type Row = Record<string, unknown>;
export type RampStatement = { bind(...values: (string | number | null)[]): RampStatement; all<T = Row>(): Promise<{ results: T[] }>; first<T = Row>(): Promise<T | null>; run(): Promise<unknown> };
export type RampDatabase = { prepare(sql: string): RampStatement };
/** D1/SQLite triggers append the audit event in the same atomic write as the snapshot. */
export class D1RampRepository implements RampRepository {
  constructor(private readonly db: RampDatabase, private readonly codec: RampCodec) {}
  private decode(row: Row): RampOperation {
    const operation = this.codec.decrypt<RampOperation>(String(row.encrypted_data), String(row.customer_id), String(row.id));
    if (operation.id !== row.id || operation.customerId !== row.customer_id || operation.provider !== row.provider || operation.state !== row.state || operation.version !== row.version || operation.requestHash !== row.request_hash || operation.idempotencyKey !== row.idempotency_key || (operation.quote?.providerQuoteId ?? null) !== row.provider_quote_id || (operation.quote?.providerActionId ?? null) !== row.provider_action_id) throw new Error("Ramp snapshot integrity mismatch");
    return operation;
  }
  async reserve(operation: RampOperation) {
    const encrypted = this.codec.encrypt(operation, operation.customerId, operation.id);
    const row = await this.db.prepare(`INSERT INTO ramp_operations (id,customer_id,provider,idempotency_key,request_hash,state,version,encrypted_data,created_at,updated_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT (customer_id,idempotency_key) DO NOTHING RETURNING *`)
      .bind(operation.id, operation.customerId, operation.provider, operation.idempotencyKey, operation.requestHash, operation.state, operation.version, encrypted, operation.createdAt, operation.updatedAt).first();
    if (row) return { operation: this.decode(row), created: true };
    const existing = await this.db.prepare("SELECT * FROM ramp_operations WHERE customer_id=?1 AND idempotency_key=?2").bind(operation.customerId, operation.idempotencyKey).first();
    if (!existing) throw new Error("Missing ramp idempotency reservation");
    return { operation: this.decode(existing), created: false };
  }
  async speiQuota(customer:string,at=Date.now()) {
    const month=speiMonth(at);
    const row=await this.db.prepare(`SELECT
      CAST(COALESCE(SUM(CASE WHEN state IN ('processing','paid') THEN mxn_cents ELSE 0 END),0) AS TEXT) AS used,
      CAST(COALESCE(SUM(CASE WHEN state NOT IN ('processing','paid') THEN mxn_cents ELSE 0 END),0) AS TEXT) AS reserved
      FROM ramp_operations WHERE spei_owner=?1 AND mxn_month=?2 AND mxn_reserved=1`).bind(customer.replace(/^wl-[a-z0-9-]+_(?=wallet_)/,""),month).first();
    return speiQuotaFromCents(month,BigInt(String(row?.used??"0")),BigInt(String(row?.reserved??"0")));
  }
  async history(customer:string){const rows=await this.db.prepare("SELECT * FROM ramp_operations WHERE customer_id=?1 AND provider='tucop' ORDER BY created_at DESC,id DESC LIMIT 200").bind(customer).all();return rows.results.map(row=>this.decode(row));}
  async get(customer: string, id: string) {
    const row = await this.db.prepare("SELECT * FROM ramp_operations WHERE customer_id=?1 AND id=?2").bind(customer, id).first();
    return row ? this.decode(row) : null;
  }
  async save(operation: RampOperation, version: number) {
    const budget=speiBudget(operation);
    try {
      const row = await this.db.prepare(`UPDATE ramp_operations SET state=?1,version=?2,encrypted_data=?3,provider_quote_id=?4,provider_action_id=?5,updated_at=?6,
        mxn_cents=?10,mxn_month=?11,mxn_reserved=?12
        WHERE id=?7 AND customer_id=?8 AND version=?9 RETURNING id`).bind(operation.state, operation.version, this.codec.encrypt(operation, operation.customerId, operation.id), operation.quote?.providerQuoteId ?? null, operation.quote?.providerActionId ?? null, operation.updatedAt, operation.id, operation.customerId, version,budget.cents,budget.month,budget.reserved).first();
      return row !== null;
    } catch(error) {
      if(!String(error).includes("SPEI_MONTHLY_LIMIT"))throw error;
      const quota=await this.speiQuota(operation.customerId,Date.parse(operation.acceptedAt??operation.createdAt));
      throw speiLimitError(quota.remaining);
    }
  }
  async candidates(limit: number) {
    const result = await this.db.prepare(`UPDATE ramp_operations SET reconcile_attempted_at=?1 WHERE id IN (
      SELECT id FROM ramp_operations WHERE provider_quote_id IS NOT NULL AND state<>'refunded'
        AND (state NOT IN ('paid','expired','failed') OR
          (julianday(created_at)>julianday('now','-7 days')
            AND julianday(COALESCE(reconcile_attempted_at,updated_at))<=julianday('now','-1 hour')))
      ORDER BY CASE WHEN state IN ('paid','expired','failed') THEN 1 ELSE 0 END,
        COALESCE(reconcile_attempted_at,updated_at),id LIMIT ?2) RETURNING *`).bind(new Date().toISOString(), limit).all();
    return result.results.map(row => this.decode(row));
  }
  async inbox(provider: RampProviderId, event: ProviderEvent) {
    const row = await this.db.prepare(`INSERT INTO ramp_webhook_events (provider,event_id,digest,action_id,relevant,processed,received_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7) ON CONFLICT (provider,event_id) DO NOTHING RETURNING event_id`).bind(provider,event.id,event.digest,event.actionId,Number(event.relevant),Number(!event.relevant),new Date().toISOString()).first();
    if (row) return true;
    const existing = await this.db.prepare("SELECT digest FROM ramp_webhook_events WHERE provider=?1 AND event_id=?2")
      .bind(provider, event.id).first();
    if (existing?.digest !== event.digest) throw new RampError("WEBHOOK_CONFLICT", "Este evento ya existe con otro contenido.", 409);
    return false;
  }
  async pendingEvents(limit: number) {
    // A webhook can arrive before the payment ID is saved. Match it again on
    // each tick without spending a provider lookup or a slot in the work batch.
    const now = new Date().toISOString();
    const expired = await this.db.prepare(`UPDATE ramp_webhook_events SET processed=1, attempted_at=?1
      WHERE processed=0 AND provider='tucop' AND julianday(received_at)<julianday(?1,'-30 minutes')
        AND NOT EXISTS (SELECT 1 FROM ramp_operations o
          WHERE o.provider=ramp_webhook_events.provider AND o.provider_action_id=ramp_webhook_events.action_id)
      RETURNING event_id`).bind(now).all();
    if (expired.results.length) console.warn("tucop_unmatched_webhooks_expired", { count: expired.results.length });
    const result = await this.db.prepare(`UPDATE ramp_webhook_events SET attempted_at=?1 WHERE (provider,event_id) IN (
      SELECT w.provider,w.event_id FROM ramp_webhook_events w
      JOIN ramp_operations o ON o.provider=w.provider AND o.provider_action_id=w.action_id
      WHERE w.processed=0 ORDER BY COALESCE(w.attempted_at,w.received_at),w.event_id LIMIT ?2) RETURNING *`).bind(now,limit).all();
    return result.results.map(row => ({ provider: row.provider as RampProviderId, event: { id:String(row.event_id),digest:String(row.digest),actionId:row.action_id === null ? null : String(row.action_id),relevant:row.relevant === 1 } }));
  }
  async byKey(customer:string,key:string){const row=await this.db.prepare("SELECT * FROM ramp_operations WHERE customer_id=?1 AND idempotency_key=?2").bind(customer,key).first();return row?this.decode(row):null;}
  async byAction(provider: RampProviderId, action: string) {
    const row = await this.db.prepare("SELECT * FROM ramp_operations WHERE provider=?1 AND provider_action_id=?2").bind(provider,action).first();
    return row ? this.decode(row) : null;
  }
  async completeEvent(provider: RampProviderId, eventId: string) { await this.db.prepare("UPDATE ramp_webhook_events SET processed=1 WHERE provider=?1 AND event_id=?2").bind(provider,eventId).run(); }
}
