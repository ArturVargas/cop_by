CREATE TABLE collection_payments (
 id TEXT PRIMARY KEY,
 order_id TEXT NOT NULL UNIQUE REFERENCES collection_orders(id),
 payer TEXT NOT NULL,
 merchant_owner TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>=0),
 state TEXT NOT NULL,
 accepted_hash TEXT,
 contract_id TEXT UNIQUE,
 encrypted_data TEXT NOT NULL,
 order_version INTEGER NOT NULL,
 order_data TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
-- statement-breakpoint
CREATE TABLE collection_payment_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 payment_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 encrypted_data TEXT NOT NULL,
 recorded_at INTEGER NOT NULL,
 UNIQUE(payment_id,version)
);
-- statement-breakpoint
CREATE TRIGGER collection_payment_reserve BEFORE INSERT ON collection_payments
WHEN NOT EXISTS(SELECT 1 FROM collection_orders WHERE id=NEW.order_id AND state='open' AND payer IS NULL AND version=NEW.order_version AND expires_at>NEW.updated_at)
BEGIN SELECT RAISE(ABORT,'COLLECTION_ALREADY_RESERVED'); END;
-- statement-breakpoint
CREATE TRIGGER collection_payment_created AFTER INSERT ON collection_payments BEGIN
 UPDATE collection_orders SET state=NEW.state,payer=NEW.payer,escrow_id=NEW.contract_id,version=NEW.order_version+1,encrypted_data=NEW.order_data,actor=NEW.payer,updated_at=NEW.updated_at WHERE id=NEW.order_id;
 INSERT INTO collection_payment_audit(payment_id,version,encrypted_data,recorded_at) VALUES(NEW.id,NEW.version,NEW.encrypted_data,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_payment_immutable BEFORE UPDATE ON collection_payments
WHEN NEW.id<>OLD.id OR NEW.order_id<>OLD.order_id OR NEW.payer<>OLD.payer OR NEW.merchant_owner<>OLD.merchant_owner OR NEW.version<>OLD.version+1 OR (OLD.accepted_hash IS NOT NULL AND NEW.accepted_hash IS NOT OLD.accepted_hash) OR (OLD.contract_id IS NOT NULL AND NEW.contract_id IS NOT OLD.contract_id) OR NOT EXISTS(SELECT 1 FROM collection_orders WHERE id=NEW.order_id AND version=NEW.order_version)
BEGIN SELECT RAISE(ABORT,'COLLECTION_PAYMENT_CONFLICT'); END;
-- statement-breakpoint
CREATE TRIGGER collection_payment_changed AFTER UPDATE ON collection_payments BEGIN
 UPDATE collection_orders SET state=NEW.state,payer=NEW.payer,escrow_id=NEW.contract_id,version=NEW.order_version+1,encrypted_data=NEW.order_data,actor=NEW.payer,updated_at=NEW.updated_at WHERE id=NEW.order_id;
 INSERT INTO collection_payment_audit(payment_id,version,encrypted_data,recorded_at) VALUES(NEW.id,NEW.version,NEW.encrypted_data,NEW.updated_at);
END;
-- statement-breakpoint
CREATE TRIGGER collection_payment_audit_no_update BEFORE UPDATE ON collection_payment_audit BEGIN SELECT RAISE(ABORT,'COLLECTION_PAYMENT_AUDIT_APPEND_ONLY'); END;
-- statement-breakpoint
CREATE TRIGGER collection_payment_audit_no_delete BEFORE DELETE ON collection_payment_audit BEGIN SELECT RAISE(ABORT,'COLLECTION_PAYMENT_AUDIT_APPEND_ONLY'); END;
