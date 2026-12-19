"""Tests for deterministic FCFF valuation, sensitivity tornado, cash-flow waterfall, model_task grading, and all 10 Phase 6 widgets."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from agent.finance_tool import tool_compute_finance
from assessment.item_bank import load_seed_items
from assessment.open_graders import grade_model_task, recompute_model_metrics
from core.domain import ModelTaskItem, Response, WidgetMount
from core.finance.sensitivity import (
    FcffModelInputs,
    compute_cash_flow_waterfall,
    compute_fcff_model,
    compute_fcff_tornado,
)
from core.loader import load_curriculum
from widgets.registry import (
    WidgetValidationError,
    get_widget_spec,
    validate_event,
    validate_mount,
)

KO_INPUTS = FcffModelInputs(
    base_revenue=37266.0,
    revenue_growth_yr1_5_pct=5.5,
    target_operating_margin_pct=28.0,
    tax_rate_pct=25.0,
    sales_to_capital_ratio=1.6,
    wacc_pct=6.49,
    terminal_growth_pct=2.75,
    terminal_roic_pct=12.0,
    excess_cash=11175.0,
    debt=42763.0,
    shares_outstanding=4314.0,
    current_market_price=55.35,
)

CLINIC_INPUTS = FcffModelInputs(
    base_revenue=4800.0,
    revenue_growth_yr1_5_pct=6.0,
    target_operating_margin_pct=22.0,
    tax_rate_pct=26.0,
    sales_to_capital_ratio=2.2,
    wacc_pct=10.0,
    terminal_growth_pct=3.0,
    terminal_roic_pct=14.0,
    excess_cash=620.0,
    debt=1450.0,
    shares_outstanding=100.0,
    current_market_price=68.0,
)

PHASE6_WIDGETS = (
    "StatementSorter",
    "AccrualVsCash",
    "RiskFreePicker",
    "CountryRiskMap",
    "CostOfEquityBuilder",
    "CashFlowWaterfall",
    "ValuationModel",
    "SensitivityTornado",
    "MultiplesComparator",
    "RatioDrilldown",
)


def test_compute_fcff_model_coca_cola_and_harborview_clinic() -> None:
    """FCFF valuation computes exact 5-year cash flows, Gordon TV, equity bridge, and price gap."""
    ko = compute_fcff_model(KO_INPUTS)
    assert ko.valuation_status == "overvalued"
    assert len(ko.years) == 5
    assert ko.operating_value is not None and ko.equity_value is not None and ko.value_per_share is not None
    assert ko.equity_value == round(ko.operating_value + KO_INPUTS.excess_cash - KO_INPUTS.debt, 2)
    assert ko.value_per_share == round(ko.equity_value / KO_INPUTS.shares_outstanding, 2)
    assert ko.terminal_share_pct is not None and 50.0 < ko.terminal_share_pct < 95.0
    assert ko.gap_to_price_pct is not None

    clinic = compute_fcff_model(CLINIC_INPUTS)
    assert clinic.valuation_status == "undervalued"
    assert clinic.operating_value == 10454.72
    assert clinic.equity_value == 9624.72
    assert clinic.value_per_share == 96.25
    assert clinic.gap_to_price_pct is not None and clinic.gap_to_price_pct > 0


def test_compute_fcff_model_handles_gordon_growth_breakdown_explicitly() -> None:
    """When terminal growth >= WACC, valuation reports explicit invalid_terminal_growth instead of crashing."""
    broken = compute_fcff_model(FcffModelInputs(**{**KO_INPUTS.__dict__, "wacc_pct": 6.0, "terminal_growth_pct": 6.5}))
    assert broken.valuation_status == "invalid_terminal_growth"
    assert broken.terminal_value is None
    assert broken.operating_value is None
    assert broken.equity_value is None
    assert broken.value_per_share is None


def test_compute_fcff_tornado_ranks_drivers_and_supports_overrides() -> None:
    """Tornado ranks drivers strictly descending by dollar swing and obeys custom shock overrides."""
    tornado = compute_fcff_tornado(KO_INPUTS)
    assert tornado.base_value_per_share is not None
    assert len(tornado.bars) == 6
    swings = [bar.swing_dollars for bar in tornado.bars]
    assert swings == sorted(swings, reverse=True)
    assert tornado.top_driver_key == tornado.bars[0].driver_key
    assert tornado.bars[0].swing_dollars > 0

    shocked = compute_fcff_tornado(KO_INPUTS, shock_overrides={"wacc_pct": 2.0})
    wacc_bar_base = next(b for b in tornado.bars if b.driver_key == "wacc_pct")
    wacc_bar_wide = next(b for b in shocked.bars if b.driver_key == "wacc_pct")
    assert wacc_bar_wide.swing_dollars > wacc_bar_base.swing_dollars


def test_compute_cash_flow_waterfall_and_finance_tool_operations() -> None:
    """Cash flow waterfall and agent finance tool execute exact deterministic math with zero LLM arithmetic."""
    wf = compute_cash_flow_waterfall(
        revenue=37266.0,
        operating_margin_pct=27.06,
        tax_rate_pct=25.0,
        da_pct_of_revenue=3.66,
        capex_pct_of_revenue=8.0,
        wc_change_pct_of_revenue=0.94,
    )
    assert wf.after_tax_ebit == 7563.13
    assert wf.net_reinvestment == 1967.64
    assert wf.fcff == 5595.49

    tool_wf = tool_compute_finance(
        "cash_flow_waterfall",
        {
            "revenue": 37266.0,
            "operating_margin_pct": 27.06,
            "tax_rate_pct": 25.0,
            "da_pct_of_revenue": 3.66,
            "capex_pct_of_revenue": 8.0,
            "wc_change_pct_of_revenue": 0.94,
        },
    )
    assert tool_wf["fcff"] == 5595.49

    tool_val = tool_compute_finance("fcff_valuation", CLINIC_INPUTS.__dict__)
    assert tool_val["valuation_status"] == "undervalued"
    assert tool_val["value_per_share"] == 96.25

    tool_tor = tool_compute_finance("fcff_tornado", CLINIC_INPUTS.__dict__)
    assert tool_tor["base_value_per_share"] == 96.25
    assert len(tool_tor["bars"]) == 6


def test_model_task_grading_recomputes_deterministically_for_new_widgets() -> None:
    """CostOfEquityBuilder, CashFlowWaterfall, BondBuilder, and ValuationModel model_tasks pass on real math and reject spoofing."""
    from widgets.registry import get_widget_spec

    catalog = load_curriculum()
    seed_models = {it.item_id: it for it in load_seed_items(catalog) if isinstance(it, ModelTaskItem)}

    ke_props = get_widget_spec("CostOfEquityBuilder").build_fixture().model_dump(mode="json")
    wf_props = get_widget_spec("CashFlowWaterfall").build_fixture().model_dump(mode="json")
    val_props = get_widget_spec("ValuationModel").build_fixture().model_dump(mode="json")

    synthetic_items: list[tuple[ModelTaskItem, dict[str, float], dict[str, float]]] = [
        (
            seed_models["item.3_07_valuing_bonds_mdl01"],
            {"yield_pct": 6.0},
            {"yield_pct": 4.25},
        ),
        (
            ModelTaskItem(
                item_id="item.unit_ke_mdl",
                objective_id="obj.4_08_hurdle_rates_regression_betas",
                concept_ids=["concept.cost_of_equity"],
                prompt="Recompute cost of equity at beta 1.15.",
                initial_props={"widget": "CostOfEquityBuilder", **ke_props},
                expected_assertions={"beta": 1.15, "cost_of_equity_pct": 9.1145},
                tolerance=0.05,
                remediation_concept_id="concept.cost_of_equity",
            ),
            {"beta": 1.15},
            {"beta": 0.65},
        ),
        (
            ModelTaskItem(
                item_id="item.unit_wf_mdl",
                objective_id="obj.5_07_estimating_cash_flows",
                concept_ids=["concept.fcff_reinvestment"],
                prompt="Recompute FCFF with CapEx at 8.0% of revenue.",
                initial_props={"widget": "CashFlowWaterfall", **wf_props},
                expected_assertions={"fcff": 5595.49},
                tolerance=1.0,
                remediation_concept_id="concept.fcff_reinvestment",
            ),
            {"capex_pct_of_revenue": 8.0},
            {"capex_pct_of_revenue": 5.51},
        ),
        (
            ModelTaskItem(
                item_id="item.unit_val_mdl",
                objective_id="obj.5_09_terminal_value",
                concept_ids=["concept.terminal_value_gordon"],
                prompt="Revalue with WACC 7.0% and terminal growth 3.0%.",
                initial_props={"widget": "ValuationModel", **val_props},
                expected_assertions={"wacc_pct": 7.0, "terminal_growth_pct": 3.0, "value_per_share": 32.63},
                tolerance=0.25,
                remediation_concept_id="concept.terminal_value_gordon",
            ),
            {"wacc_pct": 7.0, "terminal_growth_pct": 3.0},
            {"wacc_pct": 6.5, "terminal_growth_pct": 2.5},
        ),
    ]

    for item, good_inputs, bad_inputs in synthetic_items:
        good_resp = Response(
            response_id=f"resp.good.{item.item_id}",
            attempt_id="att.phase6",
            item_id=item.item_id,
            answer={"inputs": good_inputs},
            answered_at=datetime.now(UTC),
        )
        good_grade = grade_model_task(item, good_resp)
        assert good_grade.correct is True, f"{item.item_id} should pass: {good_grade.justification}"

        # Spoofing outputs directly without changing inputs must STILL fail because server recomputes via core/finance/.
        spoofed_only_outputs = {
            **bad_inputs,
            **{k: v for k, v in item.expected_assertions.items() if k not in bad_inputs},
        }
        spoofed_resp = Response(
            response_id=f"resp.spoof.{item.item_id}",
            attempt_id="att.phase6",
            item_id=item.item_id,
            answer={"inputs": spoofed_only_outputs},
            answered_at=datetime.now(UTC),
        )
        spoof_grade = grade_model_task(item, spoofed_resp)
        assert spoof_grade.correct is False, f"{item.item_id} must reject spoofed outputs"

    # Non-finite numeric inputs (NaN / Inf) must never bypass tolerance checks.
    beta_item = synthetic_items[1][0]
    for idx, non_finite in enumerate(("NaN", "inf", "-inf", float("nan"), float("inf"))):
        bad_num_resp = Response(
            response_id=f"resp.nonfinite_{idx}",
            attempt_id="att.phase6",
            item_id=beta_item.item_id,
            answer={"inputs": {"beta": non_finite}},
            answered_at=datetime.now(UTC),
        )
        nf_grade = grade_model_task(beta_item, bad_num_resp)
        assert nf_grade.correct is False, f"non-finite input {non_finite!r} must fail"

    # Also verify direct recompute_model_metrics handles invalid ValuationModel g >= WACC without raising.
    ko_props = dict(val_props)
    ko_props["wacc_pct"] = 6.0
    ko_props["terminal_growth_pct"] = 6.5
    broken_metrics = recompute_model_metrics("ValuationModel", ko_props)
    assert "value_per_share" not in broken_metrics


def test_all_ten_phase6_widget_schemas_validate_fixtures_and_typed_events() -> None:
    """Every Phase 6 widget validates its real fixture mount, rejects bad props, and validates typed events."""
    sample_events: dict[str, dict[str, object]] = {
        "StatementSorter": {
            "control": "place_item",
            "old_value": "unassigned",
            "new_value": "deferred_revenue->bs_liability",
            "output_snapshot": {
                "item_id": "deferred_revenue",
                "chosen_bucket_id": "bs_liability",
                "is_correct": True,
                "correct_count": 1,
                "placed_count": 1,
                "total_count": 7,
            },
        },
        "AccrualVsCash": {
            "control": "step_period",
            "old_value": 0,
            "new_value": 2,
            "output_snapshot": {
                "period_id": "q3",
                "period_index": 2,
                "cumulative_mode": False,
                "accrual_profit": -70.0,
                "net_cash_flow": 95.0,
                "timing_gap": -165.0,
            },
        },
        "RiskFreePicker": {
            "control": "country_select",
            "old_value": "India",
            "new_value": "Brazil",
            "output_snapshot": {
                "country": "Brazil",
                "currency": "BRL",
                "moodys_rating": "Ba1",
                "govt_bond_yield_pct": 13.2,
                "default_spread_pct": 2.13,
                "clean_risk_free_rate_pct": 11.07,
                "deduct_default_spread": True,
            },
        },
        "CountryRiskMap": {
            "control": "country_select",
            "old_value": "Brazil",
            "new_value": "India",
            "output_snapshot": {
                "country": "India",
                "moodys_rating": "Baa3",
                "mature_market_erp_pct": 4.23,
                "country_risk_premium_pct": 2.55,
                "revenue_exposure_pct": 100.0,
                "blended_erp_pct": 6.78,
            },
        },
        "CostOfEquityBuilder": {
            "control": "beta",
            "old_value": 1.18,
            "new_value": 1.15,
            "output_snapshot": {
                "risk_free_rate_pct": 4.25,
                "beta": 1.15,
                "equity_risk_premium_pct": 4.23,
                "risk_premium_component_pct": 4.8645,
                "cost_of_equity_pct": 9.1145,
            },
        },
        "CashFlowWaterfall": {
            "control": "capex_pct_of_revenue",
            "old_value": 5.51,
            "new_value": 8.0,
            "output_snapshot": {
                "ebit": 10084.18,
                "taxes_on_ebit": 2521.04,
                "after_tax_ebit": 7563.13,
                "net_reinvestment": 1967.64,
                "fcff": 5595.49,
                "fcff_margin_pct": 15.01,
                "reinvestment_rate_pct": 26.02,
            },
        },
        "ValuationModel": {
            "control": "terminal_growth_pct",
            "old_value": 2.5,
            "new_value": 3.0,
            "output_snapshot": {
                "valid_model": True,
                "pv_explicit_fcff": 31664.52,
                "pv_terminal_value": 140681.28,
                "operating_value": 172345.8,
                "equity_value": 140757.8,
                "value_per_share": 32.63,
                "current_market_price": 55.35,
                "gap_to_price_pct": -41.05,
                "terminal_share_pct": 81.63,
                "valuation_status": "overvalued",
            },
        },
        "SensitivityTornado": {
            "control": "shock_scale",
            "old_value": 1.0,
            "new_value": 1.5,
            "output_snapshot": {
                "base_value_per_share": 36.79,
                "top_driver_key": "wacc_pct",
                "top_driver_label": "WACC",
                "top_driver_swing_dollars": 24.5,
                "selected_driver_key": "wacc_pct",
                "selected_low_value": 26.1,
                "selected_high_value": 50.6,
                "shock_scale": 1.5,
            },
        },
        "MultiplesComparator": {
            "control": "metric_toggle",
            "old_value": "pe",
            "new_value": "ev_ebitda",
            "output_snapshot": {
                "metric": "ev_ebitda",
                "target_ticker": "KHC",
                "target_multiple": 9.1,
                "peer_median_multiple": 14.6,
                "peer_mean_multiple": 16.36,
                "target_peg_or_ev_adj": 4.14,
                "peer_median_adjusted": 2.35,
                "looks_cheap_raw": True,
                "looks_cheap_adjusted": False,
            },
        },
        "RatioDrilldown": {
            "control": "ratio_select",
            "old_value": "interest_coverage",
            "new_value": "operating_margin_pct",
            "output_snapshot": {
                "company_id": "netflix",
                "ratio_key": "operating_margin_pct",
                "base_value": 12.92,
                "stressed_value": 12.92,
                "stress_pct": 0.0,
                "in_danger_zone": False,
            },
        },
    }

    for name in PHASE6_WIDGETS:
        spec = get_widget_spec(name)
        fixture = spec.build_fixture()
        mount = WidgetMount(
            widget=name,
            props=fixture.model_dump(mode="json"),
            anchor="after_text",
            interactive=True,
            report_events=True,
        )
        validated = validate_mount(mount)
        assert validated.spec.name == name

        with pytest.raises(WidgetValidationError):
            validate_mount(WidgetMount(widget=name, props={"unexpected_junk_field": 123}, anchor="inline"))

        payload = sample_events[name]
        ev = validate_event(
            name,
            control=str(payload["control"]),
            old_value=payload["old_value"],
            new_value=payload["new_value"],
            output_snapshot=payload["output_snapshot"],  # type: ignore[arg-type]
        )
        assert ev.model_dump()["control"] == payload["control"]

        with pytest.raises(WidgetValidationError):
            validate_event(
                name,
                control="nonexistent_control_xyz",
                old_value=payload["old_value"],
                new_value=payload["new_value"],
                output_snapshot=payload["output_snapshot"],  # type: ignore[arg-type]
            )


def test_valuation_model_preset_switch_clears_prior_slider_overrides() -> None:
    """Switching ValuationModel preset drops earlier company overrides so they cannot bleed across presets."""
    from api.app import create_app
    from core.domain import LessonProgress
    from persistence.lessons import get_lesson_progress, merge_widget_state, upsert_lesson_progress

    app = create_app(":memory:")
    db = app.state.db
    try:
        session = app.state.catalog.get_session("session.5_20_private_company_valuation")
        beat_id = app.state.catalog.get_lesson("session.5_20_private_company_valuation").beats[0].beat_id
        now = datetime.now(UTC)
        upsert_lesson_progress(
            db,
            LessonProgress(
                user_id="learner_preset",
                session_id=session.session_id,
                current_beat_id=beat_id,
                widget_states={"ValuationModel": {"wacc_pct": 11.2, "revenue_growth_yr1_5_pct": 14.0}},
                updated_at=now,
            ),
        )
        merge_widget_state(
            db,
            user_id="learner_preset",
            session_id=session.session_id,
            widget="ValuationModel",
            control="preset_id",
            new_value="nvda_fy2025",
            output_snapshot={"value_per_share": 115.0},
        )
        prog = get_lesson_progress(db, user_id="learner_preset", session_id=session.session_id)
        assert prog is not None
        assert prog.widget_states["ValuationModel"] == {
            "preset_id": "nvda_fy2025",
            "_last_snapshot": {"value_per_share": 115.0},
        }
    finally:
        db.close()
