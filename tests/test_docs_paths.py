"""Verify that core architecture docs reference real repo paths and no retired plumbing (Step 0 / S15)."""

from __future__ import annotations

import re
from pathlib import Path
from urllib.parse import unquote

from assessment.lesson_result import PASS_THRESHOLD_FRACTION, meets_pass_threshold

ROOT = Path(__file__).resolve().parent.parent
CHECKED_DOCS = ("SPEC.md", "README.md", "ARCHITECTURE.md")

# Match markdown links to relative repo paths: [label](path/to/file#anchor)
_MD_LINK_RE = re.compile(r"\]\(([^)\s]+)\)")
# Match backticked relative repo paths containing a slash (e.g. `api/app.py`, `web/widgets/`, `core/domain/`)
_BACKTICK_PATH_RE = re.compile(r"`([A-Za-z0-9_.\-\[\]%/]+/[A-Za-z0-9_.\-\[\]%/*]*)`")

# Leading segments that denote real repository roots rather than URL routes or prose fractions.
_REPO_ROOTS = (
    "api/",
    "agent/",
    "assessment/",
    "content/",
    "core/",
    "data/",
    "docs/",
    "eval/",
    "labs/",
    "mastery/",
    "migrations/",
    "persistence/",
    "prepared/",
    "retrieval/",
    "scripts/",
    "tests/",
    "transcripts/",
    "web/",
    ".github/",
    # Two that are gone, so a doc that still names a file in them fails.
    "visuals/",
    "widgets/",
)

_FORBIDDEN_SNIPPETS = (
    "ragbot/",
    "RAGBOT_TUTOR_MODEL",
)


def _strip_code_fences(text: str) -> str:
    return re.sub(r"```.*?```", "", text, flags=re.DOTALL)


def _normalize_candidate(raw: str) -> str | None:
    cleaned = unquote(raw.split("#", 1)[0].strip())
    if not cleaned or cleaned.startswith(("http://", "https://", "mailto:", "/", "./")):
        return None
    if "*" in cleaned or "{" in cleaned or "}" in cleaned or ":" in cleaned:
        return None
    if cleaned.endswith("..."):
        return None
    if any(cleaned.startswith(prefix) for prefix in _REPO_ROOTS) or cleaned in {
        "SPEC.md",
        "README.md",
        "ARCHITECTURE.md",
        "CHANGE-RECIPES.md",
        "CLAUDE.md",
        "AGENTS.md",
        "PROGRESS.md",
        "GLOSSARY.md",
        "app.py",
        "pyproject.toml",
    }:
        return cleaned
    return None


def test_core_docs_reference_only_existing_paths() -> None:
    missing: list[str] = []
    for doc_name in CHECKED_DOCS:
        doc_path = ROOT / doc_name
        assert doc_path.exists(), f"Missing doc {doc_name}"
        text = _strip_code_fences(doc_path.read_text(encoding="utf-8"))
        candidates: set[str] = set()
        for match in _MD_LINK_RE.findall(text):
            norm = _normalize_candidate(match)
            if norm is not None:
                candidates.add(norm)
        for match in _BACKTICK_PATH_RE.findall(text):
            norm = _normalize_candidate(match)
            if norm is not None:
                candidates.add(norm)
        assert candidates, f"Expected repo paths in {doc_name}"
        for rel in sorted(candidates):
            target = ROOT / rel.rstrip("/")
            if not target.exists():
                missing.append(f"{doc_name}: {rel}")
    assert not missing, f"Broken repo paths in docs: {missing}"


def test_core_docs_contain_no_retired_ragbot_references() -> None:
    violations: list[str] = []
    for doc_name in CHECKED_DOCS:
        text = (ROOT / doc_name).read_text(encoding="utf-8")
        for forbidden in _FORBIDDEN_SNIPPETS:
            if forbidden in text:
                violations.append(f"{doc_name} contains retired reference {forbidden!r}")
    assert not violations, f"Stale doc references found: {violations}"


def test_canonical_pass_threshold_is_two_thirds() -> None:
    assert PASS_THRESHOLD_FRACTION == (2, 3)
    assert meets_pass_threshold(2, 3) is True
    assert meets_pass_threshold(1, 3) is False
    assert meets_pass_threshold(4, 6) is True
    assert meets_pass_threshold(0, 0) is False
