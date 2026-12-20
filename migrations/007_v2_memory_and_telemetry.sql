-- Diversified v2 additive migration 007: expanding recall stage, model telemetry,
-- lesson rung/visual-state/goal-evidence persistence, and misconception_ledger.
-- SQLite 3 + PostgreSQL (Neon) compatible; strictly one ADD COLUMN per ALTER TABLE statement.

ALTER TABLE mastery ADD COLUMN review_stage INTEGER NOT NULL DEFAULT 0 CHECK (review_stage BETWEEN 0 AND 5);

ALTER TABLE model_calls ADD COLUMN provider TEXT;
ALTER TABLE model_calls ADD COLUMN reasoning_effort TEXT CHECK (
    reasoning_effort IS NULL OR reasoning_effort IN ('none', 'low', 'medium', 'high', 'max')
);
ALTER TABLE model_calls ADD COLUMN cached_input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (cached_input_tokens >= 0);
ALTER TABLE model_calls ADD COLUMN ttft_ms INTEGER CHECK (ttft_ms IS NULL OR ttft_ms >= 0);
ALTER TABLE model_calls ADD COLUMN fallback_used INTEGER NOT NULL DEFAULT 0 CHECK (fallback_used IN (0, 1));

ALTER TABLE lesson_progress ADD COLUMN active_rung INTEGER NOT NULL DEFAULT 1 CHECK (active_rung BETWEEN 1 AND 3);
ALTER TABLE lesson_progress ADD COLUMN visual_state_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE lesson_progress ADD COLUMN goal_evidence_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS misconception_ledger (
    misconception_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    concept_id TEXT NOT NULL REFERENCES concepts(concept_id) ON DELETE CASCADE,
    source_kind TEXT NOT NULL CHECK (source_kind IN ('assessment_item', 'lab_trap', 'lesson_check')),
    source_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'reviewed', 'resolved')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_misconception_ledger_user_state_concept
    ON misconception_ledger(user_id, state, concept_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_misconception_ledger_open_source
    ON misconception_ledger(user_id, concept_id, source_kind, source_id)
    WHERE state IN ('active', 'reviewed');
