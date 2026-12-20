"""Regression tests for Wave-1 Visuals & Spec Audit fixes (B1, H2, H5)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from core.domain import ChartSeries, DecisionPrompt, EquationBar, VisualSurfaceSnapshot
from visuals import build_macro_snapshot, validate_snapshot
from visuals.builders.company_data import CLEANUP_BASELINES, STATEMENT_BASELINES
from visuals.builders.lab_data import LAB_COMPANIES

_DATASETS_DIR = Path(__file__).resolve().parents[1] / "content" / "datasets"
_REAL_STATEMENTS = json.loads((_DATASETS_DIR / "real_statements.json").read_text(encoding="utf-8"))
_LAB_LIBRARY = json.loads((_DATASETS_DIR / "real_world_lab_library.json").read_text(encoding="utf-8"))


def _dm(snap: VisualSurfaceSnapshot) -> dict[str, object]:
    return {entry.path: entry.value for entry in snap.data_model}


def test_company_data_cleanup_baselines_match_frozen_datasets_with_zero_fabricated_leases() -> None:
    exhibits = _REAL_STATEMENTS["adjustments_exhibits"]
    jwn_ex = exhibits["nordstrom_post_asc842_leases"]
    jwn = CLEANUP_BASELINES["JWN"]
    assert jwn.lease_commitments == tuple(float(v) for v in jwn_ex["annual_commitments"])
    assert jwn.lease_commitments == (333.0, 353.0, 327.0, 300.0, 252.0)
    assert jwn.thereafter_commitment == float(jwn_ex["thereafter_commitment"]) == 1136.0
    assert jwn.reported_lease_liability == float(jwn_ex["reported_operating_lease_liability"]) == 2119.0
    assert jwn.default_cost_of_debt_pct == float(jwn_ex["pre_tax_cost_of_debt_pct"]) == 4.7

    nvda_raw = next(c for c in _LAB_LIBRARY["companies"] if c["ticker"] == "NVDA")
    nvda_ls = nvda_raw["lease_schedule"]
    nvda = CLEANUP_BASELINES["NVDA"]
    assert nvda.lease_commitments == tuple(float(v) for v in nvda_ls["y1_to_y5_commitments"])
    assert nvda.lease_commitments == (493.0, 485.0, 457.0, 381.0, 314.0)
    assert nvda.thereafter_commitment == float(nvda_ls["thereafter_commitment"]) == 1494.0
    assert nvda.reported_lease_liability == float(nvda_ls["reported_operating_lease_pv"]) == 2944.0
    assert nvda.default_cost_of_debt_pct == float(nvda_ls["discount_rate_pct"]) == 4.38

    # AMGN exhibit models 10-yr R&D capitalization only (zero fabricated leases).
    amgn = CLEANUP_BASELINES["AMGN"]
    assert amgn.lease_commitments == ()
    assert amgn.thereafter_commitment == 0.0
    assert amgn.reported_lease_liability == 0.0

    for post_asc842 in (True, False):
        snap = build_macro_snapshot(
            "accounting_cleanup",
            {"company": "AMGN", "amort_life": 10, "post_asc842": post_asc842},
        )
        validate_snapshot(snap)
        dm = _dm(snap)
        assert dm["/computed/lease_pv"] == 0.0
        assert dm["/computed/lease_ebit_uplift"] == 0.0
        assert dm["/computed/combined_adjusted_ebit"] == 6929.9
        assert dm["/computed/adjusted_debt"] == 9784.0


def test_company_data_three_statements_match_real_statements_including_peloton_mezzanine() -> None:
    # Zero fabricated imputed lease interest on FY2019 three-statement baselines.
    for ticker, base in STATEMENT_BASELINES.items():
        assert base.lease_imputed_interest == 0.0, f"{ticker} has fabricated lease_imputed_interest"

    # Peloton FY2019 Form S-1: Book Equity is -$538.6M with $941.1M Mezzanine Preferred.
    pton = build_macro_snapshot("three_statements", {"company": "PTON"})
    validate_snapshot(pton)
    dm_pton = _dm(pton)
    assert dm_pton["/computed/revenue"] == 915.0
    assert dm_pton["/computed/total_assets"] == 864.5
    assert dm_pton["/computed/total_liabilities"] == 462.0
    assert dm_pton["/computed/mezzanine_equity"] == 941.1
    assert dm_pton["/computed/book_equity"] == -538.6
    assert dm_pton["/computed/cash"] == 378.1
    assert dm_pton["/computed/operating_cash_flow"] == -108.6
    assert dm_pton["/computed/free_cash_flow"] == -191.6
    assert dm_pton["/computed/bs_balanced"] is True

    eq_bars = [c for c in pton.components if isinstance(c, EquationBar)]
    assert len(eq_bars) == 1
    assert [t.label for t in eq_bars[0].right_terms] == [
        "Total Liabilities",
        "Mezzanine Preferred",
        "Book Equity",
    ]

    # Coca-Cola FY2019 Form 10-K exact IS/BS/CF reconciliation.
    ko = build_macro_snapshot("three_statements", {"company": "KO"})
    validate_snapshot(ko)
    dm_ko = _dm(ko)
    assert dm_ko["/computed/revenue"] == 37266.0
    assert dm_ko["/computed/operating_income"] == 10086.0
    assert dm_ko["/computed/net_income"] == 8985.0
    assert dm_ko["/computed/operating_cash_flow"] == 10471.0
    assert dm_ko["/computed/free_cash_flow"] == 8417.0
    assert dm_ko["/computed/cash"] == 11175.0
    assert dm_ko["/computed/total_assets"] == 86381.0
    assert dm_ko["/computed/total_liabilities"] == 65283.0
    assert dm_ko["/computed/book_equity"] == 21098.0
    assert dm_ko["/computed/bs_balanced"] is True

    # Netflix FY2019 Form 10-K ($K scaled to $M) exact reconciliation.
    nflx = build_macro_snapshot("three_statements", {"company": "NFLX"})
    validate_snapshot(nflx)
    dm_nx = _dm(nflx)
    assert dm_nx["/computed/revenue"] == 20156.45
    assert dm_nx["/computed/operating_income"] == 2604.25
    assert dm_nx["/computed/net_income"] == 1866.92
    assert dm_nx["/computed/operating_cash_flow"] == -2887.32
    assert dm_nx["/computed/total_assets"] == 33975.71
    assert dm_nx["/computed/total_liabilities"] == 26393.56
    assert dm_nx["/computed/book_equity"] == 7582.16
    assert dm_nx["/computed/bs_balanced"] is True


@pytest.mark.parametrize(
    ("raw_lab_id", "canonical_lab_id", "expected_short"),
    [
        ("lab.1_1", "lab.1_1", "Lab 1.1"),
        ("lab_1_1", "lab.1_1", "Lab 1.1"),
        ("lab.1_2", "lab.1_2", "Lab 1.2"),
        ("lab_1_2", "lab.1_2", "Lab 1.2"),
    ],
)
def test_lab_workspace_accepts_canonical_and_legacy_lab_ids(
    raw_lab_id: str,
    canonical_lab_id: str,
    expected_short: str,
) -> None:
    snap = build_macro_snapshot("lab_workspace", {"lab_id": raw_lab_id, "company": "COST"})
    validate_snapshot(snap)
    dm = _dm(snap)
    assert dm["/inputs/lab_id"] == canonical_lab_id
    assert snap.surface_id == f"surf.{canonical_lab_id}_cost"
    decisions = [c for c in snap.components if isinstance(c, DecisionPrompt)]
    assert len(decisions) == 1
    assert expected_short in decisions[0].prompt


def test_lab_workspace_waterfall_bridges_deltas_and_subtotals_without_double_stacking() -> None:
    for ticker in LAB_COMPANIES:
        for preset in ("Base Filing", "Downside -20%"):
            snap = build_macro_snapshot(
                "lab_workspace",
                {"lab_id": "lab.1_1", "company": ticker, "scenario_preset": preset},
            )
            validate_snapshot(snap)
            dm = _dm(snap)
            charts = [c for c in snap.components if isinstance(c, ChartSeries) and c.chart_mode == "waterfall"]
            assert len(charts) == 1
            pts = charts[0].points

            assert [p.series for p in pts] == [
                "total",
                "delta",
                "subtotal",
                "delta",
                "subtotal",
                "delta",
                "total",
            ]

            # Simulate chartGeometry.ts computeWaterfallSteps semantics to verify exact bridging.
            running = 0.0
            for idx, pt in enumerate(pts):
                val = float(dm[pt.value.path])  # type: ignore[arg-type]
                tag = (pt.series or "").lower()
                if idx == 0 or tag in ("total", "subtotal", "anchor", "start"):
                    if idx > 0:
                        assert val == pytest.approx(running, abs=0.02), (
                            f"{ticker} ({preset}) subtotal {pt.label!r} mismatch: {val} vs running {running}"
                        )
                    running = val
                else:
                    running = round(running + val, 2)

            assert running == pytest.approx(float(dm["/computed/fcf_ex_sbc"]), abs=0.02)  # type: ignore[arg-type]
