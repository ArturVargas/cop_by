ALTER TABLE ramp_operations ADD COLUMN mxn_cents INTEGER NOT NULL DEFAULT 0 CHECK (mxn_cents >= 0);
-- statement-breakpoint
ALTER TABLE ramp_operations ADD COLUMN mxn_month TEXT;
-- statement-breakpoint
ALTER TABLE ramp_operations ADD COLUMN mxn_reserved INTEGER NOT NULL DEFAULT 0 CHECK (mxn_reserved IN (0,1));
-- statement-breakpoint
CREATE INDEX ramp_operations_spei_budget ON ramp_operations (customer_id,mxn_month) WHERE mxn_reserved=1;
-- statement-breakpoint
-- Only a first unsigned funding reservation is policy-gated; actual provider observations always persist.
CREATE TRIGGER ramp_spei_budget BEFORE UPDATE OF mxn_reserved ON ramp_operations
WHEN OLD.mxn_reserved=0 AND NEW.mxn_reserved=1 AND NEW.state='awaiting_funding'
BEGIN
  SELECT RAISE(ABORT, 'SPEI_MONTHLY_LIMIT') WHERE
    NEW.mxn_cents + COALESCE((SELECT SUM(mxn_cents) FROM ramp_operations
      WHERE customer_id=NEW.customer_id AND mxn_month=NEW.mxn_month AND mxn_reserved=1 AND id<>NEW.id),0) > 3500000;
END;
