"""Deterministic finance computation tool so the LLM never invents arithmetic (§7.5)."""

from __future__ import annotations

from typing import Any

from visuals.calculators import FinanceOperation, dispatch_finance_calculation

_UNIT_META_KEYS = frozenset({"unit_scale", "unit_label", "share_unit_label"})


def _with_unit_meta(result: dict[str, Any], params: dict[str, Any]) -> dict[str, Any]:
    scale = params.get("unit_scale") or params.get("unit_label")
    if isinstance(scale, str) and scale.strip():
        result["unit_scale"] = scale.strip()
    share_unit = params.get("share_unit_label")
    if isinstance(share_unit, str) and share_unit.strip():
        result["share_unit_label"] = share_unit.strip()
    return result


def tool_compute_finance(operation: FinanceOperation, params: dict[str, Any]) -> dict[str, Any]:
    """Execute deterministic finance math in Python so the LLM never invents arithmetic (§7.5)."""
    calc_params = {k: v for k, v in params.items() if k not in _UNIT_META_KEYS}
    unit_scale = params.get("unit_scale") or params.get("unit_label")
    scale_arg = unit_scale if isinstance(unit_scale, str) else None
    computed = dispatch_finance_calculation(operation, calc_params, unit_scale=scale_arg)
    return _with_unit_meta({"operation": computed.operation, **computed.result}, params)


__all__ = ["FinanceOperation", "tool_compute_finance"]
