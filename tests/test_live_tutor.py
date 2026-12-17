"""Manual Gateway smoke covering live teaching, retrieved citations, and exact resume."""

import hmac
import os
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent.ports import ModelRoutingConfig
from agent.service import LessonState
from api.app import create_app
from persistence.model_calls import list_model_calls

SESSION_ID = "session.1_1_three_statements"
LESSON_URL = f"/api/lesson/{SESSION_ID}"
MODELS = [model.strip() for model in os.getenv("LIVE_TUTOR_MODELS", "google/gemini-2.5-flash").split(",")]


@pytest.mark.live
@pytest.mark.parametrize("model_id", MODELS)
def test_gateway_tutor_teaches_with_retrieved_sources_and_resumes(
    model_id: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    assert re.fullmatch(r"[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+", model_id), "Expected provider/model IDs"
    if not os.getenv("AI_GATEWAY_API_KEY", "").strip():
        pytest.fail("AI_GATEWAY_API_KEY is required for the manual live tutor benchmark")

    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    monkeypatch.setenv("TUTOR_MODEL", f"vercel_gateway:{model_id}")
    monkeypatch.setenv("VERCEL_AI_GATEWAY_BASE_URL", "https://ai-gateway.vercel.sh/v1")
    monkeypatch.delenv("VERCEL_AI_GATEWAY_API_KEY", raising=False)
    monkeypatch.setenv("DIVERSIFIED_VECTOR_STORE", "memory")
    monkeypatch.setenv("DIVERSIFIED_EMBEDDINGS", "local")
    monkeypatch.setenv("DIVERSIFIED_RERANKER", "lexical")
    assert ModelRoutingConfig.from_env().tutor.provider == "vercel_gateway"

    learner_id = "live-eval-learner"
    signing_key = "live-eval-local-only"
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", signing_key)
    headers = {
        "x-learner-id": learner_id,
        "x-learner-sig": hmac.digest(signing_key.encode(), learner_id.encode(), "sha256").hex(),
    }
    app = create_app(f"sqlite:///{tmp_path / 'live.db'}", index_path=Path("data/pipeline/05_index.jsonl"))
    try:
        with TestClient(app, headers=headers) as client:
            opening = client.post(f"{LESSON_URL}/start")
            assert opening.status_code == 200
            started = LessonState.model_validate(opening.json())
            assert len(started.turns) == 1
            assert started.turns[0].tutor_turn.mount
            assert started.turns[0].tutor_turn.check
            opening_retrieval = app.state.retrieval.recent_calls(session_id=SESSION_ID)

            reply = client.post(
                f"{LESSON_URL}/turn",
                json={"action": "message", "message": "What does equity mean on a balance sheet? Give me one example."},
            )
            assert reply.status_code == 200
            taught = LessonState.model_validate(reply.json())
            assert len(taught.turns) == 2
            assert taught.turns[0] == started.turns[0]
            all_retrieval = app.state.retrieval.recent_calls(session_id=SESSION_ID)

            resumed = client.post(f"{LESSON_URL}/start")
            assert resumed.status_code == 200
            assert LessonState.model_validate(resumed.json()).turns == taught.turns

        opening_call_ids = {call.call_id for call in opening_retrieval}
        reply_retrieval = [call for call in all_retrieval if call.call_id not in opening_call_ids]
        for entry, retrieval_calls in zip(taught.turns, (opening_retrieval, reply_retrieval), strict=True):
            retrieved = {chunk_id for call in retrieval_calls for chunk_id in call.hit_chunk_ids}
            assert retrieved.intersection(cite.chunk_id for cite in entry.tutor_turn.cited)

        calls = list_model_calls(app.state.db, session_id=SESSION_ID, call_site="tutor")
        assert len(calls) == 2
        assert {call.call_id for call in calls} == {entry.model_call_id for entry in taught.turns}
        assert all(call.model_id == model_id and call.error is None for call in calls)
    finally:
        app.state.db.close()
