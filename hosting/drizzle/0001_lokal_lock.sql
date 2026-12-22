CREATE TABLE IF NOT EXISTS lokal_passwords (
  actor TEXT PRIMARY KEY NOT NULL,
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS lokal_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  actor TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS lokal_session_expiry ON lokal_sessions(expires);
