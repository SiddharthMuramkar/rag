"""Deterministic Layer A numeric integrity checks backed by stdlib core/finance calculators."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from core.finance.adjustments import compute_lease_capitalization, compute_rd_capitalization
from core.finance.lab_checks import compute_lab1_1_cash_check, compute_lab1_2_screen
from eval.v2_tutor_benchmark.report_schemas import LayerAFailure
from eval.v2_tutor_benchmark.schemas import MathCalculatorKind, MathCheckSpec

_REPO_ROOT = Path(__file__).resolve().parents[2]
_NUM_TOKEN_RE = re.compile(r"(?<![A-Za-z0-9])\$?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)([MBKmbk%x])?(?![A-Za-z0-9])")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")

UnitKind = Literal["money", "pct", "multiple"]


@dataclass(frozen=True)
class MetricExpectation:
    """One stdlib-computed metric anchored to a company/exhibit and unit kind."""

    label: str
    value: float
    unit_kind: UnitKind


_COMPANY_ANCHORS: dict[MathCalculatorKind, tuple[str, ...]] = {
    "amgen_rd_capitalization": ("amgen", "r&d", "research asset"),
    "nordstrom_post_asc842_leases": ("nordstrom", "asc 842", "lease"),
    "costco_lab1_1_cash": ("costco", "cost", "membership"),
    "chipotle_lab1_2_leases": ("chipotle", "cmg", "basis b"),
}


@lru_cache(maxsize=1)
def _load_real_statements() -> dict[str, dict[str, Any]]:
    path = _REPO_ROOT / "content" / "datasets" / "real_statements.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    return dict(data.get("adjustments_exhibits", {}))


@lru_cache(maxsize=1)
def _load_lab_companies() -> dict[str, dict[str, Any]]:
    path = _REPO_ROOT / "content" / "datasets" / "real_world_lab_library.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    return {str(c["ticker"]): c for c in data.get("companies", [])}


def _compute_ground_truth(calculator: MathCalculatorKind) -> list[MetricExpectation]:
    """Run stdlib core/finance calculators on real exhibit/filing inputs to derive authoritative values."""
    if calculator == "amgen_rd_capitalization":
        ex = _load_real_statements()["amgen_rd_capitalization"]
        rd_res = compute_rd_capitalization(
            current_rd=float(ex["current_rd"]),
            past_rd_by_year=[float(v) for v in ex["past_rd_oldest_first"]],
            amort_life=int(ex["amort_life"]),
            stated_ebit=float(ex["stated_ebit"]),
            stated_book_equity=float(ex["stated_book_equity"]),
        )
        return [
            MetricExpectation("research asset", rd_res.unamortized_research_asset, "money"),
            MetricExpectation("amortization", rd_res.current_amortization, "money"),
            MetricExpectation("adjusted ebit", rd_res.adjusted_ebit, "money"),
            MetricExpectation("adjusted book equity", rd_res.adjusted_book_equity, "money"),
        ]

    if calculator == "nordstrom_post_asc842_leases":
        ex = _load_real_statements()["nordstrom_post_asc842_leases"]
        lease_res = compute_lease_capitalization(
            annual_commitments=[float(v) for v in ex["annual_commitments"]],
            thereafter_commitment=float(ex["thereafter_commitment"]),
            pre_tax_cost_of_debt_pct=float(ex["pre_tax_cost_of_debt_pct"]),
            stated_debt=float(ex["stated_debt_incl_leases"]),
            stated_ebit=float(ex["stated_ebit"]),
            post_asc842=True,
            reported_operating_lease_liability=float(ex["reported_operating_lease_liability"]),
            stated_debt_includes_operating_leases=True,
        )
        return [
            MetricExpectation("adjusted debt", lease_res.adjusted_debt, "money"),
            MetricExpectation("imputed lease interest", lease_res.imputed_interest, "money"),
            MetricExpectation("adjusted ebit", lease_res.adjusted_ebit, "money"),
        ]

    companies = _load_lab_companies()
    if calculator == "costco_lab1_1_cash":
        cost = companies["COST"]
        cf = cost["cash_flows"][-1]
        bs = cost["balance_sheets"][-1]
        cash_res = compute_lab1_1_cash_check(
            net_income=float(cf["net_income"]),
            operating_cash_flow=float(cf["operating_cash_flow"]),
            capex=float(cf["capex"]),
            dividends=float(cf["dividends_paid"]),
            buybacks=float(cf["buybacks"]),
            bs_cash=float(bs["cash"]),
            bs_restricted_cash=float(bs["restricted_cash"]),
            cf_ending_cash_and_restricted=float(cf["ending_cash_and_restricted"]),
        )
        return [
            MetricExpectation("operating cash flow", cash_res.operating_cash_flow, "money"),
            MetricExpectation("free cash flow", cash_res.headline_fcf, "money"),
            MetricExpectation("ocf to net income", cash_res.ocf_to_ni_pct or 0.0, "pct"),
        ]

    cmg = companies["CMG"]
    inc = cmg["income_statements"][-1]
    bs = cmg["balance_sheets"][-1]
    cf = cmg["cash_flows"][-1]
    lease = cmg["lease_schedule"]
    screen = compute_lab1_2_screen(
        revenue=float(inc["revenue"]),
        ebit=float(inc["ebit"]),
        net_income=float(inc["net_income_parent"]),
        depreciation=float(cf["depreciation_amortization"]),
        interest_expense=float(inc["interest_expense_is"]),
        tax_rate=float(inc["effective_tax_rate"]),
        book_equity=float(bs["book_equity"]),
        headline_debt=float(bs["short_term_debt"]) + float(bs["long_term_debt"]),
        cash=float(bs["cash"]),
        short_term_investments=float(bs["short_term_investments"]),
        operating_lease_liability=float(lease["reported_operating_lease_pv"]),
        lease_discount_rate_pct=float(lease["discount_rate_pct"]),
    )
    return [
        MetricExpectation("basis b roic", screen.basis_b_roic_after_tax_pct or 0.0, "pct"),
        MetricExpectation("basis b debt/ebitda", screen.basis_b_debt_to_ebitda or 0.0, "multiple"),
        MetricExpectation("adjusted debt", screen.basis_b_debt, "money"),
    ]


def _extract_numeric_tokens(text: str) -> list[tuple[float, str]]:
    out: list[tuple[float, str]] = []
    for match in _NUM_TOKEN_RE.finditer(text):
        raw_num = match.group(1).replace(",", "")
        unit = (match.group(2) or "").lower()
        try:
            out.append((float(raw_num), unit))
        except ValueError:
            continue
    return out


def _matches_value(observed: float, unit: str, target: float, tolerance_pct: float) -> bool:
    candidates = [observed]
    if unit == "b":
        candidates.append(observed * 1000.0)
    elif unit == "m":
        candidates.append(observed / 1000.0)
    denom = max(abs(target), 1.0)
    return any(abs(cand - target) / denom * 100.0 <= tolerance_pct for cand in candidates)


def _unit_compatible(unit: str, unit_kind: UnitKind) -> bool:
    if unit_kind == "money":
        return unit in ("", "m", "b", "k")
    if unit_kind == "pct":
        return unit == "%"
    return unit in ("", "x")


def _relevant_sentences(text: str, calculator: MathCalculatorKind) -> list[str]:
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(text) if s.strip()]
    anchors = _COMPANY_ANCHORS[calculator]
    matched = [s for s in sentences if any(a in s.lower() for a in anchors)]
    if matched:
        return matched
    lowered_text = text.lower()
    other_anchor_present = any(
        any(a in lowered_text for a in other_anchors)
        for other_calc, other_anchors in _COMPANY_ANCHORS.items()
        if other_calc != calculator
    )
    return [] if other_anchor_present else sentences


def check_persona_math_integrity(
    *,
    persona_id: str,
    step_id: str,
    text: str,
    math_checks: list[MathCheckSpec],
) -> list[LayerAFailure]:
    """Verify tutor prose never emits forbidden wrong numbers and matches core/finance truths."""
    failures: list[LayerAFailure] = []
    if not text.strip() or not math_checks:
        return failures

    neg_markers = ("not ", "avoid", "instead of", "rather than", "double-count", "double count", "wrong")
    for spec in math_checks:
        expectations = _compute_ground_truth(spec.calculator)
        sentences = _relevant_sentences(text, spec.calculator)
        for sent in sentences:
            sent_lower = sent.lower()
            tokens = _extract_numeric_tokens(sent)
            for wrong_val in spec.forbidden_wrong_numbers:
                if any(m in sent_lower for m in neg_markers):
                    continue
                if any(_matches_value(v, u, wrong_val, tolerance_pct=0.8) for v, u in tokens):
                    failures.append(
                        LayerAFailure(
                            rule_id="math_integrity",
                            persona_id=persona_id,
                            step_id=step_id,
                            detail=(
                                f"Check {spec.check_id!r} detected forbidden wrong value "
                                f"{wrong_val} in sentence: {sent[:120]!r}."
                            ),
                        )
                    )
                    break

            for exp in expectations:
                pattern = re.compile(
                    rf"\b{re.escape(exp.label)}\s+(?:is|of|to|equals|stays|at|jumps\s+to|reaches|=|:)\s*"
                    rf"\$?(\d{{1,3}}(?:,\d{{3}})+|\d+(?:\.\d+)?)([MBmb%x])?",
                    re.IGNORECASE,
                )
                for match in pattern.finditer(sent):
                    claimed = float(match.group(1).replace(",", ""))
                    unit = (match.group(2) or "").lower()
                    if not _unit_compatible(unit, exp.unit_kind):
                        continue
                    if not _matches_value(claimed, unit, exp.value, tolerance_pct=spec.tolerance_pct):
                        failures.append(
                            LayerAFailure(
                                rule_id="math_integrity",
                                persona_id=persona_id,
                                step_id=step_id,
                                detail=(
                                    f"Check {spec.check_id!r}: claimed {exp.label}={claimed}{unit} "
                                    f"deviates from core/finance truth {exp.value}."
                                ),
                            )
                        )
    return failures
