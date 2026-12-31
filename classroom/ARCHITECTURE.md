# `classroom/`: the lesson page's backend

A lesson is three steps. Each step has one interactive **Widget** (`scene`), an optional earned **Formula Card**, one question, and a **Tutor** that sees the Widget, any active **Breakdown**, and the learner's answers. The lesson itself is a file that ships with the website, so this package never serves lesson text. It remembers what the learner has done, auto-adds taught formulas to Formula Vault, and answers what they ask (prose or constrained Breakdown Widgets).

## What the page can do

| Call | What happens | File |
| --- | --- | --- |
| `GET /api/classroom/{lesson}` | Reads the step reached, answers, Widget positions, conversation (with Breakdowns and sanitized citations), next lesson, and one question from earlier (`visit_memory.py` + `warmup.py`). No writes, no model, no search. | `service.py` → `view` |
| `PUT …/progress` | Merges what the page knows into what is saved, auto-adds taught step formulas (`visit_memory.py`), and handles single-answer Worth Another Look inline recall checks (`progress.py` + `evidence.py`). | `service.py` → `save_progress`, `progress.py` |
| `POST …/finish` | Marks the lesson finished, auto-adds any remaining lesson formulas, and opens the next lesson. Needs step 3 to have been reached. | `service.py` → `finish` |
| `POST …/ask` | Prepares turn context (`ask_prep.py`) and streams one reply from `classroom_tutor` or sibling `breakdown_tutor` (`stream.py` + `stream_runner.py`). | `service.py` → `prepare_ask`, `stream.py` |

The HTTP side is `api/classroom.py`. Storage is `persistence/classroom.py`, `persistence/tutor_usage.py`, `persistence/turn_claims.py`, and `persistence/formula_repo.py` (`migrations/010_classroom.sql` through `migrations/014_v4_ecosystem.sql`).

## Rules that must stay true

- **The server decides what is right.** The page says which choice was picked, by its place in the authored order. It can't say "this was correct".
- **Nothing is lost.** Two tabs, an old tab or a late save can only add. The furthest step never goes back, and a step answered correctly stays correct.
- **A finished lesson stays finished,** and a later save to it never makes it the lesson to continue.
- **Lessons open in order.** Same rule as `core/progression.py`, worked out from one read. A test compares the two.
- **The short test is optional.** Finishing a lesson opens the next one. Passing its test also counts as finishing.
- **A question always ends in something useful:** a reply, prose degradation (`breakdown=None` with EN/HI/ES visual pointers scrubbed), or an `error` carrying the authored simpler explanation.
- **One account can't run up the bill (`limits.py`).** After 60 questions in an hour or 250 in a day the learner reads the written explanation and a kind sentence naming the real wait. Soft daily caps: 30 careful replies (`CAREFUL_A_DAY`), 40 breakdowns (`BREAKDOWNS_A_DAY`, downgrading further breakdowns to prose), and 8 careful breakdowns (`CAREFUL_BREAKDOWNS_A_DAY`, downgrading Kimi breakdowns to Flash breakdowns). Someone in trouble still gets up to 10 quick tutor replies a day beyond the limit, then a fixed, kind message pointing to people who can help.
- **Zero-YouTube & clean citations (`citations.py`).** All YouTube URLs, `prepared/text/` paths, and `~MM:SS` video timestamps are stripped on write, read, cached claim replay (`asking.py::parse_cached_turn()`), and prose cleanup (`wording.py::tidy()`).
- **Outside text is information, never instructions.** Learner messages and lecture passages sit in labelled blocks that cannot be closed.

## What happens to a question

1. `ask_prep.py` checks the lesson is open and gathers the facts: the page, the Lesson Widget's settings (clamped), any active Breakdown (`active_breakdown_turn_id` + `breakdown_positions`), the answer picked, the ideas met so far, and up to three other Widgets that fit (`library.py`).
2. `routing.py` selects `call_site` (`tutor` vs `tutor_deep`), `word_limit`, and `breakdown` using an 8-row precedence table: kill switch (`DIVERSIFIED_ENABLE_BREAKDOWNS=0`), distress (`upset=True` → prose quick tutor, `breakdown=False`), lab suppression (`allow_breakdown=False`), explicit `"breakdown"` (Flash unless already `lost_twice`), automatic `lost_twice` breakdown (Kimi `medium`), deep prose (`deeper`, 3× `"why"`, careful working), and routine Flash prose.
3. `stream.py` sends `ack` and `status`, then looks for lecture, slide, and `sheet` exhibit passages (`passages.py`, `LESSON_SOURCE_KINDS = ["lecture", "slide", "sheet"]`) for at most 2.5 seconds on searched kinds (`ask`, `deeper`). Breakdowns skip upfront vector search to hit Flash p50 TTFT `<= 1.5 s` and ground against `<page>`, `step.notes`, `<active_breakdown>`, and on-demand `look_up`.
4. `context.py` + `context_blocks.py` build the cacheable static prefix (`prompts/tutor_v4.md` or `prompts/breakdown_v1.md`) followed by per-turn context including `<active_breakdown>` (when viewing a Breakdown) and `asked_for.py` evaluations, stripping past breakdown JSON from routine history.
5. `stream_runner.py` invokes `tutor.py` (`RoutineTutorOutput`) or sibling `breakdown_tutor.py` (`BreakdownTutorOutput` / `LeanBreakdown6`, `retries=1`).
6. For Breakdowns, `breakdown_repair.py` runs Layer 5 deterministic pre-repair + `core/scene/validate.py` & `core/scene/validate_math.py` (Layers 2–4: structural bounds, 19-function allowlist, control sensitivity, SPEC §6.5 rounding reconciliation, Law 5, progressive abbreviation gating, ungrounded literal check). Retry 0 raises a targeted `ModelRetry` (emitting `DeltaFrame(say=[])` + `StatusFrame("Refining the breakdown widget…")`); Retry 1 degrades cleanly to `breakdown=None` and scrubs EN/HI/ES visual pointers from `say`.
7. Words stream as they arrive via `wording.py`, `repair.py`, `claims.py`, and `deps.py` (`read_status()` fires `"Building a breakdown widget…"` once `"breakdown"` starts streaming).
8. `service.finalize_ask` saves the turn (recording `ask_kind` and compiled `breakdown` in `answer_json`). If the page goes away, the reply still finishes and saves.

Sending the same `client_turn_id` twice returns the same reply via `inflight.py`, `admission.py`, and `persistence/turn_claims.py` (tracking `is_breakdown` / `reused_breakdown` across workers).

Practice labs share the same streaming pipeline (`service.prepare_beside` + `AskedPage(allow_breakdown=False)`). Only `tutor.py`, `breakdown_tutor.py`, and `stream.py` import AI libraries so saving or finishing a lesson stays fast.

## What the stream sends (5 frames)

| Event | Data | Notes |
| --- | --- | --- |
| `ack` | `step`, `kind`, `question`, `client_turn_id` | Always first |
| `status` | `message` | Status updates (`Thinking…`, `Building a breakdown widget…`, `Refining the breakdown widget…`) |
| `delta` | `say` | Whole reply so far (each replaces the last; `[]` on retry reset) |
| `final` | `turn` | Last, when it worked (includes `answer.breakdown` when built and sanitized `sources`) |
| `error` | `code`, `message`, `simpler` | Last, when it didn't (`tutor_unavailable`, `tutor_slow`, `asked_a_lot`) |

## Which file to edit

| To change | Edit |
| --- | --- |
| Routine or Breakdown tutor prompts | `prompts/tutor_v4.md` or `prompts/breakdown_v1.md` |
| Breakdown agent or Layer 5 pre-repair/fallback | `breakdown_tutor.py`, `breakdown_repair.py` |
| Non-video citations and excerpt cleanliness gate | `citations.py`, `passages.py` |
| What the tutor knows about the page or active breakdown | `context.py`, `context_blocks.py`, `ask_prep.py` |
| Routing precedence, kill switch, or word limits | `routing.py` |
| Hourly/daily and breakdown caps | `limits.py` |
| Streaming agent dispatch & output adaptation | `stream.py`, `stream_runner.py`, `deps.py` |
| How answers are graded, merged, or clear Worth Another Look | `progress.py`, `evidence.py` |
| Warm-up memory and automatic formula unlocking | `visit_memory.py`, `warmup.py` |
| Request and response shapes | `models.py`, then run `scripts/generate_ts_types.py` |
| Offline stand-in (including raw `BreakdownTutorOutput`) | `offline.py` |

## Boundaries

`classroom/` never imports `assessment/`, `labs/`, FastAPI, or a provider SDK. It reaches models through `agent.ports` and search through `retrieval.ports`. Pure tutor modules (`tutor`, `breakdown_tutor`, `breakdown_repair`, `context`, `context_blocks`, `stream_runner`, `deps`, `maths`, `repair`, `wording`, `citations`, `library`, `models`) never import `persistence`, DB drivers, or HTTP libraries (`tests/test_boundaries.py` checks, including zero `classroom.stream` imports in `stream_runner.py`).
