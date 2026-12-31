-- Private history is keyed by wl-<client>_wallet_<network>_<address>.
-- All instances share the existing spending cap for that network and address.
ALTER TABLE ramp_operations ADD COLUMN spei_owner TEXT GENERATED ALWAYS AS
  (CASE WHEN customer_id GLOB 'wl-*_wallet_*' THEN substr(customer_id,instr(customer_id,'_')+1)
   ELSE customer_id END) VIRTUAL;
-- statement-breakpoint
CREATE INDEX ramp_spei_owner ON ramp_operations(spei_owner,mxn_month) WHERE mxn_reserved=1;
-- statement-breakpoint
CREATE TRIGGER ramp_shared_spei_budget BEFORE UPDATE OF mxn_reserved ON ramp_operations
WHEN OLD.mxn_reserved=0 AND NEW.mxn_reserved=1 AND NEW.state='awaiting_funding'
BEGIN
  SELECT RAISE(ABORT, 'SPEI_MONTHLY_LIMIT') WHERE
    NEW.mxn_cents + COALESCE((SELECT SUM(mxn_cents) FROM ramp_operations
      WHERE spei_owner=(CASE WHEN NEW.customer_id GLOB 'wl-*_wallet_*' THEN substr(NEW.customer_id,instr(NEW.customer_id,'_')+1) ELSE NEW.customer_id END) AND mxn_month=NEW.mxn_month AND mxn_reserved=1 AND id<>NEW.id),0) > 3500000;
END;
-- statement-breakpoint
DROP TRIGGER ramp_spei_budget;
