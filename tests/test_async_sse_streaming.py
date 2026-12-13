"""Native async SSE streaming tests for CourseOrchestrator.aturn_events and FastAPI ASGI streaming.

Covers incremental delivery, canonical frame ordering, retry reset frames, disconnect cancellation
(both default sequential and opt-in ``parallel_widgets=True``), dynamic-confusion & refusal
cancellation of speculative widget tasks, concurrent multi-learner isolation, error frames,
async assessment generation, and ``_select_lesson_chunks`` precision RAG scoring.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from dataclasses import replace
from typing import Any

import pytest
from fastapi import FastAPI
from pydantic_ai.exceptions import ModelConnectionError
from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, DeltaToolCalls, FunctionModel

from ragbot.a2ui_composer import validate_messages
from ragbot.ai.offline_models import parse_widget_prompt, tutor_function, widget_function
from ragbot.answer import REFUSAL, ProviderUnavailableError
from ragbot.config import REPO_ROOT
from ragbot.course.catalog import COURSES
from ragbot.course.service import (
    LESSON_TOP_N,
    _select_lesson_chunks,
)
from ragbot.course.storage import SQLiteStateStore
from ragbot.retrieval import RetrievalResult
from ragbot.server import INTERNAL_ERROR_MESSAGE, create_app
from tests.test_course_api import (
    LESSON,
    LESSON_ID,
    OFFLINE,
    S1,
    S3,
    TURN,
    TURN_FRAMES,
    StubRetriever,
    assert_turn_frames,
    function_model,
    shape,
    shown_widget,
    spans_named,
    state_on,
    stub_chunk,
    turn_body,
)
from tests.test_server import sse_frames

FIRST_LESSON = COURSES[0].lessons[0]
SECOND_COURSE_LESSON = COURSES[1].lessons[0]


async def _asgi_post_sse(
    app: FastAPI,
    path: str,
    payload: dict[str, Any],
    *,
    headers: dict[str, str] | None = None,
    disconnect_after_chunks: int | None = None,
) -> tuple[int, list[bytes]]:
    """POST ``payload`` directly to the ASGI app and return ``(status, raw_body_chunks)``.

    When ``disconnect_after_chunks`` is set, sends ``http.disconnect`` once that many non-empty
    body chunks have been emitted, modelling an SSE client dropping mid-stream.
    """
    raw = json.dumps(payload).encode("utf-8")
    req_headers: list[tuple[bytes, bytes]] = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(raw)).encode("ascii")),
    ]
    for key, value in (headers or {}).items():
        req_headers.append((key.lower().encode("latin-1"), value.encode("latin-1")))

    status_code = 0
    chunks: list[bytes] = []
    disconnect_ready = asyncio.Event()
    requests = [{"type": "http.request", "body": raw, "more_body": False}]

    async def receive() -> dict[str, Any]:
        if requests:
            return requests.pop()
        if disconnect_after_chunks is not None:
            await disconnect_ready.wait()
            return {"type": "http.disconnect"}
        await asyncio.Future()
        return {"type": "http.disconnect"}

    async def send(message: dict[str, Any]) -> None:
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = int(message["status"])
        elif message["type"] == "http.response.body":
            data = message.get("body") or b""
            if data:
                chunks.append(data)
                if disconnect_after_chunks is not None and len(chunks) >= disconnect_after_chunks:
                    disconnect_ready.set()

    scope = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "root_path": "",
        "headers": req_headers,
        "client": ("testclient", 50000),
        "server": ("testserver", 80),
    }
    await app(scope, receive, send)
    return status_code, chunks


def _stub_retriever() -> StubRetriever:
    return StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])


def test_incremental_streaming_emits_deltas_before_answer_and_preserves_frame_order(capfire):
    answer_text = "Cost of capital blends equity and after-tax debt using market value weights."
    payload = {
        "answer_markdown": answer_text,
        "used_excerpt_numbers": [1],
        "is_refusal": False,
        "key_takeaway": "Market weights anchor WACC.",
        "next_action_hint": "Try the visual to test market weights.",
        "ready_to_advance": False,
        "confusion_detected": False,
    }
    raw_json = json.dumps(payload)

    async def piece_by_piece(messages: list[ModelMessage], info: AgentInfo) -> AsyncIterator[str | DeltaToolCalls]:
        tool_name = info.output_tools[0].name
        yield {0: DeltaToolCall(tool_name, "", tool_call_id="call-inc")}
        for start in range(0, len(raw_json), 12):
            yield {0: DeltaToolCall(json_args=raw_json[start : start + 12])}
            await asyncio.sleep(0)

    def sync_fallback(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, payload)])

    models = {"tutor": FunctionModel(sync_fallback, stream_function=piece_by_piece, model_name="inc-tutor")}
    app = create_app(OFFLINE, REPO_ROOT, course_retriever=_stub_retriever(), course_models=models)

    status, raw_chunks = asyncio.run(_asgi_post_sse(app, TURN, turn_body(S1, "start_step")))

    assert status == 200
    # Multiple separate HTTP chunks arrived incrementally (not one buffered dump).
    delta_chunks = [chunk for chunk in raw_chunks if chunk.startswith(b"event: answer_delta")]
    assert len(delta_chunks) >= 2
    frames = sse_frames(b"".join(raw_chunks).decode("utf-8"))
    streamed = assert_turn_frames(frames)
    assert shape(frames) == TURN_FRAMES
    assert streamed.streamed_text == streamed.answer["text"] == answer_text
    validate_messages(streamed.sources_surface)
    validate_messages(streamed.widgets_surface)
    [span] = spans_named(capfire, "course.turn")
    assert span["attributes"]["refusal"] is False


def test_retry_rejection_emits_reset_frame_before_clean_final_deltas():
    attempts = 0
    good_text = "Market value weights reflect what investors actually pay for debt and equity."

    async def retry_stream(messages: list[ModelMessage], info: AgentInfo) -> AsyncIterator[str | DeltaToolCalls]:
        nonlocal attempts
        attempts += 1
        tool_name = info.output_tools[0].name
        if attempts == 1:
            # Out-of-range excerpt number [99] triggers GroundingGuardrailCapability ModelRetry.
            bad_args = json.dumps(
                {
                    "answer_markdown": "Draft reply with invalid citation that will be rejected.",
                    "used_excerpt_numbers": [99],
                    "is_refusal": False,
                    "key_takeaway": "Draft.",
                    "next_action_hint": "Try again.",
                    "ready_to_advance": False,
                    "confusion_detected": False,
                }
            )
            yield {0: DeltaToolCall(tool_name, "", tool_call_id="call-bad")}
            for start in range(0, len(bad_args), 16):
                yield {0: DeltaToolCall(json_args=bad_args[start : start + 16])}
                await asyncio.sleep(0)
            return
        good_args = json.dumps(
            {
                "answer_markdown": good_text,
                "used_excerpt_numbers": [1],
                "is_refusal": False,
                "key_takeaway": "Market weights reflect investor claims.",
                "next_action_hint": "Try the visual next.",
                "ready_to_advance": False,
                "confusion_detected": False,
            }
        )
        yield {0: DeltaToolCall(tool_name, "", tool_call_id="call-good")}
        for start in range(0, len(good_args), 16):
            yield {0: DeltaToolCall(json_args=good_args[start : start + 16])}
            await asyncio.sleep(0)

    models = {"tutor": FunctionModel(tutor_function, stream_function=retry_stream, model_name="retry-tutor")}
    app = create_app(OFFLINE, REPO_ROOT, course_retriever=_stub_retriever(), course_models=models)

    status, raw_chunks = asyncio.run(_asgi_post_sse(app, TURN, turn_body(S1, "start_step")))

    assert status == 200 and attempts == 2
    frames = sse_frames(b"".join(raw_chunks).decode("utf-8"))
    deltas = [data for event, data in frames if event == "answer_delta"]
    reset_indices = [idx for idx, data in enumerate(deltas) if data.get("reset") is True]
    assert len(reset_indices) == 1
    reset_idx = reset_indices[0]
    assert deltas[reset_idx] == {"delta": "", "reset": True}
    assert "".join(data["delta"] for data in deltas[:reset_idx]).startswith("Draft reply")
    [answer] = [data for event, data in frames if event == "answer"]
    assert answer["text"] == good_text
    assert "".join(data["delta"] for data in deltas[reset_idx + 1 :]) == good_text


def test_disconnect_cancels_tutor_and_speculative_parallel_widget_task():
    events: list[str] = []

    async def run() -> None:
        tutor_started = asyncio.Event()
        widget_started = asyncio.Event()
        never = asyncio.Event()

        async def slow_tutor(messages: list[ModelMessage], info: AgentInfo) -> AsyncIterator[str | DeltaToolCalls]:
            tutor_started.set()
            try:
                await never.wait()
            except asyncio.CancelledError:
                events.append("tutor_cancelled")
                raise
            yield ""  # unreachable

        async def slow_widget(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
            widget_started.set()
            try:
                await never.wait()
            except asyncio.CancelledError:
                events.append("widget_cancelled")
                raise
            return widget_function(messages, info)

        models = {
            "tutor": FunctionModel(tutor_function, stream_function=slow_tutor, model_name="slow-tutor"),
            "widget": FunctionModel(slow_widget, model_name="slow-widget"),
        }
        settings = replace(OFFLINE, parallel_widgets=True)
        app = create_app(settings, REPO_ROOT, course_retriever=_stub_retriever(), course_models=models)

        # Disconnect after the 3 phase frames (retrieving, reranking, generating) once both tasks have launched.
        raw = json.dumps(turn_body(S3, "start_step", state_on(S3))).encode("utf-8")
        requests = [{"type": "http.request", "body": raw, "more_body": False}]
        sent: list[bytes] = []

        async def receive() -> dict[str, Any]:
            if requests:
                return requests.pop()
            await asyncio.wait_for(asyncio.gather(tutor_started.wait(), widget_started.wait()), timeout=5)
            return {"type": "http.disconnect"}

        async def send(message: dict[str, Any]) -> None:
            if message["type"] == "http.response.body" and message.get("body"):
                sent.append(message["body"])

        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.3"},
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": TURN,
            "raw_path": TURN.encode("ascii"),
            "query_string": b"",
            "root_path": "",
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(raw)).encode("ascii")),
            ],
            "client": ("testclient", 50000),
            "server": ("testserver", 80),
        }
        await app(scope, receive, send)
        assert sent and sent[0].startswith(b"event: phase")

    asyncio.run(run())

    assert "tutor_cancelled" in events
    assert "widget_cancelled" in events


@pytest.mark.parametrize("outcome", ["dynamic_confusion", "refusal"])
def test_parallel_widgets_cancels_speculative_task_on_dynamic_confusion_and_refusal(outcome: str):
    cancelled: list[str] = []
    widget_targets: list[str] = []

    async def run() -> list[tuple[str, Any]]:
        speculative_started = asyncio.Event()
        never = asyncio.Event()

        async def tutor_stream(messages: list[ModelMessage], info: AgentInfo) -> AsyncIterator[str | DeltaToolCalls]:
            await asyncio.wait_for(speculative_started.wait(), timeout=5)
            tool_name = info.output_tools[0].name
            if outcome == "refusal":
                args = {
                    "answer_markdown": REFUSAL,
                    "used_excerpt_numbers": [],
                    "is_refusal": True,
                    "key_takeaway": "",
                    "next_action_hint": "Try asking in other words.",
                    "ready_to_advance": False,
                    "confusion_detected": False,
                }
            else:
                args = {
                    "answer_markdown": "Let's slow down and look at this with a simpler picture.",
                    "used_excerpt_numbers": [1],
                    "is_refusal": False,
                    "key_takeaway": "Start from the simplest pieces first.",
                    "next_action_hint": "Explore the simpler visual.",
                    "ready_to_advance": False,
                    "confusion_detected": True,
                }
            yield {0: DeltaToolCall(tool_name, json.dumps(args), tool_call_id="call-tutor")}

        async def smart_widget(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
            request = parse_widget_prompt(info.instructions or "")
            is_speculative = request.target_widget == "ValuationCalculator"
            widget_targets.append("speculative" if is_speculative else "adaptive")
            if is_speculative:
                speculative_started.set()
                try:
                    await never.wait()
                except asyncio.CancelledError:
                    cancelled.append("speculative_cancelled")
                    raise
            return widget_function(messages, info)

        models = {
            "tutor": FunctionModel(tutor_function, stream_function=tutor_stream, model_name="outcome-tutor"),
            "widget": FunctionModel(smart_widget, model_name="smart-widget"),
        }
        settings = replace(OFFLINE, parallel_widgets=True)
        app = create_app(settings, REPO_ROOT, course_retriever=_stub_retriever(), course_models=models)
        status, raw_chunks = await _asgi_post_sse(app, TURN, turn_body(S3, "start_step", state_on(S3)))
        assert status == 200
        return sse_frames(b"".join(raw_chunks).decode("utf-8"))

    frames = asyncio.run(run())
    streamed = assert_turn_frames(frames)

    assert cancelled == ["speculative_cancelled"]
    if outcome == "refusal":
        assert streamed.answer["refusal"] is True
        assert widget_targets == ["speculative"]  # refusal fell back to deterministic builder
        assert shown_widget(streamed.widgets_surface)["component"] == LESSON.step(S3).target_widget
    else:
        assert streamed.answer["confusion_detected"] is True
        assert widget_targets == ["speculative", "adaptive"]
        assert streamed.adaptive is not None
        assert shown_widget(streamed.widgets_surface)["component"] == streamed.adaptive["widget"]


def test_parallel_widgets_happy_path_reuses_speculative_surface_once():
    widget_calls: list[int] = []

    async def counting_widget(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        widget_calls.append(1)
        await asyncio.sleep(0)
        return widget_function(messages, info)

    settings = replace(OFFLINE, parallel_widgets=True)
    app = create_app(
        settings,
        REPO_ROOT,
        course_retriever=_stub_retriever(),
        course_models={"widget": FunctionModel(counting_widget, model_name="count-widget")},
    )

    status, raw_chunks = asyncio.run(_asgi_post_sse(app, TURN, turn_body(S3, "start_step", state_on(S3))))

    assert status == 200
    streamed = assert_turn_frames(sse_frames(b"".join(raw_chunks).decode("utf-8")))
    assert widget_calls == [1]
    assert shown_widget(streamed.widgets_surface)["component"] == "ValuationCalculator"


def test_concurrent_multi_learner_async_streams_keep_state_isolated(tmp_path):
    settings = replace(OFFLINE, state_db_path=tmp_path / "progress.db")
    app = create_app(settings, REPO_ROOT, course_retriever=_stub_retriever())
    path = f"/api/course/lessons/{FIRST_LESSON.id}/turn"

    async def run_both() -> tuple[list[tuple[str, Any]], list[tuple[str, Any]]]:
        # Ana welcomes and advances step 1; Bo concurrently only welcomes lesson 1.
        async def ana_flow() -> list[tuple[str, Any]]:
            status1, chunks1 = await _asgi_post_sse(
                app, path, {"action": "welcome_lesson"}, headers={"x-learner-id": "ana"}
            )
            assert status1 == 200
            assert_turn_frames(sse_frames(b"".join(chunks1).decode("utf-8")))
            status_chk, _ = await _asgi_post_sse(
                app,
                path,
                {
                    "step_id": FIRST_LESSON.steps[0].id,
                    "action": "widget_interaction",
                    "widget_interaction": {
                        "widget_name": FIRST_LESSON.steps[0].target_widget,
                        "interaction_type": "predict_answer",
                        "summary": "Predicted recording past transactions",
                        "inputs": {"correct": True},
                        "outputs": {"is_correct": 1.0},
                    },
                },
                headers={"x-learner-id": "ana"},
            )
            assert status_chk == 200
            status2, chunks2 = await _asgi_post_sse(
                app,
                path,
                {"step_id": FIRST_LESSON.steps[0].id, "action": "advance_step"},
                headers={"x-learner-id": "ana"},
            )
            assert status2 == 200
            return sse_frames(b"".join(chunks2).decode("utf-8"))

        async def bo_flow() -> list[tuple[str, Any]]:
            status, chunks = await _asgi_post_sse(
                app, path, {"action": "welcome_lesson"}, headers={"x-learner-id": "bo"}
            )
            assert status == 200
            return sse_frames(b"".join(chunks).decode("utf-8"))

        return await asyncio.gather(ana_flow(), bo_flow())

    ana_frames, bo_frames = asyncio.run(run_both())
    ana_turn = assert_turn_frames(ana_frames)
    bo_turn = assert_turn_frames(bo_frames)

    assert ana_turn.state["learner_id"] == "ana"
    assert bo_turn.state["learner_id"] == "bo"
    assert ana_turn.view["active_step_id"] == FIRST_LESSON.steps[1].id
    assert bo_turn.view["active_step_id"] == FIRST_LESSON.steps[0].id

    store = SQLiteStateStore(tmp_path / "progress.db")
    assert store.load("ana").lessons[FIRST_LESSON.id].active_step_id == FIRST_LESSON.steps[1].id
    assert store.load("bo").lessons[FIRST_LESSON.id].active_step_id == FIRST_LESSON.steps[0].id


@pytest.mark.parametrize(
    ("error", "kind", "expected_message", "retryable"),
    [
        (ProviderUnavailableError("Provider timed out."), "provider_unavailable", "Provider timed out.", True),
        (RuntimeError("internal secret"), "internal", INTERNAL_ERROR_MESSAGE, True),
    ],
    ids=["provider_unavailable", "internal_bug"],
)
def test_async_stream_error_emits_error_frame_then_done_without_lesson_state(
    error: Exception, kind: str, expected_message: str, retryable: bool
):
    app = create_app(OFFLINE, REPO_ROOT, course_retriever=StubRetriever(error=error))

    status, raw_chunks = asyncio.run(_asgi_post_sse(app, TURN, turn_body(S1, "start_step")))

    assert status == 200
    frames = sse_frames(b"".join(raw_chunks).decode("utf-8"))
    assert shape(frames) == [("phase", "retrieving"), ("error", None), ("done", None)]
    assert frames[1][1] == {"kind": kind, "message": expected_message, "retryable": retryable}


def test_async_tutor_connection_error_maps_via_agent_errors_and_emits_error_frame():
    def boom(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        raise ModelConnectionError("m", "connection refused")

    app = create_app(
        OFFLINE,
        REPO_ROOT,
        course_retriever=_stub_retriever(),
        course_models={"tutor": function_model(boom, "boom-tutor")},
    )

    status, raw_chunks = asyncio.run(_asgi_post_sse(app, TURN, turn_body(S1, "start_step")))

    assert status == 200
    frames = sse_frames(b"".join(raw_chunks).decode("utf-8"))
    assert shape(frames)[-2:] == [("error", None), ("done", None)]
    assert "lesson_state" not in {event for event, _ in frames}
    assert frames[-2][1]["kind"] == "provider_unavailable"
    assert frames[-2][1]["retryable"] is True


def test_async_generate_assessment_runs_on_event_loop():
    app = create_app(OFFLINE, REPO_ROOT, course_retriever=_stub_retriever())
    course = app.state.course

    generated = asyncio.run(course.agenerate_assessment(LESSON_ID))

    assert generated["assessment"]["lesson_id"] == LESSON_ID
    assert len(generated["assessment"]["questions"]) == LESSON.assessment.question_count
    validate_messages(generated["surface_messages"])


def test_select_lesson_chunks_boosts_preferred_and_anchor_sessions_and_enforces_floors():
    s1_a = replace(stub_chunk(1), id="s1-a", module="01-Accounting-101", session="1")
    s3_x = replace(stub_chunk(3), id="s3-x", module="01-Accounting-101", session="3")
    s1_b = replace(stub_chunk(1), id="s1-b", module="01-Accounting-101", session="1")
    s2a = replace(stub_chunk(2), id="s2a", module="01-Accounting-101", session="2A")
    s2 = replace(stub_chunk(2), id="s2", module="01-Accounting-101", session="2")
    s5 = replace(stub_chunk(5), id="s5", module="01-Accounting-101", session="5")

    # Preferred session 1 beats slightly higher session 3 and prunes low tail (< 0.33 * top).
    res = RetrievalResult(chunks=[s1_a, s3_x, s1_b, s5], scores=(48.0, 19.0, 17.0, 10.0), backend="local")
    picked = _select_lesson_chunks(res, preferred_sessions=("1",), top_n=LESSON_TOP_N)
    assert [c.id for c in picked] == ["s1-a", "s1-b"]

    # Base session boost: preferring "2A" boosts exact "2A" (1.25x) and base "2" (1.15x).
    res_base = RetrievalResult(chunks=[s3_x, s2, s2a], scores=(20.0, 19.0, 18.0), backend="local")
    picked_base = _select_lesson_chunks(res_base, preferred_sessions=("2A",), top_n=LESSON_TOP_N)
    assert [c.id for c in picked_base] == ["s2a", "s2", "s3-x"]

    # Multi-offering rank-1 (canonical_module, session) anchor boosts same offering+session across slide/transcript.
    cf_slide = replace(stub_chunk(12), id="cf-slide-12", module="04-Corporate-Finance-Online", session="12")
    cf_mba = replace(stub_chunk(12), id="cf-mba-12", module="09_corporate_finance_mba_spring_2025", session="12")
    cf_tx = replace(stub_chunk(12), id="cf-tx-12", module="05_corporate_finance_online", session="12")
    res_anchor = RetrievalResult(chunks=[cf_slide, cf_mba, cf_tx], scores=(40.0, 38.0, 35.0), backend="local")
    picked_anchor = _select_lesson_chunks(res_anchor, preferred_sessions=(), allow_anchor=True, top_n=LESSON_TOP_N)
    assert [c.id for c in picked_anchor] == ["cf-slide-12", "cf-tx-12", "cf-mba-12"]

    # Pinecone absolute rerank floor (0.15) drops weak chunks past MIN_LESSON_CHUNKS (2).
    p1 = replace(stub_chunk(1), id="p1", session="1")
    p2 = replace(stub_chunk(2), id="p2", session="1")
    p3 = replace(stub_chunk(3), id="p3", session="1")
    res_pc = RetrievalResult(chunks=[p1, p2, p3], scores=(0.30, 0.20, 0.12), backend="pinecone")
    picked_pc = _select_lesson_chunks(res_pc, preferred_sessions=("1",), top_n=LESSON_TOP_N)
    assert [c.id for c in picked_pc] == ["p1", "p2"]
