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
        session = catalog.get_session("session.2_00_preview")
        beat = catalog.get_lesson("session.2_00_preview").beats[0]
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
        session = catalog.get_session("session.2_00_preview")
        beat = catalog.get_lesson("session.2_00_preview").beats[0]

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


def test_normalize_snapshot_money_keeps_per_share_unscaled_under_firm_unit_scale() -> None:
    snap = normalize_snapshot_money(
        {
            "pv_explicit_fcff": 34000.0,
            "pv_terminal_value": 210000.0,
            "operating_value": 244000.0,
            "equity_value": 212412.0,
            "value_per_share": 49.24,
            "current_market_price": 55.35,
            "base_value_per_share": 36.79,
            "top_driver_swing_dollars": 12.5,
            "gap_to_price_pct": -11.0,
        },
        default_unit_scale="$ in millions",
    )
    assert snap["pv_explicit_fcff"] == "$34.00B"
    assert snap["pv_terminal_value"] == "$210.00B"
    assert snap["operating_value"] == "$244.00B"
    assert snap["equity_value"] == "$212.41B"
    assert snap["value_per_share"] == "$49.24"
    assert snap["current_market_price"] == "$55.35"
    assert snap["base_value_per_share"] == "$36.79"
    assert snap["top_driver_swing_dollars"] == "$12.50"
    assert snap["gap_to_price_pct"] == -11.0


def test_widget_state_context_and_reactions_resolve_widget_unit_scale() -> None:
    from agent.adapters.widget_reactions import compose_widget_reaction
    from agent.tools import tool_read_widget_state

    t0 = datetime(2026, 1, 1, 12, 0, tzinfo=UTC)
    cf_event = WidgetEvent(
        event_id="wev.cf1",
        user_id="u.scale",
        session_id="session.5_07_estimating_cash_flows",
        beat_id="beat.5_07_estimating_cash_flows_02_mechanics",
        widget="CashFlowWaterfall",
        control="revenue",
        old_value=37266.0,
        new_value=40000.0,
        output_snapshot={
            "ebit": 10824.0,
            "taxes_on_ebit": 2706.0,
            "after_tax_ebit": 8118.0,
            "net_reinvestment": 1132.0,
            "fcff": 6986.0,
            "fcff_margin_pct": 17.46,
            "reinvestment_rate_pct": 13.94,
        },
        recorded_at=t0,
    )
    val_event = WidgetEvent(
        event_id="wev.val1",
        user_id="u.scale",
        session_id="session.5_20_private_company_valuation",
        beat_id="beat.5_20_private_company_valuation_02_mechanics",
        widget="ValuationModel",
        control="debt",
        old_value=240.0,
        new_value=500.0,
        output_snapshot={
            "valid_model": True,
            "pv_explicit_fcff": 1200.0,
            "pv_terminal_value": 2200.0,
            "operating_value": 3400.0,
            "equity_value": 2900.0,
            "value_per_share": 29.0,
            "current_market_price": 32.5,
            "gap_to_price_pct": -10.8,
            "terminal_share_pct": 64.7,
            "valuation_status": "overvalued",
        },
        recorded_at=t0,
    )
    acc_event = WidgetEvent(
        event_id="wev.acc1",
        user_id="u.scale",
        session_id="session.1_02_income_statements",
        beat_id="beat.1_02_income_statements_02_mechanics",
        widget="AccrualVsCash",
        control="period_index",
        old_value=0,
        new_value=1,
        output_snapshot={
            "period_id": "m2",
            "period_index": 1,
            "cumulative_mode": False,
            "accrual_profit": 10.0,
            "net_cash_flow": 220.0,
            "timing_gap": -210.0,
        },
        recorded_at=t0,
    )

    cf_summary = tool_read_widget_state(
        {"CashFlowWaterfall": {"revenue": 40000.0}},
        [cf_event],
        widget="CashFlowWaterfall",
    )
    assert cf_summary.widget_states["CashFlowWaterfall"]["revenue"] == "$40.00B"
    assert cf_summary.latest_event is not None
    assert cf_summary.latest_event.output_snapshot["ebit"] == "$10.82B"
    assert cf_summary.latest_event.output_snapshot["after_tax_ebit"] == "$8.12B"
    assert cf_summary.latest_event.output_snapshot["fcff"] == "$6.99B"

    clinic_summary = tool_read_widget_state(
        {"ValuationModel": {"preset_id": "harborview_clinic", "debt": 500.0}},
        [val_event],
        widget="ValuationModel",
    )
    assert clinic_summary.widget_states["ValuationModel"]["debt"] == "$500,000"
    assert clinic_summary.latest_event is not None
    assert clinic_summary.latest_event.output_snapshot["operating_value"] == "$3.4M"
    assert clinic_summary.latest_event.output_snapshot["equity_value"] == "$2.9M"
    assert clinic_summary.latest_event.output_snapshot["value_per_share"] == "$29"
    assert clinic_summary.latest_event.output_snapshot["current_market_price"] == "$32.50"

    acc_summary = tool_read_widget_state({}, [acc_event], widget="AccrualVsCash")
    assert acc_summary.latest_event is not None
    assert acc_summary.latest_event.output_snapshot["accrual_profit"] == "$10,000"
    assert acc_summary.latest_event.output_snapshot["net_cash_flow"] == "$220,000"
    assert acc_summary.latest_event.output_snapshot["timing_gap"] == "-$210,000"

    app = create_app(":memory:")
    try:
        catalog = app.state.catalog
        session = catalog.get_session("session.5_07_estimating_cash_flows")
        beat = catalog.get_lesson("session.5_07_estimating_cash_flows").beats[1]
        ctx = format_tutor_context_block(
            session=session,
            beat=beat,
            concept_graph=catalog.concept_graph,
            active_concept_id=beat.concept_id,
            max_difficulty=3,
            callbacks=[],
            declared_ids=[],
            resurfaced_ids=[],
            mastery={},
            active_remediation=None,
            needs_reassembly=False,
            reassembly_statement=None,
            recent_widget_events=[cf_event],
        )
        assert "$10.82B" in ctx
        assert "$10,824" not in ctx
        assert "$37.27B" in ctx
        assert "$40.00B" in ctx

        deps = TutorDeps(
            user_id="u.scale",
            session=session,
            beat=beat,
            concept_graph=catalog.concept_graph,
            retrieval=app.state.retrieval,
            mastery_store=app.state.mastery_repo,
            active_concept_id=beat.concept_id,
            widget_states={"CashFlowWaterfall": {"revenue": 40000.0}},
            recent_widget_events=[cf_event],
        )
        reaction = compose_widget_reaction(cf_summary, deps)
        assert reaction is not None
        assert "$37.27B" in reaction.text
        assert "$40.00B" in reaction.text
        assert "$10.82B" in reaction.text
        assert "$10,824" not in reaction.text
    finally:
        app.state.db.close()


def test_offline_finance_note_and_compute_finance_use_compact_unit_scale(monkeypatch: pytest.MonkeyPatch) -> None:
    from types import SimpleNamespace
    from typing import cast

    from fastapi.testclient import TestClient
    from pydantic_ai import RunContext

    from agent.adapters.widget_reactions import format_finance_note
    from agent.finance_tool import tool_compute_finance
    from agent.tutor import compute_finance

    monkeypatch.setenv("RAGBOT_OFFLINE", "1")

    wf_raw = tool_compute_finance(
        "cash_flow_waterfall",
        {
            "revenue": 37266.0,
            "operating_margin_pct": 27.06,
            "tax_rate_pct": 25.0,
            "da_pct_of_revenue": 3.66,
            "capex_pct_of_revenue": 5.51,
            "wc_change_pct_of_revenue": 0.98,
            "unit_scale": "$ in millions",
        },
    )
    wf_note = format_finance_note(wf_raw)
    assert wf_note is not None
    assert "$37.27B" in wf_note
    assert "$7.56B" in wf_note
    assert "$6.51B" in wf_note
    assert "$37,266" not in wf_note

    app = create_app(":memory:")
    try:
        catalog = app.state.catalog
        val_session = catalog.get_session("session.5_09_terminal_value")
        val_beat = catalog.get_lesson("session.5_09_terminal_value").beats[1]
        val_deps = TutorDeps(
            user_id="u.calc",
            session=val_session,
            beat=val_beat,
            concept_graph=catalog.concept_graph,
            retrieval=app.state.retrieval,
            mastery_store=app.state.mastery_repo,
            active_concept_id=val_beat.concept_id,
        )
        fake_ctx = cast(RunContext[TutorDeps], SimpleNamespace(deps=val_deps))
        tool_out = compute_finance(
            fake_ctx,
            "fcff_valuation",
            {
                "base_revenue": 37266.0,
                "revenue_growth_yr1_5_pct": 5.5,
                "target_operating_margin_pct": 28.0,
                "tax_rate_pct": 25.0,
                "sales_to_capital_ratio": 1.6,
                "wacc_pct": 6.49,
                "terminal_growth_pct": 2.75,
                "terminal_roic_pct": 12.0,
                "excess_cash": 11175.0,
                "debt": 42763.0,
                "shares_outstanding": 4314.0,
                "current_market_price": 55.35,
            },
        )
        assert tool_out["unit_scale"] == "$ in millions"
        assert tool_out["formatted"]["operating_value"] == "$190.32B"
        assert tool_out["formatted"]["equity_value"] == "$158.73B"
        assert tool_out["formatted"]["value_per_share"] == "$36.79"

        with TestClient(app) as client:
            assert client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200
            r_cf = client.post("/api/lesson/session.5_07_estimating_cash_flows/start", json={})
            assert r_cf.status_code == 200
            cf_text = " ".join(p["text"] for p in r_cf.json()["turns"][-1]["tutor_turn"]["say"])
            assert "$37.27B" in cf_text
            assert "$6.51B" in cf_text
            assert "$37,266" not in cf_text

            r_tv = client.post("/api/lesson/session.5_09_terminal_value/start", json={})
            assert r_tv.status_code == 200
            tv_text = " ".join(p["text"] for p in r_tv.json()["turns"][-1]["tutor_turn"]["say"])
            assert "$36.79/share" in tv_text
            assert "$190.32B" in tv_text
            assert "$158.73B" in tv_text
            assert "$190,316" not in tv_text
    finally:
        app.state.db.close()
