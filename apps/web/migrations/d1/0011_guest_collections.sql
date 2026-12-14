-- Demo only. No join to wallet, bank, operator or alert tables.
CREATE TABLE guest_collections (
  id TEXT PRIMARY KEY CHECK(length(id)=36),
  concept TEXT NOT NULL CHECK(concept IN ('coffee','lunch','bread')),
  created_at INTEGER NOT NULL,
  stage TEXT NOT NULL CHECK(stage IN ('open','deposited','received','completed'))
);
-- statement-breakpoint
CREATE INDEX guest_collections_created ON guest_collections(created_at);
