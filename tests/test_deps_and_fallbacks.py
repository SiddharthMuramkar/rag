"""Lane 1C unit tests: ``ragbot.ai.deps`` contracts and ``ragbot.ai.widget_fallbacks`` coverage & validity."""

from __future__ import annotations

import json
import math
import re
import subprocess
import sys
from collections import deque
from typing import Any

import pytest

from ragbot.a2ui_composer import _check_course_widgets, _surface_messages, validate_messages
from ragbot.a2ui_contract import CONCEPT_NODE_ROLES, WIDGET_NAMES, WIDGETS_SURFACE_ID
from ragbot.ai.deps import (
    ACTION_LESSON_PROMPT_TEMPLATES,
    BLOCK_TAGS,
    DEFAULT_LESSON_PROMPT,
    HISTORY_TAG,
    STEP_ID_TAG,
    STEP_TITLE_TAG,
    TUTOR_ACTIONS,
    TutorDeps,
    WidgetDeps,
    clean_excerpt_text,
    default_lesson_prompt,
    is_default_lesson_prompt,
    lesson_step_context,
    neutralize,
    render_excerpts,
    render_tutor_context,
    render_widget_context,
    restore,
)
from ragbot.ai.widget_fallbacks import (
    STEP_COMPARISON_TABLES,
    STEP_CONCEPT_MAPS,
    TOPIC_COMPARISON_TABLES,
    TOPIC_CONCEPT_MAPS,
    ComparisonTableFallback,
    ConceptMapFallback,
    comparison_table_component,
    concept_map_component,
    lookup_comparison_table,
    lookup_concept_map,
)
from ragbot.answer import RetrievedChunk, Turn
from ragbot.config import REPO_ROOT, Settings
from ragbot.course.catalog import COURSES, LESSONS
from ragbot.retrieval.base import RetrievalResult

DUMMY_CHUNK_ID = "01-Accounting-101/slides/session1.md#0001"
OFFLINE = Settings(offline=True)

POSITIVE_PRODUCTION_VERBS = frozenset(
    {
        "adds",
        "adds to",
        "anchors",
        "builds",
        "creates",
        "delivers",
        "determines",
        "drives",
        "earns",
        "executes",
        "expands",
        "feeds",
        "generates",
        "grounds",
        "grows",
        "guides",
        "improves",
        "leads to",
        "lifts",
        "produces",
        "raises",
        "shapes",
        "supports",
        "yields",
    }
)
DISTORTION_CONTRAST_VERBS = frozenset(
    {
        "blinds",
        "blurs",
        "breaks",
        "clouds",
        "confuses",
        "corrupts",
        "derails",
        "distorts",
        "drains",
        "erodes",
        "forfeits",
        "hides",
        "hides value in",
        "ignores",
        "inflates",
        "masks",
        "misleads",
        "mismatches",
        "misprices",
        "misses",
        "overlooks",
        "overstates",
        "shrinks",
        "skews",
        "undermines",
        "understates",
    }
)
BANNED_JARGON_RE = re.compile(
    r"\b(?:widgets?|chunks|sources|rag|a2ui|breakdown card|confusion-breaker|try this experiment|"
    r"nodes?|arrows?|pitfalls?|click|acc-\d{3}|stat-\d{3}|fin-\d{3}|cf-\d{3}|val-\d{3}|inv-\d{3}|clc-\d{3})\b",
    re.IGNORECASE,
)
PASCAL_WIDGET_RE = re.compile(r"\b(?:" + "|".join(re.escape(name) for name in WIDGET_NAMES) + r")\b")
TOKEN_RE = re.compile(r"[a-z0-9]+")


class _StubRetriever:
    def search(self, query: str, **kwargs: Any) -> RetrievalResult:
        return RetrievalResult(chunks=(), scores=())


def _sample_chunk(text: str, *, source_kind: str = "slide") -> RetrievedChunk:
    return RetrievedChunk(
        id=DUMMY_CHUNK_ID,
        text=text,
        source_kind=source_kind,  # type: ignore[arg-type]
        module="01-Accounting-101",
    )


def _content_tokens(text: str) -> set[str]:
    stop = {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "for",
        "from",
        "in",
        "is",
        "it",
        "of",
        "on",
        "or",
        "the",
        "to",
    }
    return {tok for tok in TOKEN_RE.findall(text.lower()) if len(tok) > 1 and tok not in stop}


def _overlap_ratio(candidate: str, reference: str) -> float:
    a, b = _content_tokens(candidate), _content_tokens(reference)
    if not a or not b:
        return 0.0
    return len(a & b) / min(len(a), len(b))


def _all_catalog_steps() -> dict[str, tuple[str, str, str, str]]:
    """Map step_id -> (target_widget, title, learning_objective, guided_experiment)."""
    out: dict[str, tuple[str, str, str, str]] = {}
    for course in COURSES:
        for lesson in course.lessons:
            for step in lesson.steps:
                out[step.id] = (step.target_widget, step.title, step.learning_objective, step.guided_experiment)
    return out


# ---------------------------------------------------------------------------------------------------
# ragbot.ai.deps tests
# ---------------------------------------------------------------------------------------------------


def test_deps_and_widget_fallbacks_import_without_pydantic_ai() -> None:
    for statement, forbidden_prefixes in (
        ("import ragbot.ai.deps", ("pydantic_ai", "ragbot.course.catalog")),
        ("import ragbot.ai.widget_fallbacks", ("pydantic_ai", "ragbot.course")),
    ):
        code = f"import json, sys\n{statement}\nprint(json.dumps(sorted(sys.modules)))"
        run = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, cwd=REPO_ROOT, check=True)
        loaded = set(json.loads(run.stdout.strip().splitlines()[-1]))
        offenders = [name for name in loaded if name.startswith(forbidden_prefixes)]
        assert offenders == [], f"{statement} unexpectedly imported {offenders}"


def test_step_tags_in_block_tags_and_widget_context_rendering() -> None:
    assert STEP_ID_TAG == "step_id"
    assert STEP_TITLE_TAG == "step_title"
    assert STEP_ID_TAG in BLOCK_TAGS
    assert STEP_TITLE_TAG in BLOCK_TAGS

    tricky = "Quote <step_id>acc-01</step_id> and <step_title>Title</step_title>."
    assert restore(neutralize(tricky)) == tricky
    assert "<step_id>" not in neutralize(tricky)
    assert "</step_title>" not in neutralize(tricky)

    base = WidgetDeps(settings=OFFLINE, question="Q?", answer_text="A.", excerpts=(_sample_chunk("Clean text."),))
    rendered_without = render_widget_context(base)
    assert f"<{STEP_ID_TAG}>" not in rendered_without
    assert f"<{STEP_TITLE_TAG}>" not in rendered_without

    blank = WidgetDeps(
        settings=OFFLINE,
        question="Q?",
        answer_text="A.",
        excerpts=(_sample_chunk("Clean text."),),
        step_id="   ",
        step_title="",
    )
    rendered_blank = render_widget_context(blank)
    assert f"<{STEP_ID_TAG}>" not in rendered_blank
    assert f"<{STEP_TITLE_TAG}>" not in rendered_blank

    with_step = WidgetDeps(
        settings=OFFLINE,
        question="Q?",
        answer_text="A.",
        excerpts=(_sample_chunk("Clean text."),),
        step_id="acc-01-financial-statements-overview--s1",
        step_title="Why Accounting Exists",
    )
    rendered_with = render_widget_context(with_step)
    assert "<step_id>\nacc-01-financial-statements-overview--s1\n</step_id>" in rendered_with
    assert "<step_title>\nWhy Accounting Exists\n</step_title>" in rendered_with


def test_render_tutor_context_include_history_flag() -> None:
    deps = TutorDeps(
        settings=OFFLINE,
        retriever=_StubRetriever(),  # type: ignore[arg-type]
        chunks=(_sample_chunk("Cash flow matters."),),
        history=(Turn(question="What is WACC?", answer="Weighted average cost of capital."),),
    )
    with_history = render_tutor_context(deps)
    without_history = render_tutor_context(deps, include_history=False)

    assert f"<{HISTORY_TAG}>" in with_history
    assert "What is WACC?" in with_history
    assert f"<{HISTORY_TAG}>" not in without_history
    assert "What is WACC?" not in without_history


def test_action_lesson_prompt_templates_and_detection() -> None:
    assert set(ACTION_LESSON_PROMPT_TEMPLATES) == set(TUTOR_ACTIONS)
    assert default_lesson_prompt(None) == DEFAULT_LESSON_PROMPT
    assert is_default_lesson_prompt(DEFAULT_LESSON_PROMPT)
    assert is_default_lesson_prompt(f"  {DEFAULT_LESSON_PROMPT}  ")

    lesson = LESSONS["acc-01-financial-statements-overview"]
    for action in TUTOR_ACTIONS:
        ctx = lesson_step_context(lesson, lesson.steps[0].id, action)
        prompt = default_lesson_prompt(ctx)
        assert prompt
        assert is_default_lesson_prompt(prompt), f"failed to match action={action}: {prompt!r}"

    # Verify across all 169 catalog steps (including titles containing "vs." and "?").
    for course in COURSES:
        for item in course.lessons:
            for step in item.steps:
                ctx = lesson_step_context(item, step.id, "welcome_lesson")
                assert is_default_lesson_prompt(default_lesson_prompt(ctx)), f"failed on {step.id}"

    # Real learner questions, confusion phrases, and blank text must NOT match.
    for learner_text in (
        "",
        "   ",
        "What is WACC?",
        "I don't understand depreciation",
        "Explain WACC simpler",
        "Explain this again like I'm five",
        "Can you break down accrual vs cash accounting?",
        f"{DEFAULT_LESSON_PROMPT} Also what is beta?",
    ):
        assert not is_default_lesson_prompt(learner_text), f"falsely matched {learner_text!r}"


def test_clean_excerpt_text_scrubs_artifacts_and_preserves_block_tags_and_equations() -> None:
    # Known formatting HTML tags removed, BLOCK_TAGS and math inequalities preserved.
    html_sample = (
        "<u>COGS</u> and <sup>Pa</sup><sup><mark>y</mark>out</sup> by<br>sale "
        "<b>bold</b> <i>italic</i> <em>em</em> <strong>str</strong> <span>sp</span> "
        "<div>dv</div> <p>pr</p> <font>fn</font> <center>cn</center> "
        "with A < B and </excerpt> and <question>keep</question>."
    )
    cleaned_html = clean_excerpt_text(html_sample)
    for tag in (
        "<u>",
        "</u>",
        "<mark>",
        "<sup>",
        "<br>",
        "<b>",
        "<i>",
        "<em>",
        "<strong>",
        "<span>",
        "<div>",
        "<p>",
        "<font>",
        "<center>",
    ):
        assert tag not in cleaned_html
    assert "COGS" in cleaned_html
    assert "Payout" in cleaned_html
    assert "by sale" in cleaned_html
    assert "A < B" in cleaned_html
    assert "</excerpt>" in cleaned_html
    assert "<question>keep</question>" in cleaned_html

    # Full and half-open picture text comments.
    assert (
        clean_excerpt_text("Before <!-- Start of picture text --> 1<br>2 <!-- End of picture text --> After")
        == "Before After"
    )
    assert clean_excerpt_text("junk<br>1<!-- End of picture text -->Real content") == "Real content"
    assert clean_excerpt_text("Real content<!-- Start of picture text -->trailing noise") == "Real content"

    # PUA glyphs, replacement chars, soft hyphens.
    assert clean_excerpt_text("Value\uf0a8 \ufffd Non-\xadoperating \uf8f3") == "Value Non-operating"

    # PDF column wraps repaired; regular single newlines preserved.
    wrapped = "# **Session\n  10:\n  Post\n  Class\n  tests**\nLine two\n  $25\n  million"
    assert clean_excerpt_text(wrapped) == "# **Session 10: Post Class tests**\nLine two $25 million"
    assert clean_excerpt_text("Line 1\nLine 2") == "Line 1\nLine 2"

    # PDF ti-ligatures repaired without touching equations.
    lig = "Ini=al Defini=on of Ins=tu=onal ra=os: A = L + E, A=L+E, t=n, PE=f(g), Rate=g/ROC."
    assert (
        clean_excerpt_text(lig)
        == "Initial Definition of Institutional ratios: A = L + E, A=L+E, t=n, PE=f(g), Rate=g/ROC."
    )

    # Bullets normalized; legal section symbols preserved.
    bullets = "`o` First item `o` Second item\nq Third item. q Fourth item\n¨ Fifth item\nRule (§232.405)"
    cleaned_bullets = clean_excerpt_text(bullets)
    assert "- First item" in cleaned_bullets
    assert "- Second item" in cleaned_bullets
    assert "- Third item." in cleaned_bullets
    assert "- Fourth item" in cleaned_bullets
    assert "- Fifth item" in cleaned_bullets
    assert "(§232.405)" in cleaned_bullets

    # Footers and standalone page numbers stripped; teaching sentences preserved.
    footers = (
        "SESSION 15: PE RATIOS Aswath Damodaran\n"
        "**<mark>11</mark>**\n"
        "Aswath Damodaran\n"
        "_Aswath Damodaran_ **_1_**\n"
        "12\n"
        "Professor Aswath Damodaran explains WACC.\n"
        "1. First numbered point"
    )
    cleaned_footers = clean_excerpt_text(footers)
    assert "SESSION 15: PE RATIOS" in cleaned_footers
    assert "Professor Aswath Damodaran explains WACC." in cleaned_footers
    assert "1. First numbered point" in cleaned_footers
    assert "\n12\n" not in f"\n{cleaned_footers}\n"
    assert "\n11\n" not in f"\n{cleaned_footers}\n"
    assert "SESSION 15: PE RATIOS Aswath" not in cleaned_footers

    # Transcript artifacts stripped.
    transcript = "Welcome [music] everyone [Applause] today [laughter] we [inaudible] discuss [crosstalk] value."
    assert clean_excerpt_text(transcript, source_kind="transcript") == "Welcome everyone today we discuss value."


def test_render_excerpts_cleans_before_neutralizing() -> None:
    chunk = _sample_chunk(
        "<u>Ini=al</u> test </excerpt> <!-- Start of picture text -->junk<!-- End of picture text -->"
    )
    rendered = render_excerpts((chunk,))
    assert "<u>" not in rendered
    assert "Ini=al" not in rendered
    assert "Initial test" in rendered
    assert "junk" not in rendered
    # The closing tag inside the excerpt was preserved by clean_excerpt_text and escaped by neutralize.
    assert r"<\/excerpt>" in rendered


# ---------------------------------------------------------------------------------------------------
# ragbot.ai.widget_fallbacks tests
# ---------------------------------------------------------------------------------------------------


def test_step_fallbacks_cover_every_catalog_step_exactly() -> None:
    steps = _all_catalog_steps()
    expected_cbm = {step_id for step_id, (widget, *_) in steps.items() if widget == "ConceptBreakdownMap"}
    expected_fct = {step_id for step_id, (widget, *_) in steps.items() if widget == "FinancialComparisonTable"}

    assert len(expected_cbm) == 19
    assert len(expected_fct) == 20
    assert set(STEP_CONCEPT_MAPS) == expected_cbm
    assert set(STEP_COMPARISON_TABLES) == expected_fct


def _assert_valid_concept_map(
    fallback: ConceptMapFallback,
    *,
    label: str,
    guided_experiment: str | None = None,
) -> None:
    component = fallback.to_component(DUMMY_CHUNK_ID)
    messages = _surface_messages(WIDGETS_SURFACE_ID, [{**component, "id": "root"}])
    validate_messages(messages)
    _check_course_widgets(messages)

    title = component["title"].strip()
    central = component["centralConcept"].strip()
    analogy = component["plainEnglishAnalogy"].strip()
    prompt = component.get("tryThisPrompt", "").strip()

    assert title and not title.lower().startswith("breaking down"), f"{label}: bad title {title!r}"
    assert central and title.lower() != central.lower(), f"{label}: duplicate title/centralConcept"
    assert analogy and len(analogy) <= 240, f"{label}: analogy length {len(analogy)}"
    if guided_experiment:
        assert _overlap_ratio(analogy, guided_experiment) < 0.65, f"{label}: analogy overlaps guided_experiment"
        if prompt:
            assert _overlap_ratio(prompt, guided_experiment) < 0.65, f"{label}: prompt overlaps guided_experiment"

    nodes: list[dict[str, Any]] = component["nodes"]
    edges: list[dict[str, str]] = component["edges"]
    assert 4 <= len(nodes) <= 5, f"{label}: expected 4-5 nodes, got {len(nodes)}"
    assert 2 <= len(edges) <= 6, f"{label}: expected 2-6 edges, got {len(edges)}"

    node_by_id: dict[str, dict[str, Any]] = {}
    for node in nodes:
        node_id = node["id"]
        assert node_id not in node_by_id, f"{label}: duplicate node id {node_id}"
        node_by_id[node_id] = node
        assert node["role"] in CONCEPT_NODE_ROLES
        card_label = node["label"].strip()
        assert 1 <= len(card_label.split()) <= 5, f"{label}: label > 5 words: {card_label!r}"
        assert len(card_label) <= 48, f"{label}: label > 48 chars: {card_label!r}"
        explanation = node["plainExplanation"].strip()
        assert 1 <= len(explanation) <= 220, f"{label}: explanation > 220 chars ({len(explanation)})"

    # Graph connectivity & edge semantics.
    adj: dict[str, set[str]] = {nid: set() for nid in node_by_id}
    seen_pairs: set[tuple[str, str]] = set()
    pitfall_out_edges: dict[str, list[str]] = {nid: [] for nid, n in node_by_id.items() if n["role"] == "pitfall"}

    for edge in edges:
        src, dst, rel = edge["from"], edge["to"], edge["relationship"].strip()
        assert src in node_by_id and dst in node_by_id and src != dst
        assert (src, dst) not in seen_pairs, f"{label}: duplicate edge {(src, dst)}"
        seen_pairs.add((src, dst))
        assert 1 <= len(rel.split()) <= 4, f"{label}: edge relationship > 4 words: {rel!r}"
        assert len(rel) <= 20, f"{label}: edge relationship > 20 chars: {rel!r}"
        adj[src].add(dst)
        adj[dst].add(src)
        if node_by_id[src]["role"] == "pitfall":
            pitfall_out_edges[src].append(rel.lower())

    # Every node connected (single undirected component, zero orphans).
    start = next(iter(node_by_id))
    visited: set[str] = {start}
    queue: deque[str] = deque([start])
    while queue:
        cur = queue.popleft()
        for nxt in adj[cur]:
            if nxt not in visited:
                visited.add(nxt)
                queue.append(nxt)
    assert visited == set(node_by_id), f"{label}: disconnected/orphan nodes {set(node_by_id) - visited}"

    # Every pitfall outgoing edge uses a distortion/contrast verb, never a positive-production verb.
    for pid, rels in pitfall_out_edges.items():
        assert rels, f"{label}: pitfall {pid!r} has no outgoing edge"
        for rel in rels:
            assert rel not in POSITIVE_PRODUCTION_VERBS, f"{label}: pitfall uses positive verb {rel!r}"
            assert rel in DISTORTION_CONTRAST_VERBS, f"{label}: pitfall verb {rel!r} not a distortion/contrast verb"

    # Zero learner-facing banned jargon anywhere.
    texts = [title, central, analogy, prompt]
    for node in nodes:
        texts.extend([node["label"], node["plainExplanation"]])
    for edge in edges:
        texts.append(edge["relationship"])
    for text in texts:
        assert not BANNED_JARGON_RE.search(text), f"{label}: banned jargon in {text!r}"
        assert not PASCAL_WIDGET_RE.search(text), f"{label}: PascalCase widget name in {text!r}"


def _assert_valid_comparison_table(
    fallback: ComparisonTableFallback,
    *,
    label: str,
    guided_experiment: str | None = None,
) -> None:
    component = fallback.to_component([DUMMY_CHUNK_ID])
    messages = _surface_messages(WIDGETS_SURFACE_ID, [{**component, "id": "root"}])
    validate_messages(messages)

    title = component["title"].strip()
    subtitle = component["subtitle"].strip()
    footnote = component["footnote"].strip()
    assert title and subtitle and footnote
    if guided_experiment:
        assert _overlap_ratio(subtitle, guided_experiment) < 0.65, f"{label}: subtitle overlaps guided_experiment"

    columns: list[dict[str, str]] = component["columns"]
    rows: list[dict[str, Any]] = component["rows"]
    assert len(columns) >= 2, f"{label}: needs >= 2 columns"
    assert len(rows) >= 2, f"{label}: needs >= 2 rows"

    keys = [col["key"].strip() for col in columns]
    labels = [col["label"].strip() for col in columns]
    assert all(keys) and len(set(keys)) == len(keys), f"{label}: duplicate/blank column keys"
    assert all(labels) and len(set(labels)) == len(labels), f"{label}: duplicate/blank column labels"
    assert component["highlightColumn"] in keys, f"{label}: invalid highlightColumn"
    for col in columns:
        assert col["align"] in ("left", "center", "right")

    key_set = set(keys)
    for idx, row in enumerate(rows):
        assert set(row.keys()) == key_set, f"{label}: row {idx} keys mismatch {set(row.keys())} != {key_set}"
        for val in row.values():
            assert not isinstance(val, bool)
            assert isinstance(val, (str, int, float))
            if isinstance(val, float):
                assert math.isfinite(val)

    # Zero learner-facing banned jargon.
    all_texts = [title, subtitle, footnote, *labels]
    for row in rows:
        all_texts.extend(str(v) for v in row.values())
    for text in all_texts:
        assert not BANNED_JARGON_RE.search(text), f"{label}: banned jargon in {text!r}"
        assert not PASCAL_WIDGET_RE.search(text), f"{label}: PascalCase widget name in {text!r}"


@pytest.mark.parametrize("step_id", sorted(STEP_CONCEPT_MAPS))
def test_every_step_concept_map_passes_strict_and_semantic_checks(step_id: str) -> None:
    _, _, _, experiment = _all_catalog_steps()[step_id]
    _assert_valid_concept_map(STEP_CONCEPT_MAPS[step_id], label=step_id, guided_experiment=experiment)


def test_all_topic_concept_maps_pass_strict_and_semantic_checks() -> None:
    for index, (_, fallback) in enumerate(TOPIC_CONCEPT_MAPS):
        _assert_valid_concept_map(fallback, label=f"topic_concept_map[{index}]")


@pytest.mark.parametrize("step_id", sorted(STEP_COMPARISON_TABLES))
def test_every_step_comparison_table_passes_strict_and_semantic_checks(step_id: str) -> None:
    _, _, _, experiment = _all_catalog_steps()[step_id]
    _assert_valid_comparison_table(STEP_COMPARISON_TABLES[step_id], label=step_id, guided_experiment=experiment)


def test_all_topic_comparison_tables_pass_strict_and_semantic_checks() -> None:
    for index, (_, fallback) in enumerate(TOPIC_COMPARISON_TABLES):
        _assert_valid_comparison_table(fallback, label=f"topic_comparison_table[{index}]")


def test_three_tier_lookup_exact_keyword_and_topic_without_wacc_mismatches() -> None:
    steps = _all_catalog_steps()

    # Tier 1 & Tier 2: every ConceptBreakdownMap step resolves accurately by step_id AND by step text.
    for step_id, expected in STEP_CONCEPT_MAPS.items():
        _, title, objective, _ = steps[step_id]
        assert lookup_concept_map(step_id=step_id) is expected
        assert lookup_concept_map(text=f"{title}: {objective}", step_title=title) is expected

    # Tier 1 & Tier 2: every FinancialComparisonTable step resolves accurately by step_id AND by step text.
    for step_id, expected in STEP_COMPARISON_TABLES.items():
        _, title, objective, _ = steps[step_id]
        assert lookup_comparison_table(step_id=step_id) is expected
        assert lookup_comparison_table(text=f"{title}: {objective}", step_title=title) is expected

    # Regression guard: accrual comparison query renders Accrual table, never a WACC table.
    cash_vs_accrual = comparison_table_component(
        source_chunk_ids=[DUMMY_CHUNK_ID],
        text="Accrual accounting vs. cash accounting timing differences",
    )
    assert "Accrual" in cash_vs_accrual["title"]
    assert "WACC" not in json.dumps(cash_vs_accrual)

    # Tier 3: WACC table is returned ONLY for WACC/capital-structure queries, never for unrelated topics.
    wacc_table = lookup_comparison_table(text="How does WACC change with debt ratio in capital structure?")
    assert "Cost of Capital" in wacc_table.title
    unrelated_table = lookup_comparison_table(text="Compare inventory costing methods for a small retailer.")
    assert "WACC" not in json.dumps(unrelated_table.to_component([DUMMY_CHUNK_ID]))

    # Convenience builders produce STRICT-valid components.
    cm = concept_map_component(source_chunk_id=DUMMY_CHUNK_ID, text="What is WACC and cost of capital?")
    assert cm["component"] == "ConceptBreakdownMap"
    assert not cm["title"].lower().startswith("breaking down")
    validate_messages(_surface_messages(WIDGETS_SURFACE_ID, [{**cm, "id": "root"}]))
