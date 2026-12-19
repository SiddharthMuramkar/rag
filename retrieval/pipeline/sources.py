"""Declarative corpus source manifest mapping all 7 Damodaran classes, lab guides, and verified datasets."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from core.domain import ConceptId, ModuleId, PedagogicalRung, SessionId, SourceKind, TrackId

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

_FORBIDDEN_SUBSTRINGS: tuple[str, ...] = (
    "postclass",
    "real_world_lab_library",
    "navistar",
    "google",
    ".xls",
    ".xlsx",
    "transcripts/08_",
    "transcripts/09_",
    "transcripts/10_",
    "transcripts/11_",
    "transcripts/12_",
    "transcripts/13_",
    "transcripts/14_",
)
_LEGACY_FILING_RE = re.compile(r"(?:10k|10q|annual|def14a)", re.IGNORECASE)
_ALLOWED_GUIDE_STEMS = frozenset({"reading10kpg", "08_tools-reading-a-10k"})
_EXHIBIT_CODE_RE = re.compile(r"^\d+[ab]$", re.IGNORECASE)
_INTUITION_TOKENS = ("preview", "overview", "intro", "lead_in", "what_and_why", "basics", "big_picture")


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
    session_ids: tuple[SessionId, ...] = ()
    default_concept_ids: tuple[ConceptId, ...] = ()
    pedagogical_rung: PedagogicalRung = "mechanics"
    guide_format: Literal["webcast", "pdf"] | None = None


def _track_number(track_id: TrackId) -> str:
    return track_id.split(".", 1)[1].split("_", 1)[0]


def _assert_allowed_source_path(rel_path: str) -> None:
    """Fail loudly if any forbidden path (postclass, legacy 10-Ks, alt transcripts, spreadsheets, Lab library) appears."""
    normalized = rel_path.replace("\\", "/")
    lowered = normalized.lower()
    for token in _FORBIDDEN_SUBSTRINGS:
        if token in lowered:
            raise ValueError(f"Forbidden corpus source path ({token}): {rel_path}")
    stem = Path(normalized).stem.lower()
    if stem not in _ALLOWED_GUIDE_STEMS and _LEGACY_FILING_RE.search(stem):
        raise ValueError(f"Legacy raw filing excluded from tutor RAG: {rel_path}")


def _assert_not_postclass(rel_path: str) -> None:
    """Backward-compatible wrapper enforcing all corpus source exclusion rules."""
    _assert_allowed_source_path(rel_path)


def _classify_session_rung(session_id: str, code: str, title: str) -> PedagogicalRung:
    code_clean = code.strip()
    lowered = f"{session_id} {title}".lower()
    if _EXHIBIT_CODE_RE.match(code_clean) or "illustration" in lowered or "application" in lowered:
        return "exhibit"
    if code_clean.lower() in {"preview", "intro", "overview"} or any(tok in lowered for tok in _INTUITION_TOKENS):
        return "intuition"
    return "mechanics"


def load_core_sources(corpus_sources_path: Path = DEFAULT_CORPUS_SOURCES_PATH) -> tuple[SourceSpec, ...]:
    """Build deterministic SourceSpecs for all 7 Damodaran classes, 39 lab guides, and verified datasets."""
    payload = json.loads(corpus_sources_path.read_text(encoding="utf-8"))
    specs: list[SourceSpec] = []

    for row in payload.get("sessions", []):
        session_id: SessionId = str(row["session_id"])
        track_id: TrackId = str(row["track_id"])
        module_id: ModuleId = str(row["module_id"])
        tnum = _track_number(track_id)
        label = _TRACK_LABELS.get(track_id, track_id)
        rung = _classify_session_rung(session_id, str(row.get("code", "")), str(row.get("title", "")))
        concepts = tuple(
            dict.fromkeys([str(row["primary_concept_id"]), *(str(c) for c in row.get("extra_concept_ids", []))])
        )

        slide_path = row.get("slide_path")
        if slide_path:
            _assert_allowed_source_path(str(slide_path))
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
                    session_ids=(session_id,),
                    default_concept_ids=concepts,
                    pedagogical_rung=rung,
                )
            )

        transcript_path = row.get("transcript_path")
        if transcript_path:
            _assert_allowed_source_path(str(transcript_path))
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
                    session_ids=(session_id,),
                    default_concept_ids=concepts,
                    pedagogical_rung=rung,
                )
            )

    for guide in payload.get("lab_guides", []):
        guide_path = str(guide["path"])
        _assert_allowed_source_path(guide_path)
        gp = Path(guide_path)
        guide_format: Literal["webcast", "pdf"] = "webcast" if guide["guide_format"] == "webcast" else "pdf"
        guide_sessions = tuple(str(s) for s in guide.get("session_ids", []))
        guide_concepts = tuple(str(c) for c in guide.get("default_concept_ids", []))
        specs.append(
            SourceSpec(
                rel_dir=str(gp.parent),
                pattern=gp.name,
                source_kind="lab_guide",
                track_id=str(guide["track_id"]),
                module_id=str(guide["module_id"]),
                course_label=str(guide.get("title") or f"Lab Guide ({guide_format})"),
                prefix=f"lg.{guide_format}",
                session_id=guide_sessions[0] if guide_sessions else None,
                session_ids=guide_sessions,
                default_concept_ids=guide_concepts,
                pedagogical_rung="exhibit",
                guide_format=guide_format,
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
                session_ids=(),
                default_concept_ids=("concept.risk_free_rate", "concept.equity_risk_premium"),
                pedagogical_rung="exhibit",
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
                session_ids=(),
                default_concept_ids=("concept.income_statement", "concept.balance_sheet"),
                pedagogical_rung="exhibit",
            ),
        ]
    )
    return tuple(specs)


CORE_SOURCES: tuple[SourceSpec, ...] = load_core_sources()


def discover_source_files(
    repo_root: Path, specs: tuple[SourceSpec, ...] = CORE_SOURCES
) -> list[tuple[SourceSpec, Path]]:
    """Deterministically list all matching allowed source files without duplicates."""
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
            try:
                _assert_allowed_source_path(rel)
            except ValueError:
                continue
            seen.add(path)
            discovered.append((spec, path))
    return discovered
