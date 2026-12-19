-- Diversified v2 additive migration 009: persist preview_only flag on retrieval_calls (#106-G2).
-- SQLite 3 + PostgreSQL (Neon) compatible; strictly one ADD COLUMN per ALTER TABLE statement.

ALTER TABLE retrieval_calls ADD COLUMN preview_only INTEGER NOT NULL DEFAULT 0 CHECK (preview_only IN (0, 1));
