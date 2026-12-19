"""Unit, persistence, API, and schema-drift tests for the Phase 2 widget system (§6, §11, §14)."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

import scripts.generate_ts_types as ts_gen
from api.app import create_app
from core.domain import WidgetEvent, WidgetMount
from core.finance.tvm_bonds import discount_cash_flows, price_bond
from core.finance.wacc import compute_wacc
from core.loader import load_concept_graph, load_tracks
from persistence.db import Database
from persistence.migrator import apply_migrations
from persistence.seed import DEV_WIDGETS_BEAT_ID, DEV_WIDGETS_SESSION_ID, seed_baseline_rows
from persistence.widget_events import MissingSessionOrBeatError, list_widget_events, record_widget_event
from widgets.registry import (
    REGISTRY,
    UnknownWidgetError,
    WidgetValidationError,
    describe_catalog_for_agent,
    get_fixture_mounts,
    get_widget_spec,
    list_catalog,
    validate_event,
    validate_mount,
)
from widgets.schemas.bond_builder import build_fixture as build_bond_fixture
from widgets.schemas.bond_builder import compute_bond_snapshot
from widgets.schemas.statement_explorer import build_fixture as build_statement_fixture
from widgets.schemas.time_value_line import build_fixture as build_tvm_fixture
from widgets.schemas.time_value_line import compute_tvm_snapshot
from widgets.schemas.wacc_assembler import build_fixture as build_wacc_fixture
from widgets.schemas.wacc_assembler import compute_wacc_snapshot

EXPECTED_REGISTERED_WIDGETS = {
    "ClinicInvoice",
    "StatementExplorer",
    "StatementSorter",
    "AccrualVsCash",
    "TimeValueLine",
    "BondBuilder",
    "RiskFreePicker",
    "CountryRiskMap",
    "CostOfEquityBuilder",
    "WaccAssembler",
    "CashFlowWaterfall",
    "ValuationModel",
    "SensitivityTornado",
    "MultiplesComparator",
    "RatioDrilldown",
    "ConceptMap",
}


def test_registry_discovers_all_phase2_widgets_and_real_fixtures() -> None:
    """All registered widgets expose schemas, real data fixtures, and zero placeholder text (§6.1.4, §15)."""
    assert EXPECTED_REGISTERED_WIDGETS.issubset(set(REGISTRY.keys()))

    catalog = list_catalog()
    assert {w.name for w in catalog} == set(REGISTRY.keys())
    for widget in catalog:
        assert widget.title
        assert widget.teaches
        assert widget.props_schema.get("properties")
        assert widget.event_schema.get("properties")

    agent_catalog = describe_catalog_for_agent()
    for name in EXPECTED_REGISTERED_WIDGETS:
        assert name in agent_catalog

    fixtures = get_fixture_mounts()
    assert len(fixtures) == len(REGISTRY)
    assert {mount.widget for mount in fixtures} == set(REGISTRY.keys())
    banned_placeholder = re.compile(r"\b(foo|bar|baz|lorem ipsum|acme corp)\b", re.IGNORECASE)
    for mount in fixtures:
        serialized = json.dumps(mount.model_dump(mode="json"))
        assert not banned_placeholder.search(serialized), f"Placeholder text found in {mount.widget}"


def test_statement_explorer_fixture_links_resolve_cleanly() -> None:
    """Every cross-statement flows_to target in StatementExplorer points to a real statement & row."""
    fixture = build_statement_fixture()
    tickers = {c.ticker for c in fixture.companies}
    assert {"KO", "NFLX", "PTON"}.issubset(tickers)

    for company in fixture.companies:
        row_lookup = {f"{stmt.id}.{row.key}" for stmt in company.statements for row in stmt.rows}
        assert {stmt.id for stmt in company.statements} == {
            "income_statement",
            "balance_sheet",
            "cash_flow",
        }
        for stmt in company.statements:
            for row in stmt.rows:
                for target in row.flows_to:
                    assert target in row_lookup, f"{company.company_id}: broken link {target}"


def test_widget_snapshots_match_core_finance_math() -> None:
    """Widget snapshot helpers execute exact deterministic core/finance arithmetic (§7.5)."""
    tvm = build_tvm_fixture()
    tvm_snap = compute_tvm_snapshot(
        annual_cash_flow=tvm.annual_cash_flow,
        discount_rate_pct=tvm.discount_rate_pct,
        horizon_years=tvm.horizon_years,
    )
    expected_pv, rows = discount_cash_flows([tvm.annual_cash_flow] * tvm.horizon_years, tvm.discount_rate_pct)
    assert tvm_snap.present_value_total == expected_pv
    assert tvm_snap.final_year_pv == rows[-1].present_value

    bond = build_bond_fixture()
    bond_snap = compute_bond_snapshot(
        face_value=bond.face_value,
        coupon_rate_pct=bond.coupon_rate_pct,
        maturity_years=bond.maturity_years,
        yield_pct=bond.yield_pct,
    )
    expected_bond = price_bond(
        face_value=bond.face_value,
        coupon_rate_pct=bond.coupon_rate_pct,
        maturity_years=bond.maturity_years,
        yield_pct=bond.yield_pct,
    )
    assert bond_snap.price == expected_bond.price
    assert bond_snap.pricing_status == "premium"
    assert bond_snap.price_if_yield_up_1pct < bond_snap.price

    wacc = build_wacc_fixture()
    wacc_snap = compute_wacc_snapshot(
        risk_free_rate_pct=wacc.risk_free_rate_pct,
        beta=wacc.beta,
        equity_risk_premium_pct=wacc.equity_risk_premium_pct,
        pre_tax_cost_of_debt_pct=wacc.pre_tax_cost_of_debt_pct,
        tax_rate_pct=wacc.tax_rate_pct,
        debt_weight_pct=wacc.debt_weight_pct,
    )
    expected_wacc = compute_wacc(
        risk_free_rate_pct=wacc.risk_free_rate_pct,
        beta=wacc.beta,
        equity_risk_premium_pct=wacc.equity_risk_premium_pct,
        pre_tax_cost_of_debt_pct=wacc.pre_tax_cost_of_debt_pct,
        tax_rate_pct=wacc.tax_rate_pct,
        debt_weight_pct=wacc.debt_weight_pct,
    )
    assert wacc_snap.wacc_pct == expected_wacc.wacc_pct
    assert wacc_snap.cost_of_equity_pct == expected_wacc.cost_of_equity_pct
    assert wacc_snap.tax_shield_benefit_pct == round(
        expected_wacc.pre_tax_cost_of_debt_pct - expected_wacc.after_tax_cost_of_debt_pct,
        4,
    )


def test_server_side_mount_and_event_validation() -> None:
    """validate_mount and validate_event reject unknown widgets and bad payloads loudly (§6.4, §6.5)."""
    with pytest.raises(UnknownWidgetError):
        get_widget_spec("MissingWidget")

    with pytest.raises(UnknownWidgetError):
        validate_mount(WidgetMount(widget="MissingWidget", props={}))

    wacc_mount = WidgetMount(widget="WaccAssembler", props=build_wacc_fixture().model_dump(mode="json"))
    validated = validate_mount(wacc_mount)
    assert validated.mount.widget == "WaccAssembler"

    bad_props = build_wacc_fixture().model_dump(mode="json")
    bad_props["debt_weight_pct"] = 140.0
    bad_props["unexpected_key"] = True
    with pytest.raises(WidgetValidationError) as exc_info:
        validate_mount(WidgetMount(widget="WaccAssembler", props=bad_props))
    joined = "\n".join(exc_info.value.errors)
    assert "debt_weight_pct" in joined
    assert "unexpected_key" in joined

    valid_evt = validate_event(
        "WaccAssembler",
        control="debt_weight_pct",
        old_value=18.0,
        new_value=30.0,
        output_snapshot=compute_wacc_snapshot(
            risk_free_rate_pct=4.25,
            beta=0.65,
            equity_risk_premium_pct=4.23,
            pre_tax_cost_of_debt_pct=5.1,
            tax_rate_pct=25.0,
            debt_weight_pct=30.0,
        ).model_dump(mode="json"),
    )
    assert valid_evt.model_dump()["control"] == "debt_weight_pct"

    with pytest.raises(WidgetValidationError):
        validate_event(
            "WaccAssembler",
            control="not_a_real_control",
            old_value=1,
            new_value=2,
            output_snapshot={},
        )


def test_widget_events_sql_persistence_and_fk_guard() -> None:
    """record_widget_event enforces session/beat FKs and round-trips typed events in SQLite."""
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, load_tracks(), load_concept_graph())

        snap = compute_bond_snapshot(
            face_value=1000.0,
            coupon_rate_pct=4.5,
            maturity_years=10,
            yield_pct=5.25,
        )
        event = WidgetEvent(
            event_id="wevt_test_001",
            user_id="learner_test",
            session_id=DEV_WIDGETS_SESSION_ID,
            beat_id=DEV_WIDGETS_BEAT_ID,
            widget="BondBuilder",
            control="yield_pct",
            old_value=4.25,
            new_value=5.25,
            output_snapshot=snap.model_dump(mode="json"),
            recorded_at=datetime.now(UTC),
        )
        saved = record_widget_event(db, event)
        assert saved.event_id == "wevt_test_001"

        rows = list_widget_events(db, user_id="learner_test", widget="BondBuilder", limit=5)
        assert len(rows) == 1
        assert rows[0].control == "yield_pct"
        assert rows[0].output_snapshot["pricing_status"] == "discount"

        bad_event = event.model_copy(update={"event_id": "wevt_bad", "beat_id": "beat.does_not_exist"})
        with pytest.raises(MissingSessionOrBeatError):
            record_widget_event(db, bad_event)
    finally:
        db.close()


def test_widget_api_and_dev_fixtures_endpoints(monkeypatch: pytest.MonkeyPatch) -> None:
    """FastAPI /api/widgets/* and /api/dev/widgets/fixtures work end to end against SQLite."""
    monkeypatch.setenv("DATABASE_URL", "sqlite:///:memory:")
    app = create_app()
    with TestClient(app) as client:
        cat_res = client.get("/api/widgets/catalog")
        assert cat_res.status_code == 200
        cat_body = cat_res.json()
        assert {w["name"] for w in cat_body["widgets"]} == EXPECTED_REGISTERED_WIDGETS

        fix_res = client.get("/api/dev/widgets/fixtures")
        assert fix_res.status_code == 200
        fix_body = fix_res.json()
        assert fix_body["default_session_id"] == DEV_WIDGETS_SESSION_ID
        assert fix_body["default_beat_id"] == DEV_WIDGETS_BEAT_ID
        assert len(fix_body["widgets"]) == len(EXPECTED_REGISTERED_WIDGETS)

        # Validate good mount
        tvm_mount = next(
            item["fixture_mount"] for item in fix_body["widgets"] if item["spec"]["name"] == "TimeValueLine"
        )
        ok_val = client.post("/api/widgets/validate", json=tvm_mount)
        assert ok_val.status_code == 200
        assert ok_val.json()["valid"] is True

        # Validate unknown widget & invalid props cleanly without 500
        unk_val = client.post("/api/widgets/validate", json={"widget": "NopeWidget", "props": {}})
        assert unk_val.status_code == 200
        assert unk_val.json()["valid"] is False
        assert unk_val.json()["errors"]

        bad_val = client.post(
            "/api/widgets/validate",
            json={"widget": "TimeValueLine", "props": {"title": "Missing everything else"}},
        )
        assert bad_val.status_code == 200
        assert bad_val.json()["valid"] is False
        assert any("annual_cash_flow" in err for err in bad_val.json()["errors"])

        # Post valid typed widget events for all 4 widgets
        event_payloads: list[dict[str, Any]] = [
            {
                "session_id": DEV_WIDGETS_SESSION_ID,
                "beat_id": DEV_WIDGETS_BEAT_ID,
                "widget": "StatementExplorer",
                "control": "company_select",
                "old_value": "coca_cola",
                "new_value": "netflix",
                "output_snapshot": {
                    "company_id": "netflix",
                    "statement_id": "income_statement",
                    "selected_row_key": "net_income",
                    "linked_targets": ["cash_flow.net_income_cf"],
                },
            },
            {
                "session_id": DEV_WIDGETS_SESSION_ID,
                "beat_id": DEV_WIDGETS_BEAT_ID,
                "widget": "TimeValueLine",
                "control": "discount_rate_pct",
                "old_value": 8.5,
                "new_value": 10.0,
                "output_snapshot": compute_tvm_snapshot(
                    annual_cash_flow=120000.0,
                    discount_rate_pct=10.0,
                    horizon_years=10,
                ).model_dump(mode="json"),
            },
            {
                "session_id": DEV_WIDGETS_SESSION_ID,
                "beat_id": DEV_WIDGETS_BEAT_ID,
                "widget": "BondBuilder",
                "control": "yield_pct",
                "old_value": 4.25,
                "new_value": 5.5,
                "output_snapshot": compute_bond_snapshot(
                    face_value=1000.0,
                    coupon_rate_pct=4.5,
                    maturity_years=10,
                    yield_pct=5.5,
                ).model_dump(mode="json"),
            },
            {
                "session_id": DEV_WIDGETS_SESSION_ID,
                "beat_id": DEV_WIDGETS_BEAT_ID,
                "widget": "WaccAssembler",
                "control": "debt_weight_pct",
                "old_value": 18.0,
                "new_value": 35.0,
                "output_snapshot": compute_wacc_snapshot(
                    risk_free_rate_pct=4.25,
                    beta=0.65,
                    equity_risk_premium_pct=4.23,
                    pre_tax_cost_of_debt_pct=5.1,
                    tax_rate_pct=25.0,
                    debt_weight_pct=35.0,
                ).model_dump(mode="json"),
            },
            {
                "session_id": DEV_WIDGETS_SESSION_ID,
                "beat_id": DEV_WIDGETS_BEAT_ID,
                "widget": "ConceptMap",
                "control": "select_concept",
                "old_value": "concept.wacc",
                "new_value": "concept.risk_free_rate",
                "output_snapshot": {
                    "selected_concept_id": "concept.risk_free_rate",
                    "selected_status": "working",
                    "selected_level": "working",
                    "needs_resurfacing": False,
                    "prerequisite_count": 2,
                    "dependent_count": 3,
                    "visible_node_count": 24,
                    "cross_track_only": False,
                },
            },
        ]
        for payload in event_payloads:
            res = client.post("/api/widgets/events", json=payload, headers={"x-learner-id": "doctor_jane"})
            assert res.status_code == 201, res.text
            assert res.json()["event"]["user_id"] == "doctor_jane"

        # Invalid event control rejected with 422
        bad_evt = client.post(
            "/api/widgets/events",
            json={
                "session_id": DEV_WIDGETS_SESSION_ID,
                "beat_id": DEV_WIDGETS_BEAT_ID,
                "widget": "WaccAssembler",
                "control": "made_up_slider",
                "old_value": 1.0,
                "new_value": 2.0,
                "output_snapshot": {},
            },
        )
        assert bad_evt.status_code == 422

        # Unknown widget rejected with 404
        unk_evt = client.post(
            "/api/widgets/events",
            json={
                "session_id": DEV_WIDGETS_SESSION_ID,
                "beat_id": DEV_WIDGETS_BEAT_ID,
                "widget": "GhostWidget",
                "control": "x",
                "old_value": 1,
                "new_value": 2,
                "output_snapshot": {},
            },
        )
        assert unk_evt.status_code == 404

        # Missing beat rejected with 404
        bad_beat = client.post(
            "/api/widgets/events",
            json={**event_payloads[0], "beat_id": "beat.missing"},
        )
        assert bad_beat.status_code == 404

        # GET /api/widgets/events scopes strictly to the authenticated learner
        list_res = client.get(
            f"/api/widgets/events?session_id={DEV_WIDGETS_SESSION_ID}&limit=10",
            headers={"x-learner-id": "doctor_jane"},
        )
        assert list_res.status_code == 200
        returned = list_res.json()["events"]
        assert len(returned) == len(event_payloads)
        assert {e["widget"] for e in returned} == {p["widget"] for p in event_payloads}

        other_res = client.get(
            f"/api/widgets/events?session_id={DEV_WIDGETS_SESSION_ID}&limit=10",
            headers={"x-learner-id": "other_learner"},
        )
        assert other_res.status_code == 200
        assert other_res.json()["events"] == []


def test_schema_drift_breaks_codegen_check_loudly(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Modifying a widget contract without regenerating TS breaks --check with non-zero exit (§6.2, §14)."""
    monkeypatch.setattr(ts_gen, "ROOT", tmp_path)
    monkeypatch.setattr("sys.argv", ["generate_ts_types.py"])
    assert ts_gen.main() == 0

    monkeypatch.setattr("sys.argv", ["generate_ts_types.py", "--check"])
    assert ts_gen.main() == 0

    # Simulate stale frontend widget types after a Python schema edit
    widgets_ts = tmp_path / "web" / "src" / "generated" / "widgets.ts"
    stale = widgets_ts.read_text(encoding="utf-8").replace(
        "debt_weight_pct: number;",
        "debt_weight_pct_renamed: number;",
    )
    widgets_ts.write_text(stale, encoding="utf-8")

    assert ts_gen.main() == 1


def test_widget_levels_hints_allowed_guard_and_sorter_persistence() -> None:
    """Step 7: catalog exposes level/interaction_hint, validator enforces allowed_widgets + mount sticky fallback, sorter persists placements."""
    from pydantic_ai import ModelRetry

    from agent.tutor_types import TutorDeps
    from agent.tutor_validation import validate_tutor_turn
    from core.domain import Beat, LessonProgress, Paragraph, TutorTurn
    from core.loader import load_curriculum
    from persistence.lessons import get_lesson_progress, merge_widget_state, upsert_lesson_progress
    from persistence.mastery_repo import MasteryRepository
    from retrieval.adapters.local_embeddings import LocalHashEmbeddings
    from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
    from retrieval.service import RetrievalService

    catalog_text = describe_catalog_for_agent(["StatementSorter", "AccrualVsCash"])
    assert "StatementSorter [L2]" in catalog_text
    assert "How learner interacts:" in catalog_text
    assert "ValuationModel" not in catalog_text

    # StatementSorter placement accumulation + reset in persistence
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, load_tracks(), load_concept_graph())
        upsert_lesson_progress(
            db,
            LessonProgress(
                user_id="learner_sorter",
                session_id=DEV_WIDGETS_SESSION_ID,
                current_beat_id=DEV_WIDGETS_BEAT_ID,
                updated_at=datetime.now(UTC),
            ),
        )
        merge_widget_state(
            db,
            user_id="learner_sorter",
            session_id=DEV_WIDGETS_SESSION_ID,
            widget="StatementSorter",
            control="place_item",
            new_value="deferred_rev:bs_liability",
            output_snapshot={"placed_count": 1},
        )
        merge_widget_state(
            db,
            user_id="learner_sorter",
            session_id=DEV_WIDGETS_SESSION_ID,
            widget="StatementSorter",
            control="place_item",
            new_value="capex_line:cf_investing",
            output_snapshot={"placed_count": 2},
        )
        prog = get_lesson_progress(db, user_id="learner_sorter", session_id=DEV_WIDGETS_SESSION_ID)
        assert prog is not None
        assert prog.widget_states["StatementSorter"]["initial_placements"] == {
            "deferred_rev": "bs_liability",
            "capex_line": "cf_investing",
        }
        merge_widget_state(
            db,
            user_id="learner_sorter",
            session_id=DEV_WIDGETS_SESSION_ID,
            widget="StatementSorter",
            control="reset",
            new_value="reset",
            output_snapshot={"placed_count": 0},
        )
        prog_after = get_lesson_progress(db, user_id="learner_sorter", session_id=DEV_WIDGETS_SESSION_ID)
        assert prog_after is not None
        assert prog_after.widget_states["StatementSorter"]["initial_placements"] == {}

        # Validator enforces allowed_widgets and preserves previous_step_mounts on empty mount: []
        cur = load_curriculum()
        sess = cur.get_session("session.1_00_preview")
        beat = Beat(
            beat_id="beat.test_allowed",
            session_id=sess.session_id,
            order=2,
            title="Test Allowed",
            concept_id="concept.accrual_vs_cash",
            paragraphs=[Paragraph(text="Step text.")],
            allowed_widgets=["AccrualVsCash"],
            widgets=[WidgetMount(widget="AccrualVsCash", props={})],
        )
        retrieval = RetrievalService(
            embeddings=LocalHashEmbeddings(),
            store=InMemoryVectorStore(),
            reranker=LexicalHybridReranker(),
            db=db,
        )
        deps = TutorDeps(
            user_id="learner_sorter",
            session=sess,
            beat=beat,
            retrieval=retrieval,
            concept_graph=cur.concept_graph,
            mastery_store=MasteryRepository(db),
            active_concept_id="concept.accrual_vs_cash",
            user_action="message",
            previous_step_mounts=[WidgetMount(widget="AccrualVsCash", props={})],
        )
        disallowed_turn = TutorTurn(
            say=[Paragraph(text="Here is a model.")],
            mount=[WidgetMount(widget="ValuationModel", props={})],
        )
        with pytest.raises(ModelRetry, match="not allowed"):
            validate_tutor_turn(deps, disallowed_turn, final_attempt=False)

        # Empty mount on follow-up preserves previous_step_mounts (T6)
        followup_turn = TutorTurn(say=[Paragraph(text="Here is a quick analogy.")], mount=[])
        preserved = validate_tutor_turn(deps, followup_turn, final_attempt=False)
        assert len(preserved.mount) == 1
        assert preserved.mount[0].widget == "AccrualVsCash"
    finally:
        db.close()


def test_clinic_invoice_snapshot_reconciles_assets_and_equity() -> None:
    """ClinicInvoice keeps profit fixed while cash & customer receivables shift and Assets == Equity."""
    from widgets.schemas.clinic_invoice import build_fixture, compute_clinic_invoice_snapshot

    fixture = build_fixture()
    unpaid = compute_clinic_invoice_snapshot(fixture, paid=False)
    paid = compute_clinic_invoice_snapshot(fixture, paid=True)

    assert unpaid.profit == 18000.0
    assert unpaid.ending_cash == 83000.0
    assert unpaid.customer_owes == 20000.0
    assert unpaid.equipment_bought == 15000.0
    assert unpaid.total_assets == unpaid.owner_equity == 118000.0

    assert paid.profit == 18000.0
    assert paid.ending_cash == 103000.0
    assert paid.customer_owes == 0.0
    assert paid.equipment_bought == 15000.0
    assert paid.total_assets == paid.owner_equity == 118000.0

    ev = validate_event(
        "ClinicInvoice",
        control="payment_timing",
        old_value=False,
        new_value=True,
        output_snapshot=paid.model_dump(mode="json"),
    )
    assert ev.control == "payment_timing"


def test_record_widget_event_atomically_merges_controls_without_clobbering_beat_progress() -> None:
    """DEF-0007: record_widget_event updates widget_states_json in the same transaction without clobbering beat fields."""
    from core.domain import LessonProgress
    from persistence.lessons import get_lesson_progress, upsert_lesson_progress

    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, load_tracks(), load_concept_graph())
        upsert_lesson_progress(
            db,
            LessonProgress(
                user_id="learner_atomic",
                session_id=DEV_WIDGETS_SESSION_ID,
                current_beat_id=DEV_WIDGETS_BEAT_ID,
                completed_beat_ids=[DEV_WIDGETS_BEAT_ID],
                widget_states={"WaccAssembler": {"beta": 0.65}},
                updated_at=datetime.now(UTC),
            ),
        )
        now = datetime.now(UTC)
        ev1 = WidgetEvent(
            event_id="wevt_atomic_1",
            user_id="learner_atomic",
            session_id=DEV_WIDGETS_SESSION_ID,
            beat_id=DEV_WIDGETS_BEAT_ID,
            widget="WaccAssembler",
            control="debt_weight_pct",
            old_value=18.0,
            new_value=32.0,
            output_snapshot={"wacc_pct": 6.1},
            recorded_at=now,
        )
        ev2 = WidgetEvent(
            event_id="wevt_atomic_2",
            user_id="learner_atomic",
            session_id=DEV_WIDGETS_SESSION_ID,
            beat_id=DEV_WIDGETS_BEAT_ID,
            widget="WaccAssembler",
            control="tax_rate_pct",
            old_value=25.0,
            new_value=21.0,
            output_snapshot={"wacc_pct": 6.3},
            recorded_at=now,
        )
        record_widget_event(db, ev1)
        record_widget_event(db, ev2)

        prog = get_lesson_progress(db, user_id="learner_atomic", session_id=DEV_WIDGETS_SESSION_ID)
        assert prog is not None
        assert prog.current_beat_id == DEV_WIDGETS_BEAT_ID
        assert prog.completed_beat_ids == [DEV_WIDGETS_BEAT_ID]
        assert prog.widget_states["WaccAssembler"] == {
            "beta": 0.65,
            "debt_weight_pct": 32.0,
            "tax_rate_pct": 21.0,
            "_last_snapshot": {"wacc_pct": 6.3},
        }
    finally:
        db.close()
