"""V2-M5 drafting tool (temporary; the lead deletes drafts/ before the milestone commit): check a course draft
against SPEC §5.2 and the catalog authoring rules, print its curriculum.ts entries, and probe retrieval while tuning
step queries.

Run it from the root of your git worktree with the main checkout's virtualenv (no network, no uv sync):

  /root/rag/.venv/bin/python drafts/v2-m5/m5tool.py check drafts/v2-m5/courses_1_3.py [-v]
  /root/rag/.venv/bin/python drafts/v2-m5/m5tool.py ts drafts/v2-m5/courses_1_3.py > drafts/v2-m5/courses_1_3.ts
  /root/rag/.venv/bin/python drafts/v2-m5/m5tool.py probe accounting "query words" [slide|transcript]
  /root/rag/.venv/bin/python drafts/v2-m5/m5tool.py step drafts/v2-m5/courses_1_3.py STEP_ID

The worktree root (the current directory) goes first on sys.path, so the worktree's own ragbot is used, and the
retriever reads the worktree's prepared/ corpus (as CI does: no .ragbot-cache, no assets/).

A draft is plain Python with no imports: module-level ``_course(...)`` calls written exactly as they will appear in
ragbot/course/catalog.py, a ``DRAFT_COURSES`` tuple of them in course order, and ``OPENED_SLIDES`` (step id -> slide
chunk id) for every SlideDeckViewer step. The builders are injected here.
"""

from __future__ import annotations

import json
import os
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any, NamedTuple

os.environ.setdefault("RAGBOT_OFFLINE", "1")
os.environ.setdefault("LOGFIRE_IGNORE_NO_CONFIG", "1")
sys.path.insert(0, str(Path.cwd()))  # the worktree's own ragbot, ahead of the main checkout's editable install

HERE = Path(__file__).resolve().parent
SPEC_COURSES: list[dict[str, Any]] = json.loads((HERE / "spec_courses.json").read_text(encoding="utf-8"))
SPEC_BY_SLUG = {course["slug"]: course for course in SPEC_COURSES}

TRACK_OF = {
    "accounting": "foundations",
    "statistics": "foundations",
    "foundations-of-finance": "foundations",
    "corporate-finance": "corporate-finance",
    "valuation": "valuation-investing",
    "investment-philosophies": "valuation-investing",
    "corporate-life-cycle": "valuation-investing",
}
LEVELS = ("Introductory", "Core", "Advanced", "Seminar")
MIN_CHUNKS = 3  # SPEC requires >= 2 grounded chunks per step; the drafts keep a margin
LABELS = {
    "FinancialComparisonTable": "Financial Table",
    "FormulaBreakdownCard": "Formula Card",
    "ConceptQuizCard": "Concept Quiz",
    "FinancialStatementBridge": "Statement Bridge",
    "SlideDeckViewer": "Slide Viewer",
    "SensitivityMatrix": "Sensitivity Matrix",
    "CashFlowTimelineChart": "Cash Flow Timeline",
    "ValuationCalculator": "Valuation Calculator",
    "ExcerptComparisonPanel": "Excerpt Comparison",
    "CorporateLifeCycleMap": "Life Cycle Map",
    "LectureVideoCard": "Lecture Video",
    "CapitalStructureCurveChart": "Capital Structure Curve",
    "ConceptBreakdownMap": "Concept Map",
    "DistributionChart": "Distribution Chart",
    "CompoundGrowthVisualizer": "Growth Visualizer",
}


# --- the builders a draft calls (the same signatures as ragbot/course/catalog.py's v2 builders) -----------------


class Step(NamedTuple):
    title: str
    objective: str
    query: str
    widget: str
    experiment: str
    takeaway: str
    preset: str | None
    source: str | None


class Exam(NamedTuple):
    question_count: int
    sessions: tuple[str, ...]
    topics: tuple[str, ...]


class Lesson(NamedTuple):
    id: str
    title: str
    summary: str
    minutes: int
    level: str
    steps: tuple[Step, ...]
    exam: Exam


class Course(NamedTuple):
    slug: str
    code: str
    order: int
    prerequisite: str | None
    track: str
    title: str
    short_title: str
    level: str
    hours: str
    tagline: str
    outcome: str
    lessons: tuple[Lesson, ...]


def _step(title, *, objective, query, widget, experiment, takeaway, preset=None, source=None):  # noqa: ANN001,ANN202
    return Step(title, objective, query, widget, experiment, takeaway, preset, source)


def _exam(question_count, *, sessions=(), topics):  # noqa: ANN001,ANN202
    return Exam(question_count, tuple(sessions), tuple(topics))


def _lesson(lesson_id, title, *, summary, minutes, level, steps, exam):  # noqa: ANN001,ANN202
    return Lesson(lesson_id, title, summary, minutes, level, tuple(steps), exam)


def _course(  # noqa: ANN202, PLR0913
    slug, code, *, order, prerequisite, track, title, short_title, level, hours, tagline, outcome, lessons  # noqa: ANN001
):
    return Course(slug, code, order, prerequisite, track, title, short_title, level, hours, tagline, outcome, tuple(lessons))


def load_draft(path: str) -> tuple[tuple[Course, ...], dict[str, str], str]:
    source = Path(path).read_text(encoding="utf-8")
    namespace: dict[str, Any] = {"_course": _course, "_lesson": _lesson, "_step": _step, "_exam": _exam}
    exec(compile(source, path, "exec"), namespace)  # noqa: S102 - our own draft data
    courses = tuple(namespace["DRAFT_COURSES"])
    opened = dict(namespace.get("OPENED_SLIDES", {}))
    return courses, opened, source


# --- checks ---------------------------------------------------------------------------------------------------


def _has_emoji(text: str) -> bool:
    return any(0x1F000 <= ord(char) <= 0x1FAFF or 0x2600 <= ord(char) <= 0x27BF for char in text)


def _one_sentence(text: str) -> bool:
    return text.endswith(".") and not re.search(r"[.!?] [A-Z]", text)


def check(path: str, verbose: bool = False) -> int:  # noqa: C901, PLR0912, PLR0915
    from ragbot.ai.offline_models import PRESETS
    from ragbot.course.models import LESSON_DOC_TYPES
    from ragbot.course.postclass_loader import items_for_course
    from ragbot.filters import COURSE_CORPUS_MODULES, course_session_filters
    from ragbot.retrieval.local import STOPWORDS, LocalCorpusRetriever

    courses, opened, source = load_draft(path)
    problems: list[str] = []
    retriever = LocalCorpusRetriever(Path.cwd())
    retriever.load()
    seen: set[str] = set()
    weakest: list[tuple[int, str, str | None]] = []
    expected_comments: Counter[str] = Counter()

    for course in courses:
        spec = SPEC_BY_SLUG.get(course.slug)
        if spec is None:
            problems.append(f"course {course.slug!r} is not a SPEC §5.2 course")
            continue
        where = course.slug
        for field, want in (("code", spec["code"]), ("order", spec["order"]), ("prerequisite", spec["prerequisite"]),
                            ("title", spec["title"]), ("track", TRACK_OF[course.slug])):
            if getattr(course, field) != want:
                problems.append(f"{where}: {field} must be {want!r}, got {getattr(course, field)!r}")
        if course.level not in LEVELS:
            problems.append(f"{where}: level {course.level!r} is not one of {LEVELS}")
        if not re.fullmatch(r"\d+ hrs", course.hours):
            problems.append(f"{where}: hours must look like '6 hrs', got {course.hours!r}")
        for field in ("short_title", "tagline", "outcome"):
            text = getattr(course, field)
            if not text.strip() or _has_emoji(text):
                problems.append(f"{where}: {field} is empty or has an emoji")
        if [lesson.id for lesson in course.lessons] != [lesson["id"] for lesson in spec["lessons"]]:
            problems.append(f"{where}: lesson ids must be the SPEC's, in order: {[l['id'] for l in spec['lessons']]}")
            continue
        corpus = set(COURSE_CORPUS_MODULES[course.slug])
        for lesson, spec_lesson in zip(course.lessons, spec["lessons"], strict=True):
            where = lesson.id
            if lesson.title != spec_lesson["title"]:
                problems.append(f"{where}: title must be {spec_lesson['title']!r}, got {lesson.title!r}")
            if not lesson.summary.strip() or _has_emoji(lesson.summary) or not lesson.summary.endswith("."):
                problems.append(f"{where}: summary must be prose ending with '.' and no emoji")
            if not (isinstance(lesson.minutes, int) and 15 <= lesson.minutes <= 60):
                problems.append(f"{where}: minutes must be an int in 15..60, got {lesson.minutes!r}")
            if lesson.level not in LEVELS:
                problems.append(f"{where}: level {lesson.level!r} is not one of {LEVELS}")
            if lesson.exam.question_count != 5:
                problems.append(f"{where}: the mastery test has question_count=5 (SPEC §5.2)")
            if lesson.exam.sessions != tuple(spec_lesson["postclass_sessions"]):
                problems.append(f"{where}: sessions must be {tuple(spec_lesson['postclass_sessions'])!r}")
            topics = lesson.exam.topics
            if not (3 <= len(topics) <= 5 and len(set(topics)) == len(topics) and all(t.strip() for t in topics)):
                problems.append(f"{where}: topics must be 3..5 unique, non-empty strings")
            if lesson.exam.sessions:
                items = items_for_course(course.slug, lesson.exam.sessions)
                found = {item.session for item in items}
                missing = [s for s in lesson.exam.sessions if s not in found]
                if missing:
                    problems.append(f"{where}: post-class sessions {missing} hold no question")
                if not any(item.correct_option_id for item in items):
                    problems.append(f"{where}: no post-class question with a stated answer in {lesson.exam.sessions}")
            if [step.title for step in lesson.steps] != [s["title"] for s in spec_lesson["steps"]]:
                problems.append(f"{where}: step titles must be the SPEC's: {[s['title'] for s in spec_lesson['steps']]}")
                continue
            for item in (lesson.id, *(f"{lesson.id}--s{n}" for n in range(1, len(lesson.steps) + 1))):
                if item in seen:
                    problems.append(f"id {item!r} is used twice")
                seen.add(item)
            for n, (step, spec_step) in enumerate(zip(lesson.steps, spec_lesson["steps"], strict=True), start=1):
                step_id = f"{lesson.id}--s{n}"
                where = step_id
                if step.widget != spec_step["widget"]:
                    problems.append(f"{where}: widget must be {spec_step['widget']!r}, got {step.widget!r}")
                if spec_step["v2_m6"]:
                    expected_comments[f'widget="{spec_step["widget"]}",  # V2-M6: {spec_step["v2_m6"]}'] += 1
                if step.preset != spec_step["preset"]:
                    problems.append(f"{where}: preset must be {spec_step['preset']!r}, got {step.preset!r}")
                if step.source not in (None, "slide", "transcript"):
                    problems.append(f"{where}: source must be None, 'slide' or 'transcript'")
                if step.widget == "SlideDeckViewer" and step.source is not None:
                    problems.append(f"{where}: a SlideDeckViewer step leaves source unset (slide images stay in)")
                if step.widget == "LectureVideoCard" and step.source == "slide":
                    problems.append(f"{where}: a LectureVideoCard step never prefers slides")
                words = [word for word in step.query.lower().split() if word not in STOPWORDS]
                if not 5 <= len(words) <= 12:
                    problems.append(f"{where}: the query needs 5..12 non-stopword words, has {len(words)}")
                for field in ("objective", "takeaway"):
                    if not _one_sentence(getattr(step, field)):
                        problems.append(f"{where}: {field} must be one sentence ending with '.'")
                if not step.objective[:1].isupper():
                    problems.append(f"{where}: objective must start with a capital letter")
                if any(_has_emoji(t) for t in (step.title, step.objective, step.experiment, step.takeaway)):
                    problems.append(f"{where}: no emoji")
                if not step.experiment.strip():
                    problems.append(f"{where}: experiment is empty")
                if step.widget == "ValuationCalculator" and step.preset in PRESETS:
                    labels = [control.label for control in PRESETS[step.preset].inputs]
                    named = [lab for lab in labels if re.search(rf"(?<!\w){re.escape(lab)}(?!\w)", step.experiment, re.I)]
                    if len(named) < 2:
                        problems.append(f"{where}: the experiment must name >= 2 of {labels}, names {named}")
                kinds = (None,) if step.source is None else (None, step.source)
                for kind in kinds:
                    filters = course_session_filters(course.slug, source_kind=kind)
                    chunks = retriever.search(
                        step.query, session_filters=filters, doc_types=LESSON_DOC_TYPES, top_n=5
                    ).chunks
                    weakest.append((len(chunks), step_id, kind))
                    if len(chunks) < MIN_CHUNKS:
                        problems.append(f"{where}: query returns {len(chunks)} chunks (source {kind}); needs >= {MIN_CHUNKS}")
                    if any(chunk.module not in corpus for chunk in chunks):
                        problems.append(f"{where}: a chunk is outside the course corpus")
                    if verbose:
                        print(f"\n{step_id} [{kind or 'any'}] {step.query!r}")
                        for chunk in chunks:
                            print(f"   {chunk.id}  {chunk.doc_type}/{chunk.source_kind}  {chunk.text[:110]!r}")
                if step.widget == "SlideDeckViewer":
                    slide = opened.get(step_id)
                    chunks = retriever.search(
                        step.query, session_filters=course_session_filters(course.slug), doc_types=LESSON_DOC_TYPES,
                        top_n=5,
                    ).chunks
                    if slide is None:
                        problems.append(f"{where}: OPENED_SLIDES needs the slide chunk id this step's experiment opens")
                    elif slide not in {chunk.id for chunk in chunks}:
                        problems.append(f"{where}: OPENED_SLIDES {slide!r} is not in the step's top five")
                    elif next(chunk for chunk in chunks if chunk.id == slide).source_kind != "slide":
                        problems.append(f"{where}: OPENED_SLIDES {slide!r} is not a slide chunk")
        drafted = {c.slug for c in courses}
    extra = set(opened) - {
        f"{l.id}--s{n}" for c in courses for l in c.lessons for n, s in enumerate(l.steps, 1) if s.widget == "SlideDeckViewer"
    }
    if extra:
        problems.append(f"OPENED_SLIDES names steps that are not SlideDeckViewer steps: {sorted(extra)}")
    todo = [n for n, line in enumerate(source.splitlines(), start=1) if "TODO" in line]
    if todo:
        problems.append(f"TODO left on lines {todo[:12]}{' ...' if len(todo) > 12 else ''} ({len(todo)} lines)")
    found_comments = Counter(re.findall(r'widget="\w+",  # V2-M6: \w+', source))
    if found_comments != expected_comments:
        problems.append(
            "the '# V2-M6:' comments must sit on exactly the stand-in steps' widget lines, written "
            f"'widget=\"<stand-in>\",  # V2-M6: <Widget>': expected {dict(expected_comments)}, found {dict(found_comments)}"
        )
    weakest.sort()
    lessons = sum(len(c.lessons) for c in courses)
    steps = sum(len(l.steps) for c in courses for l in c.lessons)
    print(f"courses {[c.slug for c in courses]} drafted={sorted(drafted) if courses else []}")
    print(f"{lessons} lessons, {steps} steps; weakest retrievals: {weakest[:5]}")
    for problem in problems:
        print("PROBLEM:", problem)
    print("OK" if not problems else f"{len(problems)} PROBLEM(S)")
    return 1 if problems else 0


# --- curriculum.ts --------------------------------------------------------------------------------------------


def lesson_kind(widgets: list[str]) -> str:
    """The v1 rule every v1 lesson follows (verified on all 52)."""
    if set(widgets) & {"ValuationCalculator", "SensitivityMatrix", "CashFlowTimelineChart", "CapitalStructureCurveChart",
                       "DistributionChart", "CompoundGrowthVisualizer"}:
        return "calculator"
    if set(widgets) & {"FinancialStatementBridge", "CorporateLifeCycleMap", "LectureVideoCard"}:
        return "case"
    if widgets.count("ConceptQuizCard") >= 2:
        return "quiz"
    return "concept"


def _labels(widgets: list[str]) -> list[str]:
    out: list[str] = []
    for widget in widgets:
        if LABELS[widget] not in out:
            out.append(LABELS[widget])
    return out


def default_widgets(widgets: list[str]) -> list[str]:
    """The course's three most used step-widget labels, ties in first-use order."""
    first = _labels(widgets)
    counts = Counter(LABELS[w] for w in widgets)
    return sorted(first, key=lambda label: (-counts[label], first.index(label)))[:3]


def _q(text: str) -> str:
    return json.dumps(text, ensure_ascii=False)


def _list(items: list[str]) -> str:
    return "[" + ", ".join(_q(item) for item in items) + "]"


def prompt_for(lesson_title: str, course_title: str, step_titles: list[str]) -> str:
    return f"Teach me {lesson_title} from {course_title}: {', '.join(step_titles[:-1])} and {step_titles[-1]}."


def ts_course(course: Any) -> str:
    """One COURSE_MODULES entry in curriculum.ts's exact layout. ``course`` has the v2 builder fields."""
    widgets = [step.widget for lesson in course.lessons for step in lesson.steps]
    out = [
        "  {",
        f"    slug: {_q(course.slug)},",
        f"    code: {_q(course.code)},",
        f"    title: {_q(course.title)},",
        f"    shortTitle: {_q(course.short_title)},",
        f"    trackId: {_q(course.track)},",
        "    tagline:",
        f"      {_q(course.tagline)},",
        "    outcome:",
        f"      {_q(course.outcome)},",
        f"    level: {_q(course.level)},",
        f"    estimatedHours: {_q(course.hours)},",
        f"    defaultWidgets: {_list(default_widgets(widgets))},",
        "    units: [",
    ]
    for order, lesson in enumerate(course.lessons, start=1):
        lesson_widgets = [step.widget for step in lesson.steps]
        out += [
            "      {",
            f"        id: {_q(lesson.id)},",
            f"        order: {order},",
            f"        title: {_q(lesson.title)},",
            f"        kind: {_q(lesson_kind(lesson_widgets))},",
            f"        level: {_q(lesson.level)},",
            f"        duration: {_q(f'{lesson.minutes} min')},",
            "        summary:",
            f"          {_q(lesson.summary)},",
            "        prompt:",
            f"          {_q(prompt_for(lesson.title, course.title, [step.title for step in lesson.steps]))},",
            f"        expectedWidgets: {_list(_labels(lesson_widgets))},",
            "        steps: [",
        ]
        for n, step in enumerate(lesson.steps, start=1):
            out.append(
                f"          {{ id: {_q(f'{lesson.id}--s{n}')}, order: {n}, title: {_q(step.title)}, widget: {_q(step.widget)} }},"
            )
        out += ["        ],", f"        examStepId: {_q(f'{lesson.id}--exam')},", "      },"]
    out += ["    ],", "  },"]
    return "\n".join(out)


def main(argv: list[str]) -> int:
    if len(argv) >= 2 and argv[0] == "check":
        return check(argv[1], verbose="-v" in argv)
    if len(argv) == 2 and argv[0] == "ts":
        courses, _opened, _source = load_draft(argv[1])
        print("\n".join(ts_course(course) for course in courses))
        return 0
    if len(argv) in (3, 4) and argv[0] == "probe":
        from ragbot.course.models import LESSON_DOC_TYPES
        from ragbot.filters import course_session_filters
        from ragbot.retrieval.local import LocalCorpusRetriever

        retriever = LocalCorpusRetriever(Path.cwd())
        kind = argv[3] if len(argv) == 4 else None
        result = retriever.search(
            argv[2], session_filters=course_session_filters(argv[1], source_kind=kind), doc_types=LESSON_DOC_TYPES,
            top_n=5,
        )
        for chunk in result.chunks:
            print(f"{chunk.id}  {chunk.doc_type}/{chunk.source_kind}  score={getattr(chunk, 'score', '?')}\n    {chunk.text[:300]!r}")
        print(f"{len(result.chunks)} chunks")
        return 0
    if len(argv) == 3 and argv[0] == "step":
        courses, _opened, _source = load_draft(argv[1])
        for course in courses:
            for lesson in course.lessons:
                for n, step in enumerate(lesson.steps, start=1):
                    if f"{lesson.id}--s{n}" == argv[2]:
                        return main(["probe", course.slug, step.query, *([step.source] if step.source else [])])
        print("no such step")
        return 1
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
