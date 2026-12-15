"""Regression tests for SPEC learner flows, adaptive grounding, detour scoping, and mastery tolerance."""

from __future__ import annotations

import io
import json
from contextlib import redirect_stdout
from typing import Any

import pytest
from fastapi.testclient import TestClient

from ragbot.ai.schemas import AssessmentQuestion, GeneratedAssessment
from ragbot.answer import AskError
from ragbot.config import Settings
from ragbot.course import catalog
from ragbot.course.guided_cases import CLINIC_INVOICE_STEP_ID
from ragbot.course.models import (
    LearnerCourseState,
    WidgetInteractionEvent,
)
from ragbot.course.service import CourseOrchestrator, TurnRequest, assessment_surface
from ragbot.course.state import advance_step, lesson_view, record_interaction, start_lesson
from ragbot.server import create_app


def _parse_sse(body: str) -> dict[str, list[dict[str, Any]]]:
    frames: dict[str, list[dict[str, Any]]] = {}
    for raw in body.strip().split("\n\n"):
        if not raw.strip():
            continue
        fields = dict(line.split(": ", 1) for line in raw.splitlines() if ": " in line)
        if "event" in fields and "data" in fields:
            frames.setdefault(fields["event"], []).append(json.loads(fields["data"]))
    return frames


def _widget_components(frames: dict[str, list[dict[str, Any]]]) -> list[dict[str, Any]]:
    for payload in frames.get("a2ui", []):
        if payload.get("surfaceId") == "widgets-surface":
            for msg in payload.get("messages", []):
                if "updateComponents" in msg:
                    return list(msg["updateComponents"]["components"])
    return []


@pytest.fixture(scope="module")
def offline_client() -> TestClient:
    settings = Settings.from_env({"RAGBOT_OFFLINE": "1"})
    app = create_app(settings=settings)
    with TestClient(app) as client:
        yield client


def _start_clinic_step(client: TestClient) -> dict[str, Any]:
    res = client.post(
        "/api/course/lessons/acc-02-cash-vs-profit/turn",
        json={
            "action": "start_step",
            "step_id": CLINIC_INVOICE_STEP_ID,
            "session_state": {"learner_id": "spec-regression", "unlock_all_mode": True},
        },
    )
    assert res.status_code == 200
    frames = _parse_sse(res.text)
    return frames["lesson_state"][0]["state"]


def test_spec_prompt_1_receivable_grounded_in_clinic(offline_client: TestClient) -> None:
    state = _start_clinic_step(offline_client)
    res = offline_client.post(
        "/api/course/lessons/acc-02-cash-vs-profit/turn",
        json={
            "action": "user_message",
            "step_id": CLINIC_INVOICE_STEP_ID,
            "message": "What does receivable mean?",
            "session_state": state,
        },
    )
    assert res.status_code == 200
    frames = _parse_sse(res.text)
    answer = frames["answer"][0]["text"]
    assert "$20,000" in answer
    assert "Money customers owe" in answer
    widgets = _widget_components(frames)
    assert any(w.get("component") == "ConceptBreakdownMap" and "Clinic" in str(w.get("title", "")) for w in widgets)


def test_spec_prompt_2_bank_balance_83k_bridge(offline_client: TestClient) -> None:
    state = _start_clinic_step(offline_client)
    res = offline_client.post(
        "/api/course/lessons/acc-02-cash-vs-profit/turn",
        json={
            "action": "user_message",
            "step_id": CLINIC_INVOICE_STEP_ID,
            "message": "I don't get how you got $83,000.",
            "session_state": state,
        },
    )
    assert res.status_code == 200
    frames = _parse_sse(res.text)
    answer = frames["answer"][0]["text"]
    assert "$100,000" in answer and "$83,000" in answer
    widgets = _widget_components(frames)
    bridge = next((w for w in widgets if w.get("component") == "FinancialStatementBridge"), None)
    assert bridge is not None
    assert bridge["title"] == "How the bank balance changed"
    amounts = [step["amount"] for step in bridge["steps"]]
    assert amounts == [100000, 10000, 12000, 15000, 83000.0]


def test_spec_prompt_3_second_sale_detour_and_cross_lesson_isolation(offline_client: TestClient) -> None:
    state = _start_clinic_step(offline_client)
    res = offline_client.post(
        "/api/course/lessons/acc-02-cash-vs-profit/turn",
        json={
            "action": "user_message",
            "step_id": CLINIC_INVOICE_STEP_ID,
            "message": "Does getting paid count as a second sale?",
            "session_state": state,
        },
    )
    assert res.status_code == 200
    frames = _parse_sse(res.text)
    lesson_state_frame = frames["lesson_state"][0]
    detour = lesson_state_frame["active_detour"]
    assert detour is not None
    assert detour["prereq_lesson_id"] == "acc-01-financial-statements-overview"
    assert detour["return_lesson_id"] == "acc-02-cash-vs-profit"

    # Detour is visible on acc-02 and prereq acc-01, but NOT leaked into unrelated courses/lessons.
    parsed_state = LearnerCourseState.model_validate(lesson_state_frame["state"])
    assert lesson_view(parsed_state, catalog.get_lesson("acc-02-cash-vs-profit")).active_detour is not None
    assert (
        lesson_view(parsed_state, catalog.get_lesson("acc-01-financial-statements-overview")).active_detour is not None
    )
    assert lesson_view(parsed_state, catalog.get_lesson("stat-01-data-and-sampling")).active_detour is None


def test_spec_prompt_4_profit_equals_cash_caption_and_table_match(offline_client: TestClient) -> None:
    state = _start_clinic_step(offline_client)
    res = offline_client.post(
        "/api/course/lessons/acc-02-cash-vs-profit/turn",
        json={
            "action": "user_message",
            "step_id": CLINIC_INVOICE_STEP_ID,
            "message": "Isn't profit just what I have left in the bank?",
            "session_state": state,
        },
    )
    assert res.status_code == 200
    frames = _parse_sse(res.text)
    answer = frames["answer"][0]["text"]
    assert "$20,000" in answer or "bank" in answer.lower()
    widgets = _widget_components(frames)
    table = next((w for w in widgets if w.get("component") == "FinancialComparisonTable"), None)
    assert table is not None
    assert "Clinic" in table["title"]
    if "adaptive_widget" in frames:
        directive = frames["adaptive_widget"][0]
        assert directive["widget"] == "FinancialComparisonTable"
        assert "bridge" not in directive["reason"].lower()


def test_spec_prompt_5_higher_wacc_chat_and_lesson_clean_two_rate_table(offline_client: TestClient) -> None:
    chat_res = offline_client.post(
        "/api/chat/stream",
        json={
            "question": "Why does a higher WACC make the clinic worth less?",
            "session_filters": {"module": "valuation"},
            "history": [],
        },
    )
    assert chat_res.status_code == 200
    chat_frames = _parse_sse(chat_res.text)
    chat_answer = chat_frames["answer"][0]["text"]
    assert "91.74" in chat_answer and "90.09" in chat_answer
    assert "higher discount rate" in chat_answer.lower()
    chat_widgets = _widget_components(chat_frames)
    table = next((w for w in chat_widgets if w.get("component") == "FinancialComparisonTable"), None)
    assert table is not None
    assert len(table["rows"]) == 3
    assert table["rows"][0]["rate9"] == pytest.approx(91.74)
    assert table["rows"][0]["rate11"] == pytest.approx(90.09)


def test_sync_streamed_reply_uses_reviewed_fallback_on_model_error() -> None:
    settings = Settings.from_env({"RAGBOT_OFFLINE": "1"})
    service = CourseOrchestrator(settings)
    prepared = service.prepare_turn(
        TurnRequest(
            lesson_id="acc-02-cash-vs-profit",
            step_id=CLINIC_INVOICE_STEP_ID,
            action="start_step",
            session_state=LearnerCourseState(learner_id="sync-fallback", unlock_all_mode=True),
        )
    )

    def _boom(*_args: Any, **_kwargs: Any) -> Any:
        raise AskError("simulated provider outage")

    service._tutor_events = _boom  # type: ignore[method-assign]
    events = list(service.turn_events(prepared))
    answer_frames = [payload for name, payload in events if name == "answer"]
    assert len(answer_frames) == 1
    assert answer_frames[0]["model"] == "reviewed-example"
    assert "$83,000" in answer_frames[0]["text"]


def test_predict_wrong_attempt_unlocks_advance_while_strict_check_stays_gated() -> None:
    lesson = catalog.get_lesson("acc-02-cash-vs-profit")
    step = lesson.steps[0]
    state = start_lesson(LearnerCourseState(learner_id="predict-gate", unlock_all_mode=True), lesson)

    # Wrong predict_answer logs weak concept and allows advancing (never deadlocks learner).
    wrong_predict = WidgetInteractionEvent(
        widget_name="PredictCheckCard",
        interaction_type="predict_answer",
        summary="Guessed wrong",
        inputs={"selected_option_id": "guided-1"},
        outputs={"is_correct": 0},
    )
    after_wrong = record_interaction(state, lesson, step.id, wrong_predict)
    view = lesson_view(after_wrong, lesson)
    assert view.active_step_check_status == "attempted_wrong"
    assert view.can_advance is True
    assert after_wrong.weak_concepts

    advanced = advance_step(after_wrong, lesson)
    assert lesson_view(advanced, lesson).active_step_id == lesson.steps[1].id

    # Strict statement_spot check with wrong answer stays gated until right or revealed.
    spot_lesson = next(
        lsn
        for course in catalog.COURSES
        for lsn in course.lessons
        if any(s.check_spec and s.check_spec.kind == "statement_spot" for s in lsn.steps)
    )
    spot_step = next(s for s in spot_lesson.steps if s.check_spec and s.check_spec.kind == "statement_spot")
    s_state = start_lesson(LearnerCourseState(learner_id="spot-gate", unlock_all_mode=True), spot_lesson)
    for prior in spot_lesson.steps:
        if prior.id == spot_step.id:
            break
        s_state = record_interaction(
            s_state,
            spot_lesson,
            prior.id,
            WidgetInteractionEvent(
                widget_name="PredictCheckCard",
                interaction_type="reveal_answer",
                summary="revealed",
                inputs={},
                outputs={},
            ),
        )
        s_state = advance_step(s_state, spot_lesson)
    wrong_spot = WidgetInteractionEvent(
        widget_name="FinancialStatementViewer",
        interaction_type="statement_spot",
        summary="Clicked wrong row",
        inputs={},
        outputs={"is_correct": 0},
    )
    after_wrong_spot = record_interaction(s_state, spot_lesson, spot_step.id, wrong_spot)
    assert lesson_view(after_wrong_spot, spot_lesson).can_advance is False


def test_assessment_surface_emits_numeric_tolerance_and_strips_answers() -> None:
    assessment = GeneratedAssessment(
        assessment_id="assess-tol-1",
        lesson_id="cf-04-cost-of-debt-and-wacc",
        title="Cost of Debt & WACC Mastery Test",
        pass_threshold=0.75,
        questions=[
            AssessmentQuestion(
                id="q-num",
                kind="numeric",
                prompt="Compute after-tax cost of debt when pre-tax debt is 6% and tax rate is 25%.",
                topic_label="After-tax cost of debt",
                difficulty="applied",
                options=[],
                expected_numeric=4.5,
                tolerance_pct=2.5,
                expected_unit="%",
                hint="Multiply pre-tax cost of debt by (1 - tax rate).",
                explanation="6% * (1 - 0.25) = 4.5%.",
                remediation_step_id="cf-04-cost-of-debt-and-wacc--s2",
                source_chunk_id="04-Corporate-Finance-Online/slides/session29.md#0003",
            ),
        ],
    )
    messages = assessment_surface(assessment, ["04-Corporate-Finance-Online/slides/session29.md#0003"])
    components = messages[1]["updateComponents"]["components"]
    card = next(c for c in components if c.get("component") == "LessonAssessmentCard")
    q = card["questions"][0]
    assert q["tolerancePct"] == pytest.approx(2.5)
    assert "expectedNumeric" not in q
    assert "expected_numeric" not in q
    assert "correctOptionId" not in q


def test_replay_lesson_turn_cli_accepts_message_flag() -> None:
    from scripts import replay_lesson_turn

    args = replay_lesson_turn.parse_args(["--step", CLINIC_INVOICE_STEP_ID, "--message", "What does receivable mean?"])
    assert args.step == CLINIC_INVOICE_STEP_ID
    assert args.message == "What does receivable mean?"

    buf = io.StringIO()
    with redirect_stdout(buf):
        replay_lesson_turn.main(["--step", CLINIC_INVOICE_STEP_ID, "--message", "What does receivable mean?"])
    payload = json.loads(buf.getvalue())
    assert payload["lesson"] == "acc-02-cash-vs-profit"
    assert payload["action"] == "user_message"
    assert "$20,000" in payload["answer"]
    assert payload["visual"][0]["component"] == "ConceptBreakdownMap"
