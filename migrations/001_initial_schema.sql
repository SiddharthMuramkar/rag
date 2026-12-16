-- Diversified initial relational schema (SQLite 3 + PostgreSQL compatible).
-- Mirrors SPEC §2 and §10 one-to-one across all 20 normative tables.

CREATE TABLE IF NOT EXISTS users (
    user_id TEXT PRIMARY KEY,
    email TEXT,
    display_name TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tracks (
    track_id TEXT PRIMARY KEY,
    number INTEGER NOT NULL UNIQUE CHECK (number BETWEEN 1 AND 7),
    title TEXT NOT NULL,
    purpose TEXT NOT NULL,
    module_ids_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS modules (
    module_id TEXT PRIMARY KEY,
    track_id TEXT NOT NULL REFERENCES tracks(track_id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL CHECK (sort_order >= 1),
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    session_ids_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS sessions (
    session_id TEXT PRIMARY KEY,
    module_id TEXT NOT NULL REFERENCES modules(module_id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES tracks(track_id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL CHECK (sort_order >= 1),
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    lesson_id TEXT NOT NULL UNIQUE,
    objective_ids_json TEXT NOT NULL DEFAULT '[]',
    callbacks_json TEXT NOT NULL DEFAULT '[]',
    is_capstone INTEGER NOT NULL DEFAULT 0 CHECK (is_capstone IN (0, 1))
);

CREATE TABLE IF NOT EXISTS concepts (
    concept_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    plain_definition TEXT NOT NULL,
    track_id TEXT NOT NULL REFERENCES tracks(track_id) ON DELETE CASCADE,
    introduced_in_session_id TEXT REFERENCES sessions(session_id) ON DELETE SET NULL,
    difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
    abbreviations_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS concept_edges (
    prerequisite_id TEXT NOT NULL REFERENCES concepts(concept_id) ON DELETE CASCADE,
    dependent_id TEXT NOT NULL REFERENCES concepts(concept_id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    PRIMARY KEY (prerequisite_id, dependent_id),
    CHECK (prerequisite_id <> dependent_id)
);

CREATE TABLE IF NOT EXISTS beats (
    beat_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL CHECK (sort_order >= 1),
    concept_id TEXT NOT NULL REFERENCES concepts(concept_id),
    title TEXT NOT NULL,
    paragraphs_json TEXT NOT NULL,
    widgets_json TEXT NOT NULL DEFAULT '[]',
    check_json TEXT
);

CREATE TABLE IF NOT EXISTS objectives (
    objective_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    concept_ids_json TEXT NOT NULL,
    critical INTEGER NOT NULL DEFAULT 0 CHECK (critical IN (0, 1)),
    outcome_ref INTEGER CHECK (outcome_ref IS NULL OR outcome_ref BETWEEN 1 AND 7)
);

CREATE TABLE IF NOT EXISTS enrollments (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES tracks(track_id) ON DELETE CASCADE,
    current_session_id TEXT REFERENCES sessions(session_id) ON DELETE SET NULL,
    current_beat_id TEXT REFERENCES beats(beat_id) ON DELETE SET NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, track_id)
);

CREATE TABLE IF NOT EXISTS lesson_progress (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    current_beat_id TEXT NOT NULL REFERENCES beats(beat_id),
    completed_beat_ids_json TEXT NOT NULL DEFAULT '[]',
    widget_states_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, session_id)
);

CREATE TABLE IF NOT EXISTS widget_events (
    event_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    beat_id TEXT NOT NULL REFERENCES beats(beat_id) ON DELETE CASCADE,
    widget TEXT NOT NULL,
    control TEXT NOT NULL,
    old_value_json TEXT,
    new_value_json TEXT,
    output_snapshot_json TEXT NOT NULL DEFAULT '{}',
    recorded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS item_pool (
    item_id TEXT PRIMARY KEY,
    item_type TEXT NOT NULL CHECK (
        item_type IN ('multiple_choice', 'numeric', 'classification', 'interpretation', 'model_task')
    ),
    objective_id TEXT NOT NULL REFERENCES objectives(objective_id) ON DELETE CASCADE,
    concept_ids_json TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    reviewed INTEGER NOT NULL DEFAULT 0 CHECK (reviewed IN (0, 1)),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assessments (
    assessment_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    items_json TEXT NOT NULL,
    frozen INTEGER NOT NULL DEFAULT 1 CHECK (frozen = 1),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attempts (
    attempt_id TEXT PRIMARY KEY,
    assessment_id TEXT NOT NULL REFERENCES assessments(assessment_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'discarded')),
    started_at TEXT NOT NULL,
    submitted_at TEXT,
    item_grades_json TEXT NOT NULL DEFAULT '[]',
    concept_breakdown_json TEXT NOT NULL DEFAULT '[]',
    passed INTEGER CHECK (passed IS NULL OR passed IN (0, 1))
);

CREATE TABLE IF NOT EXISTS responses (
    response_id TEXT PRIMARY KEY,
    attempt_id TEXT NOT NULL REFERENCES attempts(attempt_id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    answer_json TEXT NOT NULL,
    work_shown TEXT,
    answered_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mastery (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    concept_id TEXT NOT NULL REFERENCES concepts(concept_id) ON DELETE CASCADE,
    level TEXT NOT NULL DEFAULT 'unseen' CHECK (level IN ('unseen', 'introduced', 'working', 'solid')),
    confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0 CHECK (confidence >= 0.0 AND confidence <= 1.0),
    last_seen TEXT,
    decay_due_at TEXT,
    evidence_count INTEGER NOT NULL DEFAULT 0 CHECK (evidence_count >= 0),
    PRIMARY KEY (user_id, concept_id)
);

CREATE TABLE IF NOT EXISTS mastery_evidence (
    evidence_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    concept_id TEXT NOT NULL REFERENCES concepts(concept_id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('lesson_ack', 'beat_check', 'widget_event', 'assessment_item')),
    from_level TEXT NOT NULL CHECK (from_level IN ('unseen', 'introduced', 'working', 'solid')),
    to_level TEXT NOT NULL CHECK (to_level IN ('unseen', 'introduced', 'working', 'solid')),
    source_id TEXT NOT NULL,
    attempt_id TEXT REFERENCES attempts(attempt_id) ON DELETE SET NULL,
    item_id TEXT,
    widget_event_id TEXT REFERENCES widget_events(event_id) ON DELETE SET NULL,
    summary TEXT NOT NULL,
    recorded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS remediation_paths (
    path_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    target_concept_id TEXT NOT NULL REFERENCES concepts(concept_id),
    frontier_concept_id TEXT NOT NULL REFERENCES concepts(concept_id),
    steps_json TEXT NOT NULL,
    reassembled INTEGER NOT NULL DEFAULT 0 CHECK (reassembled IN (0, 1)),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS model_calls (
    call_id TEXT PRIMARY KEY,
    call_site TEXT NOT NULL,
    model_id TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
    output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
    latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0),
    first_attempt_valid INTEGER NOT NULL CHECK (first_attempt_valid IN (0, 1)),
    error TEXT,
    session_id TEXT REFERENCES sessions(session_id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS retrieval_calls (
    call_id TEXT PRIMARY KEY,
    query_text TEXT NOT NULL,
    concept_filters_json TEXT NOT NULL,
    track_filters_json TEXT NOT NULL DEFAULT '[]',
    max_difficulty INTEGER CHECK (max_difficulty IS NULL OR max_difficulty BETWEEN 1 AND 5),
    candidate_count INTEGER NOT NULL CHECK (candidate_count >= 0),
    hit_chunk_ids_json TEXT NOT NULL DEFAULT '[]',
    top_score DOUBLE PRECISION,
    latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0),
    session_id TEXT REFERENCES sessions(session_id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_widget_events_session ON widget_events(user_id, session_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_attempts_user_session ON attempts(user_id, session_id, started_at);
CREATE INDEX IF NOT EXISTS idx_responses_attempt ON responses(attempt_id, item_id, answered_at);
CREATE INDEX IF NOT EXISTS idx_mastery_evidence_user ON mastery_evidence(user_id, concept_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_model_calls_session ON model_calls(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_retrieval_calls_session ON retrieval_calls(session_id, created_at);
