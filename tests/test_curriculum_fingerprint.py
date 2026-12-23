"""The course's ids and order never change by accident: everything a learner has finished is saved under them.

`tests/fixtures/curriculum_fingerprint.json` holds the ids, the order, and what each lesson is meant to teach, as they
were before the lessons were rewritten. This test builds the same picture from `content/` and wants an exact match.
Titles and summaries are wording, so they are left out.

Write it again ONLY when you mean to add, move or rename a lesson:
    uv run python tests/test_curriculum_fingerprint.py --write
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
CONTENT_DIR = REPO_ROOT / "content"
FIXTURE = REPO_ROOT / "tests" / "fixtures" / "curriculum_fingerprint.json"
SESSION_FIELDS = ("session_id", "module_id", "track_id", "order", "lesson_id", "objective_ids")
OBJECTIVE_FIELDS = ("objective_id", "session_id", "concept_ids", "critical", "outcome_ref")


def _sha(value: Any) -> str:
    canonical = json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]


def _load(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _session_fingerprint(bundle: dict[str, Any]) -> dict[str, Any]:
    objectives = [
        {**{field: o[field] for field in OBJECTIVE_FIELDS}, "description_sha": _sha(o["description"])}
        for o in bundle["objectives"]
    ]
    return {**{field: bundle["session"][field] for field in SESSION_FIELDS}, "objectives": objectives}


def compute_fingerprint(content_dir: Path = CONTENT_DIR) -> dict[str, Any]:
    tracks = _load(content_dir / "curriculum" / "tracks.json")["tracks"]
    entries = [entry for path in sorted((content_dir / "sessions").glob("*.json")) for entry in _load(path)["modules"]]
    return {
        "version": 3,
        "tracks": [{"track_id": t["track_id"], "number": t["number"], "module_ids": t["module_ids"]} for t in tracks],
        "corpus_sources_sha": _sha(_load(content_dir / "curriculum" / "corpus_sources.json")),
        "modules": [
            {field: entry["module"][field] for field in ("module_id", "track_id", "order", "session_ids")}
            for entry in entries
        ],
        "sessions": [_session_fingerprint(bundle) for entry in entries for bundle in entry["sessions"]],
    }


def _first_difference(expected: Any, actual: Any, path: str = "$") -> str | None:
    if type(expected) is not type(actual):
        return f"{path}: expected {type(expected).__name__}, got {type(actual).__name__}"
    if isinstance(expected, dict):
        for key in sorted(set(expected) | set(actual)):
            if key not in actual or key not in expected:
                return f"{path}.{key}: present on one side only"
            diff = _first_difference(expected[key], actual[key], f"{path}.{key}")
            if diff:
                return diff
        return None
    if isinstance(expected, list):
        if len(expected) != len(actual):
            return f"{path}: expected {len(expected)} entries, got {len(actual)}"
        for idx, (e, a) in enumerate(zip(expected, actual, strict=True)):
            diff = _first_difference(e, a, f"{path}[{idx}]")
            if diff:
                return diff
        return None
    return None if expected == actual else f"{path}: expected {expected!r}, got {actual!r}"


def test_ids_and_order_are_what_they_always_were() -> None:
    diff = _first_difference(_load(FIXTURE), compute_fingerprint())
    assert diff is None, f"The course's structure changed: {diff}"


def test_every_lesson_in_the_outline_has_its_file_and_no_file_is_left_over() -> None:
    from core.loader import load_curriculum

    catalog = load_curriculum(CONTENT_DIR)
    recorded = [session["session_id"] for session in _load(FIXTURE)["sessions"]]
    assert [s.session_id for s in catalog.sessions] == recorded
    assert sorted(catalog.lessons.lessons) == sorted(recorded)


def render_fixture(fingerprint: dict[str, Any]) -> str:
    """Valid JSON with one line per course, unit and lesson, so a change stays readable."""
    lines = ["{"]
    keys = list(fingerprint)
    for idx, key in enumerate(keys):
        value = fingerprint[key]
        comma = "," if idx < len(keys) - 1 else ""
        if isinstance(value, list):
            rows = [json.dumps(v, ensure_ascii=False, separators=(",", ":")) for v in value]
            body = ",\n".join(f"  {row}" for row in rows)
            lines.append(f"{json.dumps(key)}: [\n{body}\n]{comma}")
        else:
            lines.append(f"{json.dumps(key)}: {json.dumps(value, ensure_ascii=False)}{comma}")
    lines.append("}")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    if sys.argv[1:] != ["--write"]:
        raise SystemExit("usage: uv run python tests/test_curriculum_fingerprint.py --write")
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(render_fixture(compute_fingerprint()), encoding="utf-8")
    print(f"wrote {FIXTURE.relative_to(REPO_ROOT)}")
