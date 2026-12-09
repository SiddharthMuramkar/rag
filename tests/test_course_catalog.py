"""The canonical course catalog (ragbot.course.catalog, SPEC 4.1): structure, conventions, coverage, retrieval."""

from __future__ import annotations

import json
import re
import subprocess
import sys
from typing import NamedTuple

import pytest
from pydantic import ValidationError

from ragbot.a2ui_contract import CALCULATOR_PRESET_NAMES, WIDGET_NAMES
from ragbot.ai.offline_models import PRESETS
from ragbot.config import REPO_ROOT
from ragbot.corpus_index import canonical_module
from ragbot.course import catalog
from ragbot.course.catalog import (
    COURSES,
    LESSONS,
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
from ragbot.filters import MODULE_MAP
from ragbot.retrieval.local import STOPWORDS, LocalCorpusRetriever


class SpecCourse(NamedTuple):
    track: str
    slug: str
    code: str
    lessons: tuple[tuple[str, str | None], ...]  # (title, verbatim; the calculator preset the title names)
    widgets: tuple[str, ...]  # the primary interactive widgets the course exercises


# SPEC 4.1, row by row, in table order.
SPEC_TABLE: tuple[SpecCourse, ...] = (
    SpecCourse(
        "foundations",
        "accounting",
        "ACC-101",
        (
            ("Accounting vs. Financial Balance Sheet", None),
            ("Accrual Earnings to Cash Flow Bridge", None),
            ("Capitalizing R&D & Leases", None),
            ("Ratios, ROIC & Statement Analysis", None),
        ),
        (
            "FinancialStatementBridge",
            "FinancialComparisonTable",
            "FormulaBreakdownCard",
            "ConceptQuizCard",
            "LessonAssessmentCard",
        ),
    ),
    SpecCourse(
        "foundations",
        "statistics",
        "STAT-102",
        (
            ("Return Distributions, Skewness & Fat Tails", None),
            ("Linear Regression, Slope & R-Squared", None),
            ("Covariance, Correlation & Portfolio Risk", None),
            ("Statistical Noise in Market Data", None),
        ),
        (
            "FinancialComparisonTable",
            "FormulaBreakdownCard",
            "SensitivityMatrix",
            "SlideDeckViewer",
            "LessonAssessmentCard",
        ),
    ),
    SpecCourse(
        "foundations",
        "foundations-of-finance",
        "FIN-103",
        (
            ("Time Value of Money & Discounting", "tvm_pv_fv"),
            ("Bond Pricing, Yield & Duration", "bond_valuation"),
            ("Risk, Diversification & Market Risk", None),
            ("CAPM, Risk-Free Rate & ERP", "capm_beta"),
        ),
        ("CashFlowTimelineChart", "ValuationCalculator", "FormulaBreakdownCard", "LessonAssessmentCard"),
    ),
    SpecCourse(
        "corporate-finance",
        "corporate-finance-online",
        "CF-201",
        (
            ("First Principles & Objective Function", None),
            ("Hurdle Rates & WACC", "wacc"),
            ("Synthetic Ratings & Default Spreads", None),
            ("Project Returns: NPV & IRR", "npv_irr"),
        ),
        ("ValuationCalculator", "CashFlowTimelineChart", "SlideDeckViewer", "LessonAssessmentCard"),
    ),
    SpecCourse(
        "corporate-finance",
        "corporate-life-cycle",
        "CF-202",
        (
            ("Six Stages of the Corporate Life Cycle", None),
            ("Young Growth Firms & Narrative Risk", None),
            ("Mature Cash Cows & Payout Policy", None),
            ("Managing Corporate Decline Gracefully", None),
        ),
        ("CorporateLifeCycleMap", "FinancialComparisonTable", "CashFlowTimelineChart", "LessonAssessmentCard"),
    ),
    SpecCourse(
        "corporate-finance",
        "corporate-finance-mba-2025",
        "CF-301",
        (
            ("Debt vs. Equity Trade-Off", "debt_tradeoff"),
            ("Cost-of-Capital Optimal Mix", None),
            ("Designing Debt Maturity & Currency", None),
            ("Dividends, Buybacks & Cash Returned", None),
        ),
        ("CapitalStructureCurveChart", "ValuationCalculator", "LectureVideoCard", "LessonAssessmentCard"),
    ),
    SpecCourse(
        "corporate-finance",
        "corporate-finance-ug-2016",
        "CF-204",
        (
            ("Bottom-Up Betas & Operating Leverage", "capm_beta"),
            ("Incremental Cash Flows & Side Costs", None),
            ("Financing Choices & Hybrids", None),
            ("Measuring Return on Equity & Capital", None),
        ),
        ("ValuationCalculator", "FinancialStatementBridge", "LectureVideoCard", "LessonAssessmentCard"),
    ),
    SpecCourse(
        "corporate-finance",
        "corporate-finance-exec-2016",
        "CF-305",
        (
            ("Excess Returns: ROIC vs. WACC", None),
            ("Agency Costs & Governance", None),
            ("Capital Allocation Under Uncertainty", None),
            ("Four Levers of Intrinsic Value", None),
        ),
        ("FormulaBreakdownCard", "FinancialComparisonTable", "SensitivityMatrix", "LessonAssessmentCard"),
    ),
    SpecCourse(
        "valuation-investing",
        "valuation-online",
        "VAL-301",
        (
            ("DCF Architecture & WACC", "wacc"),
            ("Cash Flows & Reinvestment", "fcff_reinvestment"),
            ("Terminal Value & Sensitivity", "dcf_tv"),
            ("Relative Valuation & Multiples", None),
        ),
        (
            "ValuationCalculator",
            "CashFlowTimelineChart",
            "SensitivityMatrix",
            "FinancialStatementBridge",
            "LessonAssessmentCard",
        ),
    ),
    SpecCourse(
        "valuation-investing",
        "investment-philosophies",
        "INV-302",
        (
            ("Market Efficiency & Trading Costs", None),
            ("Value Investing & Value Traps", None),
            ("Growth, GARP & Momentum Evidence", None),
            ("Arbitrage, Indexing & Choosing a Philosophy", None),
        ),
        ("FinancialComparisonTable", "ExcerptComparisonPanel", "SlideDeckViewer", "LessonAssessmentCard"),
    ),
    SpecCourse(
        "valuation-investing",
        "valuation-mba-2025",
        "VAL-401",
        (
            ("Narrative & Numbers Discipline", None),
            ("Implied ERP & Country Risk Premia", None),
            ("Loose Ends: Cash, Debt & Options", None),
            ("Real Options & Hard-to-Value Firms", None),
        ),
        ("FinancialStatementBridge", "SensitivityMatrix", "LectureVideoCard", "LessonAssessmentCard"),
    ),
    SpecCourse(
        "valuation-investing",
        "valuation-ug-2025",
        "VAL-304",
        (
            ("Intrinsic Value vs. Market Price", None),
            ("Fundamental Growth & Reinvestment", "fcff_reinvestment"),
            ("Cyclical & Commodity Normalization", None),
            ("Distressed Firms & Failure Risk", None),
        ),
        ("ValuationCalculator", "CashFlowTimelineChart", "CorporateLifeCycleMap", "LessonAssessmentCard"),
    ),
    SpecCourse(
        "valuation-investing",
        "standalone-videos",
        "SEM-405",
        (
            ("Inflation, Rates & Pricing Power", None),
            ("Valuing Acquisitions, Control & Synergy", None),
            ("Competitive Moats & Terminal Fade", None),
            ("Market Bubbles & Macro Regimes", None),
        ),
        ("SensitivityMatrix", "ExcerptComparisonPanel", "LectureVideoCard", "LessonAssessmentCard"),
    ),
)

# The web COURSE_TRACKS (web/src/lib/curriculum/curriculum.ts): code, label, description.
WEB_TRACKS = {
    "foundations": (
        "TRACK 01",
        "Foundations",
        "Financial statements, statistical tools, and time value of money that anchor every downstream model.",
    ),
    "corporate-finance": (
        "TRACK 02",
        "Corporate Finance",
        "First principles of capital allocation: hurdle rates, investment returns, capital structure, and dividend "
        "policy.",
    ),
    "valuation-investing": (
        "TRACK 03",
        "Valuation & Investing",
        "Intrinsic DCF valuation, relative multiples, investment philosophies, and real-world corporate valuation "
        "sessions.",
    ),
}

# ARCHITECTURE 7a: a lesson id is f"{prefix}-{NN}-{short-slug}", reusing the web curriculum's prefixes.
LESSON_ID_PREFIXES = {
    "accounting": "accounting",
    "statistics": "statistics",
    "foundations-of-finance": "foundations",
    "corporate-finance-online": "cf-online",
    "corporate-life-cycle": "lifecycle",
    "corporate-finance-mba-2025": "cf-mba",
    "corporate-finance-ug-2016": "cf-ug",
    "corporate-finance-exec-2016": "cf-exec",
    "valuation-online": "val-online",
    "investment-philosophies": "inv-phil",
    "valuation-mba-2025": "val-mba",
    "valuation-ug-2025": "val-ug",
    "standalone-videos": "standalone",
}

# Courses whose corpus has post-class tests or documents (ARCHITECTURE 7b; corporate-life-cycle has none).
POSTCLASS_COURSES = {
    "accounting",
    "statistics",
    "foundations-of-finance",
    "corporate-finance-online",
    "valuation-online",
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
        assert (track.code, track.label, track.description) == WEB_TRACKS[track.id]
        assert track.course_slugs == tuple(row.slug for row in SPEC_TABLE if row.track == track.id)


def test_thirteen_courses_cover_every_module_once_in_table_order() -> None:
    slugs = [course.slug for course in COURSES]
    assert len(slugs) == len(set(slugs)) == 13
    assert set(slugs) == set(MODULE_MAP)
    assert slugs == [row.slug for row in SPEC_TABLE]
    assert [course.track_id for course in COURSES] == [row.track for row in SPEC_TABLE]
    assert [course.code for course in COURSES] == [row.code for row in SPEC_TABLE]
    assert [slug for track in TRACKS for slug in track.course_slugs] == slugs


def test_lesson_titles_are_the_spec_titles_in_order() -> None:
    for course, row in zip(COURSES, SPEC_TABLE, strict=True):
        assert [lesson.title for lesson in course.lessons] == [title for title, _ in row.lessons]
        assert [lesson.order for lesson in course.lessons] == [1, 2, 3, 4]
        assert all(lesson.course_slug == course.slug for lesson in course.lessons)


def test_fifty_two_lessons_of_three_or_four_steps() -> None:
    assert total_lessons() == len(LESSONS) == 52
    assert list(LESSONS) == [lesson.id for course in COURSES for lesson in course.lessons]
    for lesson in LESSONS.values():
        assert 3 <= len(lesson.steps) <= 4
        assert [step.order for step in lesson.steps] == list(range(1, len(lesson.steps) + 1))
    assert total_steps() == sum(len(lesson.steps) for lesson in LESSONS.values())
    assert total_steps() >= 3 * 52


def test_course_copy_is_complete() -> None:
    for course in COURSES:
        assert course.title and course.short_title and course.tagline and course.outcome
        assert course.level in ("Introductory", "Core", "Advanced", "Seminar")
        assert re.fullmatch(r"\d+ hrs", course.estimated_hours), course.estimated_hours
        for lesson in course.lessons:
            assert 15 <= lesson.estimated_minutes <= 35, lesson.id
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
    example = get_lesson("val-online-01-dcf-wacc")  # the SPEC's own example id
    assert (example.course_slug, example.order, example.title) == ("valuation-online", 1, "DCF Architecture & WACC")


def test_no_id_is_used_twice() -> None:
    ids = [item for lesson in LESSONS.values() for item in (lesson.id, *lesson.step_ids, lesson.assessment.step_id)]
    assert len(ids) == len(set(ids)) == 52 * 2 + total_steps()
    codes = [course.code for course in COURSES]
    assert len(codes) == len(set(codes))
    assert not set(ids) & set(MODULE_MAP)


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


def test_each_course_exercises_its_spec_widgets() -> None:
    for course, row in zip(COURSES, SPEC_TABLE, strict=True):
        targeted = {step.target_widget for step in _steps(course)}
        required = set(row.widgets) - {"LessonAssessmentCard"}
        assert required <= targeted, (course.slug, sorted(required - targeted))


def test_each_lesson_uses_the_preset_its_title_names() -> None:
    for course, row in zip(COURSES, SPEC_TABLE, strict=True):
        for lesson, (_, preset) in zip(course.lessons, row.lessons, strict=True):
            if preset is not None:
                presets = {
                    step.calculator_preset for step in lesson.steps if step.target_widget == "ValuationCalculator"
                }
                assert preset in presets, (lesson.id, preset)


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
    assert ids == tuple(LESSONS) and len(ids) == 52
    for before, after in zip(ids, ids[1:], strict=False):
        assert next_lesson_id(before) == after
        assert previous_lesson_id(after) == before
    assert previous_lesson_id(ids[0]) is None
    assert next_lesson_id(ids[-1]) is None
    assert next_lesson_id("val-online-01-dcf-wacc") == "val-online-02-cash-flows"  # within the course
    assert next_lesson_id("accounting-04-ratios-roic") == "statistics-01-return-distributions"  # the next course
    assert next_lesson_id("foundations-04-capm-riskfree-erp") == "cf-online-01-objective"  # the next track
    assert previous_lesson_id("val-online-01-dcf-wacc") == "cf-exec-04-value-levers"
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
    assert find_lesson("val-online-01") is None
    assert find_step("val-online-01-dcf-wacc--s9") is None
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
            if course.slug in POSTCLASS_COURSES:
                assert sessions, lesson.id
                assert {item.session for item in items_for_course(course.slug, sessions)} == set(sessions)
            else:
                assert sessions == (), lesson.id  # no post-class documents: tests come from the lesson content


def test_mastery_test_sessions_hold_gradable_questions() -> None:
    """Only a post-class question with a stated answer can be graded. Every post-class lesson's sessions hold one,
    except statistics-03, whose course's correlation exercises are all open questions (the catalog docstring)."""
    ungradable = {
        lesson.id
        for course in COURSES
        if course.slug in POSTCLASS_COURSES
        for lesson in course.lessons
        if not any(
            item.correct_option_id for item in items_for_course(course.slug, lesson.assessment.postclass_sessions)
        )
    }
    assert ungradable == {"statistics-03-correlation-portfolio-risk"}


# --- retrieval ------------------------------------------------------------------------------------------------


def test_every_step_query_retrieves_its_courses_teaching_material(retriever: LocalCorpusRetriever) -> None:
    weak: list[tuple[str, str | None, int]] = []
    for course in COURSES:
        for step in _steps(course):
            kinds = (None,) if step.preferred_source_kind is None else (None, step.preferred_source_kind)
            for kind in kinds:
                filters = {"module": course.slug} if kind is None else {"module": course.slug, "source_kind": kind}
                chunks = retriever.search(
                    step.retrieval_query, session_filters=filters, doc_types=LESSON_DOC_TYPES, top_n=5
                ).chunks
                if len(chunks) < 3:
                    weak.append((step.id, kind, len(chunks)))
                assert all(canonical_module(chunk.module) == course.slug for chunk in chunks), step.id
                assert all(chunk.doc_type in LESSON_DOC_TYPES for chunk in chunks), step.id
                assert kind is None or all(chunk.source_kind == kind for chunk in chunks), step.id
    assert not weak, weak


# A step, one per widget family, and the passages its query must keep in its top five (the step's own retrieval:
# its course module, LESSON_DOC_TYPES and its preferred source kind), so a tuned query cannot drift off topic.
GOLDEN_PASSAGES: dict[str, tuple[str, ...]] = {
    "val-online-01-dcf-wacc--s1": (  # intrinsic value; firm versus equity valuation
        "05-Valuation-Online/slides/session2.md#0000",
        "05-Valuation-Online/slides/session2.md#0001",
    ),
    "foundations-02-bond-pricing--s3": ("03-Foundations-of-Finance/slides/session7.md#0001",),  # bond convexity
    "accounting-01-balance-sheet-views--s3": (  # book equity is no measure of value; buybacks shrink it
        "01-Accounting-101/slides/session3.md#0003",
        "transcripts/02_accounting/Gr4JwDB1iRM#0003",
    ),
    "accounting-02-earnings-to-cash-flow--s1": ("01-Accounting-101/slides/session2.md#0001",),  # income statement
    "accounting-03-capitalizing-rd-leases--s3": ("01-Accounting-101/slides/session5.md#0003",),  # leases as debt
    "statistics-01-return-distributions--s2": ("02-Statistics-101/slides/Session4.md#0001",),  # skew and fat tails
    "statistics-04-market-noise--s2": (  # standard deviation and standard error
        "02-Statistics-101/slides/Session3.md#0002",
        "transcripts/03_statistics/3ECw8-su_hk#0002",
    ),
    "lifecycle-01-six-stages--s1": ("07-Corporate-Life-Cycle/slides/CLCclassintro.md#0001",),  # the six stages
    "cf-mba-01-debt-tradeoff--s3": ("transcripts/09_corporate_finance_mba_spring_2025/W8t9aDjKgpw#0001",),
    "cf-mba-02-optimal-mix--s1": ("transcripts/09_corporate_finance_mba_spring_2025/RuaQvw5zHQQ#0000",),
    "inv-phil-01-efficiency-costs--s1": ("06-Investment-Philosophies/slides/session1.md#0000",),  # philosophy
}


def test_golden_steps_keep_their_teaching_passages(retriever: LocalCorpusRetriever) -> None:
    widgets = {get_step(step_id).target_widget for step_id in GOLDEN_PASSAGES}
    assert len(widgets) == len(GOLDEN_PASSAGES)  # one step per widget family
    for step_id, expected in GOLDEN_PASSAGES.items():
        step, course = get_step(step_id), course_for_lesson(lesson_for_step(step_id).id)
        filters = {"module": course.slug}
        if step.preferred_source_kind is not None:
            filters["source_kind"] = step.preferred_source_kind
        chunks = retriever.search(step.retrieval_query, session_filters=filters, doc_types=LESSON_DOC_TYPES, top_n=5)
        found = {chunk.id for chunk in chunks.chunks}
        assert set(expected) <= found, (step_id, sorted(set(expected) - found))


# Every SlideDeckViewer step and the slide passage its experiment opens. The widget shows one slide, so the step's
# own retrieval (its course module and LESSON_DOC_TYPES; slide steps prefer no source kind) must return that slide,
# or nothing on the stage or in the explanation can ground the experiment.
OPENED_SLIDES: dict[str, str] = {
    "statistics-01-return-distributions--s2": "02-Statistics-101/slides/Session4.md#0001",  # Positive Skew
    "cf-online-01-objective--s1": "04-Corporate-Finance-Online/slides/session1.md#0001",  # First Principles
    "cf-online-03-ratings-spreads--s3": "04-Corporate-Finance-Online/slides/session5.md#0003",  # default spreads
    "inv-phil-02-value-traps--s4": "06-Investment-Philosophies/slides/session14.md#0000",  # DeBondt and Thaler
    "inv-phil-03-growth-momentum--s4": "06-Investment-Philosophies/slides/session21.md#0000",  # returns by PE class
    "inv-phil-04-arbitrage-indexing--s3": "06-Investment-Philosophies/slides/session35.md#0000",  # 17.8%, 16.4%, 14.1%
}


def test_slide_steps_retrieve_the_slide_their_experiment_opens(retriever: LocalCorpusRetriever) -> None:
    slide_steps = {
        step.id for lesson in LESSONS.values() for step in lesson.steps if step.target_widget == "SlideDeckViewer"
    }
    assert slide_steps == set(OPENED_SLIDES)
    for step_id, slide in OPENED_SLIDES.items():
        step, course = get_step(step_id), course_for_lesson(lesson_for_step(step_id).id)
        filters = {"module": course.slug}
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
        for step in _steps(course):
            assert step.preferred_source_kind in (None, "slide", "transcript"), step.id
            if course.slug not in with_slides:
                assert step.preferred_source_kind != "slide", step.id  # a transcript-only course
            if step.target_widget == "SlideDeckViewer":
                assert course.slug in with_slides and step.preferred_source_kind is None, step.id  # images stay in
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
    twice = TRACKS[0].model_copy(update={"course_slugs": (*TRACKS[0].course_slugs, "valuation-online")})
    assert any(
        "more than one track: ['valuation-online']" in problem for problem in _problems(tracks=_tracks(0, twice))
    )
    dropped = TRACKS[2].model_copy(update={"course_slugs": TRACKS[2].course_slugs[:-1]})
    assert any("in no track: ['standalone-videos']" in problem for problem in _problems(tracks=_tracks(2, dropped)))


def test_validate_catalog_checks_the_courses() -> None:
    moved = COURSES[0].model_copy(update={"track_id": "corporate-finance"})
    assert _problems(courses=_courses(0, moved)) == (
        "course accounting names track corporate-finance but track foundations lists it",
    )
    same_code = COURSES[1].model_copy(update={"code": "ACC-101"})
    assert _problems(courses=_courses(1, same_code)) == ("course codes repeat: ['ACC-101']",)
    misfiled = _with_lesson(COURSES[0], 0, course_slug="statistics")
    assert _problems(courses=_courses(0, misfiled)) == (
        "lesson accounting-01-balance-sheet-views is in course accounting but names statistics",
    )


def test_validate_catalog_checks_ids_and_prerequisites() -> None:
    copied = _with_lesson(COURSES[1], 0, id=COURSES[0].lessons[0].id)
    assert "id 'accounting-01-balance-sheet-views' is used twice" in _problems(courses=_courses(1, copied))
    forward = _with_lesson(COURSES[0], 0, prerequisites=("accounting-02-earnings-to-cash-flow",))
    assert _problems(courses=_courses(0, forward)) == (
        "lesson accounting-01-balance-sheet-views: prerequisite 'accounting-02-earnings-to-cash-flow' is not an "
        "earlier lesson",
    )
    across = _with_lesson(COURSES[3], 0, prerequisites=("accounting-04-ratios-roic",))
    assert _problems(courses=_courses(3, across)) == (
        "lesson cf-online-01-objective: prerequisite 'accounting-04-ratios-roic' is outside its track",
    )
    same_track = _with_lesson(COURSES[4], 0, prerequisites=("cf-online-04-npv-irr",))
    validate_catalog(TRACKS, _courses(4, same_track))  # an earlier lesson of the same track is fine


def test_validate_catalog_checks_widgets_and_presets() -> None:
    exam_widget = _with_step(COURSES[0], 0, 0, target_widget="LessonAssessmentCard")
    assert _problems(courses=_courses(0, exam_widget)) == (
        "step accounting-01-balance-sheet-views--s1: 'LessonAssessmentCard' is not a concept-step widget",
    )
    calculator = next(index for index, step in enumerate(COURSES[2].lessons[0].steps) if step.calculator_preset)
    custom = _with_step(COURSES[2], 0, calculator, calculator_preset="custom")
    assert _problems(courses=_courses(2, custom)) == (
        f"step foundations-01-time-value-discounting--s{calculator + 1}: 'custom' is not a named calculator preset",
    )
    stray = _with_step(COURSES[0], 0, 0, calculator_preset="wacc")
    assert _problems(courses=_courses(0, stray)) == (
        "step accounting-01-balance-sheet-views--s1: a calculator preset goes with a ValuationCalculator step, and "
        "only there",
    )


def test_catalog_error_lists_every_problem() -> None:
    error = CatalogError(["first", "second"])
    assert error.problems == ("first", "second")
    assert str(error) == "invalid course catalog: first; second"
    assert isinstance(error, ValueError)


def test_the_catalog_is_read_only() -> None:
    lesson = LESSONS["val-online-01-dcf-wacc"]
    with pytest.raises(TypeError):
        LESSONS["val-online-01-dcf-wacc"] = lesson
    with pytest.raises(ValidationError):
        lesson.title = "Changed"
    assert isinstance(TRACKS, tuple) and isinstance(COURSES, tuple)


def test_courses_and_tracks_round_trip_through_json() -> None:
    for course in COURSES:
        assert CourseSpec.model_validate_json(course.model_dump_json()) == course
    for track in TRACKS:
        assert CourseTrackSpec.model_validate_json(track.model_dump_json()) == track
    lesson = LESSONS["val-online-01-dcf-wacc"]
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
