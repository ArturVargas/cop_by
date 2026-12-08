CREATE TABLE collection_bank_accounts (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL UNIQUE REFERENCES collection_merchants(id),
  owner_id TEXT NOT NULL UNIQUE,
  request_hash TEXT NOT NULL,
  provider_id TEXT UNIQUE,
  codi_status TEXT CHECK(codi_status IN ('PENDING','PROCESSING','ACTIVE','ERROR')),
  checked_at INTEGER,
  state TEXT NOT NULL CHECK(state IN ('registering','registered','unknown','rejected')),
  version INTEGER NOT NULL,
  encrypted_data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
-- statement-breakpoint
CREATE TABLE collection_qrs (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES collection_orders(id),
  owner_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('creating','ready','unknown','rejected')),
  digest TEXT UNIQUE,
  provider_id TEXT UNIQUE,
  version INTEGER NOT NULL,
  encrypted_data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
-- statement-breakpoint
CREATE TRIGGER collection_bank_created AFTER INSERT ON collection_bank_accounts BEGIN
 INSERT INTO collection_audit(entity_type,entity_id,version,actor,state,recorded_at) VALUES('bank',NEW.id,NEW.version,NEW.owner_id,NEW.state,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_bank_changed AFTER UPDATE ON collection_bank_accounts BEGIN
 INSERT INTO collection_audit(entity_type,entity_id,version,actor,state,recorded_at) VALUES('bank',NEW.id,NEW.version,NEW.owner_id,NEW.state,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_bank_immutable BEFORE UPDATE ON collection_bank_accounts
WHEN NEW.id<>OLD.id OR NEW.merchant_id<>OLD.merchant_id OR NEW.owner_id<>OLD.owner_id OR NEW.request_hash<>OLD.request_hash OR (OLD.provider_id IS NOT NULL AND NEW.provider_id IS NOT OLD.provider_id)
BEGIN SELECT RAISE(ABORT,'COLLECTION_BANK_IMMUTABLE'); END;
-- statement-breakpoint
CREATE TRIGGER collection_qr_created AFTER INSERT ON collection_qrs BEGIN
 INSERT INTO collection_audit(entity_type,entity_id,version,actor,state,recorded_at) VALUES('qr',NEW.id,NEW.version,NEW.owner_id,NEW.state,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_qr_changed AFTER UPDATE ON collection_qrs BEGIN
 INSERT INTO collection_audit(entity_type,entity_id,version,actor,state,recorded_at) VALUES('qr',NEW.id,NEW.version,NEW.owner_id,NEW.state,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_qr_immutable BEFORE UPDATE ON collection_qrs
WHEN NEW.id<>OLD.id OR NEW.order_id<>OLD.order_id OR NEW.owner_id<>OLD.owner_id OR (OLD.digest IS NOT NULL AND NEW.digest IS NOT OLD.digest) OR (OLD.provider_id IS NOT NULL AND NEW.provider_id IS NOT OLD.provider_id)
BEGIN SELECT RAISE(ABORT,'COLLECTION_QR_IMMUTABLE'); END;
