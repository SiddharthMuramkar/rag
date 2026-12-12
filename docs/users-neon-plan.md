# Users & Neon

- Browser progress is scoped to the WorkOS ID in both the key and its contents. Starting the app deletes the two unscoped keys. Signing out clears the account cache and pending sync. The server's progress replaces the cache after load and save.
- Progress writes lock the learner row and merge per lesson. Starting, finishing, and mastering are monotone. A lesson is finished once its concept steps are complete and its exam is unlocked. Attempt counts and best scores take the maximum. The latest server-recorded assessment controls the last score. Stored extra JSON fields survive writes.
- The existing course schema initializer adds `user_profiles`, `test_attempts`, and the per-user attempt index. An authenticated progress load updates the profile. Grading stores the attempt, per-question results, and learner progress together. The assessment ID makes retries idempotent. Generated tests still expire after 24 hours.
- `GET /api/course/history` uses the signed session identity. The History screen shows lesson progress and newest-first test attempts. Assessment scores are points earned out of total points. Lesson scores are percentages.
- The `users` Vercel preview uses the `users-dev` Neon branch. Roll back application code by reverting the PR after merge. Keep the additive tables so recorded history survives a rollback.
