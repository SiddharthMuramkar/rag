-- Cross-worker single-flight claim for tutor turns (SQLite 3 + PostgreSQL compatible).
-- Purely additive: never alters existing tables.

CREATE TABLE IF NOT EXISTS tutor_turn_claims (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    stream_scope TEXT NOT NULL,
    client_turn_id TEXT NOT NULL,
    owner_token TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('inflight', 'completed')),
    turn_json TEXT,
    counted_hour TEXT,
    counted_kind TEXT CHECK (counted_kind IS NULL OR counted_kind IN ('normal', 'careful', 'extra')),
    claimed_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, stream_scope, client_turn_id)
);

CREATE INDEX IF NOT EXISTS idx_tutor_turn_claims_expires
    ON tutor_turn_claims(status, expires_at);
