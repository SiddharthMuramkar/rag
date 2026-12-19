"""Automated content-quality gate across all 7 authored curriculum tracks (Steps 8 & 12, B4)."""

from __future__ import annotations

import re

from agent.plain_language import find_internal_terms
from core.loader import load_concept_graph, load_curriculum

# All 7 courses (163 lessons / 489 beats / 76 concepts) strictly held to authored beginner-ready quality.
AUTHORED_TRACKS: frozenset[str] = frozenset(
    {
        "track.1_accounting",
        "track.2_statistics",
        "track.3_foundations",
        "track.4_corporate_finance",
        "track.5_valuation",
        "track.6_investment_philosophies",
        "track.7_corporate_life_cycle",
    }
)

TEMPLATE_CHECK_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"in your own words,?\s+what is the core idea of", re.IGNORECASE),
    re.compile(r"central question\s+prof\.?\s*damodaran\s+tackles", re.IGNORECASE),
    re.compile(r"work in practice during", re.IGNORECASE),
    re.compile(r"biggest mistake investors make with", re.IGNORECASE),
    re.compile(r"exercise check:\s*pick a real company", re.IGNORECASE),
    re.compile(r"which statement best captures", re.IGNORECASE),
    re.compile(r"how would you explain", re.IGNORECASE),
    re.compile(r"\bapply\b.+\bto a real company\b", re.IGNORECASE),
)

LIGATURE_OR_CORRUPTION_RE = re.compile(r"EsImaIng|ObjecFves|[\ufffd\xad]")
RAW_PDF_BULLET_RE = re.compile(r"(?:^|\n)\s*[o¨¤q§]\s+", re.MULTILINE)
SLIDE_DEBRIS_RE = re.compile(
    r"Key topics covered in Prof|Walkthrough focus:|https?://|www\.|(?:^|\n|[.!?]\s+)>\s", re.IGNORECASE
)
UNPUNCTUATED_RUN_RE = re.compile(r"(?:[A-Za-z0-9'\-]+\s+){45,}[A-Za-z0-9'\-]+")


def test_authored_tracks_meet_content_quality_bar() -> None:
    """Every lesson, beat, check, title, and concept across all 7 tracks must pass strict quality gates."""
    catalog = load_curriculum()
    graph = load_concept_graph()

    assert {t.track_id for t in catalog.tracks} == AUTHORED_TRACKS

    track_order = {track.track_id: track.number for track in catalog.tracks}
    session_order = {session.session_id: (track_order[session.track_id], session.order) for session in catalog.sessions}

    # 1. Concept misconceptions gate (all 76 concepts)
    concepts_by_id = {concept.concept_id: concept for concept in graph.all_concepts()}
    assert len(concepts_by_id) == 76
    for concept in concepts_by_id.values():
        assert concept.track_id in AUTHORED_TRACKS
        assert len(concept.misconceptions) >= 2, (
            f"Concept {concept.concept_id} needs >= 2 beginner misconceptions, found {len(concept.misconceptions)}"
        )
        for misconception in concept.misconceptions:
            assert len(misconception.strip()) >= 20, f"Misconception too short on {concept.concept_id}"
            assert not LIGATURE_OR_CORRUPTION_RE.search(misconception)
            assert not find_internal_terms(misconception), (
                f"Internal terms in {concept.concept_id} misconception: {misconception!r}"
            )

    # 2. Session, beat/rung, paragraph, widget, and check quality gates (all 163 sessions / 489 steps)
    authored_sessions = [s for s in catalog.sessions if s.track_id in AUTHORED_TRACKS]
    assert len(authored_sessions) == 163

    total_steps = 0
    for session in authored_sessions:
        assert "cashflow" not in session.title.lower(), (
            f"Use 'Cash Flow' (two words) in session title: {session.session_id}: {session.title!r}"
        )

        # No forward callbacks globally
        cur_pos = session_order[session.session_id]
        for cb_id in session.callbacks:
            cb_concept = concepts_by_id[cb_id]
            assert cb_concept.introduced_in_session_id is not None
            intro_pos = session_order[cb_concept.introduced_in_session_id]
            assert intro_pos < cur_pos, (
                f"Forward callback in {session.session_id}: {cb_id} introduced in "
                f"{cb_concept.introduced_in_session_id} ({intro_pos} >= {cur_pos})"
            )

        lesson = catalog.get_lesson(session.session_id)
        if lesson.pedagogy_version == "v2_ladder":
            from visuals.step_openers import resolve_step_opener

            assert lesson.beats == [], f"v2_ladder lesson {lesson.lesson_id} must have beats=[]"
            assert [r.rung for r in lesson.rungs] == [1, 2, 3], (
                f"v2_ladder lesson {lesson.lesson_id} must author rungs 1..3"
            )
            assert lesson.learning_goals, f"v2_ladder lesson {lesson.lesson_id} needs learning_goals"
            for rung in lesson.rungs:
                total_steps += 1
                title = rung.title.strip()
                assert not title.isupper(), f"ALL-CAPS rung title on {lesson.lesson_id} rung {rung.rung}: {title!r}"
                assert not find_internal_terms(title), (
                    f"Internal term in {lesson.lesson_id} rung {rung.rung} title: {title!r}"
                )
                assert resolve_step_opener(session.session_id, rung.rung) is not None, (
                    f"Missing step opener for {session.session_id} rung {rung.rung}"
                )
                for field_name, text in (
                    ("guiding_question", rung.guiding_question),
                    ("summary", rung.summary),
                ):
                    assert not LIGATURE_OR_CORRUPTION_RE.search(text)
                    assert not RAW_PDF_BULLET_RE.search(text)
                    assert not SLIDE_DEBRIS_RE.search(text)
                    assert not find_internal_terms(text), (
                        f"Internal terms in {lesson.lesson_id} rung {rung.rung} {field_name}: {text[:120]!r}"
                    )
            for goal in lesson.learning_goals:
                assert not find_internal_terms(goal.statement), (
                    f"Internal terms in {lesson.lesson_id} goal {goal.goal_id}: {goal.statement!r}"
                )
                assert not find_internal_terms(goal.evidence_hint), (
                    f"Internal terms in {lesson.lesson_id} goal {goal.goal_id}: {goal.evidence_hint!r}"
                )
            for practice in lesson.optional_practice:
                for pat in TEMPLATE_CHECK_PATTERNS:
                    assert not pat.search(practice.prompt), (
                        f"Template check pattern {pat.pattern!r} found in {practice.practice_id}: {practice.prompt!r}"
                    )
                assert not find_internal_terms(practice.prompt), (
                    f"Internal terms in {practice.practice_id} prompt: {practice.prompt!r}"
                )
                if practice.choices is not None:
                    assert len(practice.choices) >= 3
                    assert practice.correct_choice in practice.choices
                    for choice in practice.choices:
                        assert not find_internal_terms(choice), (
                            f"Internal terms in {practice.practice_id} choice: {choice!r}"
                        )
            continue

        for beat in lesson.beats:
            total_steps += 1
            title = beat.title.strip()
            assert title.lower() not in {"key takeaways", "applied exercise & synthesis"}, (
                f"Generic beat title on {beat.beat_id}: {title!r}"
            )
            assert not title.isupper(), f"ALL-CAPS slide title on {beat.beat_id}: {title!r}"
            assert not title.endswith("..") and not title.endswith("…") and not title.endswith("…."), (
                f"Ellipsis-broken title on {beat.beat_id}: {title!r}"
            )
            assert not title.lower().startswith("session "), f"Raw slide header on {beat.beat_id}: {title!r}"
            assert not find_internal_terms(title), f"Internal term in {beat.beat_id} title: {title!r}"

            # Every beat mounts >= 1 interactive visual and declares explicit allowed_widgets covering all mounts
            assert beat.widgets, f"Beat {beat.beat_id} has an empty picture pane (no widgets mounted)"
            assert beat.allowed_widgets, f"Beat {beat.beat_id} must declare explicit allowed_widgets"
            for mount in beat.widgets:
                assert mount.widget in beat.allowed_widgets, (
                    f"Beat {beat.beat_id} mounts {mount.widget} outside allowed_widgets {beat.allowed_widgets}"
                )

            for idx, para in enumerate(beat.paragraphs):
                assert not LIGATURE_OR_CORRUPTION_RE.search(para.text), (
                    f"PDF ligature/corruption in {beat.beat_id} paragraph {idx}: {para.text[:120]!r}"
                )
                assert not RAW_PDF_BULLET_RE.search(para.text), (
                    f"Raw PDF bullet marker in {beat.beat_id} paragraph {idx}: {para.text[:120]!r}"
                )
                assert not SLIDE_DEBRIS_RE.search(para.text), (
                    f"Raw slide/URL debris in {beat.beat_id} paragraph {idx}: {para.text[:120]!r}"
                )
                assert not find_internal_terms(para.text), (
                    f"Internal terms in {beat.beat_id} paragraph {idx}: {para.text[:120]!r}"
                )
                for chunk in re.split(r"[.?!]", para.text):
                    assert not UNPUNCTUATED_RUN_RE.search(chunk), (
                        f"Unpunctuated ASR-like run (>45 words) in {beat.beat_id} paragraph {idx}: {chunk[:120]!r}"
                    )

            assert beat.check is not None, f"Beat {beat.beat_id} is missing an authored CheckQuestion"
            for pat in TEMPLATE_CHECK_PATTERNS:
                assert not pat.search(beat.check.prompt), (
                    f"Template check pattern {pat.pattern!r} found in {beat.beat_id}: {beat.check.prompt!r}"
                )
            assert not find_internal_terms(beat.check.prompt), (
                f"Internal terms in {beat.beat_id} check prompt: {beat.check.prompt!r}"
            )
            assert beat.check.choices is not None and len(beat.check.choices) >= 3, (
                f"Beat {beat.beat_id} check must author >= 3 choices"
            )
            assert beat.check.correct_choice in beat.check.choices, (
                f"Beat {beat.beat_id} check must specify explicit correct_choice in choices"
            )
            for choice in beat.check.choices:
                assert not find_internal_terms(choice), f"Internal terms in {beat.beat_id} choice: {choice!r}"

    assert total_steps == 489


def test_accounting_lesson_1_starts_with_clinic_invoice_and_no_sec_filings() -> None:
    """Course 1 Step 1 opens with the Clinic scenario matching /how-it-works — zero SEC filings."""
    catalog = load_curriculum()
    lesson = catalog.get_lesson("session.1_00_preview")
    if lesson.pedagogy_version == "v2_ladder":
        rung1 = lesson.rungs[0]
        assert rung1.starter_macro == "clinic_scenario"
        rung1_text = f"{rung1.title} {rung1.guiding_question} {rung1.summary}".lower()
        assert "clinic" in rung1_text
        all_rung_text = " ".join(f"{r.title} {r.guiding_question} {r.summary}" for r in lesson.rungs).lower()
        assert "10-k" not in all_rung_text and "sec filing" not in all_rung_text
        return
    beat1 = lesson.beats[0]
    assert [m.widget for m in beat1.widgets] == ["ClinicInvoice"]
    assert beat1.allowed_widgets == ["ClinicInvoice"]
    joined = " ".join(p.text for p in beat1.paragraphs).lower()
    assert "clinic" in joined
    assert "10-k" not in joined and "sec filing" not in joined


def test_item_pool_quality_no_boilerplate_nulls_or_broken_1_05a_tables() -> None:
    """Zero boilerplate distractors, zero missing/terse explanations, intact 1_05a tables, and Track 1 misconceptions (S4)."""
    from assessment.item_bank import load_seed_items
    from core.domain import InterpretationItem, MultipleChoiceItem

    catalog = load_curriculum()
    items = load_seed_items(catalog)
    by_id = {it.item_id: it for it in items}

    for it in items:
        assert it.explanation and len(it.explanation.strip()) >= 30, (
            f"Missing or terse explanation on {it.item_id}: {it.explanation!r}"
        )
        if isinstance(it, MultipleChoiceItem):
            for d in it.distractors:
                if d.misconception is not None:
                    assert "Does not match Damodaran" not in d.misconception, (
                        f"Boilerplate distractor on {it.item_id}:{d.option_id}"
                    )
                if it.item_id.startswith("item.1_"):
                    assert d.misconception and len(d.misconception.strip()) >= 20, (
                        f"Track 1 MC distractor missing authored misconception: {it.item_id}:{d.option_id}"
                    )

    for qnum in ("q01", "q02"):
        item = by_id[f"item.1_05a_accounting_inconsistencies_illustrations_{qnum}"]
        assert isinstance(item, InterpretationItem)
        assert "$26,018" in item.artifact_excerpt and "|---|" in item.artifact_excerpt
        assert "Nordstrom" not in item.prompt
        assert "Nordstrom" not in (item.explanation or "")
        assert item.remediation_concept_id == "concept.rd_and_lease_capitalization"

    for qnum in ("q03", "q04", "q05"):
        item = by_id[f"item.1_05a_accounting_inconsistencies_illustrations_{qnum}"]
        assert isinstance(item, InterpretationItem)
        assert "$374.00" in item.artifact_excerpt and "|---|" in item.artifact_excerpt
        assert item.remediation_concept_id == "concept.rd_and_lease_capitalization"

    assert "item.1_02_income_statements_a01_warmup" in by_id
    assert "item.1_02_income_statements_a02_warmup" in by_id
