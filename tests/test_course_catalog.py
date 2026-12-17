"""The canonical course catalog (ragbot.course.catalog, v2 SPEC 5): structure, conventions, lookups, the post-class
bank, retrieval and validation. tests/test_seven_course_curriculum.py holds it to the SPEC's exact 7-course table."""

from __future__ import annotations

import json
import re
import subprocess
import sys

import pytest
from pydantic import ValidationError

from ragbot.a2ui_contract import CALCULATOR_PRESET_NAMES, WIDGET_NAMES
from ragbot.ai.offline_models import PRESETS
from ragbot.answer import RetrievedChunk
from ragbot.config import REPO_ROOT
from ragbot.corpus_index import canonical_module
from ragbot.course import catalog
from ragbot.course.catalog import (
    COURSES,
    LESSON_TEACHING_SESSIONS,
    LESSONS,
    STEP_TEACHING_SESSIONS,
    TRACKS,
    CatalogError,
    course_for_lesson,
    courses_for_track,
    find_course,
    find_lesson,
    find_step,
    find_track,
    get_course,
    get_lesson,
    get_step,
    get_track,
    lesson_for_step,
    lessons_for_course,
    next_lesson_id,
    ordered_lesson_ids,
    preferred_sessions_for_step,
    previous_lesson_id,
    total_lessons,
    total_steps,
    track_for_course,
    validate_catalog,
)
from ragbot.course.models import (
    LESSON_DOC_TYPES,
    TRACK_IDS,
    CourseSpec,
    CourseTrackSpec,
    LessonSpec,
    exam_step_id_for,
    step_id_for,
)
from ragbot.course.postclass_loader import has_postclass, items_for_course, sessions_for_course
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP, course_session_filters
from ragbot.retrieval.base import RetrievalResult, chunk_session_key, session_base
from ragbot.retrieval.local import STOPWORDS, LocalCorpusRetriever

# The web COURSE_TRACKS (web/src/lib/curriculum/curriculum.ts): code, label, description and courses (v2 SPEC 5.1).
WEB_TRACKS = {
    "foundations": (
        "TRK-01",
        "Foundations",
        "Courses 1-3: financial statements, statistics, and the time value of money and risk that every later course "
        "builds on.",
        ("accounting", "statistics", "foundations-of-finance"),
    ),
    "corporate-finance": (
        "TRK-02",
        "Corporate Finance",
        "Course 4: first principles of capital allocation: hurdle rates, investment returns, capital structure, and "
        "dividend policy.",
        ("corporate-finance",),
    ),
    "valuation-investing": (
        "TRK-03",
        "Valuation & Investing",
        "Courses 5-7: intrinsic and relative valuation, investment philosophies, and the corporate life cycle that "
        "ties every class together.",
        ("valuation", "investment-philosophies", "corporate-life-cycle"),
    ),
}

# ARCHITECTURE 7a: a lesson id is f"{prefix}-{NN}-{short-slug}" (v2 SPEC 5.2).
LESSON_ID_PREFIXES = {
    "accounting": "acc",
    "statistics": "stat",
    "foundations-of-finance": "fin",
    "corporate-finance": "cf",
    "valuation": "val",
    "investment-philosophies": "inv",
    "corporate-life-cycle": "clc",
}

# Courses whose corpus has post-class tests or documents (ARCHITECTURE 7b; corporate-life-cycle has none).
POSTCLASS_COURSES = {
    "accounting",
    "statistics",
    "foundations-of-finance",
    "corporate-finance",
    "valuation",
    "investment-philosophies",
}

# Widgets a learner works with (AUTHOR_BRIEF): every lesson has at least one such step.
INTERACTIVE_WIDGETS = {
    "ValuationCalculator",
    "SensitivityMatrix",
    "CashFlowTimelineChart",
    "CapitalStructureCurveChart",
    "FinancialStatementBridge",
    "CorporateLifeCycleMap",
    "ConceptQuizCard",
    "FormulaBreakdownCard",
    "FinancialComparisonTable",
    "ConceptBreakdownMap",  # clickable cards (SPEC 8.1)
    "DistributionChart",  # mean, spread and skew sliders (SPEC 8.2)
    "CompoundGrowthVisualizer",  # amount, rate and years sliders (SPEC 8.3)
    "FinancialStatementViewer",  # interactive multi-period financial filings
    "ClassifySortActivity",  # drag/bucket sorting with feedback
    "PredictCheckCard",  # predict-before-reveal & diagnostic card
}
NAMED_PRESETS = set(CALCULATOR_PRESET_NAMES) - {"custom"}


def _steps(course: CourseSpec):
    return [step for lesson in course.lessons for step in lesson.steps]


@pytest.fixture(scope="module")
def retriever() -> LocalCorpusRetriever:
    """One shared index of the real corpus (the index cache holds two roots)."""
    retriever = LocalCorpusRetriever(REPO_ROOT)
    retriever.load()
    return retriever


# --- structure: the SPEC 4.1 table ------------------------------------------------------------------------------


def test_three_tracks_in_order_with_the_web_copy() -> None:
    assert [track.id for track in TRACKS] == list(TRACK_IDS) == list(WEB_TRACKS)
    for track in TRACKS:
        assert (track.code, track.label, track.description, track.course_slugs) == WEB_TRACKS[track.id]


def test_seven_courses_in_track_order_teach_every_corpus_module_once() -> None:
    slugs = [course.slug for course in COURSES]
    assert slugs == list(COURSE_CORPUS_MODULES)
    assert [slug for track in TRACKS for slug in track.course_slugs] == slugs
    assert [course.order for course in COURSES] == list(range(1, 8))
    assert [course.prerequisite_course_slug for course in COURSES] == [None, *slugs[:-1]]
    assert [course.track_id for course in COURSES] == [track_for_course(slug).id for slug in slugs]
    taught = [module for course in COURSES for module in course.corpus_modules]
    assert sorted(taught) == sorted(MODULE_MAP)  # every corpus module, in exactly one course


def test_forty_seven_lessons_of_three_to_five_steps() -> None:
    assert total_lessons() == len(LESSONS) == 47
    assert list(LESSONS) == [lesson.id for course in COURSES for lesson in course.lessons]
    for course in COURSES:
        assert 5 <= len(course.lessons) <= 8
        assert [lesson.order for lesson in course.lessons] == list(range(1, len(course.lessons) + 1))
        assert all(lesson.course_slug == course.slug for lesson in course.lessons)
    for lesson in LESSONS.values():
        assert 3 <= len(lesson.steps) <= 5
        assert [step.order for step in lesson.steps] == list(range(1, len(lesson.steps) + 1))
    assert total_steps() == sum(len(lesson.steps) for lesson in LESSONS.values())
    assert 155 <= total_steps() <= 185


def test_course_copy_is_complete() -> None:
    for course in COURSES:
        assert course.title and course.short_title and course.tagline and course.outcome
        assert course.level in ("Introductory", "Core", "Advanced", "Seminar")
        assert re.fullmatch(r"\d+ hrs", course.estimated_hours), course.estimated_hours
        for lesson in course.lessons:
            assert 15 <= lesson.estimated_minutes <= 60, lesson.id
            assert lesson.summary.strip()


# --- ids ------------------------------------------------------------------------------------------------------


def test_ids_follow_the_conventions() -> None:
    for course in COURSES:
        prefix = LESSON_ID_PREFIXES[course.slug]
        for lesson in course.lessons:
            assert re.fullmatch(rf"{re.escape(prefix)}-0{lesson.order}-[a-z0-9]+(?:-[a-z0-9]+)*", lesson.id), lesson.id
            assert lesson.step_ids == tuple(step_id_for(lesson.id, n) for n in range(1, len(lesson.steps) + 1))
            assert all(step.id == f"{lesson.id}--s{step.order}" for step in lesson.steps)
            assert lesson.assessment.step_id == exam_step_id_for(lesson.id) == f"{lesson.id}--exam"
    example = get_lesson("acc-01-financial-statements-overview")  # Course 1, Lesson 1
    assert (example.course_slug, example.order, example.title) == (
        "accounting",
        1,
        "First Look: What Accounting Actually Records",
    )


def test_no_id_is_used_twice() -> None:
    ids = [item for lesson in LESSONS.values() for item in (lesson.id, *lesson.step_ids, lesson.assessment.step_id)]
    assert len(ids) == len(set(ids)) == 47 * 2 + total_steps()
    codes = [course.code for course in COURSES]
    assert len(codes) == len(set(codes))
    assert not set(ids) & (set(MODULE_MAP) | set(COURSE_CORPUS_MODULES))


# --- widgets and presets --------------------------------------------------------------------------------------


def test_every_step_targets_a_concept_widget() -> None:
    for lesson in LESSONS.values():
        for step in lesson.steps:
            assert step.target_widget in WIDGET_NAMES, step.id
            assert step.target_widget != "LessonAssessmentCard", step.id  # the mastery test, never a step


def test_presets_are_named_and_only_on_calculator_steps() -> None:
    for lesson in LESSONS.values():
        for step in lesson.steps:
            if step.target_widget == "ValuationCalculator":
                assert step.calculator_preset in NAMED_PRESETS, step.id
            else:
                assert step.calculator_preset is None, step.id
    used = {step.calculator_preset for lesson in LESSONS.values() for step in lesson.steps} - {None}
    assert used == NAMED_PRESETS  # all eight named presets are taught somewhere
    assert len(used) == 8


def test_calculator_experiments_use_their_presets_controls() -> None:
    """A calculator step's experiment names at least two of its own preset's control labels (the catalog rule), so
    a step cannot teach one calculator while the stage renders another."""
    for lesson in LESSONS.values():
        for step in lesson.steps:
            if step.target_widget != "ValuationCalculator":
                continue
            assert step.calculator_preset is not None, step.id
            labels = [control.label for control in PRESETS[step.calculator_preset].inputs]
            named = [
                label
                for label in labels
                if re.search(rf"(?<!\w){re.escape(label)}(?!\w)", step.guided_experiment, re.IGNORECASE)
            ]
            assert len(named) >= 2, (step.id, step.calculator_preset, named)


def test_each_lesson_has_an_interactive_step() -> None:
    for lesson in LESSONS.values():
        assert any(step.target_widget in INTERACTIVE_WIDGETS for step in lesson.steps), lesson.id


# --- prerequisites and navigation ---------------------------------------------------------------------------


def test_prerequisites_point_to_earlier_lessons_of_the_same_course_or_track() -> None:
    position = {lesson_id: index for index, lesson_id in enumerate(ordered_lesson_ids())}
    for course in COURSES:
        track = track_for_course(course.slug)
        for lesson in course.lessons:
            if lesson.order == 1:
                assert lesson.prerequisites == ()
            else:
                assert lesson.prerequisites == (course.lessons[lesson.order - 2].id,)
            for prerequisite in lesson.prerequisites:
                assert position[prerequisite] < position[lesson.id]
                assert course_for_lesson(prerequisite).slug in track.course_slugs


def test_next_and_previous_lesson_walk_the_catalog() -> None:
    ids = ordered_lesson_ids()
    assert ids == tuple(LESSONS) and len(ids) == 47
    for before, after in zip(ids, ids[1:], strict=False):
        assert next_lesson_id(before) == after
        assert previous_lesson_id(after) == before
    assert previous_lesson_id(ids[0]) is None
    assert next_lesson_id(ids[-1]) is None
    first_valuation = "val-01-intrinsic-value-narrative-numbers"
    assert next_lesson_id(first_valuation) == "val-02-discount-rates-country-risk"  # within the course
    assert next_lesson_id("acc-08-ratios-and-real-filings") == "stat-01-data-and-sampling"  # the next course
    assert next_lesson_id("fin-06-inflation-rates-currencies") == "cf-01-objective-function-governance"  # next track
    assert previous_lesson_id(first_valuation) == "cf-08-dividend-policy-returning-cash"
    for course in COURSES:  # inside a course it walks the course's own lesson order
        for before, after in zip(course.lesson_ids, course.lesson_ids[1:], strict=False):
            assert next_lesson_id(before) == after


# --- lookups ----------------------------------------------------------------------------------------------


def test_lookups_resolve_every_track_course_lesson_and_step() -> None:
    for track in TRACKS:
        assert get_track(track.id) is find_track(track.id) is track
        assert courses_for_track(track.id) == tuple(get_course(slug) for slug in track.course_slugs)
    for course in COURSES:
        assert get_course(course.slug) is find_course(course.slug) is course
        assert lessons_for_course(course.slug) == course.lessons
        assert track_for_course(course.slug).id == course.track_id
        for lesson in course.lessons:
            assert get_lesson(lesson.id) is find_lesson(lesson.id) is lesson
            assert course_for_lesson(lesson.id) is course
            assert lesson_for_step(lesson.assessment.step_id) is lesson
            assert find_step(lesson.assessment.step_id) is None  # the exam is not a concept step
            for step in lesson.steps:
                assert get_step(step.id) is find_step(step.id) is step
                assert lesson_for_step(step.id) is lesson
    assert courses_for_track("foundations") == COURSES[:3]


@pytest.mark.parametrize(
    "lookup",
    [
        get_track,
        get_course,
        get_lesson,
        get_step,
        lesson_for_step,
        course_for_lesson,
        track_for_course,
        lessons_for_course,
        courses_for_track,
        next_lesson_id,
        previous_lesson_id,
    ],
)
def test_lookups_raise_key_error_for_unknown_ids(lookup) -> None:
    with pytest.raises(KeyError, match="unknown"):
        lookup("no-such-id")


def test_find_returns_none_for_unknown_ids() -> None:
    assert find_track("no-such-id") is None
    assert find_course("Valuation Online") is None  # a slug, not a display name
    assert find_course("valuation-online") is None  # a corpus module of the Valuation course, not a course
    assert find_lesson("val-01") is None
    assert find_step("val-01-intrinsic-value-narrative-numbers--s9") is None
    with pytest.raises(KeyError, match="'05-Valuation-Online'"):
        get_course("05-Valuation-Online")


# --- mastery tests and the post-class bank -----------------------------------------------------------------


def test_assessment_blueprints() -> None:
    for lesson in LESSONS.values():
        assessment = lesson.assessment
        assert assessment.title == f"{lesson.title} Mastery Test"
        assert assessment.question_count in (4, 5)
        assert assessment.pass_threshold == 0.75
        assert 3 <= len(assessment.topics) <= 5
        assert len(set(assessment.topics)) == len(assessment.topics)
        assert all(topic.strip() for topic in assessment.topics)


def test_mastery_tests_use_the_courses_own_postclass_sessions() -> None:
    assert {course.slug for course in COURSES if has_postclass(course.slug)} == POSTCLASS_COURSES
    for course in COURSES:
        available = sessions_for_course(course.slug)
        for lesson in course.lessons:
            sessions = lesson.assessment.postclass_sessions
            assert len(set(sessions)) == len(sessions), lesson.id
            assert set(sessions) <= set(available), (lesson.id, sorted(set(sessions) - set(available)))
            if lesson.id == "acc-01-financial-statements-overview":
                assert sessions == ()  # Accounting Session 1 has no post-class test file in Damodaran's corpus
            elif course.slug in POSTCLASS_COURSES:
                assert sessions, lesson.id
                assert {item.session for item in items_for_course(course.slug, sessions)} == set(sessions)
            else:
                assert sessions == (), lesson.id  # no post-class documents: tests come from the lesson content


def test_mastery_test_sessions_hold_gradable_questions() -> None:
    """Only a post-class question with a stated answer can be graded: every post-class lesson's sessions hold one."""
    ungradable = {
        lesson.id
        for course in COURSES
        if course.slug in POSTCLASS_COURSES
        for lesson in course.lessons
        if lesson.assessment.postclass_sessions
        and not any(
            item.correct_option_id for item in items_for_course(course.slug, lesson.assessment.postclass_sessions)
        )
    }
    assert ungradable == set()


# --- retrieval ------------------------------------------------------------------------------------------------


# A step, one per widget family, and the passages its query must keep in its top five (the step's own retrieval:
# its course's corpus, LESSON_DOC_TYPES and its preferred source kind), so a tuned query cannot drift off topic.
GOLDEN_PASSAGES: dict[str, tuple[str, ...]] = {
    "acc-01-financial-statements-overview--s1": (
        "transcripts/02_accounting/7rW7lpQZpqY#0000",
    ),  # accountant is a historian
    "acc-01-financial-statements-overview--s2": (
        "transcripts/02_accounting/7rW7lpQZpqY#0002",
    ),  # three questions: own, owe, made
    "acc-03-income-statement--s1": ("transcripts/02_accounting/ZXXF-rSaE9E#0001",),  # revenues to gross profit
    "stat-03-distributions-and-tails--s4": (  # the normal distribution, and testing returns for it
        "02-Statistics-101/slides/Session4A.md#0000",
        "02-Statistics-101/slides/Session4A.md#0001",
    ),
    "fin-05-equity-and-option-basics--s1": (  # equity as a residual claim; Con Ed's stable-growth value of $68
        "03-Foundations-of-Finance/slides/session8.md#0000",
        "03-Foundations-of-Finance/slides/session8.md#0001",
    ),
    "cf-05-investment-returns-npv-irr--s4": (  # the cost of excess capacity; cannibalization
        "transcripts/09_corporate_finance_mba_spring_2025/k7fGl2kvq-U#0028",
        "transcripts/09_corporate_finance_mba_spring_2025/k7fGl2kvq-U#0031",
    ),
    "cf-06-financing-tradeoff-optimal-mix--s2": (  # the cost of capital approach to the optimal mix
        "transcripts/05_corporate_finance_online/idSng0GyvvM#0000",
    ),
    "val-02-discount-rates-country-risk--s3": (  # a beta near one and a stable debt ratio in stable growth
        "transcripts/11_valuation_mba_spring_2025/JW-S4BVSZV0#0003",
    ),
    "val-04-fundamental-growth-terminal-value--s4": (  # terminal value; excess returns in stable growth
        "05-Valuation-Online/slides/session9.md#0000",
        "05-Valuation-Online/slides/session9.md#0002",
    ),
    "inv-03-value-investing-contrarian-activist--s4": (  # profitability after an activist buyout
        "transcripts/07_investment_philosophies_2025/hM58vM7rnx8#0004",
    ),
    "clc-01-six-stage-life-cycle-framework--s1": (
        "transcripts/04_corporate_life_cycle/x7dbavHECfc#0003",
    ),  # six phases
}


def test_golden_steps_keep_their_teaching_passages(retriever: LocalCorpusRetriever) -> None:
    widgets = {get_step(step_id).target_widget for step_id in GOLDEN_PASSAGES}
    assert len(widgets) == len(GOLDEN_PASSAGES)  # one step per widget family
    for step_id, expected in GOLDEN_PASSAGES.items():
        step, course = get_step(step_id), course_for_lesson(lesson_for_step(step_id).id)
        filters = course_session_filters(course.slug, source_kind=step.preferred_source_kind)
        chunks = retriever.search(step.retrieval_query, session_filters=filters, doc_types=LESSON_DOC_TYPES, top_n=5)
        found = {chunk.id for chunk in chunks.chunks}
        assert set(expected) <= found, (step_id, sorted(set(expected) - found))


# Every SlideDeckViewer step and the slide passage its experiment opens. The widget shows one slide, so the step's
# own retrieval (its course's corpus and LESSON_DOC_TYPES; slide steps prefer no source kind) must return that slide,
# or nothing on the stage or in the explanation can ground the experiment.
OPENED_SLIDES: dict[str, str] = {
    "stat-01-data-and-sampling--s3": "02-Statistics-101/slides/Session2.md#0000",  # samples and populations
    "stat-03-distributions-and-tails--s4": "02-Statistics-101/slides/Session4A.md#0001",  # a histogram of returns
    "fin-02-understanding-measuring-risk--s4": "03-Foundations-of-Finance/slides/session7.md#0002",  # default spreads
    "cf-01-objective-function-governance--s3": "04-Corporate-Finance-Online/slides/session36.md#0001",  # conflicts
    "cf-03-regression-bottom-up-betas--s1": "04-Corporate-Finance-Online/slides/session8.md#0002",  # Disney's returns
    "val-01-intrinsic-value-narrative-numbers--s3": "05-Valuation-Online/slides/session1__2.md#0000",  # valuation intro
    "inv-02-momentum-technical-analysis--s3": "06-Investment-Philosophies/slides/session9.md#0002",  # momentum
    "inv-05-information-trading-arbitrage--s2": "06-Investment-Philosophies/slides/session23.md#0001",  # insiders
    "clc-02-startups-young-growth-firms--s4": "07-Corporate-Life-Cycle/slides/Ch2.md#0001",  # early business models
}


def test_slide_steps_retrieve_the_slide_their_experiment_opens(retriever: LocalCorpusRetriever) -> None:
    slide_steps = {
        step.id for lesson in LESSONS.values() for step in lesson.steps if step.target_widget == "SlideDeckViewer"
    }
    assert slide_steps == set(OPENED_SLIDES)
    for step_id, slide in OPENED_SLIDES.items():
        step, course = get_step(step_id), course_for_lesson(lesson_for_step(step_id).id)
        filters = course_session_filters(course.slug)
        chunks = retriever.search(step.retrieval_query, session_filters=filters, doc_types=LESSON_DOC_TYPES, top_n=5)
        assert slide in {chunk.id for chunk in chunks.chunks}, step_id


def test_excerpt_panel_experiments_never_rely_on_highlights() -> None:
    """The panel's highlighted terms are the renderer's choice (the offline builder takes them from the question),
    so an experiment that asks for "the highlighted 'X' terms" can promise what the panel never shows."""
    for lesson in LESSONS.values():
        for step in lesson.steps:
            if step.target_widget == "ExcerptComparisonPanel":
                assert "highlight" not in step.guided_experiment.lower(), step.id


def test_source_preferences_fit_each_courses_corpus(retriever: LocalCorpusRetriever) -> None:
    with_slides = {canonical_module(chunk.module) for chunk in retriever.load().chunks if chunk.source_kind == "slide"}
    assert with_slides == {
        "accounting",
        "statistics",
        "foundations-of-finance",
        "corporate-finance-online",
        "corporate-life-cycle",
        "valuation-online",
        "investment-philosophies",
    }
    for course in COURSES:
        assert set(course.corpus_modules) & with_slides, course.slug  # every course has slides in its corpus
        for step in _steps(course):
            assert step.preferred_source_kind in (None, "slide", "transcript"), step.id
            if step.target_widget == "SlideDeckViewer":
                assert step.preferred_source_kind is None, step.id  # slide images stay in
            if step.target_widget == "LectureVideoCard":
                assert step.preferred_source_kind != "slide", step.id


def _has_emoji(text: str) -> bool:
    """Whether ``text`` has a pictograph or dingbat (U+1F000-U+1FAFF, U+2600-U+27BF)."""
    return any(0x1F000 <= ord(char) <= 0x1FAFF or 0x2600 <= ord(char) <= 0x27BF for char in text)


def test_step_text_follows_the_authoring_rules() -> None:
    for lesson in LESSONS.values():
        for step in lesson.steps:
            words = [word for word in step.retrieval_query.lower().split() if word not in STOPWORDS]
            assert 5 <= len(words) <= 12, (step.id, step.retrieval_query)
            for text in (step.learning_objective, step.key_takeaway):
                assert text.endswith(".") and not re.search(r"[.!?] [A-Z]", text), (step.id, text)  # one sentence
            assert step.learning_objective[0].isupper()
            texts = (step.title, step.learning_objective, step.guided_experiment, step.key_takeaway)
            assert not any(_has_emoji(text) for text in texts), step.id


_BANNED_EXPERIMENT_CHROME = re.compile(
    r"\b(?:node|nodes|arrow|arrows|labelled|labeled|pitfall|pitfalls|chip|chips|readout|readouts|"
    r"bar|bars|cell|cells|widget|widgets|a2ui|rag|chunk|chunks|highlight\w*)\b",
    re.IGNORECASE,
)
_BANNED_EXPERIMENT_PHRASES = re.compile(r"\b(?:think of|click the)\b", re.IGNORECASE)
_BANNED_CONCEPT_MAP_JARGON = re.compile(
    r"\b(?:input|inputs|driver|drivers|output|outputs|pitfall|pitfalls|node|nodes|arrow|arrows|labelled|labeled)\b",
    re.IGNORECASE,
)
_COURSE_CODES = re.compile(r"\b(?:ACC-101|STAT-102|FIN-103|CF-201|VAL-301|INV-401|CLC-501)\b")


def test_guided_experiments_are_short_inviting_and_jargon_free() -> None:
    """Every catalog step offers a crisp 1-sentence invitation (<= 22 words) free of UI chrome and graph jargon."""
    checked = 0
    for lesson in LESSONS.values():
        for step in lesson.steps:
            checked += 1
            text = step.guided_experiment
            words = text.split()
            assert 1 <= len(words) <= 22, (step.id, len(words), text)
            assert text[0].isupper() and text.endswith("."), (step.id, text)
            assert not re.search(r"[.!?]\s+[A-Z]", text), (step.id, text)
            assert not re.search(r"[!?]", text), (step.id, text)
            assert not _BANNED_EXPERIMENT_CHROME.search(text), (step.id, text)
            assert not _BANNED_EXPERIMENT_PHRASES.search(text), (step.id, text)
            assert not _COURSE_CODES.search(text), (step.id, text)
            assert not any(widget in text for widget in WIDGET_NAMES), (step.id, text)
            if step.target_widget == "ConceptBreakdownMap":
                assert not _BANNED_CONCEPT_MAP_JARGON.search(text), (step.id, text)
    assert checked == total_steps() == 179


SINGLE_OFFERING_COURSES = frozenset(
    {"accounting", "statistics", "foundations-of-finance", "investment-philosophies", "corporate-life-cycle"}
)


def test_preferred_sessions_exist_in_single_offering_courses(retriever: LocalCorpusRetriever) -> None:
    """Every lesson in the five single-offering courses maps to real teaching sessions in its corpus."""
    corpus_sessions: dict[str, set[str]] = {}
    for chunk in retriever.load().chunks:
        if chunk.doc_type not in LESSON_DOC_TYPES:
            continue
        key = chunk_session_key(chunk)
        if key is not None:
            corpus_sessions.setdefault(canonical_module(chunk.module), set()).add(key)

    expected_lessons = {
        lesson.id for course in COURSES if course.slug in SINGLE_OFFERING_COURSES for lesson in course.lessons
    }
    assert set(LESSON_TEACHING_SESSIONS) == expected_lessons
    assert len(LESSON_TEACHING_SESSIONS) == 31

    for lesson_id, sessions in LESSON_TEACHING_SESSIONS.items():
        assert sessions, lesson_id
        slug = course_for_lesson(lesson_id).slug
        assert set(sessions) <= corpus_sessions[slug], (lesson_id, set(sessions) - corpus_sessions[slug])

    for step_id, sessions in STEP_TEACHING_SESSIONS.items():
        assert sessions, step_id
        lesson = lesson_for_step(step_id)
        slug = course_for_lesson(lesson.id).slug
        assert slug in SINGLE_OFFERING_COURSES, step_id
        assert set(sessions) <= corpus_sessions[slug], (step_id, set(sessions) - corpus_sessions[slug])
        assert preferred_sessions_for_step(step_id) == sessions

    for course in COURSES:
        for lesson in course.lessons:
            for step in lesson.steps:
                prefs = preferred_sessions_for_step(step.id)
                if course.slug in SINGLE_OFFERING_COURSES:
                    assert prefs == STEP_TEACHING_SESSIONS.get(step.id, LESSON_TEACHING_SESSIONS[lesson.id])
                else:
                    assert prefs == (), step.id

    assert preferred_sessions_for_step("unknown-step--s1") == ()
    with pytest.raises(TypeError):
        LESSON_TEACHING_SESSIONS["acc-01-financial-statements-overview"] = ("1",)  # type: ignore[index]
    with pytest.raises(TypeError):
        STEP_TEACHING_SESSIONS["acc-01-financial-statements-overview--s1"] = ("1",)  # type: ignore[index]


def test_session_base_and_chunk_session_key() -> None:
    assert session_base("2A") == "2"
    assert session_base("5B") == "5"
    assert session_base("19A") == "19"
    assert session_base("12") == "12"
    assert session_base("02A") == "2"
    assert session_base("") == ""

    def make_chunk(**fields: object) -> RetrievedChunk:
        base: dict[str, object] = {
            "id": "c#0",
            "text": "x",
            "source_kind": "slide",
            "module": "01-Accounting-101",
        }
        base.update(fields)
        return RetrievedChunk(**base)  # type: ignore[arg-type]

    # Precedence: session -> title -> heading -> file (-> source when file is empty)
    assert chunk_session_key(make_chunk(session="2a", title="Session 9: Other")) == "2A"
    assert chunk_session_key(make_chunk(session="Session 4", title="Session 9: Other")) == "4"
    assert chunk_session_key(make_chunk(session="2t")) == "2"
    assert chunk_session_key(make_chunk(session="2s")) == "2"
    assert chunk_session_key(make_chunk(title="Chapter/Session 10: Start-ups", file="Ch3.md")) == "10"
    assert chunk_session_key(make_chunk(title="Session 11(Undergraduate): Debt")) == "11"
    assert chunk_session_key(make_chunk(title="Session 1 (of 42): Intro")) == "1"
    assert chunk_session_key(make_chunk(heading="Session 6B: Monte Carlo", file="Session1.md")) == "6B"
    assert chunk_session_key(make_chunk(file="session1__2.md")) == "1"
    assert chunk_session_key(make_chunk(file="Session4A.md")) == "4A"
    assert chunk_session_key(make_chunk(file="Ch13.md")) == "13"
    assert chunk_session_key(make_chunk(file="01_session-1-this-is-corporate-finance.md")) == "1"
    assert chunk_session_key(make_chunk(file="session2Atest.md")) == "2A"
    assert chunk_session_key(make_chunk(source_kind="image", source="01-Accounting-101/slides/session2A.md")) == "2A"
    assert chunk_session_key(make_chunk(title="Quiz 1: Review Session", file="07_quiz-1-review.md")) is None
    assert chunk_session_key(make_chunk(file="Stat101Preview.md")) is None


def test_local_retriever_populates_bm25_scores(retriever: LocalCorpusRetriever) -> None:
    step = get_step("acc-01-financial-statements-overview--s1")
    filters = course_session_filters("accounting")
    result = retriever.search(step.retrieval_query, session_filters=filters, doc_types=LESSON_DOC_TYPES, top_n=5)
    ranked = retriever.ranked(step.retrieval_query, session_filters=filters, doc_types=LESSON_DOC_TYPES, limit=5)

    assert len(result.scores) == len(result.chunks) == len(ranked) == 5
    assert result.scores == tuple(item.score for item in ranked)
    assert all(score > 0 for score in result.scores)
    assert list(result.scores) == sorted(result.scores, reverse=True)

    empty = retriever.search("   ", top_n=5)
    assert empty == RetrievalResult(chunks=[], backend="local")
    assert empty.scores == ()


# --- integrity -------------------------------------------------------------------------------------------------


def test_validate_catalog_accepts_the_catalog() -> None:
    validate_catalog()
    validate_catalog(list(TRACKS), list(COURSES))


def _with_lesson(course: CourseSpec, index: int, **update: object) -> CourseSpec:
    lessons = list(course.lessons)
    lessons[index] = lessons[index].model_copy(update=update)
    return course.model_copy(update={"lessons": tuple(lessons)})


def _with_step(course: CourseSpec, lesson_index: int, step_index: int, **update: object) -> CourseSpec:
    lesson = course.lessons[lesson_index]
    steps = list(lesson.steps)
    steps[step_index] = steps[step_index].model_copy(update=update)
    return _with_lesson(course, lesson_index, steps=tuple(steps))


def _courses(index: int, course: CourseSpec) -> list[CourseSpec]:
    courses = list(COURSES)
    courses[index] = course
    return courses


def _tracks(index: int, track: CourseTrackSpec) -> list[CourseTrackSpec]:
    tracks = list(TRACKS)
    tracks[index] = track
    return tracks


def _problems(tracks=TRACKS, courses=COURSES) -> tuple[str, ...]:
    with pytest.raises(CatalogError) as raised:
        validate_catalog(tracks, courses)
    assert str(raised.value).startswith("invalid course catalog: ")
    return raised.value.problems


def test_validate_catalog_checks_the_tracks() -> None:
    swapped = [TRACKS[1], TRACKS[0], TRACKS[2]]
    assert any("the tracks must be" in problem for problem in _problems(tracks=swapped))
    assert any("follow the tracks' order" in problem for problem in _problems(tracks=swapped))
    twice = TRACKS[0].model_copy(update={"course_slugs": (*TRACKS[0].course_slugs, "valuation")})
    assert any("more than one track: ['valuation']" in problem for problem in _problems(tracks=_tracks(0, twice)))
    dropped = TRACKS[2].model_copy(update={"course_slugs": TRACKS[2].course_slugs[:-1]})
    assert any(
        "courses in no track: ['corporate-life-cycle']" in problem for problem in _problems(tracks=_tracks(2, dropped))
    )


def test_validate_catalog_checks_the_courses() -> None:
    moved = COURSES[0].model_copy(update={"track_id": "corporate-finance"})
    assert _problems(courses=_courses(0, moved)) == (
        "course accounting names track corporate-finance but track foundations lists it",
    )
    same_code = COURSES[1].model_copy(update={"code": "ACC-101"})
    assert _problems(courses=_courses(1, same_code)) == ("course codes repeat: ['ACC-101']",)
    misfiled = _with_lesson(COURSES[0], 0, course_slug="statistics")
    assert _problems(courses=_courses(0, misfiled)) == (
        "lesson acc-01-financial-statements-overview is in course accounting but names statistics",
    )


def test_validate_catalog_checks_the_course_sequence() -> None:
    renumbered = COURSES[1].model_copy(update={"order": 3})
    assert _problems(courses=_courses(1, renumbered)) == (
        "the courses must be numbered 1..7 in catalog order, got [1, 3, 3, 4, 5, 6, 7]",
    )
    skipping = COURSES[2].model_copy(update={"prerequisite_course_slug": "accounting"})
    assert _problems(courses=_courses(2, skipping)) == (
        "course foundations-of-finance must require 'statistics', not 'accounting'",
    )
    first = COURSES[0].model_copy(update={"prerequisite_course_slug": "valuation"})
    assert _problems(courses=_courses(0, first)) == ("course accounting must require None, not 'valuation'",)


def test_validate_catalog_checks_ids_and_prerequisites() -> None:
    copied = _with_lesson(COURSES[1], 0, id=COURSES[0].lessons[0].id)
    assert "id 'acc-01-financial-statements-overview' is used twice" in _problems(courses=_courses(1, copied))
    forward = _with_lesson(COURSES[0], 0, prerequisites=("acc-03-income-statement",))
    assert _problems(courses=_courses(0, forward)) == (
        "lesson acc-01-financial-statements-overview: prerequisite 'acc-03-income-statement' is not an earlier lesson",
    )
    across = _with_lesson(COURSES[3], 0, prerequisites=("acc-08-ratios-and-real-filings",))
    assert _problems(courses=_courses(3, across)) == (
        "lesson cf-01-objective-function-governance: prerequisite 'acc-08-ratios-and-real-filings' is outside its track",
    )
    same_track = _with_lesson(COURSES[5], 0, prerequisites=("val-08-real-options-synergy-acquisitions",))
    validate_catalog(TRACKS, _courses(5, same_track))  # an earlier lesson of the same track is fine


def test_validate_catalog_checks_widgets_and_presets() -> None:
    exam_widget = _with_step(COURSES[0], 0, 0, target_widget="LessonAssessmentCard")
    assert _problems(courses=_courses(0, exam_widget)) == (
        "step acc-01-financial-statements-overview--s1: 'LessonAssessmentCard' is not a concept-step widget",
    )
    lesson = next(
        index for index, lesson in enumerate(COURSES[2].lessons) if any(s.calculator_preset for s in lesson.steps)
    )
    steps = COURSES[2].lessons[lesson].steps
    calculator = next(index for index, step in enumerate(steps) if step.calculator_preset)
    custom = _with_step(COURSES[2], lesson, calculator, calculator_preset="custom")
    assert _problems(courses=_courses(2, custom)) == (
        f"step {steps[calculator].id}: 'custom' is not a named calculator preset",
    )
    stray = _with_step(COURSES[0], 0, 0, calculator_preset="wacc")
    assert _problems(courses=_courses(0, stray)) == (
        "step acc-01-financial-statements-overview--s1: a calculator preset goes with a ValuationCalculator step, "
        "and only there",
    )


def test_catalog_error_lists_every_problem() -> None:
    error = CatalogError(["first", "second"])
    assert error.problems == ("first", "second")
    assert str(error) == "invalid course catalog: first; second"
    assert isinstance(error, ValueError)


def test_the_catalog_is_read_only() -> None:
    lesson = LESSONS["acc-01-financial-statements-overview"]
    with pytest.raises(TypeError):
        LESSONS["acc-01-financial-statements-overview"] = lesson
    with pytest.raises(ValidationError):
        lesson.title = "Changed"
    assert isinstance(TRACKS, tuple) and isinstance(COURSES, tuple)


def test_courses_and_tracks_round_trip_through_json() -> None:
    for course in COURSES:
        assert CourseSpec.model_validate_json(course.model_dump_json()) == course
    for track in TRACKS:
        assert CourseTrackSpec.model_validate_json(track.model_dump_json()) == track
    lesson = LESSONS["val-01-intrinsic-value-narrative-numbers"]
    assert LessonSpec.model_validate(lesson.model_dump(mode="json")) == lesson


def _modules_loaded_by(statement: str) -> set[str]:
    """The ragbot.ai and ragbot.course modules a fresh interpreter has loaded after running ``statement``."""
    code = (
        f"import json, sys\n{statement}\n"
        "print(json.dumps(sorted(m for m in sys.modules if m.startswith(('ragbot.ai', 'ragbot.course')))))"
    )
    run = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, cwd=REPO_ROOT, check=True)
    return set(json.loads(run.stdout.strip().splitlines()[-1]))


def test_the_course_models_stay_a_leaf_below_ragbot_ai() -> None:
    """ARCHITECTURE 2: ragbot.ai builds on ragbot.course.models, and ragbot.course.state imports ragbot.ai.schemas,
    so importing the models (or the package) must load nothing else, or a course import in ragbot.ai would cycle."""
    import ragbot.course

    assert ragbot.course.__all__ == []
    assert _modules_loaded_by("import ragbot.course.models") == {"ragbot.course", "ragbot.course.models"}
    loaded = _modules_loaded_by("import ragbot.ai.deps")
    assert {name for name in loaded if name.startswith("ragbot.course")} == {"ragbot.course", "ragbot.course.models"}
    assert catalog.next_lesson_id is next_lesson_id  # the one lesson navigation, catalog-wide
