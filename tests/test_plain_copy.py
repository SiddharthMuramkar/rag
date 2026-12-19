"""Plain-language guarantees for backend learner text (plan W1-E): no system words, links or quote debris."""

from __future__ import annotations

import ast
import json
import logging
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agent.adapters.excerpt_cleaning import clean_course_paragraph, clean_excerpt, clip
from agent.checks import find_expected_choice
from agent.lesson_state import SessionLockedError, compute_readiness
from agent.plain_language import INTERNAL_TERMS, find_internal_terms, replace_internal_terms
from agent.tutor_validation import validate_plain_language
from api.app import create_app
from core.domain import CheckQuestion, LessonProgress, Paragraph, RemediationPath, TutorTurn
from core.loader import load_curriculum
from core.progression import compute_curriculum_progression, ordered_catalog_sessions
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore
from retrieval.pipeline.runner import run_pipeline

REPO_ROOT = Path(__file__).resolve().parents[1]
# Tests may read the shared word list; the backend itself never reads files under web/.
BANNED = json.loads((REPO_ROOT / "web" / "src" / "copy" / "bannedJargon.json").read_text(encoding="utf-8"))
PROVIDER_KEYS = "OPENAI_API_KEY ANTHROPIC_API_KEY VERCEL_AI_GATEWAY_API_KEY AI_GATEWAY_API_KEY PINECONE_API_KEY".split()
GUARDED_IDS = {"corpus", "chunk-id", "tool-names", "tutor-turn", "widget", "widget-names", "relevance-floor"}
LEARNER_MODULES = (
    "agent/adapters/offline_composer.py agent/adapters/widget_reactions.py agent/lesson_state.py"
    " agent/decomposition.py core/progression.py core/lab_milestones.py assessment/open_graders.py"
    " assessment/remediation.py"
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


def _assert_plain(text: str, where: str, *, chrome: bool = False) -> None:
    hits = [rule_id for rule_id, pattern in SYSTEM + (CHROME if chrome else []) if pattern.search(text)]
    assert not hits, f"{where}: internal words {hits} in {text!r}"
    assert not LINK.search(text), f"{where}: raw link in {text!r}"
    assert not QUOTE_MARKER.search(text), f"{where}: '>' quote marker in {text!r}"


def _turn(text: str) -> TutorTurn:
    return TutorTurn(say=[Paragraph(text=text)])


# --- The guard's word list -------------------------------------------------------------------------------------
def test_guard_terms_mirror_the_banned_jargon_system_tier() -> None:
    system = {rule["id"]: rule for rule in BANNED["tiers"]["system"]}
    assert {term.rule_id for term in INTERNAL_TERMS} == GUARDED_IDS
    for term in INTERNAL_TERMS:
        assert term.rule_id in system, f"{term.rule_id} missing from bannedJargon.json system tier"
        assert term.pattern == system[term.rule_id]["pattern"]
        assert term.case_sensitive == bool(system[term.rule_id].get("case_sensitive"))


def test_guard_never_flags_course_words() -> None:
    course_text = "In this session we finish the first beat, then take the post-class test on chunky returns."
    assert find_internal_terms(course_text) == []
    assert validate_plain_language(_turn(course_text)).say[0].text == course_text


def test_guard_asks_for_a_retry_then_swaps_words_on_the_final_attempt(caplog: pytest.LogCaptureFixture) -> None:
    """Internal system words are scrubbed deterministically inline with a warning (zero ModelRetry / SSE reset, §6.2)."""
    leaky = _turn(
        "Drag the widget: the corpus has no chunk_id, so retrieve_source found nothing above the relevance floor."
    )
    with caplog.at_level(logging.WARNING, logger="agent.tutor_validation"):
        fixed = validate_plain_language(leaky)
    assert fixed.say[0].text == (
        "Drag the picture: the course has no source, so the course notes found nothing above the course coverage."
    )
    assert find_internal_terms(fixed.say[0].text) == []
    assert any("scrubbed internal word" in record.getMessage() for record in caplog.records)
    assert replace_internal_terms("Two Widgets and one TutorTurn.") == "Two Pictures and one Reply."

    widget_leak = _turn("Look at StatementExplorer and ClinicInvoice next to WaccAssembler.")
    swapped = validate_plain_language(widget_leak)
    assert find_internal_terms(swapped.say[0].text) == []
    assert "StatementExplorer" not in swapped.say[0].text
    assert "ClinicInvoice" not in swapped.say[0].text


# --- Fixed sentences the backend writes ------------------------------------------------------------------------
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
        _assert_plain(text, f"{module}:{line}", chrome=True)


def test_readiness_and_lock_messages_are_plain() -> None:
    from agent.ladder_state import initial_step_beat_id, ladder_rung_beat_id

    catalog = load_curriculum()
    ordered = ordered_catalog_sessions(catalog)
    first = ordered[0]
    first_lesson = catalog.get_lesson(first.session_id)
    v1_session = next(s for s in ordered if catalog.get_lesson(s.session_id).beats)
    v1_lesson = catalog.get_lesson(v1_session.session_id)

    # Check both v2_ladder (Class 1) and v1_beats (Classes 2-7) readiness copy.
    cases: list[tuple[Any, str, list[str], dict[str, Any]]] = []
    if first_lesson.pedagogy_version == "v2_ladder":
        rung_ids = [ladder_rung_beat_id(first.session_id, r.rung) for r in first_lesson.rungs]
        for done in ([], rung_ids[:1], rung_ids):
            for wrap_up in (False, True):
                cases.append(
                    (
                        first_lesson,
                        initial_step_beat_id(first_lesson),
                        done,
                        {"ladder": {"wrap_up_reached": wrap_up}},
                    )
                )
    beat_ids = [beat.beat_id for beat in v1_lesson.beats]
    for done in ([], beat_ids[:1], beat_ids[:-1], beat_ids):
        cases.append((v1_lesson, beat_ids[0], done, {}))

    for lesson, current_beat_id, done, visual_state in cases:
        progress = LessonProgress(
            user_id="learner.plain",
            session_id=lesson.session_id,
            current_beat_id=current_beat_id,
            completed_beat_ids=done,
            visual_state=visual_state,
            updated_at=datetime.now(UTC),
        )
        for has_test in (True, False):
            for completed in (True, False):
                for active in (None, RemediationPath.model_construct()):
                    _, message = compute_readiness(
                        lesson, progress, active, has_test=has_test, session_completed=completed
                    )
                    _assert_plain(message, "readiness_message", chrome=True)

    for missing in ([], ["concept.wacc"]):
        _assert_plain(SessionLockedError(first.session_id, missing).locked_reason, "SessionLockedError", chrome=True)

    progression = compute_curriculum_progression(catalog, completed_session_ids=())
    reasons = {state.locked_reason for state in progression.sessions.values() if state.locked_reason}
    reasons |= {lab.locked_reason for lab in progression.labs.values() if lab.locked_reason}
    class1_ids = [s.session_id for s in ordered_catalog_sessions(catalog) if s.track_id == "track.1_accounting"]
    gated_prog = compute_curriculum_progression(catalog, completed_session_ids=class1_ids, enabled_lab_ids={"lab.1_2"})
    reasons |= {state.locked_reason for state in gated_prog.sessions.values() if state.locked_reason}
    assert reasons
    for reason in reasons:
        _assert_plain(QUOTED_TITLE.sub("“title”", reason), "locked_reason", chrome=True)


# --- Slide and transcript cleanup -------------------------------------------------------------------------------
CLEANUP_CASES = {
    "Key topics covered in Prof. Damodaran's deck: SESSION 3: THE COST OF CAPITAL; _Figure 1.1 Hurdle rates_;"
    " Debt ratios; Session 39": "This lesson covers: The cost of capital; Figure 1.1 Hurdle rates; Debt ratios.",
    "Walkthrough focus: 1. The Concept of a Business; 2. The Importance of Cash Flows": (
        "In this step: The Concept of a Business; The Importance of Cash Flows."
    ),
    "THE COST OF EQUITY\nThe cost of equity is the return investors require. See http://pages.stern.nyu.edu/~adamodar/"
    " and www.damodaran.com for data.": "The cost of equity is the return investors require.",
    "> The value of a business is the present value of its cash flows.\n> Growth has to be paid for.": (
        "The value of a business is the present value of its cash flows. Growth has to be paid for."
    ),
    "Es<ma<ng Ra9os and Ge?ng there. The payout ratio measures how much of earnings is paid out.": (
        "The payout ratio measures how much of earnings is paid out."
    ),
    "Test Statistic|p-value H0 (5%)| Shapiro-Wilk W|0.95291\nA fat-tailed distribution has more extreme outcomes.": (
        "A fat-tailed distribution has more extreme outcomes."
    ),
    "Slides: https://pages.stern.nyu.edu/~adamodar/pdfiles/CLC/slides/Ch20.pdf Exercise: Given what you have learned,"
    " has your view changed?": "Exercise: Given what you have learned, has your view changed?",
}


@pytest.mark.parametrize(("raw", "expected"), CLEANUP_CASES.items())
def test_slide_debris_is_cleaned(raw: str, expected: str) -> None:
    assert clean_excerpt(raw) == expected
    _assert_plain(clean_course_paragraph(raw), "clean_course_paragraph")


def test_clip_ends_on_a_sentence_or_whole_word() -> None:
    text = "The first sentence is long enough. Another sentence runs well past the limit."
    assert clip(text, 50) == "The first sentence is long enough."
    assert clip(text, 200) == text
    assert clip("Discounting divides every future cash flow by one plus the rate", 30) == "Discounting divides every…"


# --- Offline lessons, end to end --------------------------------------------------------------------------------
@pytest.fixture
def offline_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    for key in PROVIDER_KEYS:
        monkeypatch.setenv(key, "")


def _post(client: TestClient, url: str, headers: dict[str, str], body: dict[str, Any] | None = None) -> dict[str, Any]:
    response = client.post(url, json=body, headers=headers) if body else client.post(url, headers=headers)
    assert response.status_code == 200, f"{url} {body}: {response.status_code} {response.text[:300]}"
    state: dict[str, Any] = response.json()
    return state


def _answers(state: dict[str, Any]) -> tuple[str, str] | None:
    payload = state["turns"][-1]["tutor_turn"]["check"]
    if not payload:
        return None
    check = CheckQuestion.model_validate(payload)
    right = find_expected_choice(check) or check.expected_idea
    wrong = next((choice for choice in check.choices or [] if choice != right), "I honestly have no idea.")
    return right, wrong


def _answer(choice: str) -> dict[str, Any]:
    return {"action": "answer_check", "selected_choice": choice, "message": choice}


def _walk_first_lesson(client: TestClient, session_id: str, headers: dict[str, str]) -> list[str]:
    """start → continue ×2 → confused → off-topic question → wrong answer → right answers until back on track."""
    url = f"/api/lesson/{session_id}"
    states = [_post(client, f"{url}/start", headers)]
    for body in (
        {"action": "continue"},
        {"action": "continue"},
        {"action": "confused", "message": "I don't get this at all."},
        {"action": "message", "message": "What is the best recipe for banana bread?"},
    ):
        states.append(_post(client, f"{url}/turn", headers, body))
    answers = _answers(states[-1])
    assert answers is not None, f"{session_id}: no check to answer"
    states.append(_post(client, f"{url}/turn", headers, _answer(answers[1])))
    right_answers = 0
    while (answers := _answers(states[-1])) is not None and right_answers < 6:  # extra-help paths can be long
        states.append(_post(client, f"{url}/turn", headers, _answer(answers[0])))
        right_answers += 1
        if states[-1]["active_remediation"] is None:
            break
    assert right_answers >= 1, f"{session_id}: no check left to answer correctly"
    states.append(_post(client, f"{url}/turn", headers, {"action": "continue"}))
    said = [p["text"] for turn in states[-1]["turns"] for p in turn["tutor_turn"]["say"]]
    assert len(states[-1]["turns"]) >= 8
    return [state["readiness_message"] for state in states] + said


def test_offline_first_lesson_of_every_class_stays_plain(tmp_path: Path, offline_env: None) -> None:
    index = tmp_path / "05_index.jsonl"
    run_pipeline(
        repo_root=REPO_ROOT,
        out_dir=tmp_path / "pipeline",
        concept_tags_path=tmp_path / "concept_tags.json",
        snapshot_path=index,
        embeddings=LocalHashEmbeddings(),
        store=InMemoryVectorStore(),
    )
    app = create_app(f"sqlite:///{tmp_path / 'plain.db'}", index_path=index)
    ordered = ordered_catalog_sessions(app.state.catalog)
    firsts: dict[str, str] = {}
    for session in ordered:
        firsts.setdefault(session.track_id, session.session_id)
    assert len(firsts) == 7
    try:
        with TestClient(app) as client:
            locked = client.post(f"/api/lesson/{ordered[1].session_id}/start", headers={"x-learner-id": "learner.new"})
            assert locked.status_code == 403
            detail = locked.json()["detail"]
            assert detail["error"] == "session_locked"
            _assert_plain(QUOTED_TITLE.sub("“title”", detail["locked_reason"]), "403 locked_reason", chrome=True)

            headers = {"x-learner-id": "learner.plain_copy"}
            preferences = client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers)
            assert preferences.status_code == 200
            for track_id, session_id in firsts.items():
                for text in _walk_first_lesson(client, session_id, headers):
                    _assert_plain(text, f"{track_id} {session_id}")

            tested = next(session for session in ordered if session.has_test)
            blocked = client.post(f"/api/lesson/{tested.session_id}/complete", headers=headers)
            assert blocked.status_code == 400
            _assert_plain(str(blocked.json()["detail"]), "complete detail", chrome=True)
    finally:
        app.state.db.close()


def test_offline_question_the_course_does_not_cover_gets_a_plain_answer(tmp_path: Path, offline_env: None) -> None:
    empty_index = tmp_path / "empty.jsonl"
    empty_index.write_text("", encoding="utf-8")
    app = create_app(f"sqlite:///{tmp_path / 'miss.db'}", index_path=empty_index)
    url = f"/api/lesson/{ordered_catalog_sessions(app.state.catalog)[0].session_id}"
    headers = {"x-learner-id": "learner.miss"}
    try:
        with TestClient(app) as client:
            _post(client, f"{url}/start", headers)
            state = _post(client, f"{url}/turn", headers, {"action": "message", "message": "Which team should I back?"})
    finally:
        app.state.db.close()
    say = [p["text"] for p in state["turns"][-1]["tutor_turn"]["say"]]
    assert say[0] == "This course doesn't cover that question, so I won't guess at an answer."
    assert say[1].startswith("The closest idea this lesson does cover is ")
    for text in say + [state["readiness_message"]]:
        _assert_plain(text, "grounding miss")


def test_offline_widget_event_reactions_stay_plain(tmp_path: Path, offline_env: None) -> None:
    empty_index = tmp_path / "empty.jsonl"
    empty_index.write_text("", encoding="utf-8")
    app = create_app(f"sqlite:///{tmp_path / 'widget_plain.db'}", index_path=empty_index)
    headers = {"x-learner-id": "learner.widget_plain"}
    raw_identifier = re.compile(
        r"\b(?:WaccAssembler|ValuationModel|SensitivityTornado|StatementExplorer)\b|[a-z]+_[a-z]+"
    )
    try:
        with TestClient(app) as client:
            assert (
                client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers).status_code == 200
            )
            sid = "session.4_13_hurdle_rates_weights_and_wacc"
            _post(client, f"/api/lesson/{sid}/start", headers)
            ev = client.post(
                "/api/widgets/events",
                json={
                    "session_id": sid,
                    "beat_id": "beat.4_13_hurdle_rates_weights_and_wacc_02_mechanics",
                    "widget": "WaccAssembler",
                    "control": "debt_weight_pct",
                    "old_value": 18.0,
                    "new_value": 40.0,
                    "output_snapshot": {
                        "cost_of_equity_pct": 7.0,
                        "pre_tax_cost_of_debt_pct": 5.1,
                        "after_tax_cost_of_debt_pct": 3.83,
                        "equity_weight_pct": 60.0,
                        "debt_weight_pct": 40.0,
                        "wacc_pct": 5.73,
                        "tax_shield_benefit_pct": 1.28,
                    },
                },
                headers=headers,
            )
            assert ev.status_code == 201
            state = _post(
                client,
                f"/api/lesson/{sid}/turn",
                headers,
                {"action": "jump_beat", "beat_id": "beat.4_13_hurdle_rates_weights_and_wacc_02_mechanics"},
            )
            say = [p["text"] for p in state["turns"][-1]["tutor_turn"]["say"]]
            joined = " ".join(say)
            assert "WACC Assembler" in joined
            assert "debt weight" in joined
            assert "computed in code" not in joined.lower()
            for text in say:
                _assert_plain(text, "widget reaction", chrome=True)
                assert not raw_identifier.search(text), f"Raw identifier leaked: {text!r}"
                assert "=" not in text or " = " in text, f"Raw k=v dump leaked: {text!r}"
    finally:
        app.state.db.close()
