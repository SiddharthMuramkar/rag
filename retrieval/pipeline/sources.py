"""Declarative corpus source manifest mapping Damodaran raw directories to Tracks and SourceKinds."""

from dataclasses import dataclass
from pathlib import Path

from core.domain import ModuleId, SourceKind, TrackId


@dataclass(frozen=True)
class SourceSpec:
    """Declares one input source glob or file for Stage 1 acquisition."""

    rel_dir: str
    pattern: str
    source_kind: SourceKind
    track_id: TrackId
    module_id: ModuleId
    course_label: str
    prefix: str


# Core Phase 1 sources cover Track 1 (Accounting), Track 3 (Foundations), plus the
# dedicated hurdle-rate/discount-rate sessions in Tracks 4 & 5 and real datasets.
CORE_SOURCES: tuple[SourceSpec, ...] = (
    SourceSpec(
        rel_dir="prepared/text/01-Accounting-101/slides",
        pattern="*.md",
        source_kind="slide",
        track_id="track.1_accounting",
        module_id="module.t1_accounting_slides",
        course_label="Accounting 101",
        prefix="t1.slide",
    ),
    SourceSpec(
        rel_dir="prepared/text/01-Accounting-101/postclass",
        pattern="*.md",
        source_kind="post",
        track_id="track.1_accounting",
        module_id="module.t1_accounting_postclass",
        course_label="Accounting 101 Post-class",
        prefix="t1.post",
    ),
    SourceSpec(
        rel_dir="transcripts/02_accounting",
        pattern="*.md",
        source_kind="lecture",
        track_id="track.1_accounting",
        module_id="module.t1_accounting_lectures",
        course_label="Accounting 101 Lecture",
        prefix="t1.lec",
    ),
    SourceSpec(
        rel_dir="prepared/text/03-Foundations-of-Finance/slides",
        pattern="*.md",
        source_kind="slide",
        track_id="track.3_foundations",
        module_id="module.t3_foundations_slides",
        course_label="Foundations of Finance",
        prefix="t3.slide",
    ),
    SourceSpec(
        rel_dir="prepared/text/03-Foundations-of-Finance/postclass",
        pattern="*.md",
        source_kind="post",
        track_id="track.3_foundations",
        module_id="module.t3_foundations_postclass",
        course_label="Foundations of Finance Post-class",
        prefix="t3.post",
    ),
    SourceSpec(
        rel_dir="transcripts/01_foundations_of_finance",
        pattern="*.md",
        source_kind="lecture",
        track_id="track.3_foundations",
        module_id="module.t3_foundations_lectures",
        course_label="Foundations of Finance Lecture",
        prefix="t3.lec",
    ),
    SourceSpec(
        rel_dir="prepared/text/04-Corporate-Finance-Online/slides",
        pattern="session[56789].md",
        source_kind="slide",
        track_id="track.4_corporate_finance",
        module_id="module.t4_hurdle_rates",
        course_label="Corporate Finance Online",
        prefix="t4.slide",
    ),
    SourceSpec(
        rel_dir="prepared/text/04-Corporate-Finance-Online/slides",
        pattern="session1[01234].md",
        source_kind="slide",
        track_id="track.4_corporate_finance",
        module_id="module.t4_hurdle_rates",
        course_label="Corporate Finance Online",
        prefix="t4.slide",
    ),
    SourceSpec(
        rel_dir="transcripts/05_corporate_finance_online",
        pattern="0[56789]_*.md",
        source_kind="lecture",
        track_id="track.4_corporate_finance",
        module_id="module.t4_hurdle_rates",
        course_label="Corporate Finance Online Lecture",
        prefix="t4.lec",
    ),
    SourceSpec(
        rel_dir="transcripts/05_corporate_finance_online",
        pattern="1[01234]_*.md",
        source_kind="lecture",
        track_id="track.4_corporate_finance",
        module_id="module.t4_hurdle_rates",
        course_label="Corporate Finance Online Lecture",
        prefix="t4.lec",
    ),
    SourceSpec(
        rel_dir="prepared/text/05-Valuation-Online/slides",
        pattern="session[34567].md",
        source_kind="slide",
        track_id="track.5_valuation",
        module_id="module.t5_discount_rates",
        course_label="Valuation Online",
        prefix="t5.slide",
    ),
    SourceSpec(
        rel_dir="transcripts/06_valuation_online",
        pattern="0[34567]_*.md",
        source_kind="lecture",
        track_id="track.5_valuation",
        module_id="module.t5_discount_rates",
        course_label="Valuation Online Lecture",
        prefix="t5.lec",
    ),
    SourceSpec(
        rel_dir="content/datasets",
        pattern="damodaran_2026.json",
        source_kind="sheet",
        track_id="track.3_foundations",
        module_id="module.t3_market_datasets",
        course_label="Damodaran Jan 2026 Dataset",
        prefix="t3.sheet",
    ),
    SourceSpec(
        rel_dir="content/datasets",
        pattern="real_statements.json",
        source_kind="sheet",
        track_id="track.1_accounting",
        module_id="module.t1_real_filings",
        course_label="Verified Real Filings",
        prefix="t1.sheet",
    ),
    # Phase 6: Tracks 2, 4, 5, 6, 7 core Damodaran slides and lectures.
    SourceSpec(
        rel_dir="prepared/text/02-Statistics-101/slides",
        pattern="Session[12345].md",
        source_kind="slide",
        track_id="track.2_statistics",
        module_id="module.2_data_literacy",
        course_label="Statistics 101",
        prefix="t2.slide",
    ),
    SourceSpec(
        rel_dir="transcripts/03_statistics",
        pattern="0[3579]_*.md",
        source_kind="lecture",
        track_id="track.2_statistics",
        module_id="module.2_data_literacy",
        course_label="Statistics 101 Lecture",
        prefix="t2.lec",
    ),
    SourceSpec(
        rel_dir="transcripts/05_corporate_finance_online",
        pattern="1[58]_*.md",
        source_kind="lecture",
        track_id="track.4_corporate_finance",
        module_id="module.4_corporate_decisions",
        course_label="Corporate Finance Online Lecture",
        prefix="t4.lec",
    ),
    SourceSpec(
        rel_dir="transcripts/05_corporate_finance_online",
        pattern="2[56]_*.md",
        source_kind="lecture",
        track_id="track.4_corporate_finance",
        module_id="module.4_corporate_decisions",
        course_label="Corporate Finance Online Lecture",
        prefix="t4.lec",
    ),
    SourceSpec(
        rel_dir="prepared/text/05-Valuation-Online/slides",
        pattern="session[289].md",
        source_kind="slide",
        track_id="track.5_valuation",
        module_id="module.5_intrinsic_dcf",
        course_label="Valuation Online",
        prefix="t5.slide",
    ),
    SourceSpec(
        rel_dir="transcripts/06_valuation_online",
        pattern="0[1289]_*.md",
        source_kind="lecture",
        track_id="track.5_valuation",
        module_id="module.5_intrinsic_dcf",
        course_label="Valuation Online Lecture",
        prefix="t5.lec",
    ),
    SourceSpec(
        rel_dir="transcripts/06_valuation_online",
        pattern="11_loose-ends-in-valuation.md",
        source_kind="lecture",
        track_id="track.5_valuation",
        module_id="module.5_intrinsic_dcf",
        course_label="Valuation Online Lecture",
        prefix="t5.lec",
    ),
    SourceSpec(
        rel_dir="transcripts/06_valuation_online",
        pattern="20_private-company-valuation.md",
        source_kind="lecture",
        track_id="track.5_valuation",
        module_id="module.5_intrinsic_dcf",
        course_label="Valuation Online Lecture",
        prefix="t5.lec",
    ),
    SourceSpec(
        rel_dir="prepared/text/05-Valuation-Online/slides",
        pattern="session1[456].md",
        source_kind="slide",
        track_id="track.6_relative_valuation",
        module_id="module.6_multiples_and_pricing",
        course_label="Valuation Online (Relative Valuation)",
        prefix="t6.slide",
    ),
    SourceSpec(
        rel_dir="transcripts/06_valuation_online",
        pattern="1[456]_*.md",
        source_kind="lecture",
        track_id="track.6_relative_valuation",
        module_id="module.6_multiples_and_pricing",
        course_label="Valuation Online Lecture (Relative Valuation)",
        prefix="t6.lec",
    ),
    SourceSpec(
        rel_dir="transcripts/04_corporate_life_cycle",
        pattern="0[29]_*.md",
        source_kind="lecture",
        track_id="track.7_synthesis",
        module_id="module.7_synthesis_and_capstone",
        course_label="Corporate Life Cycle Lecture",
        prefix="t7.lec",
    ),
    SourceSpec(
        rel_dir="transcripts/06_valuation_online",
        pattern="25_closing-thoughts.md",
        source_kind="lecture",
        track_id="track.7_synthesis",
        module_id="module.7_synthesis_and_capstone",
        course_label="Valuation Online Lecture",
        prefix="t7.lec",
    ),
    SourceSpec(
        rel_dir="transcripts/07_investment_philosophies_2025",
        pattern="01_introduction-to-investment-philosophies.md",
        source_kind="lecture",
        track_id="track.7_synthesis",
        module_id="module.7_synthesis_and_capstone",
        course_label="Investment Philosophies Lecture",
        prefix="t7.lec",
    ),
)


def discover_source_files(
    repo_root: Path, specs: tuple[SourceSpec, ...] = CORE_SOURCES
) -> list[tuple[SourceSpec, Path]]:
    """Deterministically list all matching source files in sorted order without duplicates."""
    seen: set[Path] = set()
    discovered: list[tuple[SourceSpec, Path]] = []
    for spec in specs:
        base = repo_root / spec.rel_dir
        if not base.is_dir():
            continue
        for path in sorted(base.glob(spec.pattern)):
            if path.is_file() and path not in seen:
                seen.add(path)
                discovered.append((spec, path))
    return discovered
