"""Pure cached read-only loaders for Core-8 10-K snapshots, Damodaran statements, and market benchmarks."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from core.domain.company_snapshots import (
    Core8CompanySnapshot,
    CountryBenchmark,
    DamodaranCompanyStatements,
    DamodaranMarketBenchmark,
    IndustryBenchmark,
)

DATASETS_DIR: Path = Path(__file__).resolve().parents[1] / "content" / "datasets"
CORE8_LIBRARY_PATH: Path = DATASETS_DIR / "real_world_lab_library.json"
REAL_STATEMENTS_PATH: Path = DATASETS_DIR / "real_statements.json"
DAMODARAN_MARKET_PATH: Path = DATASETS_DIR / "damodaran_2026.json"

_SNAPSHOT_FIELDS: frozenset[str] = frozenset(Core8CompanySnapshot.model_fields)


@lru_cache(maxsize=4)
def load_core8_snapshots(path: Path = CORE8_LIBRARY_PATH) -> tuple[Core8CompanySnapshot, ...]:
    """Load and validate all 8 audited Core-8 company snapshots, asserting pinecone_excluded is True."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    if raw.get("pinecone_excluded") is not True:
        raise ValueError("real_world_lab_library.json must declare pinecone_excluded=True")
    companies = raw.get("companies")
    if not isinstance(companies, list) or len(companies) != 8:
        raise ValueError("Core-8 dataset must contain exactly 8 companies")
    snapshots = tuple(
        Core8CompanySnapshot.model_validate({k: v for k, v in entry.items() if k in _SNAPSHOT_FIELDS})
        for entry in companies
    )
    if len({snap.ticker for snap in snapshots}) != 8:
        raise ValueError("Core-8 dataset must contain 8 unique tickers")
    return snapshots


def get_core8_snapshot(ticker: str, path: Path = CORE8_LIBRARY_PATH) -> Core8CompanySnapshot:
    """Return one Core-8 company snapshot by ticker symbol (case-insensitive)."""
    normalized = ticker.strip().upper()
    for snapshot in load_core8_snapshots(path):
        if snapshot.ticker == normalized:
            return snapshot
    raise KeyError(f"Unknown Core-8 snapshot ticker {ticker!r}")


@lru_cache(maxsize=4)
def load_damodaran_statements(path: Path = REAL_STATEMENTS_PATH) -> tuple[DamodaranCompanyStatements, ...]:
    """Load and validate audited multi-year statements for Damodaran lecture companies."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    companies = raw.get("companies")
    if not isinstance(companies, list) or not companies:
        raise ValueError("real_statements.json must contain a non-empty companies list")
    return tuple(DamodaranCompanyStatements.model_validate(entry) for entry in companies)


def get_damodaran_statements(
    ticker_or_id: str,
    path: Path = REAL_STATEMENTS_PATH,
) -> DamodaranCompanyStatements:
    """Look up one Damodaran lecture company's statements by ticker or company_id."""
    cleaned = ticker_or_id.strip()
    upper = cleaned.upper()
    lower = cleaned.lower()
    for company in load_damodaran_statements(path):
        if company.ticker == upper or company.company_id == lower:
            return company
    raise KeyError(f"Unknown Damodaran statements company {ticker_or_id!r}")


@lru_cache(maxsize=4)
def load_damodaran_market_benchmark(path: Path = DAMODARAN_MARKET_PATH) -> DamodaranMarketBenchmark:
    """Load and validate the frozen Damodaran country, industry, and synthetic rating dataset."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    return DamodaranMarketBenchmark.model_validate(raw)


def get_country_benchmark(name: str, path: Path = DAMODARAN_MARKET_PATH) -> CountryBenchmark:
    """Look up one country risk benchmark by exact name (case-insensitive)."""
    target = name.strip().lower()
    for country in load_damodaran_market_benchmark(path).countries:
        if country.name.lower() == target:
            return country
    raise KeyError(f"Unknown Damodaran country benchmark {name!r}")


def get_industry_benchmark(name: str, path: Path = DAMODARAN_MARKET_PATH) -> IndustryBenchmark:
    """Look up one industry benchmark by exact name (case-insensitive)."""
    target = name.strip().lower()
    for industry in load_damodaran_market_benchmark(path).industries:
        if industry.name.lower() == target:
            return industry
    raise KeyError(f"Unknown Damodaran industry benchmark {name!r}")
