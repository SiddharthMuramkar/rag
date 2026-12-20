-- Diversified v2 additive migration 008: Anchor Company selection, Real-World Lab sessions,
-- Decision Briefs, and Lab completion records (SQLite 3 + PostgreSQL compatible).

CREATE TABLE IF NOT EXISTS anchor_companies (
    user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    ticker TEXT NOT NULL,
    selected_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lab_sessions (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    lab_id TEXT NOT NULL,
    anchor_ticker TEXT NOT NULL,
    peer_ticker TEXT NOT NULL,
    phase TEXT NOT NULL DEFAULT 'investigate' CHECK (phase IN ('investigate', 'defend', 'complete')),
    visual_state_json TEXT NOT NULL DEFAULT '{}',
    draft_brief_json TEXT,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (
        status IN ('not_started', 'in_progress', 'revision_required', 'completed')
    ),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, lab_id)
);

CREATE TABLE IF NOT EXISTS decision_briefs (
    brief_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    lab_id TEXT NOT NULL,
    class_number INTEGER NOT NULL CHECK (class_number BETWEEN 1 AND 7),
    ticker TEXT NOT NULL,
    peer_ticker TEXT NOT NULL,
    verdict_json TEXT NOT NULL,
    evidence_pills_json TEXT NOT NULL,
    falsifier TEXT NOT NULL,
    trap_outcomes_json TEXT NOT NULL DEFAULT '[]',
    revision_count INTEGER NOT NULL DEFAULT 0 CHECK (revision_count >= 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_decision_briefs_user_class
    ON decision_briefs(user_id, class_number, created_at);

CREATE TABLE IF NOT EXISTS lab_completions (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    lab_id TEXT NOT NULL,
    brief_id TEXT NOT NULL REFERENCES decision_briefs(brief_id) ON DELETE CASCADE,
    completed_at TEXT NOT NULL,
    PRIMARY KEY (user_id, lab_id)
);
