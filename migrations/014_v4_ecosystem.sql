-- Diversified v4 additive migration 014:
--   1. Breakdown tutor usage counters & single-flight claim tracking (#116)
--   2. Formula Vault spaced-recall state & tap-only recall attempts (#117)
--   3. Learner Saved Widgets snapshots & notes (#118)
-- Purely additive: leaves v1/v2/v3 tables, rows, and CHECK constraints untouched.
-- SQLite 3 + PostgreSQL (Neon) compatible; strictly one ADD COLUMN per ALTER TABLE.

ALTER TABLE tutor_usage ADD COLUMN breakdowns INTEGER NOT NULL DEFAULT 0 CHECK (breakdowns >= 0);
ALTER TABLE tutor_usage ADD COLUMN careful_breakdowns INTEGER NOT NULL DEFAULT 0 CHECK (careful_breakdowns >= 0);
ALTER TABLE tutor_turn_claims ADD COLUMN is_breakdown INTEGER NOT NULL DEFAULT 0 CHECK (is_breakdown IN (0, 1));

CREATE TABLE IF NOT EXISTS formula_recall_state (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    formula_id TEXT NOT NULL,
    concept_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    unlocked_at TEXT NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
    review_stage INTEGER NOT NULL DEFAULT 0 CHECK (review_stage BETWEEN 0 AND 5),
    recall_cycle INTEGER NOT NULL DEFAULT 0 CHECK (recall_cycle >= 0),
    last_recalled_at TEXT,
    next_due_at TEXT NOT NULL,
    recall_count INTEGER NOT NULL DEFAULT 0 CHECK (recall_count >= 0),
    miss_count INTEGER NOT NULL DEFAULT 0 CHECK (miss_count >= 0),
    PRIMARY KEY (user_id, formula_id)
);

CREATE INDEX IF NOT EXISTS idx_formula_recall_state_due
    ON formula_recall_state(user_id, next_due_at);

CREATE INDEX IF NOT EXISTS idx_formula_recall_state_concept
    ON formula_recall_state(user_id, concept_id);

CREATE TABLE IF NOT EXISTS formula_recall_attempts (
    attempt_id TEXT PRIMARY KEY,
    client_attempt_id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    formula_id TEXT NOT NULL,
    recall_cycle INTEGER NOT NULL DEFAULT 0 CHECK (recall_cycle >= 0),
    stage TEXT NOT NULL CHECK (stage IN ('cloze', 'parsons', 'trap', 'transfer', 'discriminate')),
    prompt_id TEXT NOT NULL,
    passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
    revealed_first INTEGER NOT NULL DEFAULT 0 CHECK (revealed_first IN (0, 1)),
    misconception_tag TEXT,
    ticker TEXT,
    submitted_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_formula_recall_attempts_user_formula
    ON formula_recall_attempts(user_id, formula_id, submitted_at);

CREATE TABLE IF NOT EXISTS saved_widgets (
    saved_widget_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    client_save_id TEXT NOT NULL,
    source_kind TEXT NOT NULL CHECK (source_kind IN ('lesson_widget', 'breakdown_widget')),
    lesson_id TEXT NOT NULL,
    step_index INTEGER NOT NULL CHECK (step_index BETWEEN 1 AND 3),
    turn_id TEXT,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 96),
    view_kind TEXT NOT NULL,
    widget_spec_json TEXT NOT NULL,
    control_positions_json TEXT NOT NULL DEFAULT '{}',
    computed_outputs_json TEXT NOT NULL,
    note TEXT CHECK (note IS NULL OR length(note) <= 500),
    state_fingerprint TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (user_id, client_save_id),
    CHECK (
        (source_kind = 'lesson_widget' AND turn_id IS NULL)
        OR (source_kind = 'breakdown_widget' AND turn_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_saved_widgets_user_updated
    ON saved_widgets(user_id, updated_at DESC, saved_widget_id DESC);

CREATE INDEX IF NOT EXISTS idx_saved_widgets_user_lesson
    ON saved_widgets(user_id, lesson_id);

CREATE INDEX IF NOT EXISTS idx_saved_widgets_user_fingerprint
    ON saved_widgets(user_id, state_fingerprint)
    WHERE state_fingerprint IS NOT NULL;
