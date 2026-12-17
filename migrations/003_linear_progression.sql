-- Linear progression across the 7 Damodaran classes: per-session test flag, unlock_all toggle, and completions.
-- Compatible with SQLite 3 and PostgreSQL.

ALTER TABLE sessions ADD COLUMN has_test INTEGER NOT NULL DEFAULT 1 CHECK (has_test IN (0, 1));

CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    unlock_all INTEGER NOT NULL DEFAULT 0 CHECK (unlock_all IN (0, 1)),
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS session_completions (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    completion_kind TEXT NOT NULL CHECK (completion_kind IN ('test_passed', 'lesson_completed')),
    completed_at TEXT NOT NULL,
    PRIMARY KEY (user_id, session_id)
);

CREATE INDEX IF NOT EXISTS idx_session_completions_user
    ON session_completions(user_id, completed_at);
