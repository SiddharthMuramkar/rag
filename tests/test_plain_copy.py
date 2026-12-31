"""Everything the backend says to a learner is in plain words: nothing from our machinery, no links, no quote marks."""

from __future__ import annotations

import ast
import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent.plain_language import INTERNAL_TERMS, find_internal_terms
from api.app import create_app
from api.retired import PAGE_UPDATED
from classroom.wording import tidy
from core.loader import load_curriculum
from core.progression import compute_curriculum_progression, ordered_catalog_sessions

REPO_ROOT = Path(__file__).resolve().parents[1]
# Tests may read the shared word list; the backend itself never reads files under web/.
BANNED = json.loads((REPO_ROOT / "web" / "src" / "copy" / "bannedJargon.json").read_text(encoding="utf-8"))
GUARDED_IDS = {"corpus", "chunk-id", "tool-names", "scene", "sub-widget", "relevance-floor"}
LEARNER_MODULES = (
    "agent/adapters/event_stream.py classroom/offline.py classroom/errors.py core/progression.py"
    " core/lab_milestones.py assessment/lesson_result.py"
).split()
LINK = re.compile(r"https?://|www\.", re.IGNORECASE)
QUOTE_MARKER = re.compile(r"(?:^|\n|[.!?]\s+)>\s")  # "> quoted slide text", not "Price > Value"
QUOTED_TITLE = re.compile(r"“[^”]*”")
IDENTIFIER = re.compile(r"^[A-Za-z_][A-Za-z0-9_.]*$")
DOC_OWNERS = (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)


def _rules(tier: str) -> list[tuple[str, re.Pattern[str]]]:
    flags = {True: 0, False: re.IGNORECASE}
    return [(r["id"], re.compile(r["pattern"], flags[bool(r.get("case_sensitive"))])) for r in BANNED["tiers"][tier]]


SYSTEM, CHROME = _rules("system"), _rules("chrome")


def _assert_plain(text: str, where: str) -> None:
    hits = [rule_id for rule_id, pattern in SYSTEM + CHROME if pattern.search(text)]
    assert not hits, f"{where}: internal words {hits} in {text!r}"
    assert not LINK.search(text), f"{where}: raw link in {text!r}"
    assert not QUOTE_MARKER.search(text), f"{where}: '>' quote marker in {text!r}"


# --- The words the tutor's replies are cleaned of ------------------------------------------------------------------


def test_the_two_word_lists_agree() -> None:
    system = {rule["id"]: rule for rule in BANNED["tiers"]["system"]}
    assert {term.rule_id for term in INTERNAL_TERMS} == GUARDED_IDS
    for term in INTERNAL_TERMS:
        assert term.pattern == system[term.rule_id]["pattern"]
        assert term.case_sensitive == bool(system[term.rule_id].get("case_sensitive"))


def test_the_professors_own_words_are_left_alone() -> None:
    his = "In this session we finish the first beat, then take the post-class test on chunky returns."
    assert find_internal_terms(his) == []
    assert tidy(his) == his
    widget_copy = "Move the slider in this widget or compare live widgets."
    assert find_internal_terms(widget_copy) == []
    assert tidy(widget_copy) == widget_copy
    _assert_plain(widget_copy, "canonical_widget")


def test_inside_words_become_plain_ones() -> None:
    leaky = "Corpora have no chunk_id, so look_up found nothing above the relevance floor for this scene or sub-widget."
    assert find_internal_terms(leaky) == [
        "Corpora",
        "chunk_id",
        "look_up",
        "scene",
        "sub-widget",
        "relevance floor",
    ]
    fixed = tidy(leaky)
    assert (
        fixed == "Course have no source, so look up found nothing above the course coverage"
        " for this widget or breakdown."
    )
    assert find_internal_terms(fixed) == []


@pytest.mark.parametrize(
    ("text", "expected_rule"),
    [
        ("Rendered with A2UI.", "a2ui"),
        ("Open the scene.", "scene"),
        ("Show a sub-widget here.", "sub-widget"),
        ("Check formula.wacc first.", "raw-content-id"),
        ("Attempt fra.0123456789abcdef failed.", "raw-content-id"),
        ("Saved item sw.0123456789abcdef.", "raw-content-id"),
    ],
)
def test_v4_internal_terms_and_raw_ids_are_blocked(text: str, expected_rule: str) -> None:
    hits = [rule_id for rule_id, pattern in SYSTEM if pattern.search(text)]
    assert expected_rule in hits


# --- Fixed sentences the backend writes ----------------------------------------------------------------------------


def _string_literals(path: Path) -> list[tuple[int, str]]:
    """Prose string literals: no docstrings, bare keys/IDs, or developer-only exception messages."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    docstrings = {ast.get_docstring(node, clean=False) for node in ast.walk(tree) if isinstance(node, DOC_OWNERS)}
    in_raise = {id(child) for node in ast.walk(tree) if isinstance(node, ast.Raise) for child in ast.walk(node)}
    found: list[tuple[int, str]] = []
    for n in ast.walk(tree):
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in in_raise:
            if n.value not in docstrings and not IDENTIFIER.match(n.value.strip() or "_"):
                found.append((n.lineno, n.value))
    return found


@pytest.mark.parametrize("module", LEARNER_MODULES)
def test_learner_sentences_in_code_are_plain(module: str) -> None:
    for line, text in _string_literals(REPO_ROOT / module):
        _assert_plain(text, f"{module}:{line}")


def test_why_a_lesson_is_closed_is_said_plainly() -> None:
    catalog = load_curriculum()
    found = compute_curriculum_progression(catalog, completed_session_ids=())
    reasons = {s.locked_reason for s in [*found.sessions.values(), *found.labs.values()] if s.locked_reason}
    assert reasons
    for reason in reasons:
        _assert_plain(QUOTED_TITLE.sub("“title”", reason), "locked_reason")


def test_what_someone_with_a_stale_page_or_a_closed_lesson_reads_is_plain(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    _assert_plain(PAGE_UPDATED, "page_updated")
    app = create_app(":memory:")
    try:
        with TestClient(app) as client:
            for lesson in ordered_catalog_sessions(app.state.catalog)[1:3]:
                closed = client.get(f"/api/classroom/{lesson.session_id}")
                assert closed.status_code == 403
                _assert_plain(QUOTED_TITLE.sub("“title”", closed.json()["detail"]["locked_reason"]), lesson.session_id)
    finally:
        app.state.db.close()
