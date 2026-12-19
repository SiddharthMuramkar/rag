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
    session_id = "session.2_00_preview"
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


def test_b2_interleaved_visual_state_progress_and_turn_writes_preserve_v2_columns() -> None:
    """Audit B2: visual-state, lesson progress, and turn writes NEVER wipe active_rung/visual_state/goal_evidence."""
    from datetime import UTC, datetime

    from core.domain import LessonProgress, Paragraph, TutorTurn
    from persistence.lessons import get_lesson_progress, upsert_lesson_progress
    from persistence.turn_tx import persist_turn_atomically
    from visuals import build_macro_snapshot

    app = create_app(":memory:")
    user_id = "learner-b2-interleave"
    headers = {"x-learner-id": user_id}
    v2_sid = "session.1_02_income_statements"
    v1_sid = "session.3_02_structure_of_business"
    set_unlock_all(app.state.db, user_id=user_id, unlock_all=True)
    _install_v2_ladder_lesson(app, v2_sid, include_practice=True)
    try:
        with TestClient(app) as client:
            # --- 1) v2_ladder interleaving: start -> verify goal -> continue -> visual-state -> progress -> turn ---
            started_v2 = client.post(f"/api/lesson/{v2_sid}/start", headers=headers)
            assert started_v2.status_code == 200
            goal1_id = started_v2.json()["lesson"]["learning_goals"][0]["goal_id"]
            verified = client.post(
                f"/api/lesson/{v2_sid}/turn",
                headers=headers,
                json={
                    "action": "message",
                    "message": (
                        "Revenue is counted when the clinic finishes the treatment because accrual accounting "
                        "tracks earned work instead of when cash arrives, so profit can rise before cash does."
                    ),
                },
            )
            assert verified.status_code == 200
            assert verified.json()["progress"]["goal_evidence"][goal1_id] == "verified"
            r2 = client.post(f"/api/lesson/{v2_sid}/turn", headers=headers, json={"action": "continue"})
            assert r2.status_code == 200
            assert r2.json()["progress"]["active_rung"] == 2
            assert r2.json()["progress"]["goal_evidence"][goal1_id] == "verified"

            # Interleaved POST /visual-state must NOT wipe ladder metadata or goal_evidence.
            snap_clinic = build_macro_snapshot("clinic_scenario", {"collect_invoice": True})
            vs_res = client.post(
                f"/api/lesson/{v2_sid}/visual-state",
                headers=headers,
                json={"snapshot": snap_clinic.model_dump(mode="json", by_alias=True)},
            )
            assert vs_res.status_code == 200, vs_res.text
            prog_after_vs = get_lesson_progress(app.state.db, user_id=user_id, session_id=v2_sid)
            assert prog_after_vs is not None
            assert prog_after_vs.active_rung == 2
            assert prog_after_vs.goal_evidence[goal1_id] == "verified"
            assert prog_after_vs.visual_state["active_surface"]["surface_id"] == "surf.clinic_scenario"
            assert prog_after_vs.visual_state["ladder"]["rungs_visited"] == [1, 2]

            # Interleaved POST /progress (omitting active_rung) must preserve all 3 v2 columns.
            prog_res = client.post(
                f"/api/lesson/{v2_sid}/progress",
                headers=headers,
                json={"widget_states": {"note": {"open": True}}},
            )
            assert prog_res.status_code == 200
            prog_after_cp = get_lesson_progress(app.state.db, user_id=user_id, session_id=v2_sid)
            assert prog_after_cp is not None
            assert prog_after_cp.active_rung == 2
            assert prog_after_cp.goal_evidence[goal1_id] == "verified"
            assert prog_after_cp.visual_state["active_surface"]["surface_id"] == "surf.clinic_scenario"
            assert prog_after_cp.visual_state["ladder"]["rungs_visited"] == [1, 2]

            # Mid-turn concurrent POST /visual-state before finalize_prepared_turn must NOT be overwritten.
            service = app.state.lesson_service
            prepared = service.prepare_submitted_turn(
                user_id=user_id,
                session_id=v2_sid,
                action="message",
                message="Can you summarize why invoices create receivables?",
            )
            assert not isinstance(prepared, LessonState)
            snap_accrual = build_macro_snapshot("accrual_vs_cash", {"view_mode": "waterfall"})
            mid_vs = client.post(
                f"/api/lesson/{v2_sid}/visual-state",
                headers=headers,
                json={"snapshot": snap_accrual.model_dump(mode="json", by_alias=True)},
            )
            assert mid_vs.status_code == 200
            final_state = service._execute_prepared(user_id, prepared)
            assert final_state.progress.active_rung == 2
            assert final_state.progress.goal_evidence[goal1_id] == "verified"
            assert final_state.progress.visual_state["active_surface"]["surface_id"] == "surf.accrual_vs_cash"
            assert final_state.progress.visual_state["ladder"]["rungs_visited"] == [1, 2]

            # --- 2) v1_beats interleaving: start -> visual-state -> progress -> turn (progress_changed=True) ---
            assert client.post(f"/api/lesson/{v1_sid}/start", headers=headers).status_code == 200
            v1_vs = client.post(
                f"/api/lesson/{v1_sid}/visual-state",
                headers=headers,
                json={"snapshot": snap_clinic.model_dump(mode="json", by_alias=True), "active_rung": 2},
            )
            assert v1_vs.status_code == 200
            v1_prog = get_lesson_progress(app.state.db, user_id=user_id, session_id=v1_sid)
            assert v1_prog is not None
            upsert_lesson_progress(
                app.state.db,
                v1_prog.model_copy(update={"goal_evidence": {"goal.v1.preserved": "verified"}}),
            )
            v1_cp = client.post(
                f"/api/lesson/{v1_sid}/progress",
                headers=headers,
                json={"widget_states": {"StatementExplorer": {"company": "KO"}}},
            )
            assert v1_cp.status_code == 200
            v1_turn = client.post(
                f"/api/lesson/{v1_sid}/turn",
                headers=headers,
                json={"action": "continue"},
            )
            assert v1_turn.status_code == 200
            v1_final = get_lesson_progress(app.state.db, user_id=user_id, session_id=v1_sid)
            assert v1_final is not None
            assert v1_final.active_rung == 2
            assert v1_final.visual_state["active_surface"]["surface_id"] == "surf.clinic_scenario"
            assert v1_final.goal_evidence == {"goal.v1.preserved": "verified"}

        # --- 3) Direct persist_turn_atomically fresh INSERT writes all 3 v2 columns ---
        fresh_user = "learner-b2-tx-direct"
        v1_session = app.state.catalog.get_session(v1_sid)
        v1_beat0 = app.state.catalog.get_lesson(v1_sid).beats[0].beat_id
        persist_turn_atomically(
            app.state.db,
            user_id=fresh_user,
            track_id=v1_session.track_id,
            session_id=v1_sid,
            beat_id=v1_beat0,
            user_action="start",
            user_message="",
            tutor_turn=TutorTurn(say=[Paragraph(text="Welcome to the lesson.")]),
            progress=LessonProgress(
                user_id=fresh_user,
                session_id=v1_sid,
                current_beat_id=v1_beat0,
                completed_beat_ids=[],
                widget_states={},
                active_rung=3,
                visual_state={"active_surface": snap_clinic.model_dump(mode="json", by_alias=True), "history": []},
                goal_evidence={"goal.tx": "verified"},
                updated_at=datetime.now(UTC),
            ),
            progress_changed=True,
            enrollment_changed=True,
        )
        tx_prog = get_lesson_progress(app.state.db, user_id=fresh_user, session_id=v1_sid)
        assert tx_prog is not None
        assert tx_prog.active_rung == 3
        assert tx_prog.visual_state["active_surface"]["surface_id"] == "surf.clinic_scenario"
        assert tx_prog.goal_evidence == {"goal.tx": "verified"}
    finally:
        app.state.db.close()


def test_turn_api_threads_visual_context_review_handoff_and_confusion_misconception() -> None:
    """End-to-end check for #97-G2 visual_context, #100-G1 concept_id/reviewed cue, and #106-G3 escalation write."""
    from persistence.misconception_repo import MisconceptionRepository

    app = create_app(":memory:")
    user_id = "learner-wave1b-e2e"
    headers = {"x-learner-id": user_id}
    sid = "session.1_02_income_statements"
    set_unlock_all(app.state.db, user_id=user_id, unlock_all=True)
    misc_repo = MisconceptionRepository(app.state.db)
    try:
        with TestClient(app) as client:
            assert client.post(f"/api/lesson/{sid}/start", headers=headers).status_code == 200

            # 1) Turn with visual_context (sendDataModel alias + changed_inputs) reaches prompt & validates strictly
            turn_res = client.post(
                f"/api/lesson/{sid}/turn",
                headers=headers,
                json={
                    "action": "message",
                    "message": "Why did cash fall when I moved collection lag to 2 quarters?",
                    "visual_context": {
                        "surface_id": "surf.accrual_vs_cash",
                        "sendDataModel": True,
                        "changed_inputs": {"/inputs/collection_lag_quarters": 2},
                        "action_name": "slider_change",
                    },
                },
            )
            assert turn_res.status_code == 200

            # Wave 1C wire shape: snake_case send_data_model + changed_inputs as list of {path, value} entries
            wave1c_res = client.post(
                f"/api/lesson/{sid}/turn",
                headers=headers,
                json={
                    "action": "message",
                    "message": "Now I raised billed amount to 92000.",
                    "visual_context": {
                        "surface_id": "surf.1_02_r1",
                        "send_data_model": True,
                        "changed_inputs": [{"path": "/inputs/billed_amount", "value": 92000}],
                    },
                },
            )
            assert wave1c_res.status_code == 200

            bad_vc = client.post(
                f"/api/lesson/{sid}/turn",
                headers=headers,
                json={
                    "action": "message",
                    "message": "bad pointer",
                    "visual_context": {"changed_inputs": {"/__proto__/pollute": 1}},
                },
            )
            assert bad_vc.status_code == 422

            # 2) Review-with-Tutor jump_beat with concept_id loads reviewed misconception cue without answer key
            target_cid = "concept.ebitda"
            misc_repo.record_misconception(
                user_id=user_id,
                concept_id=target_cid,
                source_kind="assessment_item",
                source_id="attempt.review_1",
                summary="Confused EBITDA with free cash flow. Official solution: subtract CapEx and taxes.",
            )
            assert misc_repo.mark_concept_reviewed(user_id=user_id, concept_id=target_cid) == 1

            prepared = app.state.lesson_service.prepare_submitted_turn(
                user_id=user_id,
                session_id=sid,
                action="jump_beat",
                concept_id=target_cid,
                message="Help me review EBITDA.",
            )
            assert prepared.plan.active_concept_id == target_cid
            assert prepared.plan.review_handoff is True
            assert "Confused EBITDA with free cash flow" in prepared.prompt
            assert "Official solution" not in prepared.prompt
            assert "Review with Tutor Focus:" in prepared.prompt

            jump_res = client.post(
                f"/api/lesson/{sid}/turn",
                headers=headers,
                json={"action": "jump_beat", "concept_id": target_cid, "message": "Help me review EBITDA."},
            )
            assert jump_res.status_code == 200

            # 3) 2-turn consecutive confusion on same rung persists active lesson_check misconception (#106-G3)
            # dig_deeper must NOT write a misconception
            dig_res = client.post(
                f"/api/lesson/{sid}/turn",
                headers=headers,
                json={"action": "message", "message": "Dig deeper please", "ladder_command": "dig_deeper"},
            )
            assert dig_res.status_code == 200
            assert misc_repo.list_misconceptions(user_id=user_id, states=("active",)) == []

            c1 = client.post(
                f"/api/lesson/{sid}/turn",
                headers=headers,
                json={"action": "confused", "message": "I don't understand EBITDA vs cash flow."},
            )
            assert c1.status_code == 200
            assert misc_repo.list_misconceptions(user_id=user_id, states=("active",)) == []

            c2 = client.post(
                f"/api/lesson/{sid}/turn",
                headers=headers,
                json={"action": "confused", "message": "Still completely lost on why EBITDA ignores CapEx."},
            )
            assert c2.status_code == 200
            active_miscs = misc_repo.list_misconceptions(user_id=user_id, states=("active",))
            assert len(active_miscs) == 1
            assert active_miscs[0].source_kind == "lesson_check"
            assert active_miscs[0].state == "active"
    finally:
        app.state.db.close()
