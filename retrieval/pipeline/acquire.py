"""Stage 1 (Acquire): read raw slides, transcripts, lab guides, and sheets with structure intact (§7.2)."""

import json
import re
from pathlib import Path

from retrieval.pipeline.models import AcquiredDocument, PipelineDropError, SkippedItem, StageReport
from retrieval.pipeline.sheet_entries import build_damodaran_sheet_entries, build_real_statements_entries
from retrieval.pipeline.sources import CORE_SOURCES, SourceSpec, discover_source_files

_FRONTMATTER_RE = re.compile(r"^---\s*\n(.*?)\n---\s*\n(.*)$", re.DOTALL)
_DURATION_RE = re.compile(r"(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?")
_PAGE_MARKER_RE = re.compile(r"<!--\s*page\s+\d+\s*-->", re.IGNORECASE)
_SLUG_SAFE_RE = re.compile(r"[^a-z0-9]+")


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


def _resolve_session_ids(spec: SourceSpec) -> list[str]:
    if spec.session_ids:
        return list(spec.session_ids)
    return [spec.session_id] if spec.session_id else []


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
        session_ids = _resolve_session_ids(spec)

        if spec.source_kind == "sheet":
            payload = json.loads(path.read_text(encoding="utf-8"))
            if path.name == "damodaran_2026.json":
                sheet_entries = build_damodaran_sheet_entries(payload)
            elif path.name == "real_statements.json":
                sheet_entries = build_real_statements_entries(payload)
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
                    session_ids=session_ids,
                    default_concept_ids=list(spec.default_concept_ids),
                    pedagogical_rung=spec.pedagogical_rung,
                    title=spec.course_label,
                    raw_text="\n\n".join(e["text"] for e in sheet_entries),
                    sheet_entries=sheet_entries,
                )
            )
            continue

        raw_file = path.read_text(encoding="utf-8", errors="ignore")
        is_transcript = spec.source_kind == "lecture" or (
            spec.source_kind == "lab_guide" and spec.guide_format == "webcast"
        )
        if is_transcript:
            meta, body = _parse_frontmatter(raw_file)
            transcript_text = _extract_transcript_body(body)
            if len(transcript_text) < 60:
                skipped.append(SkippedItem(item_ref=rel_path, reason="empty_transcript"))
                continue
            docs.append(
                AcquiredDocument(
                    source_id=source_id,
                    source_path=rel_path,
                    source_kind=spec.source_kind,
                    track_id=spec.track_id,
                    module_id=spec.module_id,
                    session_id=spec.session_id,
                    session_ids=session_ids,
                    default_concept_ids=list(spec.default_concept_ids),
                    pedagogical_rung=spec.pedagogical_rung,
                    guide_format=spec.guide_format,
                    title=meta.get("title") or spec.course_label or path.stem,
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
                session_ids=session_ids,
                default_concept_ids=list(spec.default_concept_ids),
                pedagogical_rung=spec.pedagogical_rung,
                guide_format=spec.guide_format,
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
