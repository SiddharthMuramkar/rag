"""Declarative corpus source manifest mapping all 7 Damodaran classes' slides, transcripts, and datasets."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from core.domain import ConceptId, ModuleId, SessionId, SourceKind, TrackId

DEFAULT_CORPUS_SOURCES_PATH = Path(__file__).resolve().parents[2] / "content" / "curriculum" / "corpus_sources.json"

_TRACK_LABELS: dict[str, str] = {
    "track.1_accounting": "Accounting 101",
    "track.2_statistics": "Statistics 101",
    "track.3_foundations": "Foundations of Finance",
    "track.4_corporate_finance": "Corporate Finance Online",
    "track.5_valuation": "Valuation Online",
    "track.6_investment_philosophies": "Investment Philosophies",
    "track.7_corporate_life_cycle": "The Corporate Life Cycle",
}


@dataclass(frozen=True)
class SourceSpec:
    """Declares one input source file or glob for Stage 1 acquisition."""

    rel_dir: str
    pattern: str
    source_kind: SourceKind
    track_id: TrackId
    module_id: ModuleId
    course_label: str
    prefix: str
    session_id: SessionId | None = None
    default_concept_ids: tuple[ConceptId, ...] = ()


def _track_number(track_id: TrackId) -> str:
    return track_id.split(".", 1)[1].split("_", 1)[0]


def _assert_not_postclass(rel_path: str) -> None:
    if "postclass" in Path(rel_path).parts or "postclass" in rel_path.lower():
        raise ValueError(f"Post-class test/solution files are excluded from tutor RAG: {rel_path}")


def load_core_sources(corpus_sources_path: Path = DEFAULT_CORPUS_SOURCES_PATH) -> tuple[SourceSpec, ...]:
    """Build deterministic SourceSpecs for all 7 Damodaran classes plus verified financial datasets."""
    payload = json.loads(corpus_sources_path.read_text(encoding="utf-8"))
    specs: list[SourceSpec] = []

    for row in payload.get("sessions", []):
        session_id: SessionId = str(row["session_id"])
        track_id: TrackId = str(row["track_id"])
        module_id: ModuleId = str(row["module_id"])
        tnum = _track_number(track_id)
        label = _TRACK_LABELS.get(track_id, track_id)
        concepts = tuple(
            dict.fromkeys([str(row["primary_concept_id"]), *(str(c) for c in row.get("extra_concept_ids", []))])
        )

        slide_path = row.get("slide_path")
        if slide_path:
            _assert_not_postclass(str(slide_path))
            sp = Path(str(slide_path))
            specs.append(
                SourceSpec(
                    rel_dir=str(sp.parent),
                    pattern=sp.name,
                    source_kind="slide",
                    track_id=track_id,
                    module_id=module_id,
                    course_label=label,
                    prefix=f"t{tnum}.slide",
                    session_id=session_id,
                    default_concept_ids=concepts,
                )
            )

        transcript_path = row.get("transcript_path")
        if transcript_path:
            _assert_not_postclass(str(transcript_path))
            tp = Path(str(transcript_path))
            specs.append(
                SourceSpec(
                    rel_dir=str(tp.parent),
                    pattern=tp.name,
                    source_kind="lecture",
                    track_id=track_id,
                    module_id=module_id,
                    course_label=f"{label} Lecture",
                    prefix=f"t{tnum}.lec",
                    session_id=session_id,
                    default_concept_ids=concepts,
                )
            )

    specs.extend(
        [
            SourceSpec(
                rel_dir="content/datasets",
                pattern="damodaran_2026.json",
                source_kind="sheet",
                track_id="track.3_foundations",
                module_id="module.3_1_business_and_risk",
                course_label="Damodaran Jan 2026 Dataset",
                prefix="t3.sheet",
                session_id=None,
                default_concept_ids=("concept.risk_free_rate", "concept.equity_risk_premium"),
            ),
            SourceSpec(
                rel_dir="content/datasets",
                pattern="real_statements.json",
                source_kind="sheet",
                track_id="track.1_accounting",
                module_id="module.1_1_statements_and_ratios",
                course_label="Verified Real Filings",
                prefix="t1.sheet",
                session_id=None,
                default_concept_ids=("concept.income_statement", "concept.balance_sheet"),
            ),
        ]
    )
    return tuple(specs)


CORE_SOURCES: tuple[SourceSpec, ...] = load_core_sources()


def discover_source_files(
    repo_root: Path, specs: tuple[SourceSpec, ...] = CORE_SOURCES
) -> list[tuple[SourceSpec, Path]]:
    """Deterministically list all matching non-postclass source files without duplicates."""
    seen: set[Path] = set()
    discovered: list[tuple[SourceSpec, Path]] = []
    for spec in specs:
        base = repo_root / spec.rel_dir
        if not base.is_dir():
            continue
        direct = base / spec.pattern
        candidates = [direct] if direct.is_file() else sorted(base.glob(spec.pattern))
        for path in candidates:
            if not path.is_file() or path in seen:
                continue
            rel = str(path.relative_to(repo_root))
            if "postclass" in Path(rel).parts:
                continue
            seen.add(path)
            discovered.append((spec, path))
    return discovered
