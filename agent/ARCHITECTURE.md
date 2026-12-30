# `agent/`: talking to AI models

The lessons and the practice labs ask a model for a reply, and this package gets it: which model, with what limits, what happens when it fails, and what is written down about the call. It knows nothing about lessons. What the tutor says and how it behaves live in `classroom/`.

## What happens to one call

1. The caller has an agent (its prompt, its tools and the shape of its answer), and what that agent needs to know. It hands both to a `ModelPort` and names a **call site**.
2. `routing.py` says which model that call site uses, how long it may take and how long the answer may be.
3. `adapters/pydantic_ai_adapter.py` runs it. When the model fails, the next one in the chain takes over (`adapters/provider_factory.py`).
4. While the answer is being written, `adapters/event_stream.py` turns the model's events into what a page can show: a status line, the words so far, or "start again".
5. One row about the call goes into `model_calls`: the model, the time to the first words, the total time, the tokens, whether it fell back, and any error with its secrets removed. The same goes to Logfire when that is set up.

A failure is never quiet. It raises `ModelExecutionError`, which carries the row that was saved.

## Call sites

| Call site | Used by | Without settings |
| --- | --- | --- |
| `tutor` | Almost every question in a lesson or a lab | DeepSeek V4.1 Flash, no thinking first, 25 seconds |
| `tutor_deep` | Questions that need careful working | Kimi K3.1 Pro, high effort, 60 seconds |
| `rubric_grading` | The judge of the tutor's exam in `eval/tutor_exam/`. The website never uses it, and it has no model until someone sets one | None |

Each reads its own settings: `TUTOR_MODEL`, `TUTOR_REASONING_EFFORT`, `TUTOR_MAX_TOKENS`, `TUTOR_TIMEOUT_S`, and the same with `TUTOR_DEEP_`. `FALLBACK_MODEL` is the last one to try. A model is named as `provider:model`, or without a provider when `RAGBOT_PROVIDER` says which.

Nothing is guessed. An unknown provider is an error, a key lying around in the environment is not used, and production refuses to start with the stand-in model.

## Files

| File | What it does |
| --- | --- |
| `ports.py` | What a model call looks like from the outside: `ModelPort`, `StreamingModelPort`, `StreamChunk`, `ModelExecutionError`. `PartialReader`, `StatusReader`, and `ScriptedReply` (supporting `TutorAnswer \| BreakdownTutorOutput`) let an agent stream phase status updates, read half-written replies, or run offline with no AI at all. |
| `routing.py` | Which model answers where, read from the environment and nowhere else. |
| `plain_language.py` | Words of our own machinery that must never reach a learner, each with a plain one to say instead. `tests/test_plain_copy.py` keeps it in step with the "system" rules in `web/src/copy/bannedJargon.json`. |
| `deferred_port.py` | Stands in for the model until the first question needs it, so the app starts without the AI libraries. |
| `ai_libraries.py` | Loads those libraries in one fixed order. Call `load_ai_libraries` before importing anything that uses them inside a function: two threads that start with different parts lock each other out. |
| `adapters/profiles.py` | `_LithosJsonSchemaTransformer` (rewriting Draft-2020-12 `"const"` → `"enum"` and stripping unsupported keywords while preserving `additionalProperties: false`) and `lithos_model_profile()` for strict `BreakdownTutorOutput` grammar compatibility. |
| `adapters/provider_factory.py` | Builds each provider's model, its settings and the fallback chain, and says which failures are worth another try. |
| `adapters/pydantic_ai_adapter.py` | Runs a call, live or in one go, and saves its row (with `prompt_version` separating routine `tutor` from `breakdown_v1`). |
| `adapters/event_stream.py` | Turns live events into status lines (evaluating `StatusReader.read_status()` independently of partial text changes so breakdown building phases emit cleanly) and words so far. |
| `adapters/offline_script.py` | Streams the reply an agent wrote for itself, for running with no keys and no network. |
| `adapters/redaction.py` | Takes keys, tokens and passwords out of an error before it is saved or shown. |
| `adapters/runtime_helpers.py` | One shared connection pool, retry/usage limits (including `breakdown_tutor`'s `UsageLimits(request_limit=5, tool_calls_limit=2)` and Flash `2400/18s` / Kimi `4096/40s` per-attempt caps), and Logfire emission (including `emit_logfire_breakdown_dropped`). |

## Which file to edit

| To change | Edit |
| --- | --- |
| Which model answers, or its limits | The settings above, or the defaults in `routing.py` |
| Which failures lead to another try | `is_transient_provider_error` in `adapters/provider_factory.py` |
| How the lesson tutor talks | `classroom/prompts/tutor_v4.md` |
| When the deep tutor is used | `classroom/routing.py` |
| A word the tutor must never say | `plain_language.py`, and the same rule in `web/src/copy/bannedJargon.json` |
| What is recorded about a call | `adapters/pydantic_ai_adapter.py`, and `ModelCallRecord` in `core/domain/` |

## Rules that must stay true

- **Provider libraries stay in `adapters/`.** Nothing else in the repo imports `openai`, `pydantic_ai.models` or `pydantic_ai.providers`.
- **Starting the app loads no AI library.** `tests/test_startup_offline.py` checks.
- **No secret reaches a log, a row or a page.** Errors go through `redaction.py` first.
- **Adding a call site means adding a row to `_SITE_SPECS`,** and old rows in `model_calls` keep the names of call sites that are gone.
