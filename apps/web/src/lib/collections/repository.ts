import type { RampCodec } from "../ramp/codec";
import type { RampDatabase } from "../ramp/repository";
import type { Merchant, CollectionOrder, CollectionBank, CollectionQr } from "./types";

type Row = Record<string, unknown>;
export class D1CollectionRepository {
  constructor(private readonly db: RampDatabase, private readonly codec: RampCodec) {}
  private merchantRow(row: Row): Merchant {
    const value = this.codec.decrypt<Merchant>(String(row.encrypted_data), `collection-merchant:${row.owner_id}`, String(row.id));
    if (value.id !== row.id || value.owner !== row.owner_id || value.version !== row.version || value.updatedAt !== row.updated_at) throw Error("Merchant snapshot integrity mismatch");
    return value;
  }
  private orderRow(row: Row): CollectionOrder {
    const value = this.codec.decrypt<CollectionOrder>(String(row.encrypted_data), `collection-order:${row.owner_id}`, String(row.id));
    const fields = { id: "id", owner: "owner_id", merchantId: "merchant_id", version: "version", state: "state", payer: "payer", escrowId: "escrow_id", mode: "mode", mxnCents: "mxn_cents", termsHash: "terms_hash", requestHash: "request_hash", idempotencyKey: "idempotency_key", actor: "actor", createdAt: "created_at", updatedAt: "updated_at", expiresAt: "expires_at" } as const;
    if (Object.entries(fields).some(([key, column]) => value[key as keyof CollectionOrder] !== row[column])) throw Error("Collection snapshot integrity mismatch");
    return value;
  }
  async merchant(owner: string) {
    const row = await this.db.prepare("SELECT * FROM collection_merchants WHERE owner_id=?1").bind(owner).first();
    return row ? this.merchantRow(row) : null;
  }
  async insertMerchant(value: Merchant) {
    const row = await this.db.prepare("INSERT INTO collection_merchants(id,owner_id,version,encrypted_data,updated_at) VALUES(?1,?2,0,?3,?4) ON CONFLICT(owner_id) DO NOTHING RETURNING *")
      .bind(value.id, value.owner, this.codec.encrypt(value, `collection-merchant:${value.owner}`, value.id), value.updatedAt).first();
    return row ? this.merchantRow(row) : null;
  }
  async saveMerchant(value: Merchant, expected: number) {
    return !!await this.db.prepare("UPDATE collection_merchants SET version=?1,encrypted_data=?2,updated_at=?3 WHERE id=?4 AND owner_id=?5 AND version=?6 RETURNING id")
      .bind(value.version, this.codec.encrypt(value, `collection-merchant:${value.owner}`, value.id), value.updatedAt, value.id, value.owner, expected).first();
  }
  async byKey(owner: string, key: string) {
    const row = await this.db.prepare("SELECT * FROM collection_orders WHERE owner_id=?1 AND idempotency_key=?2").bind(owner, key).first();
    return row ? this.orderRow(row) : null;
  }
  async insertOrder(value: CollectionOrder, merchantVersion: number) {
    const row = await this.db.prepare(`INSERT INTO collection_orders(id,merchant_id,owner_id,idempotency_key,request_hash,terms_hash,mode,mxn_cents,state,payer,escrow_id,version,encrypted_data,actor,created_at,updated_at,expires_at)
      SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,NULL,NULL,0,?10,?3,?11,?11,?12
      WHERE EXISTS(SELECT 1 FROM collection_merchants WHERE id=?2 AND owner_id=?3 AND version=?13)
        AND (?7='USDC' OR EXISTS(SELECT 1 FROM collection_bank_accounts WHERE id=?14 AND owner_id=?3 AND merchant_id=?2 AND state='registered' AND codi_status='ACTIVE' AND checked_at>=?15))
      ON CONFLICT(owner_id,idempotency_key) DO NOTHING RETURNING *`)
      .bind(value.id,value.merchantId,value.owner,value.idempotencyKey,value.requestHash,value.termsHash,value.mode,value.mxnCents,value.state,this.codec.encrypt(value,`collection-order:${value.owner}`,value.id),value.createdAt,value.expiresAt,merchantVersion,value.destination.kind==="codi"?value.destination.bankAccountId:null,value.createdAt-60_000).first();
    return row ? this.orderRow(row) : null;
  }
  async order(id: string) {
    const row = await this.db.prepare("SELECT * FROM collection_orders WHERE id=?1").bind(id).first();
    return row ? this.orderRow(row) : null;
  }
  async orders(owner: string) {
    const rows = await this.db.prepare("SELECT * FROM collection_orders WHERE owner_id=?1 ORDER BY created_at DESC,id DESC LIMIT 100").bind(owner).all();
    return rows.results.map(row => this.orderRow(row));
  }
  private async update(value: CollectionOrder, expected: number, previousState: string) {
    return !!await this.db.prepare(`UPDATE collection_orders SET version=?1,state=?2,payer=?3,escrow_id=?4,encrypted_data=?5,actor=?6,updated_at=?7
      WHERE id=?8 AND version=?9 AND state=?10 RETURNING id`)
      .bind(value.version,value.state,value.payer,value.escrowId,this.codec.encrypt(value,`collection-order:${value.owner}`,value.id),value.actor,value.updatedAt,value.id,expected,previousState).first();
  }
  /** Internal primitive; the HTTP API cannot reserve without qualified executable terms. */
  async reservePayer(id: string, expected: number, payer: string, now: number) {
    const old = await this.order(id);
    if (!old || old.version !== expected || old.state !== "open" || old.payer !== null || old.expiresAt <= now) return false;
    return this.update({ ...old, payer, state: "reserved", version: old.version + 1, actor: payer, updatedAt: now }, expected, "open");
  }
  async closeUnfunded(id: string, expected: number, state: "cancelled" | "expired", now: number) {
    const old = await this.order(id);
    if (!old || old.version !== expected || !["draft","open","reserved"].includes(old.state) || old.escrowId) return false;
    return this.update({ ...old, state, version: old.version + 1, actor: old.owner, updatedAt: now }, expected, old.state);
  }
  private bankRow(row: Row): CollectionBank {
    const value=this.codec.decrypt<CollectionBank>(String(row.encrypted_data),`collection-bank:${row.owner_id}`,String(row.id));
    if(value.id!==row.id||value.owner!==row.owner_id||value.merchantId!==row.merchant_id||value.requestHash!==row.request_hash||value.providerId!==row.provider_id||value.state!==row.state||value.codiStatus!==row.codi_status||value.checkedAt!==row.checked_at||value.version!==row.version||value.updatedAt!==row.updated_at)throw Error("Collection bank integrity mismatch");
    return value;
  }
  async bank(owner: string) {
    const row=await this.db.prepare("SELECT * FROM collection_bank_accounts WHERE owner_id=?1").bind(owner).first();
    return row?this.bankRow(row):null;
  }
  async insertBank(value: CollectionBank) {
    return !!await this.db.prepare(`INSERT INTO collection_bank_accounts(id,merchant_id,owner_id,request_hash,provider_id,codi_status,checked_at,state,version,encrypted_data,updated_at)
      VALUES(?1,?2,?3,?4,NULL,NULL,NULL,'registering',0,?5,?6) ON CONFLICT(owner_id) DO NOTHING RETURNING id`)
      .bind(value.id,value.merchantId,value.owner,value.requestHash,this.codec.encrypt(value,`collection-bank:${value.owner}`,value.id),value.updatedAt).first();
  }
  async saveBank(value: CollectionBank, expected: number) {
    return !!await this.db.prepare(`UPDATE collection_bank_accounts SET provider_id=?1,codi_status=?2,checked_at=?3,state=?4,version=?5,encrypted_data=?6,updated_at=?7 WHERE id=?8 AND owner_id=?9 AND version=?10 RETURNING id`)
      .bind(value.providerId,value.codiStatus,value.checkedAt,value.state,value.version,this.codec.encrypt(value,`collection-bank:${value.owner}`,value.id),value.updatedAt,value.id,value.owner,expected).first();
  }
  async insertLinkedBank(value: CollectionBank) {
    return !!await this.db.prepare(`INSERT INTO collection_bank_accounts(id,merchant_id,owner_id,request_hash,provider_id,codi_status,checked_at,state,version,encrypted_data,updated_at)
      VALUES(?1,?2,?3,?4,?5,?6,?7,'registered',0,?8,?9) ON CONFLICT DO NOTHING RETURNING id`)
      .bind(value.id,value.merchantId,value.owner,value.requestHash,value.providerId,value.codiStatus,value.checkedAt,this.codec.encrypt(value,`collection-bank:${value.owner}`,value.id),value.updatedAt).first();
  }
  private qrRow(row: Row): CollectionQr {
    const value=this.codec.decrypt<CollectionQr>(String(row.encrypted_data),`collection-qr:${row.owner_id}`,String(row.id));
    if(value.id!==row.id||value.orderId!==row.order_id||value.owner!==row.owner_id||value.state!==row.state||value.digest!==row.digest||value.providerId!==row.provider_id||value.version!==row.version||value.updatedAt!==row.updated_at)throw Error("Collection QR integrity mismatch");
    return value;
  }
  async qr(orderId: string) {
    const row=await this.db.prepare("SELECT * FROM collection_qrs WHERE order_id=?1").bind(orderId).first();
    return row?this.qrRow(row):null;
  }
  async qrByDigest(digest: string) {
    const row=await this.db.prepare("SELECT * FROM collection_qrs WHERE digest=?1 AND state='ready'").bind(digest).first();
    return row?this.qrRow(row):null;
  }
  async insertQr(value: CollectionQr, order: CollectionOrder, now: number) {
    return !!await this.db.prepare(`INSERT INTO collection_qrs(id,order_id,owner_id,state,digest,provider_id,version,encrypted_data,updated_at)
      SELECT ?1,?2,?3,'creating',NULL,NULL,0,?4,?5 FROM collection_orders
      WHERE id=?2 AND owner_id=?3 AND state IN ('open','reserved') AND expires_at>?5
        AND (mode='USDC' OR (expires_at>=?6 AND EXISTS(SELECT 1 FROM collection_bank_accounts WHERE id=?7 AND owner_id=?3 AND state='registered' AND codi_status='ACTIVE' AND checked_at>=?8 AND checked_at<=?9)))
      ON CONFLICT(order_id) DO NOTHING RETURNING id`)
      .bind(value.id,value.orderId,value.owner,this.codec.encrypt(value,`collection-qr:${value.owner}`,value.id),now,now+360_000,order.destination.kind==="codi"?order.destination.bankAccountId:null,now-60_000,now+5000).first();
  }
  async saveQr(value: CollectionQr, expected: number) {
    return !!await this.db.prepare(`UPDATE collection_qrs SET state=?1,digest=?2,provider_id=?3,version=?4,encrypted_data=?5,updated_at=?6 WHERE id=?7 AND owner_id=?8 AND version=?9 RETURNING id`)
      .bind(value.state,value.digest,value.providerId,value.version,this.codec.encrypt(value,`collection-qr:${value.owner}`,value.id),value.updatedAt,value.id,value.owner,expected).first();
  }
}
