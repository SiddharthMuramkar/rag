"""Tests for Step 2 (B3 + S12): 6-turn memory, fresh widget events, action context, and compact money."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from pydantic_ai import ModelRetry
from pydantic_ai.messages import ModelRequest, ModelResponse

from agent.formatting import (
    format_money_compact,
    format_ui_layout_block,
    normalize_excerpt_money,
    normalize_snapshot_money,
)
from agent.history import build_message_history, filter_fresh_widget_events, previous_turn_check_had_choices
from agent.tutor_types import TutorDeps
from agent.tutor_validation import validate_brevity_and_pacing
from agent.weave import format_tutor_context_block
from api.app import create_app
from core.domain import CheckQuestion, Paragraph, TutorTurn, WidgetEvent, WidgetMount
from persistence.lessons import LessonTurnEntry
from persistence.widget_events import record_widget_event


def _make_turn(idx: int, created_at: datetime, *, choices: list[str] | None = None) -> LessonTurnEntry:
    check = (
        CheckQuestion(
            prompt=f"Question {idx}?",
            concept_id="concept.income_statement",
            expected_idea="revenue minus expenses",
            choices=choices,
            correct_choice=choices[0] if choices else None,
        )
        if idx == 1
        else None
    )
    return LessonTurnEntry(
        turn_id=f"lturn.{idx:04d}",
        session_id="session.1_00_preview",
        beat_id="beat.1_00_01_why_accounting",
        turn_index=idx,
        user_action="message",
        user_message=f"Learner message {idx}",
        tutor_turn=TutorTurn(
            say=[Paragraph(text=f"Tutor reply {idx}")],
            mount=[
                WidgetMount(
                    widget="StatementExplorer",
                    props={"huge": "x" * 500},
                )
            ],
            check=check,
        ),
        created_at=created_at,
    )


def test_build_message_history_caps_at_six_turns_and_omits_widget_props() -> None:
    base = datetime(2026, 1, 1, 12, 0, tzinfo=UTC)
    turns = [_make_turn(i, base + timedelta(minutes=i)) for i in range(1, 10)]
    history = build_message_history(turns, max_turns=6)
    assert len(history) == 12
    assert isinstance(history[0], ModelRequest)
    assert isinstance(history[1], ModelResponse)
    assert "Learner message 4" in str(history[0].parts[0].content)
    assert "Learner message 9" in str(history[-2].parts[0].content)
    assert "huge" not in str(history[1].parts[0].content)
    assert "StatementExplorer" in str(history[1].parts[0].content)


def test_filter_fresh_widget_events_drops_stale_events() -> None:
    t0 = datetime(2026, 1, 1, 12, 0, tzinfo=UTC)
    turns = [_make_turn(1, t0 + timedelta(seconds=30))]
    stale = WidgetEvent(
        event_id="wev.stale",
        user_id="u1",
        session_id="session.1_00_preview",
        beat_id="beat.1_00_01_why_accounting",
        widget="StatementSorter",
        control="place",
        old_value=None,
        new_value="income_statement",
        output_snapshot={"placed": 1},
        recorded_at=t0 + timedelta(seconds=10),
    )
    fresh = WidgetEvent(
        event_id="wev.fresh",
        user_id="u1",
        session_id="session.1_00_preview",
        beat_id="beat.1_00_01_why_accounting",
        widget="StatementSorter",
        control="place",
        old_value=None,
        new_value="balance_sheet",
        output_snapshot={"placed": 2},
        recorded_at=t0 + timedelta(seconds=45),
    )
    kept = filter_fresh_widget_events([fresh, stale], turns)
    assert [ev.event_id for ev in kept] == ["wev.fresh"]
    assert previous_turn_check_had_choices(turns) is False
    assert previous_turn_check_had_choices([_make_turn(1, t0, choices=["A", "B"])]) is True


def test_compact_money_formatting_and_snapshot_normalization() -> None:
    assert format_money_compact(924745, "thousands") == "$924.7M"
    assert format_money_compact(33975712, "$ thousands") == "$33.98B"
    assert format_money_compact(-4500, "dollars") == "-$4,500"
    assert normalize_excerpt_money("Net income was $924,745 thousand on $33,975,712 thousands revenue.") == (
        "Net income was $924.7M on $33.98B revenue."
    )
    snap = normalize_snapshot_money(
        {
            "unit_label": "$ thousands",
            "revenue": 33975712,
            "net_income": 924745,
            "operating_margin_pct": 14.5,
            "placed": 3,
        }
    )
    assert snap["revenue"] == "$33.98B"
    assert snap["net_income"] == "$924.7M"
    assert snap["operating_margin_pct"] == 14.5
    assert snap["placed"] == 3


def test_context_block_includes_latest_action_grade_and_fresh_events() -> None:
    app = create_app(":memory:")
    try:
        catalog = app.state.catalog
        session = catalog.get_session("session.1_00_preview")
        beat = catalog.get_lesson("session.1_00_preview").beats[0]
        ctx = format_tutor_context_block(
            session=session,
            beat=beat,
            concept_graph=catalog.concept_graph,
            active_concept_id=beat.concept_id,
            max_difficulty=2,
            callbacks=[],
            declared_ids=[],
            resurfaced_ids=[],
            mastery={},
            active_remediation=None,
            needs_reassembly=False,
            reassembly_statement=None,
            recent_widget_events=[],
            user_action="answer_check",
            user_message="it tells you the stock price",
            check_passed=False,
            check_grade_reason="Confused financial statements with stock prices.",
            previous_check_had_choices=False,
        )
        assert "## Latest Learner Action & Result" in ctx
        assert "it tells you the stock price" in ctx
        assert "Did not pass" in ctx
        assert "typed free-text answer" in ctx
        assert "Confused financial statements with stock prices." in ctx
        assert "No new picture changes since your last reply." in ctx
    finally:
        app.state.db.close()


def test_service_passes_message_history_and_filters_stale_widget_events() -> None:
    app = create_app(":memory:")
    try:
        svc = app.state.lesson_service
        real_port = svc._model_port
        captured: list[dict[str, Any]] = []

        class _SpyPort:
            def run_structured(self, **kwargs: Any) -> Any:
                captured.append(
                    {
                        "history_len": len(kwargs.get("message_history") or []),
                        "fresh_events": [e.event_id for e in kwargs["deps"].recent_widget_events],
                    }
                )
                return real_port.run_structured(**kwargs)

        svc._model_port = _SpyPort()
        uid = "learner_b3_spy"
        sid = "session.1_00_preview"
        started = svc.start_or_resume(user_id=uid, session_id=sid)

        # Record a widget event AFTER turn 1 and BEFORE turn 2 -> visible on turn 2, stale on turn 3
        ev = WidgetEvent(
            event_id="wev.once_only",
            user_id=uid,
            session_id=sid,
            beat_id=started.progress.current_beat_id,
            widget="StatementExplorer",
            control="row_select",
            old_value=None,
            new_value="net_income",
            output_snapshot={"net_income": 924745, "unit_label": "$ thousands"},
            recorded_at=datetime.now(UTC),
        )
        record_widget_event(app.state.db, ev)
        svc.submit_turn(user_id=uid, session_id=sid, action="message", message="Tell me more")
        svc.submit_turn(user_id=uid, session_id=sid, action="message", message="What about cash?")

        assert captured[0]["history_len"] == 0
        assert captured[1]["history_len"] == 2
        assert captured[1]["fresh_events"] == ["wev.once_only"]
        assert captured[2]["history_len"] == 4
        assert captured[2]["fresh_events"] == []
    finally:
        app.state.db.close()


def test_validate_brevity_and_pacing_enforces_caps_and_tell_me_more_bypass() -> None:
    app = create_app(":memory:")
    try:
        catalog = app.state.catalog
        session = catalog.get_session("session.1_00_preview")
        beat = catalog.get_lesson("session.1_00_preview").beats[0]

        def _deps(action: str, message: str = "") -> TutorDeps:
            return TutorDeps(
                user_id="u.pacing",
                session=session,
                beat=beat,
                concept_graph=catalog.concept_graph,
                retrieval=app.state.retrieval,
                mastery_store=app.state.mastery_repo,
                user_action=action,  # type: ignore[arg-type]
                user_message=message,
                active_concept_id=beat.concept_id,
                max_difficulty=2,
                callbacks=[],
                declared_callback_ids=[],
                resurfaced_callback_ids=[],
                mastery={},
                active_remediation=None,
                needs_reassembly=False,
                reassembly_statement=None,
                recommended_widget=None,
                active_check=None,
                widget_states={},
                recent_widget_events=[],
            )

        # Confused recap > 85 words triggers ModelRetry before final_attempt.
        long_confused = TutorTurn(say=[Paragraph(text=" ".join(["word"] * 95))])
        with pytest.raises(ModelRetry, match="95 words"):
            validate_brevity_and_pacing(_deps("confused", "I don't understand"), long_confused)
        # Final attempt logs warning instead of failing.
        validate_brevity_and_pacing(_deps("confused", "I don't understand"), long_confused, final_attempt=True)

        # Confused recap > 2 paragraphs triggers ModelRetry.
        three_para_confused = TutorTurn(say=[Paragraph(text="One."), Paragraph(text="Two."), Paragraph(text="Three.")])
        with pytest.raises(ModelRetry, match="3 paragraphs"):
            validate_brevity_and_pacing(_deps("confused"), three_para_confused)

        # Follow-up > 120 words triggers ModelRetry, UNLESS learner asked "Tell me more".
        long_followup = TutorTurn(say=[Paragraph(text=" ".join(["word"] * 135))])
        with pytest.raises(ModelRetry, match="135 words"):
            validate_brevity_and_pacing(_deps("message", "Why?"), long_followup)
        validate_brevity_and_pacing(_deps("message", "Tell me more about this"), long_followup)

        # Introducing > 1 extra unseen concept triggers ModelRetry.
        too_many_terms = TutorTurn(
            say=[
                Paragraph(
                    text="Short explanation with too many new ideas.",
                    terms=[beat.concept_id, "concept.wacc", "concept.equity_risk_premium"],
                )
            ]
        )
        with pytest.raises(ModelRetry, match="2 extra unseen concepts"):
            validate_brevity_and_pacing(_deps("start"), too_many_terms)
    finally:
        app.state.db.close()


def test_format_ui_layout_block_reflects_viewport_and_step_controls() -> None:
    split_step1 = format_ui_layout_block(
        viewport="split",
        visible_widgets=["ClinicInvoice"],
        beat_order=1,
        total_beats=3,
        has_test=False,
        active_remediation=False,
    )
    assert "Visual panel beside the chat" in split_step1
    assert "NEVER tell the learner to mark this lesson complete" in split_step1
    assert "ClinicInvoice" in split_step1

    stacked_final = format_ui_layout_block(
        viewport="stacked",
        visible_widgets=[],
        beat_order=3,
        total_beats=3,
        has_test=True,
        active_remediation=False,
    )
    assert "Visual tab" in stacked_final
    assert "NEVER say 'on the right'" in stacked_final
    assert "none on this step" in stacked_final
    assert "Take the test" in stacked_final
