-- Step 10 (B6): Idempotent client_turn_id on lesson_turns so retries or reloads never duplicate LLM calls.

ALTER TABLE lesson_turns ADD COLUMN client_turn_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_lesson_turns_client_id
    ON lesson_turns(user_id, session_id, client_turn_id)
    WHERE client_turn_id IS NOT NULL;
