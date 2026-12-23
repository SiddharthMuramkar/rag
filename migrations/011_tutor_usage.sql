-- How many questions each learner asked the tutor in each hour, so that no single account can run up the bill.
-- Only counts, never what was asked. Purely additive.
-- SQLite 3 + PostgreSQL (Neon) compatible.

CREATE TABLE IF NOT EXISTS tutor_usage (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    hour TEXT NOT NULL,
    asked INTEGER NOT NULL DEFAULT 0,
    careful INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, hour)
);
