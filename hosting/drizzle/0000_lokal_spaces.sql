CREATE TABLE IF NOT EXISTS shared_spaces (
 id TEXT PRIMARY KEY NOT NULL,
 owner TEXT NOT NULL,
 title TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('project','documents','calendar','shopping','tasks')),
 audience TEXT NOT NULL,
 grants TEXT NOT NULL,
 version INTEGER NOT NULL,
 updated TEXT NOT NULL,
 payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS space_owner ON shared_spaces(owner);
