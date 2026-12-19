"""Cross-language golden fixture verification for Class 1, Rung 1, and Real-World Lab calculators (#89).

The same JSON fixture (`tests/fixtures/finance_golden.json`) is read by both pytest here and
Vitest in `web/src/lib/finance/class1Math.test.ts` to guarantee exact Python <-> TypeScript parity.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from visuals.calculators import dispatch_finance_calculation

FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "finance_golden.json"
REQUIRED_BROWSER_OPERATIONS = frozenset(
    {
        "simple_pnl",
        "revenue_stress",
        "income_statement",
        "balance_sheet",
        "cash_flow_statement",
        "rd_capitalization",
        "lease_capitalization",
        "accounting_ratios",
        "lab1_1_cash_check",
        "lab1_2_stress_test",
        "lab1_2_screen",
    }
)


def _load_cases() -> list[dict[str, Any]]:
    raw = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    assert raw["version"] == 1
    cases: list[dict[str, Any]] = raw["cases"]
    assert len(cases) >= len(REQUIRED_BROWSER_OPERATIONS)
    return cases


GOLDEN_CASES = _load_cases()


def test_golden_fixture_covers_all_browser_mirrored_operations() -> None:
    """Every browser-mirrored Class 1, Rung 1, and Lab operation has golden parity vectors."""
    covered = {case["operation"] for case in GOLDEN_CASES}
    assert REQUIRED_BROWSER_OPERATIONS.issubset(covered)
    ids = [case["id"] for case in GOLDEN_CASES]
    assert len(ids) == len(set(ids)), "Golden case IDs must be unique"


@pytest.mark.parametrize("case", GOLDEN_CASES, ids=[c["id"] for c in GOLDEN_CASES])
def test_python_matches_shared_golden_fixture_exactly(case: dict[str, Any]) -> None:
    """Authoritative Python dispatcher reproduces every golden fixture case exactly."""
    computed = dispatch_finance_calculation(case["operation"], case["params"])
    assert computed.result == case["expected"]
