CREATE TABLE identity_probe_state (
  state_hash TEXT PRIMARY KEY NOT NULL,
  owner_tag TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
--> statement-breakpoint
CREATE INDEX identity_probe_state_expiry ON identity_probe_state (expires_at);
--> statement-breakpoint
CREATE TABLE identity_probe_browser (
  owner_tag TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE identity_probe_cipher (
  marker TEXT PRIMARY KEY NOT NULL,
  iv TEXT NOT NULL,
  ciphertext TEXT NOT NULL
);
