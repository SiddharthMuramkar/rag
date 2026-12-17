-- Persist structured per-turn tutor history for exact mid-lesson resume and §12 session traces.
-- Compatible with SQLite 3 and PostgreSQL.

CREATE TABLE IF NOT EXISTS lesson_turns (
    turn_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    beat_id TEXT NOT NULL REFERENCES beats(beat_id) ON DELETE CASCADE,
    turn_index INTEGER NOT NULL CHECK (turn_index >= 1),
    user_action TEXT NOT NULL CHECK (
        user_action IN ('start', 'message', 'answer_check', 'confused', 'continue', 'jump_beat')
    ),
    user_message TEXT NOT NULL DEFAULT '',
    tutor_turn_json TEXT NOT NULL,
    remediation_path_id TEXT REFERENCES remediation_paths(path_id) ON DELETE SET NULL,
    model_call_id TEXT REFERENCES model_calls(call_id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lesson_turns_session
    ON lesson_turns(user_id, session_id, turn_index);
