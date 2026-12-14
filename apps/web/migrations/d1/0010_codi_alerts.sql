-- Only the application can tell whether the encrypted payment already has a Pey receipt.
ALTER TABLE collection_payments ADD COLUMN liquidation_due INTEGER NOT NULL DEFAULT 0 CHECK(liquidation_due IN (0,1));
-- statement-breakpoint
CREATE INDEX collection_liquidation_pending ON collection_payments(updated_at) WHERE liquidation_due=1;
-- statement-breakpoint
CREATE TABLE codi_operator_alerts (
 payment_id TEXT PRIMARY KEY REFERENCES collection_payments(id),
 lease_until INTEGER NOT NULL DEFAULT 0,
 attempts INTEGER NOT NULL DEFAULT 0,
 sent_at INTEGER
);
