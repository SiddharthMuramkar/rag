-- Track extra replies given to someone in distress beyond the normal tutor limit.
-- Purely additive. SQLite 3 + PostgreSQL (Neon) compatible.

ALTER TABLE tutor_usage ADD COLUMN extra INTEGER NOT NULL DEFAULT 0;
