"""Cached loaders for real financial datasets backing widget fixtures (§6.1.4)."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

DEFAULT_DATASETS_DIR = Path(__file__).resolve().parents[2] / "content" / "datasets"


@lru_cache(maxsize=4)
def load_real_statements(datasets_dir: Path = DEFAULT_DATASETS_DIR) -> dict[str, Any]:
    """Load verified SEC 10-K / S-1 statement extracts (Coca-Cola, Netflix, Peloton)."""
    path = datasets_dir / "real_statements.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("companies"), list):
        raise ValueError(f"Invalid real_statements.json payload at {path}")
    return data


@lru_cache(maxsize=4)
def load_damodaran_market_data(datasets_dir: Path = DEFAULT_DATASETS_DIR) -> dict[str, Any]:
    """Load Damodaran January 2026 ERP, country risk, and corporate tax rate dataset."""
    path = datasets_dir / "damodaran_2026.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or "mature_market_erp" not in data:
        raise ValueError(f"Invalid damodaran_2026.json payload at {path}")
    return data
