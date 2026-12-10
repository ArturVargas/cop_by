-- Local qualification only. Application gates prohibit production/mainnet access.
CREATE TABLE IF NOT EXISTS collection_escrow_probes (
  payer TEXT PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL CHECK(version >= 0),
  encrypted_data TEXT NOT NULL
);
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS collection_escrow_probe_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  probe_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  encrypted_data TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
-- statement-breakpoint
CREATE TRIGGER IF NOT EXISTS collection_probe_insert_audit AFTER INSERT ON collection_escrow_probes
BEGIN INSERT INTO collection_escrow_probe_audit(probe_id,version,encrypted_data) VALUES(new.id,new.version,new.encrypted_data); END;
-- statement-breakpoint
CREATE TRIGGER IF NOT EXISTS collection_probe_update_audit AFTER UPDATE ON collection_escrow_probes
BEGIN INSERT INTO collection_escrow_probe_audit(probe_id,version,encrypted_data) VALUES(new.id,new.version,new.encrypted_data); END;
-- statement-breakpoint
CREATE TRIGGER IF NOT EXISTS collection_probe_no_audit_update BEFORE UPDATE ON collection_escrow_probe_audit
BEGIN SELECT RAISE(ABORT,'Probe audit is append-only'); END;
-- statement-breakpoint
CREATE TRIGGER IF NOT EXISTS collection_probe_no_audit_delete BEFORE DELETE ON collection_escrow_probe_audit
BEGIN SELECT RAISE(ABORT,'Probe audit is append-only'); END;
