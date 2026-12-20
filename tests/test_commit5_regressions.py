"""Regression tests for Commit 5 fixes (DEF-0016, DEF-0026 through DEF-0031)."""

from __future__ import annotations

import json
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

import api.telemetry as telemetry_mod
from agent.adapters.offline_adapter import _resolve_finance_tool_call
from agent.adapters.widget_reactions import format_finance_note
from agent.formatting import resolve_widget_unit_scale
from agent.ports import PUBLIC_MODEL_ERROR_MESSAGE, ModelExecutionError
from agent.prefetch import prefetch_turn_context
from agent.service import LessonState
from agent.tutor_types import TutorDeps
from api.app import create_app
from core.domain import Beat, ModelCallRecord, Paragraph, WidgetEvent, WidgetMount
from core.loader import load_curriculum
from persistence.lessons import list_lesson_turns
from persistence.progression import set_unlock_all
from retrieval.adapters.pinecone_store import _metadata_to_chunk
from retrieval.ports import PUBLIC_RETRIEVAL_ERROR_MESSAGE, RetrievalBackendError
from retrieval.service import RetrievalService
from widgets.schemas.valuation_model import build_fixture as build_valuation_fixture


def _parse_sse(body: str) -> list[tuple[str, dict[str, Any]]]:
    frames: list[tuple[str, dict[str, Any]]] = []
    for raw_block in body.split("\n\n"):
        block = raw_block.strip()
        if not block:
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data_lines.append(line.split(":", 1)[1].strip())
        if data_lines:
            frames.append((event_name, json.loads("\n".join(data_lines))))
    return frames


def test_def0016_prefetch_reads_unit_scale_from_previous_step_mounts() -> None:
    """DEF-0016: follow-up turn on a beat with empty beat.widgets inherits unit scale from previous_step_mounts."""
    catalog = load_curriculum()
    session = next(s for s in catalog.sessions if s.session_id == "session.7_20_aging_gracefully")
    lesson = catalog.lessons_by_session[session.session_id]
    follow_up_beat = Beat(
        beat_id="beat.followup_empty_widgets",
        session_id=session.session_id,
        order=2,
        title="Follow-up interpretation",
        concept_id=lesson.beats[0].concept_id,
        paragraphs=[Paragraph(text="Check model output after switching presets.")],
        widgets=[],
    )
    prev_mount = WidgetMount(
        widget="ValuationModel",
        props=build_valuation_fixture().model_dump(mode="json") | {"unit_label": "$ in thousands"},
    )
    app = create_app(":memory:")
    try:
        prefetched = prefetch_turn_context(
            retrieval=app.state.retrieval,
            session=session,
            beat=follow_up_beat,
            concept_graph=catalog.concept_graph,
            active_concept_id=follow_up_beat.concept_id,
            max_difficulty=3,
            user_action="message",
            user_message="How does revenue change equity value?",
            active_remediation=None,
            widget_states={"ValuationModel": {"base_revenue": 1_850.0, "equity_value": 10_450.0}},
            recent_widget_events=[],
            previous_step_mounts=[prev_mount],
        )
        formatted = prefetched.widget_summary.widget_states["ValuationModel"]
        assert formatted["base_revenue"] == "$1.9M"
        assert formatted["equity_value"].endswith("M") and formatted["equity_value"].startswith("$10.")

        # When beat.widgets explicitly mounts a ValuationModel with $M, it takes precedence over previous_step_mounts.
        override_beat = follow_up_beat.model_copy(
            update={
                "widgets": [
                    WidgetMount(
                        widget="ValuationModel",
                        props=build_valuation_fixture().model_dump(mode="json") | {"unit_label": "$ in millions"},
                    )
                ]
            }
        )
        prefetched_override = prefetch_turn_context(
            retrieval=app.state.retrieval,
            session=session,
            beat=override_beat,
            concept_graph=catalog.concept_graph,
            active_concept_id=override_beat.concept_id,
            max_difficulty=3,
            user_action="message",
            user_message="Check millions override",
            active_remediation=None,
            widget_states={"ValuationModel": {"base_revenue": 1_850.0}},
            recent_widget_events=[],
            previous_step_mounts=[prev_mount],
        )
        assert prefetched_override.widget_summary.widget_states["ValuationModel"]["base_revenue"] == "$1.85B"
    finally:
        app.state.db.close()


def test_def0026_offline_preset_switch_uses_target_preset_defaults_and_unit_label() -> None:
    """DEF-0026: switching ValuationModel from Harborview Clinic to coca_cola computes Coca-Cola scale, not Harborview."""
    catalog = load_curriculum()
    session = next(s for s in catalog.sessions if s.session_id == "session.7_20_aging_gracefully")
    harborview_lesson = catalog.lessons_by_session["session.5_20_private_company_valuation"]
    harborview_beat = next(b for b in harborview_lesson.beats if any(m.widget == "ValuationModel" for m in b.widgets))
    app = create_app(":memory:")
    try:
        deps = TutorDeps(
            user_id="learner-preset",
            session=session,
            beat=harborview_beat,
            mastery={},
            retrieval=app.state.retrieval,
            callbacks=[],
            concept_graph=catalog.concept_graph,
            mastery_store=app.state.mastery_repo,
            recent_widget_events=[
                WidgetEvent(
                    event_id="wev.preset_switch",
                    user_id="learner-preset",
                    session_id=session.session_id,
                    beat_id=harborview_beat.beat_id,
                    widget="ValuationModel",
                    control="preset_id",
                    old_value="harborview_clinic",
                    new_value="coca_cola",
                    output_snapshot={"preset_id": "coca_cola"},
                    recorded_at=datetime.now(UTC),
                )
            ],
            widget_states={"ValuationModel": {"preset_id": "coca_cola"}},
            active_concept_id="concept.capstone_business_valuation",
            user_action="message",
            user_message="What is Coca-Cola worth now?",
        )
        resolved = _resolve_finance_tool_call(deps)
        assert resolved is not None
        operation, params = resolved
        assert operation == "fcff_valuation"
        assert params["base_revenue"] == pytest.approx(37_266.0)
        assert params["share_unit_label"] == "per share"
        assert params["unit_scale"] == "$ in millions"
        assert params["shares_outstanding"] == pytest.approx(4_314.0)

        # Round-trip back to harborview_clinic restores $ in thousands and per 1% stake.
        deps_back = deps.model_copy(update={"widget_states": {"ValuationModel": {"preset_id": "harborview_clinic"}}})
        resolved_back = _resolve_finance_tool_call(deps_back)
        assert resolved_back is not None
        _, params_back = resolved_back
        assert params_back["share_unit_label"] == "per 1% stake"
        assert params_back["unit_scale"] == "$ in thousands"
    finally:
        app.state.db.close()


def test_def0026_fcff_tornado_format_finance_note_uses_share_unit_label() -> None:
    """DEF-0026: fcff_tornado note uses share_unit_label ('per 1% stake') instead of hardcoding '$/share'."""
    note = format_finance_note(
        {
            "operation": "fcff_tornado",
            "share_unit_label": "per 1% stake",
            "base_value_per_share": 104_500.0,
            "bars": [
                {
                    "label": "Operating margin",
                    "swing_dollars": 39_000.0,
                }
            ],
        }
    )
    assert note is not None
    assert "per 1% stake" in note
    assert "$/share" not in note
    assert "$/sh swing" not in note


def test_def0028_track6_and_track7_million_cases_do_not_carry_harborview_preset_and_precedence() -> None:
    """DEF-0028: Track 6/7 $M cases no longer set active_preset_id='harborview_clinic', and mount unit_label beats active_preset_id."""
    catalog = load_curriculum()
    expected_tickers = {"HVOC", "PROP", "TEAM", "DRT", "BBR"}
    seen_tickers: set[str] = set()
    for lesson in catalog.lessons_by_session.values():
        for beat in lesson.beats:
            for mount in beat.widgets:
                if mount.widget != "ValuationModel":
                    continue
                ticker = mount.props.get("ticker")
                if ticker in expected_tickers:
                    seen_tickers.add(ticker)
                    assert mount.props.get("unit_label") == "$ in millions"
                    assert mount.props.get("active_preset_id") != "harborview_clinic"
                    assert resolve_widget_unit_scale("ValuationModel", mounts=[mount]) == "$ in millions"
    assert seen_tickers == expected_tickers

    # Explicit mount.props.unit_label beats stale active_preset_id; explicit learner preset_id still wins.
    mixed_mount = WidgetMount(
        widget="ValuationModel",
        props=build_valuation_fixture().model_dump(mode="json")
        | {"unit_label": "$ in millions", "active_preset_id": "harborview_clinic"},
    )
    assert resolve_widget_unit_scale("ValuationModel", mounts=[mixed_mount]) == "$ in millions"
    assert (
        resolve_widget_unit_scale(
            "ValuationModel",
            widget_state={"preset_id": "harborview_clinic"},
            mounts=[mixed_mount],
        )
        == "$ in thousands"
    )


def test_def0027_model_errors_hide_provider_internals_on_http_and_sse() -> None:
    """DEF-0027: HTTP 502 and SSE error frames expose opaque call_id + safe message without model_id/raw exception."""
    secret_detail = "upstream gateway sk-secret-999 openai:gpt-5-mini timeout"

    class _FailingPort:
        def _err(self) -> ModelExecutionError:
            rec = ModelCallRecord(
                call_id="mcall.secret_leak_check",
                call_site="tutor",
                model_id="openai:gpt-5-mini",
                prompt_version="v1",
                input_tokens=0,
                output_tokens=0,
                latency_ms=12,
                first_attempt_valid=False,
                error=secret_detail,
                created_at=datetime.now(UTC),
            )
            return ModelExecutionError(f"Model call failed on openai:gpt-5-mini: {secret_detail}", call_record=rec)

        def run_structured(self, **_kwargs: Any) -> Any:
            raise self._err()

        async def run_structured_stream(self, **_kwargs: Any) -> Any:
            raise self._err()
            yield  # pragma: no cover

    app = create_app(":memory:", model_port=_FailingPort())  # type: ignore[arg-type]
    session_id = "session.1_00_preview"
    try:
        with TestClient(app) as client:
            # 1) /start -> HTTP 502 with safe message, zero raw secret/model leak
            r_start = client.post(f"/api/lesson/{session_id}/start")
            assert r_start.status_code == 502
            detail_start = r_start.json()["detail"]
            assert detail_start["error"] == "model_execution_failed"
            assert detail_start["call_id"] == "mcall.secret_leak_check"
            assert detail_start["message"] == PUBLIC_MODEL_ERROR_MESSAGE
            assert "sk-secret-999" not in r_start.text
            assert "gpt-5-mini" not in r_start.text

            # 2) /turn -> HTTP 502 with safe message
            r_turn = client.post(
                f"/api/lesson/{session_id}/turn",
                json={"action": "message", "message": "hello"},
            )
            assert r_turn.status_code == 502
            assert r_turn.json()["detail"]["message"] == PUBLIC_MODEL_ERROR_MESSAGE
            assert "sk-secret-999" not in r_turn.text

            # 3) /turn/stream opens SSE with ack/status before model calls, then emits error frame with safe message
            r_stream_pre = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "message", "message": "hello"},
            )
            assert r_stream_pre.status_code == 200
            pre_frames = _parse_sse(r_stream_pre.text)
            assert pre_frames[0][0] == "ack"
            assert pre_frames[-1][0] == "error"
            assert pre_frames[-1][1]["call_id"] == "mcall.secret_leak_check"
            assert pre_frames[-1][1]["message"] == PUBLIC_MODEL_ERROR_MESSAGE
            assert "sk-secret-999" not in r_stream_pre.text
            assert "gpt-5-mini" not in r_stream_pre.text
    finally:
        app.state.db.close()

    # 4) /turn/stream post-ack model failure -> SSE error frame with safe message, zero leak
    app_stream = create_app(":memory:")
    try:
        with TestClient(app_stream) as client:
            assert client.post(f"/api/lesson/{session_id}/start").status_code == 200
            app_stream.state.lesson_service._model_port = _FailingPort()
            r_stream = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "message", "message": "hello"},
            )
            assert r_stream.status_code == 200
            frames = _parse_sse(r_stream.text)
            err_frames = [payload for name, payload in frames if name == "error"]
            assert len(err_frames) == 1
            assert err_frames[0]["call_id"] == "mcall.secret_leak_check"
            assert err_frames[0]["message"] == PUBLIC_MODEL_ERROR_MESSAGE
            assert "sk-secret-999" not in r_stream.text
            assert "gpt-5-mini" not in r_stream.text
    finally:
        app_stream.state.db.close()


def test_def0029_atomic_turn_dedup_concurrent_writes_and_stream_persist_failure(tmp_path: Path) -> None:
    """DEF-0029: duplicate client_turn_id writes once (zero double mastery), concurrent threads serialize, SSE emits error frame on DB failure."""
    from persistence.progression import set_unlock_all

    db_file = tmp_path / "concurrent.db"
    app = create_app(str(db_file))
    session_id = "session.2_00_preview"
    user_id = "learner-atomic"
    try:
        set_unlock_all(app.state.db, user_id=user_id, unlock_all=True)
        service = app.state.lesson_service
        started = service.start_or_resume(user_id=user_id, session_id=session_id)
        beat0 = started.lesson.beats[0]
        check_ans = beat0.check.expected_idea if beat0.check else "preview"

        # 1) Concurrent duplicate client_turn_id finalization writes exactly 1 turn and 1 mastery row.
        prep_a = service.prepare_submitted_turn(
            user_id=user_id,
            session_id=session_id,
            action="answer_check",
            message=check_ans,
            client_turn_id="cturn-dedup-1",
        )
        prep_b = service.prepare_submitted_turn(
            user_id=user_id,
            session_id=session_id,
            action="answer_check",
            message=check_ans,
            client_turn_id="cturn-dedup-1",
        )
        assert not isinstance(prep_a, LessonState)
        assert not isinstance(prep_b, LessonState)
        exec_a = _run_tutor_exec(service, prep_a)

        barrier = threading.Barrier(2)
        results: list[LessonState] = []
        errors: list[BaseException] = []

        def _worker(prep: Any) -> None:
            try:
                barrier.wait(timeout=5.0)
                results.append(service.finalize_prepared_turn(user_id=user_id, prepared=prep, execution=exec_a))
            except BaseException as exc:  # pragma: no cover
                errors.append(exc)

        t1 = threading.Thread(target=_worker, args=(prep_a,))
        t2 = threading.Thread(target=_worker, args=(prep_b,))
        t1.start()
        t2.start()
        t1.join(timeout=10.0)
        t2.join(timeout=10.0)
        assert not errors, f"Unexpected thread errors: {errors}"
        assert len(results) == 2

        turns = list_lesson_turns(app.state.db, user_id=user_id, session_id=session_id)
        matching = [t for t in turns if t.user_action == "answer_check"]
        assert len(matching) == 1
        assert len({t.turn_index for t in turns}) == len(turns)

        with app.state.db.transaction() as conn:
            ev_count = conn.fetch_one(
                "SELECT COUNT(*) AS n FROM mastery_evidence WHERE user_id = ? AND kind = 'beat_check'",
                (user_id,),
            )
            assert ev_count is not None and int(ev_count["n"]) == 1

        # 2) Concurrent distinct client_turn_ids on the same session produce monotonic distinct turn_index without 500.
        barrier2 = threading.Barrier(2)
        distinct_errors: list[BaseException] = []

        def _submit_distinct(cid: str, msg: str) -> None:
            try:
                barrier2.wait(timeout=5.0)
                service.submit_turn(
                    user_id=user_id,
                    session_id=session_id,
                    action="message",
                    message=msg,
                    client_turn_id=cid,
                )
            except BaseException as exc:  # pragma: no cover
                distinct_errors.append(exc)

        t3 = threading.Thread(target=_submit_distinct, args=("cturn-par-a", "Question A"))
        t4 = threading.Thread(target=_submit_distinct, args=("cturn-par-b", "Question B"))
        t3.start()
        t4.start()
        t3.join(timeout=10.0)
        t4.join(timeout=10.0)
        assert not distinct_errors, f"Unexpected parallel turn errors: {distinct_errors}"
        turns_after = list_lesson_turns(app.state.db, user_id=user_id, session_id=session_id)
        indices = [t.turn_index for t in turns_after]
        assert indices == sorted(set(indices))
        assert len(turns_after) == len(turns) + 2

        # 3) SSE stream emits turn_persist_failed error frame when finalize_prepared_turn raises.
        orig_finalize = service.finalize_prepared_turn

        def _boom(**_kwargs: Any) -> LessonState:
            raise RuntimeError("simulated disk full")

        service.finalize_prepared_turn = _boom  # type: ignore[method-assign]
        try:
            with TestClient(app) as client:
                res = client.post(
                    f"/api/lesson/{session_id}/turn/stream",
                    json={"action": "message", "message": "Trigger persist fail"},
                    headers={"x-learner-id": user_id},
                )
                assert res.status_code == 200
                frames = _parse_sse(res.text)
                err_frames = [payload for name, payload in frames if name == "error"]
                assert len(err_frames) == 1
                assert err_frames[0]["error"] == "turn_persist_failed"
                assert "disk full" not in res.text
        finally:
            service.finalize_prepared_turn = orig_finalize  # type: ignore[method-assign]
    finally:
        app.state.db.close()


def _run_tutor_exec(service: Any, prepared: Any) -> Any:
    from agent.tutor import run_tutor_turn

    return run_tutor_turn(
        deps=prepared.deps,
        user_prompt=prepared.prompt,
        model_port=service.model_port,
        message_history=prepared.message_history,
    )


def test_def0030_retrieval_backend_errors_map_to_http_503(monkeypatch: pytest.MonkeyPatch) -> None:
    """DEF-0030: failing embeddings/vector store/reranker returns HTTP 503 retrieval_unavailable on lesson & dev routes."""
    monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", "offline-learner")

    class _BrokenEmbeddings:
        dimension = 8
        model_id = "broken-embed"

        def embed_texts(self, texts: Any) -> list[list[float]]:
            raise ConnectionError("embed network down")

        def embed_query(self, text: str) -> list[float]:
            raise ConnectionError("embed network down")

    class _BrokenStore:
        store_id = "broken-pinecone"

        def upsert(self, records: Any) -> int:
            return 0

        def query(self, *args: Any, **kwargs: Any) -> list[Any]:
            raise ConnectionError("pinecone timeout")

        def count(self) -> int:
            raise ConnectionError("pinecone stats timeout")

        def clear(self) -> None:
            return None

    class _NoopReranker:
        model_id = "noop"

        def rerank(self, query: str, candidates: Any, top_k: int) -> list[Any]:
            return list(candidates)[:top_k]

    broken_retrieval = RetrievalService(
        embeddings=_BrokenEmbeddings(),  # type: ignore[arg-type]
        store=_BrokenStore(),  # type: ignore[arg-type]
        reranker=_NoopReranker(),  # type: ignore[arg-type]
    )
    app = create_app(":memory:", retrieval_service=broken_retrieval)
    try:
        set_unlock_all(app.state.db, user_id="offline-learner", unlock_all=True)
        with TestClient(app) as client:
            for path, payload in (
                ("/api/lesson/session.1_00_preview/start", None),
                ("/api/lesson/session.1_00_preview/turn", {"action": "message", "message": "hello"}),
            ):
                res = client.post(path, json=payload) if payload is not None else client.post(path)
                assert res.status_code == 503, f"Expected 503 for {path}, got {res.status_code}: {res.text}"
                assert res.json()["detail"] == {
                    "error": "retrieval_unavailable",
                    "message": PUBLIC_RETRIEVAL_ERROR_MESSAGE,
                }
                assert "network down" not in res.text

            r_stream_ret = client.post(
                "/api/lesson/session.1_00_preview/turn/stream",
                json={"action": "message", "message": "hello"},
            )
            assert r_stream_ret.status_code == 200
            ret_frames = _parse_sse(r_stream_ret.text)
            assert ret_frames[0][0] == "ack"
            assert ret_frames[-1][0] == "error"
            assert ret_frames[-1][1]["error"] == "retrieval_unavailable"
            assert ret_frames[-1][1]["message"] == PUBLIC_RETRIEVAL_ERROR_MESSAGE
            assert "network down" not in r_stream_ret.text

            r_meta = client.get("/api/dev/retrieval/meta")
            assert r_meta.status_code == 503
            assert r_meta.json()["detail"]["error"] == "retrieval_unavailable"

            r_search = client.post(
                "/api/dev/retrieval/search",
                json={"text": "discount rate", "concepts": ["concept.discount_rate"], "k": 3},
            )
            assert r_search.status_code == 503
            assert r_search.json()["detail"]["error"] == "retrieval_unavailable"
    finally:
        app.state.db.close()

    # Corrupted Pinecone metadata (JSONDecodeError, ValidationError, missing chunk_json) raises RetrievalBackendError.
    for bad_meta in ({}, {"chunk_json": "{not-json"}, {"chunk_json": '{"bad": 1}'}, {"chunk_json": "[]"}):
        with pytest.raises(RetrievalBackendError):
            _metadata_to_chunk(bad_meta)

    # Also verify store.query() and reranker.rerank() failures map to HTTP 503 and post-ack SSE emits retrieval_unavailable.
    class _WorkingEmbeddings:
        dimension = 4
        model_id = "ok-embed"

        def embed_texts(self, texts: Any) -> list[list[float]]:
            return [[0.1, 0.2, 0.3, 0.4] for _ in texts]

        def embed_query(self, text: str) -> list[float]:
            return [0.1, 0.2, 0.3, 0.4]

    class _FailingReranker:
        model_id = "broken-rerank"

        def rerank(self, query: str, candidates: Any, top_k: int) -> list[Any]:
            raise RuntimeError("reranker upstream 503")

    store_broken_svc = RetrievalService(
        embeddings=_WorkingEmbeddings(),  # type: ignore[arg-type]
        store=_BrokenStore(),  # type: ignore[arg-type]
        reranker=_NoopReranker(),  # type: ignore[arg-type]
    )
    app_store = create_app(":memory:", retrieval_service=store_broken_svc)
    try:
        with TestClient(app_store) as client:
            r = client.post("/api/dev/retrieval/search", json={"text": "wacc", "concepts": ["concept.wacc"], "k": 3})
            assert r.status_code == 503
            assert r.json()["detail"]["error"] == "retrieval_unavailable"
    finally:
        app_store.state.db.close()

    app_rerank = create_app(":memory:")
    try:
        app_rerank.state.retrieval._reranker = _FailingReranker()
        with TestClient(app_rerank) as client:
            r = client.post("/api/dev/retrieval/search", json={"text": "wacc", "concepts": ["concept.wacc"], "k": 3})
            assert r.status_code == 503
            assert r.json()["detail"]["error"] == "retrieval_unavailable"
    finally:
        app_rerank.state.db.close()

    # Post-ack SSE RetrievalBackendError emits structured retrieval_unavailable error frame.
    app_sse = create_app(":memory:")
    try:
        with TestClient(app_sse) as client:
            assert client.post("/api/lesson/session.1_00_preview/start").status_code == 200

            class _RetrievalFailStreamPort:
                def run_structured(self, **_kwargs: Any) -> Any:
                    raise RetrievalBackendError("tool retrieval unavailable")

                async def run_structured_stream(self, **_kwargs: Any) -> Any:
                    raise RetrievalBackendError("tool retrieval unavailable")
                    yield  # pragma: no cover

            app_sse.state.lesson_service._model_port = _RetrievalFailStreamPort()
            r_sse = client.post(
                "/api/lesson/session.1_00_preview/turn/stream",
                json={"action": "message", "message": "explain accounting"},
            )
            assert r_sse.status_code == 200
            frames = _parse_sse(r_sse.text)
            err_frames = [p for name, p in frames if name == "error"]
            assert len(err_frames) == 1
            assert err_frames[0]["error"] == "retrieval_unavailable"
            assert err_frames[0]["message"] == PUBLIC_RETRIEVAL_ERROR_MESSAGE
    finally:
        app_sse.state.db.close()


def test_def0031_logfire_telemetry_silent_offline_and_configured_when_token_present(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """DEF-0031: telemetry stays silent offline and wires scrubbed Logfire + Pydantic AI when LOGFIRE_TOKEN is set."""
    telemetry_mod._reset_telemetry_state_for_tests()
    monkeypatch.delenv("LOGFIRE_TOKEN", raising=False)
    monkeypatch.delenv("LOGFIRE_API_KEY", raising=False)
    monkeypatch.delenv("LOGFIRE_CAPTURE_CONTENT", raising=False)

    app_off = create_app(":memory:")
    try:
        assert app_off.state.telemetry_enabled is False
    finally:
        app_off.state.db.close()

    telemetry_mod._reset_telemetry_state_for_tests()
    monkeypatch.setenv("LOGFIRE_TOKEN", "pylf_v1_test_dummy_token")
    monkeypatch.setenv("VERCEL_ENV", "preview")

    mock_configure = MagicMock()
    mock_instrument = MagicMock()
    mock_span_cm = MagicMock()
    mock_span = MagicMock()
    mock_span_cm.__enter__.return_value = mock_span
    mock_span_cm.__exit__.return_value = False
    mock_span_fn = MagicMock(return_value=mock_span_cm)

    monkeypatch.setattr(telemetry_mod.logfire, "configure", mock_configure)
    monkeypatch.setattr(telemetry_mod.logfire, "instrument_pydantic_ai", mock_instrument)
    monkeypatch.setattr(telemetry_mod.logfire, "span", mock_span_fn)

    app_on = create_app(":memory:")
    try:
        assert app_on.state.telemetry_enabled is True
        mock_configure.assert_called_once()
        cfg_kwargs = mock_configure.call_args.kwargs
        assert cfg_kwargs["token"] == "pylf_v1_test_dummy_token"
        assert cfg_kwargs["send_to_logfire"] == "if-token-present"
        assert cfg_kwargs["inspect_arguments"] is False
        assert cfg_kwargs["environment"] == "preview"
        assert cfg_kwargs["scrubbing"] is not None
        mock_instrument.assert_called_once_with(include_content=False)

        with TestClient(app_on) as client:
            res = client.get("/health")
            assert res.status_code == 200
        mock_span_fn.assert_called_with("HTTP {method}", method="GET")
        mock_span.set_attribute.assert_any_call("http.route", "/health")
        mock_span.set_attribute.assert_any_call("http.status_code", 200)
    finally:
        app_on.state.db.close()
        telemetry_mod._reset_telemetry_state_for_tests()
