CREATE TABLE collection_merchants (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL CHECK(version >= 0),
  encrypted_data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
-- statement-breakpoint
CREATE TABLE collection_orders (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES collection_merchants(id),
  owner_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  terms_hash TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('USDC','MXN')),
  mxn_cents TEXT NOT NULL CHECK(length(mxn_cents) BETWEEN 1 AND 19 AND mxn_cents NOT GLOB '*[^0-9]*' AND mxn_cents <> '0'),
  state TEXT NOT NULL CHECK(state IN ('draft','open','reserved','funding_pending','funded','settling','release_pending','paid','cancelled','expired','recovery_required','refund_pending','refunded')),
  payer TEXT,
  escrow_id TEXT UNIQUE,
  version INTEGER NOT NULL CHECK(version >= 0),
  encrypted_data TEXT NOT NULL,
  actor TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  UNIQUE(owner_id,idempotency_key)
);
-- statement-breakpoint
CREATE INDEX collection_orders_owner ON collection_orders(owner_id,created_at DESC,id);
-- statement-breakpoint
CREATE TABLE collection_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  actor TEXT NOT NULL,
  state TEXT,
  recorded_at INTEGER NOT NULL,
  UNIQUE(entity_type,entity_id,version)
);
-- statement-breakpoint
CREATE TRIGGER collection_merchant_created AFTER INSERT ON collection_merchants BEGIN
 INSERT INTO collection_audit(entity_type,entity_id,version,actor,recorded_at) VALUES('merchant',NEW.id,NEW.version,NEW.owner_id,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_merchant_changed AFTER UPDATE ON collection_merchants BEGIN
 INSERT INTO collection_audit(entity_type,entity_id,version,actor,recorded_at) VALUES('merchant',NEW.id,NEW.version,NEW.owner_id,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_order_created AFTER INSERT ON collection_orders BEGIN
 INSERT INTO collection_audit(entity_type,entity_id,version,actor,state,recorded_at) VALUES('order',NEW.id,NEW.version,NEW.actor,NEW.state,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_order_changed AFTER UPDATE OF version ON collection_orders BEGIN
 INSERT INTO collection_audit(entity_type,entity_id,version,actor,state,recorded_at) VALUES('order',NEW.id,NEW.version,NEW.actor,NEW.state,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_order_terms_immutable BEFORE UPDATE ON collection_orders
WHEN NEW.id <> OLD.id OR NEW.merchant_id <> OLD.merchant_id OR NEW.owner_id <> OLD.owner_id OR NEW.idempotency_key <> OLD.idempotency_key OR NEW.request_hash <> OLD.request_hash OR NEW.terms_hash <> OLD.terms_hash OR NEW.mode <> OLD.mode OR NEW.mxn_cents <> OLD.mxn_cents OR NEW.created_at <> OLD.created_at OR NEW.expires_at <> OLD.expires_at OR (OLD.payer IS NOT NULL AND NEW.payer IS NOT OLD.payer) OR (OLD.escrow_id IS NOT NULL AND NEW.escrow_id IS NOT OLD.escrow_id)
BEGIN SELECT RAISE(ABORT,'COLLECTION_IMMUTABLE_TERMS'); END;
-- statement-breakpoint
CREATE TRIGGER collection_audit_no_update BEFORE UPDATE ON collection_audit BEGIN SELECT RAISE(ABORT,'COLLECTION_AUDIT_APPEND_ONLY'); END;
-- statement-breakpoint
CREATE TRIGGER collection_audit_no_delete BEFORE DELETE ON collection_audit BEGIN SELECT RAISE(ABORT,'COLLECTION_AUDIT_APPEND_ONLY'); END;
