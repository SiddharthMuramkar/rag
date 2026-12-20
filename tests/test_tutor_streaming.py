"""Step 5 tests: server prefetch, deterministic mastery writes, partial validation short-circuit, and SSE streaming."""

from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient

from agent.service import LessonState
from api.app import create_app
from core.domain import Paragraph
from persistence.progression import set_unlock_all
from widgets.registry import describe_catalog_for_agent


def _parse_sse_frames(body: str) -> list[tuple[str, dict[str, Any]]]:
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


def test_describe_catalog_for_agent_filters_to_allowed_widgets() -> None:
    full = describe_catalog_for_agent()
    scoped = describe_catalog_for_agent(["StatementExplorer"])
    empty = describe_catalog_for_agent([])

    assert "StatementExplorer" in scoped
    assert "ValuationModel" not in scoped
    assert len(scoped) < len(full) // 3
    assert "none" in empty.lower()


def test_deterministic_mastery_recorded_without_llm_record_evidence_tool() -> None:
    """Even with a single-shot zero-tool model, step entry records introduced and check pass records working."""
    app = create_app(":memory:")
    set_unlock_all(app.state.db, user_id="learner-prefetch", unlock_all=True)
    session_id = "session.2_00_preview"
    service = app.state.lesson_service
    real_port = service.model_port

    class _ZeroToolPort:
        def run_structured(self, **kwargs: Any) -> Any:
            if kwargs.get("call_site") == "tutor":
                deps = kwargs["deps"]
                assert deps.prefetched is not None
                assert deps.prefetched.retrieve_result is not None
            return real_port.run_structured(**kwargs)

    service._model_port = _ZeroToolPort()
    try:
        started = service.start_or_resume(user_id="learner-prefetch", session_id=session_id)
        beat0 = started.lesson.beats[0]
        assert beat0.concept_id in started.mastery
        assert started.mastery[beat0.concept_id].level == "introduced"

        ans = beat0.check.expected_idea if beat0.check else "three financial statements"
        passed = service.submit_turn(
            user_id="learner-prefetch",
            session_id=session_id,
            action="answer_check",
            message=ans,
        )
        assert passed.can_continue is True
        target_cid = beat0.check.concept_id if beat0.check else beat0.concept_id
        assert passed.mastery[target_cid].level == "working"
    finally:
        app.state.db.close()


def test_sse_turn_stream_emits_ack_delta_and_final_lesson_state() -> None:
    app = create_app(":memory:")
    session_id = "session.1_00_preview"
    try:
        with TestClient(app) as client:
            start_res = client.post(f"/api/lesson/{session_id}/start")
            assert start_res.status_code == 200
            started = LessonState.model_validate(start_res.json())
            assert len(started.turns) == 1

            stream_res = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "message", "message": "What is the balance sheet for?"},
            )
            assert stream_res.status_code == 200
            assert stream_res.headers["content-type"].startswith("text/event-stream")

            frames = _parse_sse_frames(stream_res.text)
            event_names = [name for name, _ in frames]
            assert event_names[0] == "ack"
            assert "delta" in event_names
            assert event_names[-1] == "final"

            delta_payloads = [payload for name, payload in frames if name == "delta"]
            assert any(len(p.get("paragraphs", [])) >= 1 for p in delta_payloads)

            final_state = LessonState.model_validate(frames[-1][1])
            assert len(final_state.turns) == 2
            assert final_state.turns[-1].user_message == "What is the balance sheet for?"

            # Stepping across rungs on v2_ladder streams ack -> visual -> delta -> final cleanly.
            cont_stream = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "continue"},
            )
            assert cont_stream.status_code == 200
            cont_frames = _parse_sse_frames(cont_stream.text)
            assert cont_frames[0][0] == "ack"
            assert cont_frames[-1][0] == "final"
            after_cont = LessonState.model_validate(cont_frames[-1][1])
            assert after_cont.progress.active_rung == 2

            # Unknown session returns standard 404 before streaming headers
            missing_res = client.post(
                "/api/lesson/session.does_not_exist/turn/stream",
                json={"action": "message", "message": "hi"},
            )
            assert missing_res.status_code == 404

            # Locked session returns standard 403 before streaming headers
            locked_res = client.post(
                "/api/lesson/session.1_02_income_statements/turn/stream",
                json={"action": "message", "message": "hi"},
            )
            assert locked_res.status_code == 403

            # Check answer grading inside async SSE route on a v1_beats lesson must not collide with the running loop.
            from api.identity import DEFAULT_OFFLINE_USER_ID
            from persistence.progression import set_unlock_all

            set_unlock_all(app.state.db, user_id=DEFAULT_OFFLINE_USER_ID, unlock_all=True)
            v1_sid = "session.2_00_preview"
            v1_start = LessonState.model_validate(client.post(f"/api/lesson/{v1_sid}/start").json())
            beat0 = v1_start.lesson.beats[0]
            check_ans = beat0.check.expected_idea if beat0.check else "preview"
            check_stream = client.post(
                f"/api/lesson/{v1_sid}/turn/stream",
                json={"action": "answer_check", "message": check_ans},
            )
            assert check_stream.status_code == 200
            check_frames = _parse_sse_frames(check_stream.text)
            assert check_frames[0][0] == "ack"
            assert check_frames[-1][0] == "final"
            after_check = LessonState.model_validate(check_frames[-1][1])
            assert after_check.can_continue is True
    finally:
        app.state.db.close()


def test_partial_output_short_circuits_tutor_validator() -> None:
    from types import SimpleNamespace

    from agent.tutor import _validate_tutor_turn
    from core.domain import TutorReply

    # Deliberately invalid/partial output (contains banned internal word "widget")
    partial_reply = TutorReply(
        say=[Paragraph(text="Look at this widget...", terms=[], source_refs=[])],
        cited_chunk_ids=["chunk.partial"],
        advance_suggestion=False,
    )
    fake_ctx: Any = SimpleNamespace(partial_output=True, last_attempt=False, deps=None)
    assert _validate_tutor_turn(fake_ctx, partial_reply) is partial_reply


def test_client_turn_id_makes_sync_and_stream_turns_idempotent() -> None:
    """Step 10 (B6): Replaying the same client_turn_id returns existing LessonState with zero extra LLM calls."""
    from persistence.model_calls import list_model_calls

    app = create_app(":memory:")
    session_id = "session.1_00_preview"
    try:
        with TestClient(app) as client:
            start_res = client.post(f"/api/lesson/{session_id}/start")
            assert start_res.status_code == 200
            calls_after_start = len(list_model_calls(app.state.db, session_id=session_id))

            cid = "turn-idem-abc-123"
            first = client.post(
                f"/api/lesson/{session_id}/turn",
                json={"action": "message", "message": "Why track cash separately?", "client_turn_id": cid},
            )
            assert first.status_code == 200
            first_state = LessonState.model_validate(first.json())
            assert len(first_state.turns) == 2
            assert first_state.turns[-1].client_turn_id == cid
            calls_after_first = len(list_model_calls(app.state.db, session_id=session_id))
            assert calls_after_first == calls_after_start + 1

            # Sync replay with identical client_turn_id -> zero new turns, zero new model_calls
            replay = client.post(
                f"/api/lesson/{session_id}/turn",
                json={"action": "message", "message": "Why track cash separately?", "client_turn_id": cid},
            )
            assert replay.status_code == 200
            replay_state = LessonState.model_validate(replay.json())
            assert len(replay_state.turns) == 2
            assert replay_state.turns[-1].turn_id == first_state.turns[-1].turn_id
            assert len(list_model_calls(app.state.db, session_id=session_id)) == calls_after_first

            # SSE stream replay with identical client_turn_id -> single final frame, zero new model_calls
            stream_replay = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "message", "message": "Why track cash separately?", "client_turn_id": cid},
            )
            assert stream_replay.status_code == 200
            frames = _parse_sse_frames(stream_replay.text)
            assert [name for name, _ in frames] == ["final"]
            stream_state = LessonState.model_validate(frames[0][1])
            assert len(stream_state.turns) == 2
            assert len(list_model_calls(app.state.db, session_id=session_id)) == calls_after_first
    finally:
        app.state.db.close()


def test_h6_sse_error_and_reset_frames_redact_raw_provider_and_internal_exceptions() -> None:
    """Audit H6: SSE error/reset frames redact raw provider keys, URLs, DB strings, and internal jargon."""
    from collections.abc import AsyncIterator
    from datetime import UTC, datetime

    from agent.ports import PUBLIC_MODEL_ERROR_MESSAGE, ModelExecutionError, StreamChunk
    from core.domain import ModelCallRecord

    app = create_app(":memory:")
    session_id = "session.1_00_preview"
    service = app.state.lesson_service
    real_port = service.model_port
    secret_marker = "sk-live-secret-999"
    url_marker = "https://internal.lithos.ai/v1"
    db_marker = "postgres://admin:supersecret@db.internal/rag"

    try:
        with TestClient(app) as client:
            assert client.post(f"/api/lesson/{session_id}/start").status_code == 200

            # 1) ModelExecutionError with raw provider details -> redacted error frame
            class _ProviderFailPort:
                def run_structured(self, **kwargs: Any) -> Any:
                    return real_port.run_structured(**kwargs)

                async def run_structured_stream(self, **_kwargs: Any) -> AsyncIterator[StreamChunk[Any]]:
                    if False:
                        yield StreamChunk(kind="status", status="x", is_final=False)
                    rec = ModelCallRecord(
                        call_id="mcall.fail_h6_01",
                        call_site="tutor",
                        provider="lithosai",
                        model_id="gemini-2.5-flash",
                        prompt_version="tutor_v2",
                        input_tokens=0,
                        output_tokens=0,
                        latency_ms=10,
                        first_attempt_valid=False,
                        error=f"HTTP 502 from {url_marker} auth={secret_marker}",
                        session_id=session_id,
                        created_at=datetime.now(UTC),
                    )
                    raise ModelExecutionError(
                        f"Upstream failure at {url_marker} using {secret_marker}",
                        call_record=rec,
                    )

            service._model_port = _ProviderFailPort()  # type: ignore[assignment]
            res1 = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "message", "message": "Explain cash flow."},
            )
            assert res1.status_code == 200
            frames1 = _parse_sse_frames(res1.text)
            assert frames1[-1][0] == "error"
            assert frames1[-1][1]["error"] == "model_execution_failed"
            assert frames1[-1][1]["message"] == PUBLIC_MODEL_ERROR_MESSAGE
            assert secret_marker not in res1.text
            assert url_marker not in res1.text

            # 2) Unexpected raw RuntimeError with DB DSN -> redacted error frame
            class _RawCrashPort:
                def run_structured(self, **kwargs: Any) -> Any:
                    return real_port.run_structured(**kwargs)

                async def run_structured_stream(self, **_kwargs: Any) -> AsyncIterator[StreamChunk[Any]]:
                    if False:
                        yield StreamChunk(kind="status", status="x", is_final=False)
                    raise RuntimeError(f"DB crash on {db_marker}: OperationalError")

            service._model_port = _RawCrashPort()  # type: ignore[assignment]
            res2 = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "message", "message": "Another question."},
            )
            assert res2.status_code == 200
            frames2 = _parse_sse_frames(res2.text)
            assert frames2[-1][0] == "error"
            assert frames2[-1][1]["error"] == "stream_failed"
            assert frames2[-1][1]["message"] == PUBLIC_MODEL_ERROR_MESSAGE
            assert db_marker not in res2.text
            assert "OperationalError" not in res2.text

            # 3) Reset chunk with raw exception/internal jargon + error chunk with raw upstream text -> both redacted
            class _LeakyChunkPort:
                def run_structured(self, **kwargs: Any) -> Any:
                    return real_port.run_structured(**kwargs)

                async def run_structured_stream(self, **_kwargs: Any) -> AsyncIterator[StreamChunk[Any]]:
                    yield StreamChunk(
                        kind="reset",
                        reason=f"ValidationError: widget schema failed at {url_marker} ({secret_marker})",
                        is_final=False,
                    )
                    yield StreamChunk(
                        kind="error",
                        reason=f"Upstream 503 {secret_marker} traceback",
                        is_final=False,
                    )

            service._model_port = _LeakyChunkPort()  # type: ignore[assignment]
            res3 = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "message", "message": "Test leaky chunks."},
            )
            assert res3.status_code == 200
            frames3 = _parse_sse_frames(res3.text)
            reset_frames = [payload for name, payload in frames3 if name == "reset"]
            error_frames = [payload for name, payload in frames3 if name == "error"]
            assert len(reset_frames) == 1
            assert reset_frames[0]["reason"] == "Refining the explanation…"
            assert len(error_frames) == 1
            assert error_frames[0]["message"] == PUBLIC_MODEL_ERROR_MESSAGE
            assert secret_marker not in res3.text
            assert url_marker not in res3.text
            assert "ValidationError" not in res3.text
            assert "widget" not in json.dumps(reset_frames + error_frames).lower()
    finally:
        service._model_port = real_port
        app.state.db.close()


def test_h6_streaming_offloads_sync_db_and_fallback_calls_off_event_loop() -> None:
    """Audit H6: run_structured_stream DB logging and sync ModelPort fallback run off the asyncio event loop."""
    import asyncio
    import threading

    from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
    from agent.tutor_stream import stream_tutor_turn

    app = create_app(":memory:")
    session_id = "session.1_00_preview"
    service = app.state.lesson_service
    try:
        service.start_or_resume(user_id="learner-h6-loop", session_id=session_id)
        prepared = service.prepare_submitted_turn(
            user_id="learner-h6-loop",
            session_id=session_id,
            action="message",
            message="Why separate cash from profit?",
        )
        assert not isinstance(prepared, LessonState)

        # 1) Non-streaming ModelPort fallback in stream_tutor_turn runs off the event-loop thread.
        real_port = service.model_port
        fallback_threads: list[int] = []

        class _SyncOnlyPort:
            def run_structured(self, **kwargs: Any) -> Any:
                fallback_threads.append(threading.get_ident())
                return real_port.run_structured(**kwargs)

        async def _run_sync_fallback() -> int:
            loop_tid = threading.get_ident()
            async for _chunk, _exec in stream_tutor_turn(
                deps=prepared.deps,
                user_prompt=prepared.prompt,
                model_port=_SyncOnlyPort(),  # type: ignore[arg-type]
                message_history=prepared.message_history,
            ):
                pass
            return loop_tid

        loop_tid_1 = asyncio.run(_run_sync_fallback())
        assert fallback_threads and fallback_threads[0] != loop_tid_1

        # 2) PydanticAIModelAdapter.run_structured_stream persists model_calls off the event-loop thread.
        assert isinstance(real_port, PydanticAIModelAdapter)
        persist_threads: list[int] = []
        orig_persist = real_port._persist_record

        def _spy_persist(record: Any) -> Any:
            persist_threads.append(threading.get_ident())
            return orig_persist(record)

        real_port._persist_record = _spy_persist  # type: ignore[method-assign]
        try:

            async def _run_adapter_stream() -> int:
                loop_tid = threading.get_ident()
                async for _chunk, _exec in stream_tutor_turn(
                    deps=prepared.deps,
                    user_prompt=prepared.prompt,
                    model_port=real_port,
                    message_history=prepared.message_history,
                ):
                    pass
                return loop_tid

            loop_tid_2 = asyncio.run(_run_adapter_stream())
            assert persist_threads and persist_threads[0] != loop_tid_2
        finally:
            real_port._persist_record = orig_persist  # type: ignore[method-assign]
    finally:
        app.state.db.close()


def test_parse_partial_paragraphs_ignores_incomplete_concept_ids() -> None:
    from agent.adapters.event_stream import _parse_partial_paragraphs

    raw = (
        '{"say":[{"text":"Cash flow differs from profit.",'
        '"terms":["concept.","concept.d","concept.accrual_accounting"]}]}'
    )
    paragraphs = _parse_partial_paragraphs(raw)
    assert len(paragraphs) == 1
    assert paragraphs[0].terms == ["concept.accrual_accounting"]

    # Partial trailing string inside terms also must never raise ValidationError
    raw_partial = '{"say":[{"text":"Cash is timing.","terms":["concept.d'
    paragraphs_partial = _parse_partial_paragraphs(raw_partial)
    assert len(paragraphs_partial) == 1
    assert paragraphs_partial[0].terms == []
