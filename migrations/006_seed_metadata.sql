-- Track deterministic content fingerprints so cold starts skip redundant baseline/item seeding.

CREATE TABLE IF NOT EXISTS seed_metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
