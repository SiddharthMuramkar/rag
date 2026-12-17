"""Stage 1 (Acquire): read raw slides, transcripts, post-class notes, and sheets with structure intact (§7.2)."""

import json
import re
from pathlib import Path
from typing import Any

from retrieval.pipeline.models import AcquiredDocument, PipelineDropError, SkippedItem, StageReport
from retrieval.pipeline.sources import CORE_SOURCES, SourceSpec, discover_source_files

_FRONTMATTER_RE = re.compile(r"^---\s*\n(.*?)\n---\s*\n(.*)$", re.DOTALL)
_DURATION_RE = re.compile(r"(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?")
_PAGE_MARKER_RE = re.compile(r"<!--\s*page\s+\d+\s*-->", re.IGNORECASE)
_SLUG_SAFE_RE = re.compile(r"[^a-z0-9]+")

_FEATURED_COUNTRIES = (
    "United States",
    "India",
    "Brazil",
    "Germany",
    "Japan",
    "China",
    "United Kingdom",
    "Mexico",
    "Italy",
    "Argentina",
    "Canada",
    "South Korea",
)


def _slugify(value: str) -> str:
    slug = _SLUG_SAFE_RE.sub("_", value.lower()).strip("_")
    return slug or "doc"


def _parse_duration_seconds(raw: str | None) -> int | None:
    if not raw:
        return None
    match = _DURATION_RE.fullmatch(raw.strip().lower())
    if not match or not any(match.groups()):
        return None
    hours = int(match.group(1) or 0)
    minutes = int(match.group(2) or 0)
    seconds = int(match.group(3) or 0)
    return hours * 3600 + minutes * 60 + seconds


def _parse_frontmatter(text: str) -> tuple[dict[str, str], str]:
    match = _FRONTMATTER_RE.match(text)
    if not match:
        return {}, text
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if ":" not in line:
            continue
        key, val = line.split(":", 1)
        meta[key.strip()] = val.strip().strip('"').strip("'")
    return meta, match.group(2)


def _extract_transcript_body(body: str) -> str:
    timestamped_marker = "## Transcript (timestamped)"
    plain_marker = "## Transcript (plain)"
    if timestamped_marker in body:
        after_ts = body.split(timestamped_marker, 1)[1].strip()
        if len(after_ts) >= 80:
            return after_ts
    if plain_marker in body:
        after_plain = body.split(plain_marker, 1)[1]
        if timestamped_marker in after_plain:
            after_plain = after_plain.split(timestamped_marker, 1)[0]
        return after_plain.strip()
    return body.strip()


def _extract_slide_title(raw: str, fallback: str) -> str:
    for line in raw.splitlines():
        stripped = line.strip()
        if stripped.startswith("# "):
            return stripped[2:].strip()
    return fallback


def _build_damodaran_sheet_entries(payload: dict[str, Any]) -> list[dict[str, Any]]:
    as_of = str(payload.get("as_of", "2026"))
    mature_erp = float(payload.get("mature_market_erp", 0.0423)) * 100
    entries: list[dict[str, Any]] = [
        {
            "key": "mature_erp_overview",
            "locator": f"damodaran_2026.json · summary!mature_market_erp ({as_of})",
            "title": f"Mature Market Equity Risk Premium ({as_of})",
            "text": (
                f"As of {as_of} ({payload.get('source', 'Damodaran dataset')}), the mature market equity risk "
                f"premium (ERP) is {mature_erp:.2f}%. Clean risk-free rates for each currency start from the "
                "long-term local government bond yield minus the sovereign default spread for that country's rating."
            ),
        }
    ]
    by_name = {c["name"]: c for c in payload.get("countries", []) if isinstance(c, dict) and "name" in c}
    for name in _FEATURED_COUNTRIES:
        row = by_name.get(name)
        if not row:
            continue
        spread = float(row["defaultSpread"]) * 100
        erp = float(row["erp"]) * 100
        crp = float(row["crp"]) * 100
        tax = float(row["corporateTaxRate"]) * 100
        entries.append(
            {
                "key": f"country_{_slugify(name)}",
                "locator": f"damodaran_2026.json · country_risk!{name}",
                "title": f"Country Risk & Sovereign Default Spread: {name}",
                "text": (
                    f"{name} ({as_of}): Moody's sovereign rating {row['moodysRating']}, sovereign default spread "
                    f"{spread:.2f}%, country risk premium (CRP) {crp:.2f}%, total equity risk premium (ERP) "
                    f"{erp:.2f}%, marginal corporate tax rate {tax:.2f}%. To estimate a clean local-currency "
                    f"risk-free rate for {name}, subtract the {spread:.2f}% default spread from its 10-year "
                    "government bond yield."
                ),
            }
        )
    large_rows = payload.get("synthetic_rating_large", [])
    if large_rows:
        lines = [
            f"ICR {r['minCoverage']:.2f} to {r['maxCoverage']:.2f} -> {r['rating']} (spread {r['spread'] * 100:.2f}%)"
            for r in large_rows
        ]
        entries.append(
            {
                "key": "synthetic_ratings_large",
                "locator": "damodaran_2026.json · synthetic_ratings!large_firms",
                "title": "Synthetic Credit Ratings & Default Spreads (Large Firms)",
                "text": (
                    "Damodaran synthetic credit rating table mapping Interest Coverage Ratio (EBIT / Interest Expense) "
                    "to credit rating and corporate default spread for estimating pre-tax cost of debt:\n"
                    + "\n".join(lines)
                ),
            }
        )
    return entries


def _build_real_statements_entries(payload: dict[str, Any]) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    for comp in payload.get("companies", []):
        ticker = str(comp["ticker"])
        name = str(comp["name"])
        filing = str(comp["filing_label"])
        unit = str(comp["unit_label"])
        for stmt in comp.get("statements", []):
            stmt_id = str(stmt["id"])
            periods = ", ".join(stmt.get("periods", []))
            lines = [f"{name} ({ticker}) — {stmt['label']} ({filing}, {unit}; periods: {periods}):"]
            for row in stmt.get("rows", []):
                vals = ", ".join(f"{v:,.1f}" if v is not None else "n/a" for v in row.get("values", []))
                flows = f" [flows to: {', '.join(row['flows_to'])}]" if row.get("flows_to") else ""
                lines.append(f"- {row['label']}: [{vals}] — {row.get('plain_meaning', '')}{flows}")
            entries.append(
                {
                    "key": f"{_slugify(ticker)}_{_slugify(stmt_id)}",
                    "locator": f"real_statements.json · {ticker}!{stmt_id}",
                    "title": f"{name} ({ticker}) {stmt['label']}",
                    "text": "\n".join(lines),
                }
            )
    return entries


def acquire_corpus(
    repo_root: Path,
    out_dir: Path,
    specs: tuple[SourceSpec, ...] = CORE_SOURCES,
) -> tuple[list[AcquiredDocument], StageReport]:
    """Acquire raw corpus files into normalized AcquiredDocument records and write 01_acquired.jsonl."""
    discovered = discover_source_files(repo_root, specs)
    docs: list[AcquiredDocument] = []
    skipped: list[SkippedItem] = []

    for spec, path in discovered:
        rel_path = str(path.relative_to(repo_root))
        source_id = f"src.{spec.prefix}.{_slugify(path.stem)}"[:120]

        if spec.source_kind == "sheet":
            payload = json.loads(path.read_text(encoding="utf-8"))
            if path.name == "damodaran_2026.json":
                sheet_entries = _build_damodaran_sheet_entries(payload)
            elif path.name == "real_statements.json":
                sheet_entries = _build_real_statements_entries(payload)
            else:
                skipped.append(SkippedItem(item_ref=rel_path, reason="unsupported_sheet_schema"))
                continue
            docs.append(
                AcquiredDocument(
                    source_id=source_id,
                    source_path=rel_path,
                    source_kind="sheet",
                    track_id=spec.track_id,
                    module_id=spec.module_id,
                    session_id=spec.session_id,
                    default_concept_ids=list(spec.default_concept_ids),
                    title=spec.course_label,
                    raw_text="\n\n".join(e["text"] for e in sheet_entries),
                    sheet_entries=sheet_entries,
                )
            )
            continue

        raw_file = path.read_text(encoding="utf-8", errors="ignore")
        if spec.source_kind == "lecture":
            meta, body = _parse_frontmatter(raw_file)
            transcript_text = _extract_transcript_body(body)
            if len(transcript_text) < 60:
                skipped.append(SkippedItem(item_ref=rel_path, reason="empty_transcript"))
                continue
            docs.append(
                AcquiredDocument(
                    source_id=source_id,
                    source_path=rel_path,
                    source_kind="lecture",
                    track_id=spec.track_id,
                    module_id=spec.module_id,
                    session_id=spec.session_id,
                    default_concept_ids=list(spec.default_concept_ids),
                    title=meta.get("title") or f"{spec.course_label} · {path.stem}",
                    raw_text=transcript_text,
                    duration_seconds=_parse_duration_seconds(meta.get("duration")),
                    video_id=meta.get("video_id"),
                )
            )
            continue

        stripped_no_markers = _PAGE_MARKER_RE.sub("", raw_file).strip()
        if len(stripped_no_markers) < 60:
            skipped.append(SkippedItem(item_ref=rel_path, reason="ocr_required_empty_text"))
            continue
        docs.append(
            AcquiredDocument(
                source_id=source_id,
                source_path=rel_path,
                source_kind=spec.source_kind,
                track_id=spec.track_id,
                module_id=spec.module_id,
                session_id=spec.session_id,
                default_concept_ids=list(spec.default_concept_ids),
                title=_extract_slide_title(raw_file, f"{spec.course_label} · {path.stem}"),
                raw_text=raw_file,
            )
        )

    if len(docs) + len(skipped) != len(discovered):
        raise PipelineDropError(
            f"Acquire accounting mismatch: discovered={len(discovered)} docs={len(docs)} skipped={len(skipped)}"
        )
    if not docs:
        raise PipelineDropError("Acquire produced 0 documents — check corpus paths.")

    out_dir.mkdir(parents=True, exist_ok=True)
    artifact = out_dir / "01_acquired.jsonl"
    artifact.write_text("\n".join(d.model_dump_json() for d in docs) + "\n", encoding="utf-8")
    report = StageReport(
        stage="acquire",
        in_count=len(discovered),
        out_count=len(docs),
        skipped_count=len(skipped),
        skipped=skipped,
        artifact_path=str(artifact),
    )
    (out_dir / "01_acquired.stats.json").write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return docs, report
