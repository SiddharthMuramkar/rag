"""Live provider tests covering grounded teaching, resume, and 10 beginner journeys."""

import hmac
import os
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent.ports import ModelRoutingConfig
from agent.service import LessonState
from api.app import create_app
from eval.live_journeys import format_summary_report, run_live_journeys
from persistence.model_calls import list_model_calls
from persistence.progression import set_unlock_all

SESSION_ID = "session.2_00_preview"
LESSON_URL = f"/api/lesson/{SESSION_ID}"


def _resolve_live_provider_and_models() -> tuple[str, list[str]]:
    if os.getenv("LITHOSAI_API_KEY", "").strip() or os.getenv("LITHOS_API_KEY", "").strip():
        raw = os.getenv("LIVE_TUTOR_MODELS", "deepseek-ai/DeepSeek-V4.1-Flash")
        return "lithos", [m.strip() for m in raw.split(",") if m.strip()]
    if os.getenv("AI_GATEWAY_API_KEY", "").strip() or os.getenv("VERCEL_AI_GATEWAY_API_KEY", "").strip():
        raw = os.getenv("LIVE_TUTOR_MODELS", "google/gemini-2.5-flash")
        return "vercel_gateway", [m.strip() for m in raw.split(",") if m.strip()]
    return "none", [os.getenv("LIVE_TUTOR_MODELS", "deepseek-ai/DeepSeek-V4.1-Flash").split(",")[0].strip()]


LIVE_PROVIDER, MODELS = _resolve_live_provider_and_models()


@pytest.mark.live
@pytest.mark.parametrize("model_id", MODELS)
def test_live_tutor_teaches_with_retrieved_sources_and_resumes(
    model_id: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    assert re.fullmatch(r"[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+", model_id), "Expected provider/model IDs"
    if LIVE_PROVIDER == "none":
        pytest.fail("LITHOSAI_API_KEY or AI_GATEWAY_API_KEY is required for live tutor tests")

    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    monkeypatch.setenv("TUTOR_MODEL", f"{LIVE_PROVIDER}:{model_id}")
    monkeypatch.setenv("GRADING_MODEL", f"{LIVE_PROVIDER}:{model_id}")
    if LIVE_PROVIDER == "vercel_gateway":
        monkeypatch.setenv("VERCEL_AI_GATEWAY_BASE_URL", "https://ai-gateway.vercel.sh/v1")
    assert ModelRoutingConfig.from_env().tutor.provider == LIVE_PROVIDER

    learner_id = "live-eval-learner"
    signing_key = "live-eval-local-only"
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", signing_key)
    headers = {
        "x-learner-id": learner_id,
        "x-learner-sig": hmac.digest(signing_key.encode(), learner_id.encode(), "sha256").hex(),
    }
    app = create_app(f"sqlite:///{tmp_path / 'live.db'}", index_path=Path("data/pipeline/05_index.jsonl"))
    set_unlock_all(app.state.db, user_id=learner_id, unlock_all=True)
    try:
        with TestClient(app, headers=headers) as client:
            opening = client.post(f"{LESSON_URL}/start")
            assert opening.status_code == 200
            started = LessonState.model_validate(opening.json())
            assert len(started.turns) == 1
            assert started.turns[0].tutor_turn.check

            reply = client.post(
                f"{LESSON_URL}/turn",
                json={"action": "message", "message": "What does sampling bias mean? Give me one example."},
            )
            assert reply.status_code == 200
            taught = LessonState.model_validate(reply.json())
            assert len(taught.turns) == 2
            assert taught.turns[0] == started.turns[0]

            resumed = client.post(f"{LESSON_URL}/start")
            assert resumed.status_code == 200
            assert LessonState.model_validate(resumed.json()).turns == taught.turns

        calls = list_model_calls(app.state.db, session_id=SESSION_ID, call_site="tutor")
        assert len(calls) == 2
        assert {call.call_id for call in calls} == {entry.model_call_id for entry in taught.turns}
        assert all(call.model_id == model_id and call.error is None for call in calls)
    finally:
        app.state.db.close()


@pytest.mark.live
@pytest.mark.parametrize("model_id", MODELS)
def test_live_beginner_journeys(model_id: str, tmp_path: Path) -> None:
    if LIVE_PROVIDER == "none":
        pytest.fail("LITHOSAI_API_KEY or AI_GATEWAY_API_KEY is required for live journey tests")

    max_turns = int(os.getenv("LIVE_EVAL_MAX_TURNS", "40"))
    summary = run_live_journeys(
        provider=LIVE_PROVIDER,
        model_id=model_id,
        tmp_dir=tmp_path,
        max_turns=max_turns,
    )
    report = format_summary_report(summary)
    print(report)
    assert summary.passed_count == len(summary.journeys), report
