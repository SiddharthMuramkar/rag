"""TDD tests for v2_ladder Abstraction Ladder planner, goal evidence guard, and tutor_deep escalation (#95)."""

from __future__ import annotations

from datetime import UTC, datetime

from agent.ladder_planner import (
    detect_deep_tutor_escalation,
    evaluate_goal_evidence_updates,
    initial_step_beat_id,
    ladder_rung_beat_id,
    plan_ladder_start_turn,
    plan_ladder_turn,
    read_ladder_state,
)
from core.domain import (
    GoalEvidenceUpdate,
    LadderRung,
    LearningGoal,
    Lesson,
    LessonProgress,
    Paragraph,
    PracticeQuestion,
    Session,
    TutorTurn,
    WidgetEvent,
)
from core.loader import load_curriculum
from persistence.lessons import LessonTurnEntry


def _fixture_session_and_lesson(*, has_test: bool = True) -> tuple[Session, Lesson]:
    sid = "session.1_02_income_statements" if has_test else "session.1_00_preview"
    lid = "lesson.1_02_income_statements" if has_test else "lesson.1_00_preview"
    oid = "obj.1_02_income_statements" if has_test else "obj.1_00_preview"
    session = Session(
        session_id=sid,
        module_id="module.1_foundations",
        track_id="track.1_accounting",
        order=3 if has_test else 1,
        title="Income Statements" if has_test else "Accounting Preview",
        summary="How profit differs from cash.",
        lesson_id=lid,
        objective_ids=[oid],
        callbacks=[],
        has_test=has_test,
    )
    lesson = Lesson(
        lesson_id=lid,
        session_id=sid,
        pedagogy_version="v2_ladder",
        beats=[],
        rungs=[
            LadderRung(
                rung=1,
                title="Profitable Month, Empty Till",
                guiding_question="How can a clinic earn profit while cash shrinks?",
                summary="Clinic Month 1 billing vs cash.",
                concept_ids=["concept.accrual_vs_cash", "concept.income_statement"],
                starter_macro="clinic_scenario",
            ),
            LadderRung(
                rung=2,
                title="Shift Collection Timing",
                guiding_question="What changes when insurers pay slower?",
                summary="Interactive accrual timing mechanism.",
                concept_ids=["concept.accrual_vs_cash", "concept.revenue_recognition"],
                starter_macro="accrual_vs_cash",
            ),
            LadderRung(
                rung=3,
                title="The Profit Ladder",
                guiding_question="How do Gross Profit, EBIT, and EBITDA separate costs?",
                summary="Formal Income Statement on Coca-Cola.",
                concept_ids=["concept.operating_income_ebit", "concept.ebitda"],
                starter_macro="three_statements",
            ),
        ],
        learning_goals=[
            LearningGoal(
                goal_id="goal.1_02.accrual",
                objective_id=oid,
                concept_id="concept.accrual_vs_cash",
                statement="Explain why accrual profit differs from cash flow.",
                evidence_hint="Learner contrasts earned billing with delayed cash receipt.",
            ),
            LearningGoal(
                goal_id="goal.1_02.ebitda",
                objective_id=oid,
                concept_id="concept.ebitda",
                statement="Explain why EBITDA is not free cash flow.",
                evidence_hint="Learner notes EBITDA omits CapEx, interest, and taxes.",
            ),
        ],
        optional_practice=(
            [
                PracticeQuestion(
                    practice_id="prac.1_02.deposit",
                    concept_id="concept.revenue_recognition",
                    prompt="A software firm collects $24,000 upfront for 12 months. After 3 months, what is Q4 revenue?",
                    expected_idea="$6,000 revenue earned and $24,000 cash collected.",
                    choices=[
                        "$6,000 revenue and $24,000 cash collected",
                        "$24,000 revenue and $24,000 cash collected",
                    ],
                    correct_choice="$6,000 revenue and $24,000 cash collected",
                ),
                PracticeQuestion(
                    practice_id="prac.1_02.ebitda",
                    concept_id="concept.ebitda",
                    prompt="A gym has EBIT $80k and D&A $40k. What is EBITDA?",
                    expected_idea="$120k EBITDA before CapEx, interest, and taxes.",
                    choices=["$120k", "$40k"],
                    correct_choice="$120k",
                ),
            ]
            if has_test
            else []
        ),
    )
    return session, lesson


def _start_progress(lesson: Lesson) -> LessonProgress:
    return LessonProgress(
        user_id="user.local",
        session_id=lesson.session_id,
        current_beat_id=initial_step_beat_id(lesson),
        completed_beat_ids=[],
        widget_states={},
        active_rung=1,
        visual_state={},
        goal_evidence={},
        updated_at=datetime.now(UTC),
    )


def test_ladder_strict_learner_control_navigation_and_never_auto_advances() -> None:
    catalog = load_curriculum()
    session, lesson = _fixture_session_and_lesson(has_test=True)

    start_plan = plan_ladder_start_turn(lesson, _start_progress(lesson))
    assert start_plan.progress.active_rung == 1
    assert start_plan.beat.beat_id == ladder_rung_beat_id(session.session_id, 1)
    assert start_plan.progress.goal_evidence == {"goal.1_02.accrual": "not_yet", "goal.1_02.ebitda": "not_yet"}
    assert read_ladder_state(start_plan.progress).wrap_up_reached is False

    # Conversational message NEVER advances active_rung autonomously
    msg_plan = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=start_plan.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="message",
        message="Because the clinic billed insurers before cash arrived, profit rises while cash waits.",
    )
    assert msg_plan.progress.active_rung == 1
    assert read_ladder_state(msg_plan.progress).phase == "rung"
    assert read_ladder_state(msg_plan.progress).wrap_up_reached is False

    # Learner explicitly jumps ahead to Rung 3, then revisits Rung 1
    jump3 = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=msg_plan.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="jump_beat",
        rung=3,
    )
    assert jump3.progress.active_rung == 3
    assert jump3.beat.beat_id == ladder_rung_beat_id(session.session_id, 3)

    revisit1 = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=jump3.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="jump_beat",
        rung=1,
    )
    assert revisit1.progress.active_rung == 1
    assert set(read_ladder_state(revisit1.progress).rungs_visited) == {1, 3}

    # Explicit continue steps Rung 1 -> Rung 2 -> Rung 3 -> optional practice
    c2 = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=revisit1.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="continue",
    )
    assert c2.progress.active_rung == 2

    c3 = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=c2.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="continue",
    )
    assert c3.progress.active_rung == 3

    prac = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=c3.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="continue",
    )
    assert read_ladder_state(prac.progress).phase == "practice"
    assert read_ladder_state(prac.progress).wrap_up_reached is True
    assert prac.active_check is not None
    assert "$24,000" in prac.active_check.prompt

    # Learner can skip optional practice straight to clean wrap-up even with unverified goals
    skipped = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=prac.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="continue",
        ladder_command="skip_practice",
    )
    assert read_ladder_state(skipped.progress).phase == "wrap_up"
    assert read_ladder_state(skipped.progress).practice_skipped is True
    assert read_ladder_state(skipped.progress).wrap_up_reached is True
    assert skipped.active_check is None


def test_ladder_non_tested_lesson_reaches_clean_wrap_up_with_no_practice() -> None:
    catalog = load_curriculum()
    session, lesson = _fixture_session_and_lesson(has_test=False)
    start = plan_ladder_start_turn(lesson, _start_progress(lesson))

    jump3 = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=start.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="jump_beat",
        rung=3,
    )
    wrap = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=jump3.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="continue",
    )
    state = read_ladder_state(wrap.progress)
    assert state.phase == "wrap_up"
    assert state.wrap_up_reached is True
    assert wrap.active_check is None


def test_ladder_jump_to_wrap_up_from_rung_1_allows_test_even_with_unverified_goals() -> None:
    catalog = load_curriculum()
    session, lesson = _fixture_session_and_lesson(has_test=True)
    start = plan_ladder_start_turn(lesson, _start_progress(lesson))

    wrap = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=start.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="continue",
        ladder_command="wrap_up",
    )
    state = read_ladder_state(wrap.progress)
    assert state.phase == "wrap_up"
    assert state.wrap_up_reached is True
    assert wrap.progress.goal_evidence["goal.1_02.accrual"] == "not_yet"


def test_goal_evidence_validator_rejects_hollow_clicks_and_echoes_but_accepts_substance() -> None:
    _, lesson = _fixture_session_and_lesson(has_test=True)
    base = {"goal.1_02.accrual": "not_yet", "goal.1_02.ebitda": "not_yet"}
    proposed = [
        GoalEvidenceUpdate(
            goal_id="goal.1_02.accrual",
            status="verified",
            evidence_note="Learner explained accrual revenue timing vs cash collection.",
        )
    ]

    # 1. Hollow acknowledgments rejected
    for hollow in ("I get it", "makes sense!", "ok got it thanks", "understood", "yes, clear", ""):
        res = evaluate_goal_evidence_updates(
            lesson=lesson,
            current_evidence=base,
            proposed_updates=proposed,
            user_action="message",
            user_message=hollow,
        )
        assert res["goal.1_02.accrual"] == "not_yet", f"Hollow message should be rejected: {hollow!r}"

    # 2. Raw control click with no explanation rejected
    ev = WidgetEvent(
        event_id="ev_1",
        user_id="user.local",
        session_id=lesson.session_id,
        beat_id=ladder_rung_beat_id(lesson.session_id, 2),
        widget="AccrualVsCash",
        control="collection_rate",
        old_value=100,
        new_value=50,
        output_snapshot={"cash_change": -5000},
        recorded_at=datetime.now(UTC),
    )
    click_res = evaluate_goal_evidence_updates(
        lesson=lesson,
        current_evidence=base,
        proposed_updates=proposed,
        user_action="message",
        user_message="moved slider to 50%",
        recent_widget_events=[ev],
    )
    assert click_res["goal.1_02.accrual"] == "not_yet"

    # 3. Echoing a revealed answer verbatim rejected
    revealed = "$6,000 revenue earned and $24,000 cash collected."
    echo_res = evaluate_goal_evidence_updates(
        lesson=lesson,
        current_evidence=base,
        proposed_updates=proposed,
        user_action="message",
        user_message="$6,000 revenue earned and $24,000 cash collected",
        last_revealed_answer=revealed,
    )
    assert echo_res["goal.1_02.accrual"] == "not_yet"

    # 4. Navigation-only actions rejected
    nav_res = evaluate_goal_evidence_updates(
        lesson=lesson,
        current_evidence=base,
        proposed_updates=proposed,
        user_action="continue",
        user_message="Continue to next step because revenue is earned when delivered.",
    )
    assert nav_res["goal.1_02.accrual"] == "not_yet"

    # 5. Substantive explanation promotes to verified and never downgrades
    substantive = evaluate_goal_evidence_updates(
        lesson=lesson,
        current_evidence=base,
        proposed_updates=proposed,
        user_action="message",
        user_message=(
            "Profit stays positive because the clinic earned the patient visits this month, "
            "even though insurers have not paid the cash into the bank yet."
        ),
    )
    assert substantive["goal.1_02.accrual"] == "verified"

    downgrade_attempt = evaluate_goal_evidence_updates(
        lesson=lesson,
        current_evidence=substantive,
        proposed_updates=[
            GoalEvidenceUpdate(
                goal_id="goal.1_02.accrual",
                status="observed",
                evidence_note="Attempting downgrade.",
            )
        ],
        user_action="message",
        user_message="Accrual records earned revenue separately from cash receipts over time.",
    )
    assert downgrade_attempt["goal.1_02.accrual"] == "verified"


def test_deterministic_tutor_deep_escalation_rules() -> None:
    turn1_confused = LessonTurnEntry(
        turn_id="turn.1",
        session_id="session.1_02_income_statements",
        beat_id="beat.1_02_income_statements.rung_2",
        turn_index=1,
        user_action="confused",
        user_message="I don't get why cash dropped.",
        tutor_turn=TutorTurn(say=[Paragraph(text="Let's look closely at billing vs cash.")]),
        created_at=datetime.now(UTC),
    )
    # Single confused turn does NOT escalate
    assert (
        detect_deep_tutor_escalation(
            action="confused",
            user_message="I'm confused",
            beat_id="beat.1_02_income_statements.rung_2",
            prior_turns=[],
        )
        is False
    )
    # 2nd consecutive confused turn on SAME concept/step DOES escalate
    assert (
        detect_deep_tutor_escalation(
            action="confused",
            user_message="Still lost on this",
            beat_id="beat.1_02_income_statements.rung_2",
            prior_turns=[turn1_confused],
        )
        is True
    )
    # Confused turn on a DIFFERENT step resets consecutive counter
    assert (
        detect_deep_tutor_escalation(
            action="confused",
            user_message="Still lost",
            beat_id="beat.1_02_income_statements.rung_3",
            prior_turns=[turn1_confused],
        )
        is False
    )
    # Explicit "Dig deeper" or ladder_command="dig_deeper" ALWAYS escalates
    assert (
        detect_deep_tutor_escalation(
            action="message",
            user_message="Dig deeper into accrual matching.",
            beat_id="beat.1_02_income_statements.rung_1",
            prior_turns=[],
        )
        is True
    )
    assert (
        detect_deep_tutor_escalation(
            action="message",
            user_message="Show me more detail here.",
            beat_id="beat.1_02_income_statements.rung_1",
            prior_turns=[],
            ladder_command="dig_deeper",
        )
        is True
    )


def test_echo_guard_rejects_active_rung_summary_and_p07_t3_definition_echo() -> None:
    catalog = load_curriculum()
    lesson = catalog.get_lesson("session.1_02_income_statements")
    rung1 = lesson.rungs[0]
    concept_defs = [catalog.concept_graph.get(cid).plain_definition for cid in rung1.concept_ids]
    goal_id = lesson.learning_goals[0].goal_id
    base = {g.goal_id: "not_yet" for g in lesson.learning_goals}
    proposed = [
        GoalEvidenceUpdate(
            goal_id=goal_id,
            status="verified",
            evidence_note="Learner repeated income statement definition.",
        )
    ]

    # Exact p07_t3 hollow textbook echo is rejected
    p07_t3 = evaluate_goal_evidence_updates(
        lesson=lesson,
        current_evidence=base,
        proposed_updates=proposed,
        user_action="message",
        user_message="Revenue minus expenses equals profit over a period of time.",
        active_rung=1,
        reference_texts=concept_defs,
    )
    assert p07_t3[goal_id] == "not_yet"

    # Verbatim copy of rung summary prose is rejected
    summary_echo = evaluate_goal_evidence_updates(
        lesson=lesson,
        current_evidence=base,
        proposed_updates=proposed,
        user_action="message",
        user_message=rung1.summary,
        active_rung=1,
        reference_texts=concept_defs,
    )
    assert summary_echo[goal_id] == "not_yet"

    # Genuine own-words reasoning with causal explanation passes
    genuine = evaluate_goal_evidence_updates(
        lesson=lesson,
        current_evidence=base,
        proposed_updates=proposed,
        user_action="message",
        user_message="Profit measures value earned during the month while cash only moves when dollars enter or leave the bank.",
        active_rung=1,
        reference_texts=concept_defs,
    )
    assert genuine[goal_id] == "verified"


def test_jump_beat_with_concept_id_targets_exact_concept_and_sets_review_handoff() -> None:
    catalog = load_curriculum()
    session, lesson = _fixture_session_and_lesson(has_test=True)
    start = plan_ladder_start_turn(lesson, _start_progress(lesson))

    # concept.ebitda is the SECOND concept on Rung 3; passing only concept_id resolves Rung 3 + concept.ebitda
    handoff = plan_ladder_turn(
        graph=catalog.concept_graph,
        user_id="user.local",
        session=session,
        lesson=lesson,
        progress=start.progress,
        active_remediation=None,
        mastery={},
        recent_events=[],
        action="jump_beat",
        concept_id="concept.ebitda",
    )
    assert handoff.progress.active_rung == 3
    assert handoff.active_concept_id == "concept.ebitda"
    assert handoff.beat.concept_id == "concept.ebitda"
    assert handoff.review_handoff is True
