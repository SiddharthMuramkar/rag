"""The course STRUCTURE is frozen: wording may change, IDs, order, widgets, checks and answer keys may not.

`tests/fixtures/curriculum_fingerprint.json` was recorded from the generated content BEFORE the plain-copy
rewrite of the builder's template sentences. This test rebuilds the same fingerprint from `content/` and
requires an exact match, so a copy edit can never silently move a lesson, drop a widget, change a check or
alter an answer key.

Wording fields (`text`, `title`, `prompt`, `artifact_excerpt`, `summary`) are deliberately left out: those are
the only fields the plain-copy work may change. Everything else is either recorded verbatim (IDs, order,
flags) or hashed (widget props, check expected ideas, item answer keys).

Regenerate ONLY for an intentional structural change:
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

WORDING_KEYS = frozenset({"text", "title", "prompt", "artifact_excerpt", "summary"})
EXPECTED_COUNTS = {"tracks": 7, "sessions": 163, "tests": 136, "steps": 489, "beats": 453, "rungs": 36}

# Fields that decide whether an answer is right, per item type.
_ANSWER_KEY_FIELDS: dict[str, tuple[str, ...]] = {
    "multiple_choice": ("options", "correct_option_id", "distractors"),
    "numeric": ("expected_value", "tolerance", "unit", "accepts_work"),
    "classification": ("prompt_items", "categories", "expected_mapping"),
    "interpretation": ("rubric",),
    "model_task": ("initial_props", "expected_assertions", "tolerance"),
}


def _sha(value: Any) -> str:
    canonical = json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]


def _without_wording(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _without_wording(v) for k, v in value.items() if k not in WORDING_KEYS}
    if isinstance(value, list):
        return [_without_wording(v) for v in value]
    return value


def _load(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _beat_fingerprint(beat: dict[str, Any]) -> dict[str, Any]:
    check = beat.get("check")
    return {
        "beat_id": beat["beat_id"],
        "session_id": beat["session_id"],
        "order": beat["order"],
        "concept_id": beat["concept_id"],
        "paragraph_terms": [p.get("terms", []) for p in beat["paragraphs"]],
        "paragraph_source_refs_sha": _sha([p.get("source_refs", []) for p in beat["paragraphs"]]),
        "widgets": [
            {
                "widget": w["widget"],
                "props_sha": _sha(w["props"]),
                "anchor": w.get("anchor", "after_text"),
                "interactive": w.get("interactive", True),
                "report_events": w.get("report_events", True),
            }
            for w in beat.get("widgets", [])
        ],
        "check": None
        if check is None
        else {
            "concept_id": check["concept_id"],
            "choices": check.get("choices"),
            "expected_idea_sha": _sha(check["expected_idea"]),
        },
    }


def _rung_fingerprint(rung: dict[str, Any]) -> dict[str, Any]:
    return {
        "rung": rung["rung"],
        "concept_ids": rung["concept_ids"],
        "starter_macro": rung.get("starter_macro"),
        "source_refs_sha": _sha(rung.get("source_refs", [])),
    }


def _goal_fingerprint(goal: dict[str, Any]) -> dict[str, Any]:
    return {
        "goal_id": goal["goal_id"],
        "objective_id": goal["objective_id"],
        "concept_id": goal["concept_id"],
    }


def _practice_fingerprint(practice: dict[str, Any]) -> dict[str, Any]:
    return {
        "practice_id": practice["practice_id"],
        "concept_id": practice["concept_id"],
        "choices": practice.get("choices"),
        "correct_choice": practice.get("correct_choice"),
        "expected_idea_sha": _sha(practice["expected_idea"]),
    }


def _session_fingerprint(bundle: dict[str, Any]) -> dict[str, Any]:
    session = bundle["session"]
    lesson = bundle["lesson"]
    pedagogy_version = lesson.get("pedagogy_version", "v1_beats")
    lesson_fp: dict[str, Any] = {
        "lesson_id": lesson["lesson_id"],
        "session_id": lesson["session_id"],
        "pedagogy_version": pedagogy_version,
        "beats": [_beat_fingerprint(b) for b in lesson["beats"]],
    }
    if pedagogy_version == "v2_ladder":
        lesson_fp["rungs"] = [_rung_fingerprint(r) for r in lesson.get("rungs", [])]
        lesson_fp["learning_goals"] = [_goal_fingerprint(g) for g in lesson.get("learning_goals", [])]
        lesson_fp["optional_practice"] = [_practice_fingerprint(p) for p in lesson.get("optional_practice", [])]
    return {
        "session_id": session["session_id"],
        "module_id": session["module_id"],
        "track_id": session["track_id"],
        "order": session["order"],
        "lesson_id": session["lesson_id"],
        "objective_ids": session["objective_ids"],
        "callbacks": session["callbacks"],
        "has_test": session["has_test"],
        "is_capstone": session["is_capstone"],
        "objectives": [
            {
                "objective_id": o["objective_id"],
                "session_id": o["session_id"],
                "concept_ids": o["concept_ids"],
                "critical": o["critical"],
                "outcome_ref": o["outcome_ref"],
                "description_sha": _sha(o["description"]),
            }
            for o in bundle["objectives"]
        ],
        "lesson": {
            "lesson_id": lesson["lesson_id"],
            "session_id": lesson["session_id"],
            "pedagogy_version": lesson.get("pedagogy_version", "v1_beats"),
            "beats": [_beat_fingerprint(b) for b in lesson.get("beats", [])],
            "rungs": [_rung_fingerprint(r) for r in lesson.get("rungs", [])],
            "learning_goals": [_goal_fingerprint(g) for g in lesson.get("learning_goals", [])],
            "optional_practice": [_practice_fingerprint(p) for p in lesson.get("optional_practice", [])],
        },
    }


def _item_fingerprint(item: dict[str, Any]) -> dict[str, Any]:
    item_type = item["item_type"]
    key = {field: item.get(field) for field in _ANSWER_KEY_FIELDS[item_type]}
    return {
        "item_id": item["item_id"],
        "item_type": item_type,
        "objective_id": item["objective_id"],
        "concept_ids": item["concept_ids"],
        "answer_key_sha": _sha(key),
        "structure_sha": _sha(_without_wording(item)),
    }


def compute_fingerprint(content_dir: Path = CONTENT_DIR) -> dict[str, Any]:
    """Structural fingerprint of the generated curriculum + item bank (wording excluded)."""
    tracks = _load(content_dir / "curriculum" / "tracks.json")["tracks"]
    modules: list[dict[str, Any]] = []
    sessions: list[dict[str, Any]] = []
    for path in sorted((content_dir / "sessions").glob("*.json")):
        for entry in _load(path)["modules"]:
            module = entry["module"]
            modules.append(
                {
                    "module_id": module["module_id"],
                    "track_id": module["track_id"],
                    "order": module["order"],
                    "session_ids": module["session_ids"],
                }
            )
            sessions.extend(_session_fingerprint(bundle) for bundle in entry["sessions"])
    items: list[dict[str, Any]] = []
    for path in sorted((content_dir / "items").glob("*.json")):
        items.extend(_item_fingerprint(item) for item in _load(path)["items"])
    corpus_sources = _load(content_dir / "curriculum" / "corpus_sources.json")
    beat_count = sum(len(s["lesson"]["beats"]) for s in sessions)
    rung_count = sum(len(s["lesson"].get("rungs", [])) for s in sessions)
    return {
        "version": 2,
        "counts": {
            "tracks": len(tracks),
            "modules": len(modules),
            "sessions": len(sessions),
            "tests": sum(1 for s in sessions if s["has_test"]),
            "steps": beat_count + rung_count,
            "beats": beat_count,
            "rungs": rung_count,
            "v2_lessons": sum(1 for s in sessions if s["lesson"]["pedagogy_version"] == "v2_ladder"),
            "learning_goals": sum(len(s["lesson"]["learning_goals"]) for s in sessions),
            "optional_practice": sum(len(s["lesson"]["optional_practice"]) for s in sessions),
            "widget_mounts": sum(len(b["widgets"]) for s in sessions for b in s["lesson"]["beats"]),
            "checks": sum(1 for s in sessions for b in s["lesson"]["beats"] if b["check"] is not None),
            "items": len(items),
        },
        "tracks": [{"track_id": t["track_id"], "number": t["number"], "module_ids": t["module_ids"]} for t in tracks],
        "corpus_sources_sha": _sha(corpus_sources),
        "modules": modules,
        "sessions": sessions,
        "items": items,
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


def test_headline_counts_are_unchanged() -> None:
    counts = compute_fingerprint()["counts"]
    assert {k: counts[k] for k in EXPECTED_COUNTS} == EXPECTED_COUNTS


def test_structure_matches_recorded_fingerprint() -> None:
    recorded = _load(FIXTURE)
    actual = compute_fingerprint()
    diff = _first_difference(recorded, actual)
    assert diff is None, f"Curriculum structure changed (wording-only edits are allowed): {diff}"


def test_loaded_catalog_agrees_with_fingerprint() -> None:
    from assessment.item_bank import load_seed_items
    from core.loader import load_curriculum

    catalog = load_curriculum(CONTENT_DIR)
    recorded = _load(FIXTURE)
    assert [s.session_id for s in catalog.sessions] == [s["session_id"] for s in recorded["sessions"]]
    assert sum(len(lesson.beats) for lesson in catalog.lessons_by_session.values()) == recorded["counts"]["beats"]
    assert sum(len(lesson.rungs) for lesson in catalog.lessons_by_session.values()) == recorded["counts"]["rungs"]
    items = load_seed_items(catalog, CONTENT_DIR / "items")
    assert sorted(i.item_id for i in items) == sorted(i["item_id"] for i in recorded["items"])


def render_fixture(fingerprint: dict[str, Any]) -> str:
    """Valid JSON with one line per track/module/session/item, so a structural diff stays readable."""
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
