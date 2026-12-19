# `eval/v2_tutor_benchmark/` — Tier 3 Tutor & Lab Evaluation Harness

## Purpose
Executes the locked Tier 3 Diversified v2 evaluation suite (`docs/SPEC-v2.md` §10) over real Server-Sent Events (`/turn/stream`) for Class 1 Lessons and Real-World Labs, enforces deterministic Layer A hard contracts, runs the cross-family Kimi K3.1 Pro Layer B rubric judge, exports blinded owner hand-calibration packets, and evaluates operational telemetry gates.

## Module Map
- `manifest.sha256`, `personas.json`, `check_grading_probes.json`, `judge_rubric.json`: SHA-256-locked 12-persona Class 1 + Lab suite (6 remapped Accounting + 6 v2 stress personas), 13 canonical Appendix `check_grading` probes, and 6-dimension `0/1/2` rubric.
- `suite_schemas.py` & `schemas.py` & `report_schemas.py`: Strict Pydantic models (`extra="forbid"`, zero `dict[str, Any]` on the strict Kimi judge schema).
- `loader.py`: SHA-256 manifest verifier, suite loaders, `run_sha256` computation, and `<= 80` turns / `<= $3.00` `Tier3TurnBudget`.
- `sse_client.py`, `db_snapshots.py`, `runner_helpers.py`, `runner.py`: FastAPI `TestClient` / ASGI SSE runner capturing true TTFT, frame ordering, `event: reset` count, visual toggles (`/visual-state`), Lab Phase 2 streams (`/api/labs/{lab_id}/turn/stream`), persisted `model_calls`, `retrieval_calls`, and `misconception_ledger` snapshots (offline `$0` and `--live`).
- `math_checks.py`, `leak_checks.py`, `layer_a.py`: Deterministic Layer A checker (100% pass gate) anchored to stdlib `core/finance/` calculators and `visuals/` primitive & macro registries.
- `layer_b.py`: Cross-family `lithos:moonshotai/Kimi-K3.1-Pro-ultra` (`reasoning_effort="low"`, `temperature=None`, `max_tokens>=4096`, `timeout_s>=90s`, `NativeOutput strict=True`) judge routed exclusively via `agent/adapters/pydantic_ai_adapter.py` with zero DeepSeek fallback and a mockable `JudgePort`.
- `calibration.py`: Blinded 4-transcript owner export (`calibration_packet.md` + `owner_scores.template.json` bound by `run_sha256`) and strict verifier (`>= 85%` exact agreement and `0` false-passes on human `0`s).
- `telemetry_gates.py`: Evaluates routine `tutor` latency, escalated `tutor_deep` latency, Turn-2+ prefix cache hit (`>= 85%`, excluding cold Turn 1), `0` unlogged fallbacks, `event: reset <= 5%`, and `0` `UsageLimits` breaches.
- `cli.py` & `__main__.py`: CLI entrypoint (`python -m eval.v2_tutor_benchmark {verify-manifest,run,calibrate,check-telemetry}`).

## Boundaries
- Never imports provider SDKs (`openai`, `anthropic`, `pydantic_ai.providers`, `pydantic_ai.models`) directly — all live model execution delegates through `agent/adapters/pydantic_ai_adapter.py`.
- Zero new PyPI dependencies (`pydantic-evals` is banned).
- Every Python module stays `<= 300` lines.
