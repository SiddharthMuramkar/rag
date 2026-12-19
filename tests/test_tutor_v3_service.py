"""End-to-end integration tests for Patient Tutor v3 (v2_ladder) service, persistence, and SSE API (#95)."""

from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient

from agent.plain_language import find_internal_terms
from agent.service import LessonState
from api.app import create_app
from core.domain import LadderRung, LearningGoal, Lesson, PracticeQuestion
from persistence.lessons import get_lesson_progress
from persistence.model_calls import list_model_calls
from persistence.progression import set_unlock_all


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


def _install_v2_ladder_lesson(
    app: Any,
    session_id: str,
    *,
    include_practice: bool = True,
) -> Lesson:
    """Swap an existing session's lesson to v2_ladder with beats=[] and wipe its SQL beats rows."""
    orig = app.state.catalog.get_lesson(session_id)
    objectives = app.state.catalog.get_objectives(session_id)
    obj1_id = objectives[0].objective_id if objectives else f"obj.{session_id.removeprefix('session.')}.1"
    obj2_id = objectives[1].objective_id if len(objectives) > 1 else obj1_id
    concept_ids = [cid for obj in objectives for cid in obj.concept_ids] or ["concept.accounting_overview"]
    c1 = concept_ids[0]
    c2 = concept_ids[1] if len(concept_ids) > 1 else c1
    c3 = concept_ids[2] if len(concept_ids) > 2 else c2
    slug = session_id.removeprefix("session.")
    v2_lesson = Lesson(
        lesson_id=orig.lesson_id,
        session_id=session_id,
        pedagogy_version="v2_ladder",
        beats=[],
        rungs=[
            LadderRung(
                rung=1,
                title="Concrete Clinic Story",
                guiding_question="What happens to cash versus earned revenue when a clinic treats a patient on credit?",
                summary="Compare cash received today with revenue earned when work is completed.",
                concept_ids=[c1],
                starter_macro="clinic_scenario",
            ),
            LadderRung(
                rung=2,
                title="Three Statements Connected",
                guiding_question="How do income, cash flow, and the balance sheet link together?",
                summary="Trace one operating event across all three financial statements.",
                concept_ids=[c2],
                starter_macro="three_statements",
            ),
            LadderRung(
                rung=3,
                title="Accrual vs Cash Reality",
                guiding_question="Why can a profitable business still run low on cash?",
                summary="Explain timing differences between accrual earnings and actual cash collection.",
                concept_ids=[c3],
                starter_macro="accrual_vs_cash",
            ),
        ],
        learning_goals=[
            LearningGoal(
                goal_id=f"goal.{slug}.accrual_vs_cash",
                objective_id=obj1_id,
                concept_id=c1,
                statement="Distinguish earned revenue from cash collected.",
                evidence_hint="Learner explains in their own words why profit and cash move separately.",
            ),
            LearningGoal(
                goal_id=f"goal.{slug}.three_statements",
                objective_id=obj2_id,
                concept_id=c2,
                statement="Trace how profit flows into equity and cash on the balance sheet.",
                evidence_hint="Learner connects the income statement to balance sheet accounts.",
            ),
        ],
        optional_practice=(
            [
                PracticeQuestion(
                    practice_id=f"prac.{slug}.1",
                    concept_id=c1,
                    prompt="A bakery delivers $500 of cakes today on 30-day credit. What rises today on the income statement?",
                    expected_idea="Revenue rises by $500 today because the cakes were delivered, while cash stays unchanged until paid.",
                    choices=["Revenue rises by $500", "Cash rises by $500", "Nothing changes until day 30"],
                    correct_choice="Revenue rises by $500",
                ),
                PracticeQuestion(
                    practice_id=f"prac.{slug}.2",
                    concept_id=c2,
                    prompt="When that $500 invoice is paid on day 30, which two balance sheet accounts move?",
                    expected_idea="Cash goes up by $500 and accounts receivable goes down by $500.",
                ),
            ]
            if include_practice
            else []
        ),
    )
    app.state.catalog.lessons_by_session[session_id] = v2_lesson
    with app.state.db.transaction() as conn:
        conn.execute("DELETE FROM beats WHERE session_id = ?", (session_id,))
    return v2_lesson


def test_v2_ladder_tested_lifecycle_strict_learner_control_and_goal_evidence() -> None:
    app = create_app(":memory:")
    user_id = "learner-v3-tested"
    session_id = "session.1_02_income_statements"
    set_unlock_all(app.state.db, user_id=user_id, unlock_all=True)
    lesson = _install_v2_ladder_lesson(app, session_id, include_practice=True)
    service = app.state.lesson_service
    try:
        started = service.start_or_resume(user_id=user_id, session_id=session_id)
        assert started.progress.active_rung == 1
        assert started.progress.current_beat_id == "beat.1_02_income_statements.rung_1"
        assert started.ready_for_assessment is False
        assert started.can_continue is True
        assert "active_surface" in started.progress.visual_state
        calls = list_model_calls(app.state.db, session_id=session_id)
        assert calls and calls[0].prompt_version == "tutor_v3"
        assert calls[0].call_site == "tutor"

        hollow = service.submit_turn(
            user_id=user_id,
            session_id=session_id,
            action="message",
            message="I get it, makes sense",
        )
        assert hollow.progress.active_rung == 1
        assert all(status == "not_yet" for status in hollow.progress.goal_evidence.values())

        substantive = service.submit_turn(
            user_id=user_id,
            session_id=session_id,
            action="message",
            message=(
                "Revenue is counted when the clinic finishes the treatment because accrual accounting "
                "tracks earned work instead of when cash arrives, so profit can rise before cash does."
            ),
        )
        assert substantive.progress.active_rung == 1
        goal1_id = lesson.learning_goals[0].goal_id
        assert substantive.progress.goal_evidence[goal1_id] == "verified"
        reloaded = get_lesson_progress(app.state.db, user_id=user_id, session_id=session_id)
        assert reloaded is not None and reloaded.goal_evidence[goal1_id] == "verified"
        for turn in substantive.turns:
            assert "<volatile_turn_state>" not in turn.user_message
            assert "<volatile_rag_excerpts>" not in turn.user_message
            assert "<volatile_memory_envelope>" not in turn.user_message

        jumped = service.submit_turn(
            user_id=user_id,
            session_id=session_id,
            action="jump_beat",
            rung=3,
        )
        assert jumped.progress.active_rung == 3
        assert jumped.can_continue is True

        practice = service.submit_turn(
            user_id=user_id,
            session_id=session_id,
            action="continue",
        )
        assert practice.progress.visual_state["ladder"]["phase"] == "practice"

        wrapped = service.submit_turn(
            user_id=user_id,
            session_id=session_id,
            action="continue",
            ladder_command="skip_practice",
        )
        assert wrapped.progress.visual_state["ladder"]["phase"] == "wrap_up"
        assert wrapped.ready_for_assessment is True
        assert wrapped.can_continue is False
        assert wrapped.progress.goal_evidence[lesson.learning_goals[1].goal_id] == "not_yet"

        saved = service.save_progress(user_id=user_id, session_id=session_id, active_rung=2)
        assert saved.active_rung == 2
        assert saved.current_beat_id == "beat.1_02_income_statements.rung_2"
        assert saved.goal_evidence[goal1_id] == "verified"
        assert "active_surface" in saved.visual_state
    finally:
        app.state.db.close()


def test_v2_ladder_deep_tutor_escalation_and_out_of_class_tangent_preview() -> None:
    app = create_app(":memory:")
    user_id = "learner-v3-deep"
    session_id = "session.1_02_income_statements"
    set_unlock_all(app.state.db, user_id=user_id, unlock_all=True)
    _install_v2_ladder_lesson(app, session_id, include_practice=True)
    service = app.state.lesson_service
    try:
        service.start_or_resume(user_id=user_id, session_id=session_id)

        service.submit_turn(user_id=user_id, session_id=session_id, action="confused", message="I'm lost on this")
        first_confused = list_model_calls(app.state.db, session_id=session_id)[0]
        assert first_confused.call_site == "tutor"

        service.submit_turn(user_id=user_id, session_id=session_id, action="confused", message="Still confused")
        second_confused = list_model_calls(app.state.db, session_id=session_id)[0]
        assert second_confused.call_site == "tutor_deep"

        service.submit_turn(
            user_id=user_id,
            session_id=session_id,
            action="message",
            message="Dig deeper into why accrual timing matters.",
            ladder_command="dig_deeper",
        )
        deep_call = list_model_calls(app.state.db, session_id=session_id)[0]
        assert deep_call.call_site == "tutor_deep"

        tangent = service.submit_turn(
            user_id=user_id,
            session_id=session_id,
            action="message",
            message="Quick preview: how does WACC discount rate work for valuing a company later?",
        )
        assert tangent.progress.active_rung == 1
        last_say = " ".join(p.text for p in tangent.turns[-1].tutor_turn.say).lower()
        assert "later" in last_say or "preview" in last_say or "back" in last_say
    finally:
        app.state.db.close()


def test_v2_ladder_non_test_lesson_no_turn1_autocomplete_and_clean_wrap_up() -> None:
    app = create_app(":memory:")
    user_id = "learner-v3-nontest"
    session_id = "session.1_00_preview"
    _install_v2_ladder_lesson(app, session_id, include_practice=False)
    service = app.state.lesson_service
    try:
        started = service.start_or_resume(user_id=user_id, session_id=session_id)
        assert started.has_test is False
        assert started.session_completed is False
        assert started.ready_for_assessment is False
        assert started.can_continue is True
        assert "3 steps left" in started.readiness_message

        r2 = service.submit_turn(user_id=user_id, session_id=session_id, action="continue")
        assert r2.progress.active_rung == 2
        assert r2.session_completed is False

        r3 = service.submit_turn(user_id=user_id, session_id=session_id, action="continue")
        assert r3.progress.active_rung == 3
        assert r3.session_completed is False

        wrapped = service.submit_turn(user_id=user_id, session_id=session_id, action="continue")
        assert wrapped.progress.visual_state["ladder"]["phase"] == "wrap_up"
        assert wrapped.session_completed is True
        assert wrapped.can_continue is False

        # Fresh learner calling complete_non_test_session directly never crashes on beats=[].
        direct = service.complete_non_test_session(user_id="learner-v3-direct-complete", session_id=session_id)
        assert direct.session_completed is True
        assert len(direct.progress.completed_beat_ids) == 3
    finally:
        app.state.db.close()


def test_v2_ladder_sse_stream_and_api_rung_params() -> None:
    app = create_app(":memory:")
    session_id = "session.1_02_income_statements"
    _install_v2_ladder_lesson(app, session_id, include_practice=True)
    set_unlock_all(app.state.db, user_id="offline-learner", unlock_all=True)
    try:
        with TestClient(app) as client:
            start_res = client.post(f"/api/lesson/{session_id}/start")
            assert start_res.status_code == 200
            started = LessonState.model_validate(start_res.json())
            assert started.progress.active_rung == 1

            stream_res = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "jump_beat", "rung": 2},
            )
            assert stream_res.status_code == 200
            frames = _parse_sse_frames(stream_res.text)
            names = [name for name, _ in frames]
            assert names[0] == "ack"
            assert "status" in names
            assert "visual" in names
            assert "delta" in names
            assert names[-1] == "final"

            visual_payload = next(payload for name, payload in frames if name == "visual")
            assert "surface_id" in visual_payload
            assert "snapshot" in visual_payload
            assert "envelopes" in visual_payload

            final_state = LessonState.model_validate(frames[-1][1])
            assert final_state.progress.active_rung == 2
            reply_text = " ".join(p.text for p in final_state.turns[-1].tutor_turn.say)
            assert not find_internal_terms(reply_text)

            wrap_res = client.post(
                f"/api/lesson/{session_id}/turn",
                json={"action": "continue", "ladder_command": "wrap_up"},
            )
            assert wrap_res.status_code == 200
            wrapped = LessonState.model_validate(wrap_res.json())
            assert wrapped.ready_for_assessment is True

            prog_res = client.post(
                f"/api/lesson/{session_id}/progress",
                json={"active_rung": 1},
            )
            assert prog_res.status_code == 200
            assert prog_res.json()["progress"]["active_rung"] == 1
    finally:
        app.state.db.close()


def test_v1_beats_regression_unchanged() -> None:
    app = create_app(":memory:")
    user_id = "learner-v1-compat"
    session_id = "session.1_01_financial_statements_overview"
    set_unlock_all(app.state.db, user_id=user_id, unlock_all=True)
    service = app.state.lesson_service
    try:
        started = service.start_or_resume(user_id=user_id, session_id=session_id)
        assert started.lesson.pedagogy_version == "v1_beats"
        assert len(started.lesson.beats) > 0
        calls = list_model_calls(app.state.db, session_id=session_id)
        assert calls and calls[-1].prompt_version == "tutor_v2"
    finally:
        app.state.db.close()
