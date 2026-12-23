-- Progress and tutor conversations for the three-step lessons. Purely additive: nothing older is read,
-- changed or removed, so a new lesson never shows a conversation from an earlier version of the course.
-- SQLite 3 + PostgreSQL (Neon) compatible.

CREATE TABLE IF NOT EXISTS classroom_progress (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    step INTEGER NOT NULL DEFAULT 1 CHECK (step BETWEEN 1 AND 3),
    answers_json TEXT NOT NULL DEFAULT '{}',
    positions_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, session_id)
);

-- model_call_id points at model_calls but is not a foreign key: a missing telemetry row must never cost
-- a learner the reply they were given.
CREATE TABLE IF NOT EXISTS classroom_turns (
    turn_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 3),
    kind TEXT NOT NULL CHECK (kind IN ('ask', 'simpler', 'example', 'deeper')),
    question TEXT NOT NULL,
    answer_json TEXT NOT NULL,
    model_call_id TEXT,
    client_turn_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (user_id, session_id, client_turn_id)
);

CREATE INDEX IF NOT EXISTS idx_classroom_turns_lesson
    ON classroom_turns(user_id, session_id, created_at);
