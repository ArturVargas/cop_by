CREATE TABLE wallet_clients (
  id TEXT PRIMARY KEY NOT NULL,
  host TEXT UNIQUE NOT NULL CHECK(host=lower(host)),
  name TEXT NOT NULL,
  access_aud TEXT UNIQUE NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  can_receive INTEGER NOT NULL DEFAULT 0 CHECK(can_receive IN (0,1)),
  can_send INTEGER NOT NULL DEFAULT 0 CHECK(can_send IN (0,1)),
  spei INTEGER NOT NULL DEFAULT 0 CHECK(spei IN (0,1)),
  breb INTEGER NOT NULL DEFAULT 0 CHECK(breb IN (0,1)),
  pix INTEGER NOT NULL DEFAULT 0 CHECK(pix IN (0,1))
);
-- statement-breakpoint
CREATE TABLE wallet_members (
  client_id TEXT NOT NULL REFERENCES wallet_clients(id),
  email TEXT NOT NULL CHECK(email=lower(trim(email))),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  address TEXT,
  PRIMARY KEY(client_id,email),
  UNIQUE(client_id,address)
);
