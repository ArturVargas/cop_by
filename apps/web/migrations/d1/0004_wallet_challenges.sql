CREATE TABLE ramp_wallet_challenges (
  id TEXT PRIMARY KEY,
  wallet_hash TEXT NOT NULL UNIQUE,
  encrypted_data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
-- statement-breakpoint
CREATE INDEX ramp_wallet_challenges_expiry ON ramp_wallet_challenges(expires_at);
