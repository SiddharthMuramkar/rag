"""The course API (SPEC 5.2): catalog, lessons, the lesson-turn SSE stream, mastery tests and progress.

Offline, with no key, on the real corpus: one app per module shares one local index (the index cache holds two).
The live-mode test runs on the fake Pinecone of ``tests.test_answer`` and injected FunctionModels, so nothing here
reaches the network (conftest blocks it).
"""

import asyncio
import json
import re
import subprocess
import sys
import threading
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

import logfire
import pytest
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.testclient import TestClient
from pydantic_ai.exceptions import (
    ModelAPIError,
    ModelConnectionError,
    ModelHTTPError,
    ModelRequestTimeout,
    OutputTokenLimitExceeded,
)
from pydantic_ai.messages import ModelMessage, ModelRequest, ModelResponse, TextPart, ToolCallPart, UserPromptPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

from ragbot.a2ui_composer import validate_messages
from ragbot.a2ui_contract import CUSTOM_CATALOG_ID, PROTOCOL_VERSION, WIDGET_NAMES, WIDGETS_SURFACE_ID
from ragbot.ai.agents import assessment_id_for
from ragbot.ai.offline_models import (
    EXPLORE_HINT,
    VISUAL_HINT,
    WidgetRequest,
    assessment_function,
    build_widget_surface,
    parse_widget_prompt,
    resolve_widget,
    tutor_function,
    widget_function,
)
from ragbot.ai.offline_models import streamed as stream_function
from ragbot.ai.schemas import GeneratedAssessment
from ragbot.answer import (
    LITHOSAI_UNAVAILABLE_MESSAGE,
    OUT_OF_OUTPUT_TOKENS,
    PROMPT_VERSION,
    REFUSAL,
    AskError,
    IndexNotReadyError,
    ProviderUnavailableError,
    RerankError,
    RetrievedChunk,
)
from ragbot.chat import HISTORY_TURNS
from ragbot.config import REPO_ROOT, MissingKeyError, Settings
from ragbot.corpus_index import load_corpus_index
from ragbot.course import catalog as course_catalog
from ragbot.course.catalog import (
    COURSES,
    LESSONS,
    get_course,
    get_lesson,
    next_lesson_id,
    ordered_lesson_ids,
    total_steps,
)
from ragbot.course.models import (
    ASSESSMENT_DOC_TYPES,
    INTERACTION_KEY_MAX_CHARS,
    INTERACTION_MAX_ENTRIES,
    INTERACTION_TEXT_MAX_CHARS,
    LESSON_DOC_TYPES,
    AssessmentResult,
    ConceptStepSpec,
    LearnerCourseState,
    LessonSpec,
    PostClassOption,
    PostClassQuestionItem,
)
from ragbot.course.service import (
    ASSESSMENT_CACHE_SIZE,
    CROSS_REFERENCE,
    EVIDENCE_CANDIDATES,
    LESSON_REFUSAL_HINT,
    LESSON_REFUSAL_HINT_WITHOUT_EXPERIMENT,
    LESSON_TOP_N,
    MASTERY_TEST_HINT,
    MASTERY_TEST_INVITATION,
    AssessmentCache,
    CourseOrchestrator,
    LessonRetriever,
    exam_ready_state,
    is_keyed,
)
from ragbot.course.state import (
    EXPLORE_AGAIN,
    advance_step,
    apply_assessment_result,
    course_journey,
    lesson_progress,
    record_interaction,
    start_lesson,
)
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP
from ragbot.observability import scrubbing_policy
from ragbot.retrieval import LocalCorpusRetriever, RetrievalResult
from ragbot.retrieval.base import chunk_session_key
from ragbot.server import (
    COURSE_BODY_MAX_BYTES,
    COURSE_BODY_MAX_VALUES,
    COURSE_ERRORS_MAX,
    ECHO_MAX_CHARS,
    INTERNAL_ERROR_MESSAGE,
    MISSING_KEY_MESSAGE,
    OMITTED_INPUT,
    QUESTION_MAX_CHARS,
    STATE_MAX_JSON_CHARS,
    create_app,
)
from tests.test_answer import SLIDE_ID, TRANSCRIPT_ID, ranked, world  # noqa: F401
from tests.test_answer import settings as live_settings
from tests.test_server import sse_frames

OFFLINE = Settings.from_env({"RAGBOT_OFFLINE": "1"})  # offline, no key
CATALOG = "/api/course/catalog"
TURN = "/api/course/turn/stream"
GENERATE = "/api/course/assessment/generate"
GRADE = "/api/course/assessment/grade"
PROGRESS = "/api/course/progress"

# Course 4, Lesson 4: S1 a ratings table, S2 a formula card, S3 the wacc calculator, S4 a sensitivity matrix.
LESSON_ID = "cf-04-cost-of-debt-and-wacc"
LESSON = get_lesson(LESSON_ID)
S1, S2, S3, S4 = LESSON.step_ids
EXAM = LESSON.assessment.step_id
COURSE_SLUG = "corporate-finance"
CORPUS_MODULES = set(get_course(COURSE_SLUG).corpus_modules)  # the corpus modules a turn of the lesson searches
NEXT_LESSON_ID = "cf-05-investment-returns-npv-irr"

# SPEC 5.2.3 and v2 SPEC 7.2: every turn streams exactly these frames, in this order (``shape`` counts a run of
# answer_delta frames as one); a turn that adapts to a confused learner sends adaptive_widget before its widgets.
TURN_FRAMES = [
    ("phase", "retrieving"),
    ("phase", "reranking"),
    ("phase", "generating"),
    ("answer_delta", None),
    ("lesson_state", None),
    ("answer", None),
    ("sources", None),
    ("a2ui", "sources-surface"),
    ("phase", "composing_ui"),
    ("a2ui", "widgets-surface"),
    ("done", None),
]
ADAPTIVE_TURN_FRAMES = [*TURN_FRAMES[:-2], ("adaptive_widget", None), *TURN_FRAMES[-2:]]
ADAPTIVE_KEYS = {"triggered", "reason", "simplification_angle", "previous_widget", "widget", "focus_concept"}
VIEW_KEYS = {
    "lesson_id",
    "active_step_id",
    "lesson_status",
    "step_statuses",
    "can_advance",
    "exam_unlocked",
    "next_step_id",
    "guided_experiment",
    "key_takeaway",
    "world_context",
    "active_detour",
    "active_step_check_status",
    "warmup_pending",
    "state",
    "journey",
}
ANSWER_KEYS = {
    "text",
    "refusal",
    "model",
    "prompt_version",
    "used_indices",
    "usage",
    "key_takeaway",
    "next_action_hint",
    "ready_to_advance",
    "confusion_detected",
}
USAGE_KEYS = {"input_tokens", "cached_input_tokens", "output_tokens", "reasoning_tokens", "cost_usd"}
TURN_SPAN_KEYS = ("course.slug", "lesson.id", "step.id", "turn.action", "backend.mode", "has_widget_interaction")
ANSWER_KEY_FIELDS = {"correct_option_id", "correctOptionId", "expected_numeric", "expectedNumeric", "explanation"}
INTERACTION = {
    "widget_name": "ValuationCalculator",
    "interaction_type": "slider_change",
    "summary": "Raised the discount rate from 8% to 10%.",
    "inputs": {"discountRate": 10},
    "outputs": {"npv": 12.5},
    "baseline_outputs": {"npv": 20.1},
}

# The six courses with post-class tests: every lesson's sessions hold a question with a known answer.
POSTCLASS_COURSES = {
    "accounting",
    "statistics",
    "foundations-of-finance",
    "corporate-finance",
    "valuation",
    "investment-philosophies",
}
KEYED_LESSONS = {
    lesson.id
    for course in COURSES
    if course.slug in POSTCLASS_COURSES
    for lesson in course.lessons
    if lesson.assessment.postclass_sessions
}


def wait_for_warmup() -> None:
    """Wait for the startup warm-up thread to finish building the index."""
    for thread in threading.enumerate():
        if thread.name == "ragbot-index-warmup":
            thread.join(timeout=60)


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    # The warm-up spans its index build: Logfire is configured first, and the build ends before the first test
    # configures Logfire again.
    logfire.configure(send_to_logfire=False, console=False, scrubbing=scrubbing_policy())
    with TestClient(create_app(OFFLINE, REPO_ROOT)) as test_client:  # the lifespan warms the shared index
        wait_for_warmup()
        yield test_client


# ---------------------------------------------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class StreamedTurn:
    """The frames of one successful turn, which always come in TURN_FRAMES (or ADAPTIVE_TURN_FRAMES) order."""

    frames: list[tuple[str, Any]]

    def _data(self, event: str, surface: str | None = None) -> Any:
        return next(
            data for name, data in self.frames if name == event and (surface is None or data["surfaceId"] == surface)
        )

    @property
    def view(self) -> dict[str, Any]:
        return self._data("lesson_state")

    @property
    def state(self) -> dict[str, Any]:
        return self.view["state"]

    @property
    def answer(self) -> dict[str, Any]:
        return self._data("answer")

    @property
    def streamed_text(self) -> str:
        """The answer_delta frames' text, joined."""
        return "".join(data["delta"] for name, data in self.frames if name == "answer_delta")

    @property
    def sources(self) -> dict[str, Any]:
        return self._data("sources")

    @property
    def sources_surface(self) -> list[dict[str, Any]]:
        return self._data("a2ui", "sources-surface")["messages"]

    @property
    def adaptive(self) -> dict[str, Any] | None:
        """The adaptive_widget frame, or None: the turn did not adapt."""
        return next((data for name, data in self.frames if name == "adaptive_widget"), None)

    @property
    def widgets_surface(self) -> list[dict[str, Any]]:
        return self._data("a2ui", "widgets-surface")["messages"]


def shape(frames: Sequence[tuple[str, Any]]) -> list[tuple[str, str | None]]:
    """Each frame's event, with the phase or surface it names; a run of answer_delta frames counts as one."""
    named = {"phase": "phase", "a2ui": "surfaceId"}
    shaped = [(event, data[named[event]] if event in named else None) for event, data in frames]
    return [item for i, item in enumerate(shaped) if not (item[0] == "answer_delta" and shaped[i - 1] == item)]


def assert_turn_frames(frames: Sequence[tuple[str, Any]]) -> "StreamedTurn":
    """The frames of a successful turn, in order: ADAPTIVE_TURN_FRAMES when the turn adapts to a confused learner,
    else TURN_FRAMES; the answer_delta frames join up to the answer's text."""
    streamed = StreamedTurn(list(frames))
    adaptive = streamed.answer["confusion_detected"]
    assert shape(frames) == (ADAPTIVE_TURN_FRAMES if adaptive else TURN_FRAMES)
    assert streamed.streamed_text == streamed.answer["text"]
    if adaptive:
        assert streamed.adaptive is not None and set(streamed.adaptive) == ADAPTIVE_KEYS
        assert streamed.adaptive["widget"] == shown_widget(streamed.widgets_surface)["component"]
        assert streamed.adaptive["widget"] != streamed.adaptive["previous_widget"]
    return streamed


def turn_body(step: str, action: str, state: dict | None = None, *, lesson_id: str = LESSON_ID, **extra) -> dict:
    body = {"lesson_id": lesson_id, "step_id": step, "action": action, **extra}
    if state is not None:
        body["session_state"] = state
    return body


def turn(client: TestClient, step: str, action: str, state: dict | None = None, **extra) -> StreamedTurn:
    response = client.post(TURN, json=turn_body(step, action, state, **extra))
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["cache-control"] == "no-cache, no-transform"
    streamed = assert_turn_frames(sse_frames(response.text))
    assert set(streamed.view) == VIEW_KEYS
    assert set(streamed.answer) == ANSWER_KEYS
    assert LearnerCourseState.model_validate(streamed.state).model_dump(mode="json") == streamed.state
    return streamed


def statuses(view: dict[str, Any], lesson: LessonSpec = LESSON) -> list[str]:
    """The status of every concept step, then the exam's, in lesson order."""
    assert list(view["step_statuses"]) == [*lesson.step_ids, lesson.assessment.step_id]
    return list(view["step_statuses"].values())


def started_state(lesson: LessonSpec = LESSON) -> dict[str, Any]:
    return start_lesson(LearnerCourseState(), lesson).model_dump(mode="json")


def state_on(step_id: str) -> dict[str, Any]:
    """A learner who started the lesson, completed prior checks, and reached ``step_id``."""
    state = start_lesson(LearnerCourseState(), LESSON)
    while lesson_progress(state, LESSON).active_step_id != step_id:
        active = lesson_progress(state, LESSON).active_step_id
        assert active is not None
        state = advance_step(record_interaction(state, LESSON, active), LESSON)
    return state.model_dump(mode="json")


def ready_to_advance_on(step_id: str) -> dict[str, Any]:
    """A learner on ``step_id`` who has completed its interaction and can advance."""
    learner = LearnerCourseState.model_validate(state_on(step_id))
    return record_interaction(learner, LESSON, step_id).model_dump(mode="json")


def ready_state(lesson: LessonSpec = LESSON) -> dict[str, Any]:
    return exam_ready_state(lesson).model_dump(mode="json")


def components(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [item for message in messages for item in message.get("updateComponents", {}).get("components", [])]


def shown_widget(messages: list[dict[str, Any]]) -> dict[str, Any]:
    """The first catalog widget a surface shows."""
    return next(item for item in components(messages) if item["component"] in WIDGET_NAMES)


def expected_widget(step: ConceptStepSpec) -> tuple[str, str | None, bool]:
    """The widget the step shows when the excerpts can feed it: its target (``resolve_widget``). An evidence widget
    without its evidence shows ``plan_widget``'s stand-in instead (the slide-step tests)."""
    request = WidgetRequest(
        question=step.title,
        answer="",
        excerpts=(),
        target_widget=step.target_widget,
        target_preset=step.calculator_preset,
        guided_experiment=step.guided_experiment,
    )
    return resolve_widget(request)


def offered_experiment(step: ConceptStepSpec, *, exam_ready: bool = False, done: bool = False) -> str | None:
    """The experiment a turn teaching ``step`` offers: the step's own, unless its widget is a stand-in (which cannot
    run it), the learner has done it (``done``: the widget_interaction turn that reports it, then while the step is
    "interacted") or the turn reaches the Mastery Test."""
    return None if expected_widget(step)[2] or exam_ready or done else step.guided_experiment


def assert_shows_step_widget(
    messages: list[dict[str, Any]], step: ConceptStepSpec, *, exam_ready: bool = False, done: bool = False
) -> None:
    validate_messages(messages)
    assert messages[0]["createSurface"] == {"surfaceId": WIDGETS_SURFACE_ID, "catalogId": CUSTOM_CATALOG_ID}
    widget, preset, _stand_in = expected_widget(step)
    shown = shown_widget(messages)
    assert shown["id"] in {"root", "lesson_visual"}, step.id
    assert shown["component"] == widget, step.id
    if widget == "ValuationCalculator":
        assert shown["preset"] == preset
    # Zero duplicate experiment chrome: the UI displays guided_experiment separately from the widgets surface.
    assert not any(item.get("id") == "experiment_note" for item in components(messages)), step.id
    texts = [item.get("text", "") for item in components(messages) if item["component"] == "Text"]
    assert not any(step.guided_experiment in text for text in texts), step.id


def assert_shows_simpler_widget(streamed: "StreamedTurn", step: ConceptStepSpec) -> None:
    """A turn that adapts to a confused learner (v2 SPEC 7.2): its widgets surface swaps the step's widget for a
    simpler one, named by the adaptive_widget frame, and offers none of the step's experiment."""
    messages = streamed.widgets_surface
    validate_messages(messages)
    assert streamed.answer["confusion_detected"] is True
    adaptive = streamed.adaptive
    assert adaptive is not None and adaptive["previous_widget"] == expected_widget(step)[0], step.id
    assert shown_widget(messages)["component"] == adaptive["widget"] != adaptive["previous_widget"], step.id
    assert not any(item.get("id") == "experiment_note" for item in components(messages)), step.id
    texts = [item.get("text", "") for item in components(messages) if item["component"] == "Text"]
    assert not any(step.guided_experiment in text for text in texts), step.id
    assert streamed.view["guided_experiment"] is None


def assert_offers_experiment(streamed: "StreamedTurn", step: ConceptStepSpec, offered: bool) -> None:
    """The turn exposes the step's experiment cleanly in ``lesson_state.guided_experiment`` (only when offered and
    active) and never duplicates it in ``widgets_surface``, ``answer.text``, or ``next_action_hint``."""
    experiment = step.guided_experiment
    assert not any(item.get("id") == "experiment_note" for item in components(streamed.widgets_surface)), step.id
    texts = [item.get("text", "") for item in components(streamed.widgets_surface) if item["component"] == "Text"]
    assert not any(experiment in text for text in texts), step.id
    assert experiment not in streamed.answer["text"], step.id
    assert experiment not in streamed.answer["next_action_hint"], step.id
    if not streamed.answer["ready_to_advance"] and not streamed.answer["refusal"]:
        assert streamed.answer["next_action_hint"] == (VISUAL_HINT if offered else EXPLORE_HINT), step.id
    active = streamed.view["active_step_id"] == step.id
    assert streamed.view["guided_experiment"] == (experiment if offered and active else None), step.id


def keys_in(value: Any) -> set[str]:
    """Every dict key anywhere in a JSON value."""
    if isinstance(value, dict):
        return set(value).union(*(keys_in(item) for item in value.values()))
    if isinstance(value, list):
        return set().union(*(keys_in(item) for item in value))
    return set()


def states_answer(hint: str, answer: str) -> bool:
    """Whether a hint states an answer: the answer's words, whole, anywhere in it (case and spacing ignored)."""

    def plain(text: str) -> str:
        return " ".join(text.casefold().split()).strip(" .!?;:")

    wanted = plain(answer)
    return bool(wanted) and re.search(rf"(?<!\w){re.escape(wanted)}(?!\w)", plain(hint)) is not None


def generate(client: TestClient, lesson_id: str = LESSON_ID, state: dict | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {"lesson_id": lesson_id}
    if state is not None:
        body["session_state"] = state
    response = client.post(GENERATE, json=body)
    assert response.status_code == 200, response.text
    return response.json()


def grade(
    client: TestClient, lesson_id: str, assessment_id: str, answers: list[dict], state: dict | None = None
) -> Any:
    body: dict[str, Any] = {"lesson_id": lesson_id, "assessment_id": assessment_id, "answers": answers}
    if state is not None:
        body["session_state"] = state
    return client.post(GRADE, json=body)


# An answer to no question of the test: a submission (never empty) in which every question counts as missed.
NOTHING_RIGHT = [{"question_id": "not-a-question", "selected_option_id": "a"}]


def answer_key(client: TestClient, assessment_id: str) -> list[dict[str, Any]]:
    """The right answers, read from the server's cache of generated tests: no response carries them before grading,
    and a graded test is graded once."""
    assessment = client.app.state.course.assessments.get(assessment_id)  # type: ignore[attr-defined]
    assert assessment is not None, assessment_id
    return [
        {"question_id": question.id, "selected_option_id": question.correct_option_id}
        if question.correct_option_id is not None
        else {"question_id": question.id, "numeric_value": question.expected_numeric}
        for question in assessment.questions
    ]


@dataclass
class StubRetriever:
    """A Retriever that serves the same chunks to every search (or raises ``error``), recording each search."""

    chunks: Sequence[RetrievedChunk] = ()
    error: Exception | None = None
    narrow: Sequence[RetrievedChunk] | None = None  # what a search filtered to a source kind finds: those of its kind

    def __post_init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    def search(self, query, *, session_filters=None, doc_types=None, candidates=50, top_n=8) -> RetrievalResult:
        self.calls.append(
            {"query": query, "filters": dict(session_filters or {}), "doc_types": doc_types, "top_n": top_n}
        )
        if self.error is not None:
            raise self.error
        kind = (session_filters or {}).get("source_kind")
        found = (
            self.chunks if self.narrow is None or kind is None else [c for c in self.narrow if c.source_kind == kind]
        )
        return RetrievalResult(chunks=list(found), backend="stub")


def stub_chunk(number: int, source_kind: str = "slide") -> RetrievedChunk:
    return RetrievedChunk(
        id=f"05-Valuation-Online/slides/session{number}.md#0000",
        text="The cost of capital is the weighted average of the cost of equity and the after-tax cost of debt.",
        source_kind=source_kind,  # type: ignore[arg-type]
        module="05-Valuation-Online",
        doc_type="slides",
    )


def stub_client(retriever: StubRetriever, **seams) -> TestClient:
    return TestClient(create_app(OFFLINE, REPO_ROOT, course_retriever=retriever, **seams))


def function_model(function, name: str) -> FunctionModel:
    """``function`` as a model, streamed too (the tutor's turns stream: ``offline_models.streamed``)."""
    return FunctionModel(function, stream_function=stream_function(function), model_name=name)


def output_model(name: str, make_args) -> FunctionModel:
    """A FunctionModel that answers every request with the output tool call ``make_args(info)``."""

    def respond(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, make_args(info))])

    return function_model(respond, name)


def raising_model(error: Exception) -> FunctionModel:
    def respond(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        raise error

    return function_model(respond, "raising")


def spans_named(capfire, name: str) -> list[dict[str, Any]]:
    return [
        span for span in capfire.exporter.exported_spans_as_dict(parse_json_attributes=True) if span["name"] == name
    ]


# ---------------------------------------------------------------------------------------------------------------
# Catalog and lessons
# ---------------------------------------------------------------------------------------------------------------


def test_the_catalog_lists_every_track_course_lesson_and_step(client):
    response = client.get(CATALOG)

    assert response.status_code == 200
    catalog = response.json()
    assert set(catalog) == {"tracks", "courses", "total_lessons", "total_steps", "corpus_counts_by_module", "mode"}
    assert (catalog["total_lessons"], catalog["total_steps"], catalog["mode"]) == (47, total_steps(), "offline")
    assert [track["id"] for track in catalog["tracks"]] == ["foundations", "corporate-finance", "valuation-investing"]
    assert set(catalog["tracks"][0]) == {"id", "code", "label", "description", "course_slugs"}
    assert [course["slug"] for course in catalog["courses"]] == [course.slug for course in COURSES]
    assert {course["slug"] for course in catalog["courses"]} == set(COURSE_CORPUS_MODULES)  # the seven courses
    lessons = [lesson for course in catalog["courses"] for lesson in course["lessons"]]
    assert [lesson["id"] for lesson in lessons] == list(ordered_lesson_ids())
    for course in catalog["courses"]:
        assert 5 <= len(course["lessons"]) <= 8
        assert {"code", "title", "short_title", "track_id", "tagline", "outcome", "level", "estimated_hours"} < set(
            course
        )
    for lesson in lessons:
        spec = LESSONS[lesson["id"]]
        assert [step["id"] for step in lesson["steps"]] == list(spec.step_ids)
        assert set(lesson["steps"][0]) == {
            "id",
            "order",
            "title",
            "learning_objective",
            "target_widget",
            "calculator_preset",
        }
        assert lesson["assessment"] == {
            "step_id": spec.assessment.step_id,
            "title": spec.assessment.title,
            "question_count": spec.assessment.question_count,
            "pass_threshold": spec.assessment.pass_threshold,
        }
        assert lesson["prerequisites"] == list(spec.prerequisites)
    assert {lesson["id"] for lesson in lessons if lesson["has_postclass_tests"]} == KEYED_LESSONS


def test_the_catalog_counts_every_course_from_the_committed_corpus(client):
    counts = client.get(CATALOG).json()["corpus_counts_by_module"]
    local_counts = client.app.state.course.retriever.module_counts()  # type: ignore[attr-defined]
    index = load_corpus_index(REPO_ROOT)

    assert counts == {slug: int(local_counts.get(slug, 0)) for slug in MODULE_MAP}
    for facet in index.modules:
        assert facet.slide_chunks + facet.transcript_chunks <= counts[facet.slug] <= facet.total_chunks
    assert set(counts) == set(MODULE_MAP)
    assert all(count > 0 for count in counts.values())
    assert client.get(CATALOG).json() == client.get(CATALOG).json()  # built once, served the same


def test_a_live_catalog_counts_the_committed_corpus_and_never_calls_pinecone(world):  # noqa: F811
    catalog = TestClient(create_app(live_settings(), REPO_ROOT)).get(CATALOG).json()

    assert catalog["mode"] == "live"
    assert catalog["corpus_counts_by_module"] == {
        facet.slug: facet.total_chunks for facet in load_corpus_index(REPO_ROOT).modules
    }
    assert world.pinecone_keys == [] and world.searches == []


def test_the_catalog_reads_offline_mode_from_the_environment(monkeypatch):
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")

    assert TestClient(create_app(corpus_root=REPO_ROOT)).get(CATALOG).json()["mode"] == "offline"


def test_a_lesson_has_its_blueprint_neighbours_and_post_class_availability(client):
    response = client.get(f"/api/course/lessons/{LESSON_ID}")

    assert response.status_code == 200
    detail = response.json()
    assert LessonSpec.model_validate(detail["lesson"]) == LESSON
    assert detail["lesson"]["assessment"]["step_id"] == EXAM
    assert detail["course"]["slug"] == COURSE_SLUG
    assert detail["course"]["lesson_ids"] == list(get_course(COURSE_SLUG).lesson_ids)
    assert detail["track"]["id"] == "corporate-finance"
    counts = client.get(CATALOG).json()["corpus_counts_by_module"]
    assert detail["corpus_chunk_count"] == sum(counts[module] for module in CORPUS_MODULES)  # all four modules
    assert detail["postclass"]["available"] is True
    assert detail["postclass"]["sessions"] == ["13", "14", "15", "16"]
    assert 0 < detail["postclass"]["keyed_item_count"] <= detail["postclass"]["item_count"]
    assert detail["previous_lesson_id"] == "cf-03-regression-bottom-up-betas"
    assert detail["next_lesson_id"] == NEXT_LESSON_ID


def test_lesson_neighbours_run_across_courses_and_tracks(client):
    def neighbours(lesson_id: str) -> tuple[str | None, str | None]:
        detail = client.get(f"/api/course/lessons/{lesson_id}").json()
        return detail["previous_lesson_id"], detail["next_lesson_id"]

    assert neighbours("cf-01-objective-function-governance") == (
        "fin-06-inflation-rates-currencies",  # the last lesson of Course 3, in the Foundations track
        "cf-02-risk-free-rates-erp",
    )
    assert neighbours("acc-08-ratios-and-real-filings")[1] == "stat-01-data-and-sampling"  # the next course


@pytest.mark.parametrize("lesson_id", [lesson.id for lesson in get_course("corporate-life-cycle").lessons])
def test_a_lesson_without_usable_post_class_questions_says_so(client, lesson_id):
    postclass = client.get(f"/api/course/lessons/{lesson_id}").json()["postclass"]

    # The Corporate Life Cycle is a lecture-only course: its Mastery Tests come from the lessons themselves.
    assert postclass["available"] is False
    assert postclass["keyed_item_count"] == postclass["item_count"] == 0


def test_the_first_and_last_lessons_have_no_neighbour_beyond_the_catalog(client):
    first, *_, last = ordered_lesson_ids()

    assert client.get(f"/api/course/lessons/{first}").json()["previous_lesson_id"] is None
    assert client.get(f"/api/course/lessons/{last}").json()["next_lesson_id"] is None


def test_an_unknown_lesson_is_a_404_everywhere(client):
    assert client.get("/api/course/lessons/no-such-lesson").status_code == 404
    assert client.post(TURN, json=turn_body(S1, "start_step", lesson_id="no-such-lesson")).status_code == 404
    assert client.post(GENERATE, json={"lesson_id": "no-such-lesson"}).status_code == 404
    response = client.post(GRADE, json={"lesson_id": "no-such-lesson", "assessment_id": "x", "answers": NOTHING_RIGHT})
    assert response.status_code == 404
    assert "no-such-lesson" in response.json()["detail"]


# ---------------------------------------------------------------------------------------------------------------
# Lesson turns
# ---------------------------------------------------------------------------------------------------------------


def test_the_full_lesson_flow_from_the_first_step_to_the_unlocked_mastery_test(client):
    first = turn(client, S1, "start_step")  # a fresh learner: no session_state
    assert statuses(first.view) == ["active", "locked", "locked", "locked", "locked"]
    assert first.view["active_step_id"] == S1 and first.view["lesson_status"] == "in_progress"
    assert (first.view["can_advance"], first.view["exam_unlocked"], first.view["next_step_id"]) == (False, False, S2)
    step = LESSON.step(S1)
    experiment = offered_experiment(step)
    assert experiment == step.guided_experiment  # S1's own widget, the timeline chart, runs its experiment
    assert (first.view["guided_experiment"], first.view["key_takeaway"]) == (experiment, step.key_takeaway)
    answer = first.answer
    assert answer["refusal"] is False
    assert "### Step " not in answer["text"] and "**Goal:**" not in answer["text"]
    assert "**Try this experiment:**" not in answer["text"] and "**Key takeaway:**" not in answer["text"]
    assert (answer["model"], answer["prompt_version"]) == ("ragbot-offline-tutor", PROMPT_VERSION)
    assert answer["key_takeaway"] == step.key_takeaway
    assert answer["next_action_hint"] == (VISUAL_HINT if experiment else EXPLORE_HINT)
    assert answer["ready_to_advance"] is False
    assert_offers_experiment(first, step, experiment is not None)
    assert set(answer["usage"]) == USAGE_KEYS and answer["usage"]["cost_usd"] is None  # an offline model is free
    chunks = first.sources["chunks"]
    assert 0 < len(chunks) <= LESSON_TOP_N and {chunk["module"] for chunk in chunks} <= CORPUS_MODULES
    assert {chunk["doc_type"] for chunk in chunks} <= set(LESSON_DOC_TYPES)
    assert first.sources["used_indices"] == answer["used_indices"]
    assert set(answer["used_indices"]) <= set(range(1, len(chunks) + 1))
    validate_messages(first.sources_surface)
    assert_shows_step_widget(first.widgets_surface, step)

    again = turn(client, S1, "start_step", first.state)  # idempotent
    assert again.state == first.state

    reacted = turn(client, S1, "widget_interaction", again.state, widget_interaction=INTERACTION)
    assert statuses(reacted.view)[0] == "interacted" and reacted.view["can_advance"] is True
    assert reacted.state["lessons"][LESSON_ID]["steps"][S1]["interaction_count"] == 1
    assert reacted.answer["ready_to_advance"] is True
    assert reacted.answer["next_action_hint"] == "When you're ready, continue to step 2 of 4."
    # The tutor reacts to the exact numbers of the experiment: what moved, from what, to what, by how much.
    assert "**What your experiment shows:** Raised the discount rate from 8% to 10%." in reacted.answer["text"]
    assert "- Net present value (NPV): $20.1 → $12.5 (-$7.6)" in reacted.answer["text"]
    assert_shows_step_widget(reacted.widgets_surface, step, done=True)
    assert_offers_experiment(reacted, step, False)  # the learner has just done it

    state = reacted.state
    for done, following in ((S1, S2), (S2, S3), (S3, S4)):
        if done != S1:
            assert client.post(TURN, json=turn_body(done, "advance_step", state)).status_code == 409
            step_event = {**INTERACTION, "widget_name": LESSON.step(done).target_widget}
            state = turn(client, done, "widget_interaction", state, widget_interaction=step_event).state
        moved = turn(client, done, "advance_step", state)
        order = LESSON.step(following).order
        expected = ["completed"] * (order - 1) + ["active"] + ["locked"] * (5 - order)
        assert statuses(moved.view) == expected
        assert moved.view["active_step_id"] == following
        assert "### Step " not in moved.answer["text"]
        assert 0 < len(moved.sources["chunks"]) <= LESSON_TOP_N
        assert moved.answer["ready_to_advance"] is False
        assert_shows_step_widget(moved.widgets_surface, LESSON.step(following))
        assert_offers_experiment(moved, LESSON.step(following), offered_experiment(LESSON.step(following)) is not None)
        state = moved.state

    state = turn(
        client,
        S4,
        "widget_interaction",
        state,
        widget_interaction={**INTERACTION, "widget_name": LESSON.step(S4).target_widget},
    ).state
    final = turn(client, S4, "advance_step", state)
    assert statuses(final.view) == ["completed"] * 4 + ["active"]
    assert (final.view["active_step_id"], final.view["lesson_status"]) == (EXAM, "ready_for_exam")
    assert (final.view["exam_unlocked"], final.view["next_step_id"]) == (True, None)
    assert final.answer["next_action_hint"] == MASTERY_TEST_HINT and final.answer["ready_to_advance"] is True
    assert "### Step " not in final.answer["text"] and LESSON.step(S4).title in final.answer["text"]
    assert final.answer["text"].endswith(MASTERY_TEST_INVITATION)  # ... and invites the Mastery Test
    assert_shows_step_widget(final.widgets_surface, LESSON.step(S4), exam_ready=True)
    assert_offers_experiment(final, LESSON.step(S4), False)  # the step is done: no experiment is offered

    stale = client.post(TURN, json=turn_body(S4, "advance_step", final.state))  # a double click
    assert stale.status_code == 409


def test_a_user_message_is_answered_in_the_step_without_moving_the_learner(client):
    state = turn(client, S1, "start_step").state

    asked = turn(client, S1, "user_message", state, message="  Why must the discount rate match the cash flow?  ")

    assert asked.state == state
    assert asked.answer["text"].strip() and "You asked:" not in asked.answer["text"]
    assert asked.answer["ready_to_advance"] is False
    assert_shows_step_widget(asked.widgets_surface, LESSON.step(S1))


def test_a_turn_about_another_step_offers_that_steps_experiment_and_not_the_active_ones(client):
    state = turn(client, S1, "start_step", ready_state()).state  # S1 is the active step again

    asked = turn(client, S3, "user_message", state, message="How do the two cash flows compare?")

    assert asked.view["active_step_id"] == S1
    assert_offers_experiment(asked, LESSON.step(S3), True)  # in the answer, its hint and S3's widgets surface
    assert asked.view["guided_experiment"] is None  # the view describes S1, whose experiment this turn does not offer


def wacc_event(**changes: Any) -> dict[str, Any]:
    """A widget interaction with S3's calculator (the wacc preset)."""
    return {**INTERACTION, "summary": "Raised the debt ratio from 30% to 60%.", "inputs": {"debtRatio": 60}, **changes}


def calculator_values(messages: list[dict[str, Any]]) -> dict[str, Any]:
    return {item["key"]: item["value"] for item in shown_widget(messages)["inputs"]}


def test_once_the_learner_has_run_the_experiment_it_is_offered_no_more(client):
    step = LESSON.step(S3)  # its own calculator: it offers its experiment until the learner has run it

    offered = turn(client, S3, "start_step", state_on(S3))
    reacted = turn(client, S3, "widget_interaction", offered.state, widget_interaction=wacc_event())
    asked = turn(client, S3, "user_message", reacted.state, message="Why does the WACC rise again?")
    event = {**INTERACTION, "widget_name": "FormulaBreakdownCard", "summary": "Checked the formula.", "inputs": {}}
    redone = turn(client, S2, "widget_interaction", offered.state, widget_interaction=event)  # S2 stays completed

    assert_offers_experiment(offered, step, True)
    assert shown_widget(offered.widgets_surface)["subtitle"] != step.guided_experiment
    assert reacted.view["step_statuses"][S3] == asked.view["step_statuses"][S3] == "interacted"
    for streamed in (reacted, asked):  # SPEC 7.1: the experiment banner shows until the step is interacted
        assert_offers_experiment(streamed, step, False)
        assert shown_widget(streamed.widgets_surface)["subtitle"] != step.guided_experiment
    assert redone.view["step_statuses"][S2] == "completed"
    assert_offers_experiment(redone, LESSON.step(S2), False)  # the turn reporting the experiment offers it no more


@pytest.mark.parametrize(
    ("changes", "seeded"),
    [
        pytest.param({"inputs": {"debtRatio": 60, "beta": 1.5}}, {"debtRatio": 60, "beta": 1.5}, id="its values"),
        pytest.param(
            {"inputs": {"debtRatio": 150, "beta": 0, "taxRate": "high"}},
            {"debtRatio": 90, "beta": 0.2},
            id="numbers only, kept in range",
        ),
        pytest.param({"inputs": {"debtRatio": 60, "discountRate": 20}}, {}, id="another calculator's event"),
        pytest.param({"widget_name": "SensitivityMatrix"}, {}, id="another widget's event"),
    ],
)
def test_the_turn_answering_an_interaction_shows_the_calculator_as_the_learner_left_it(client, changes, seeded):
    defaults = calculator_values(turn(client, S3, "start_step", state_on(S3)).widgets_surface)

    reacted = turn(client, S3, "widget_interaction", state_on(S3), widget_interaction=wacc_event(**changes))

    validate_messages(reacted.widgets_surface)
    assert calculator_values(reacted.widgets_surface) == {**defaults, **seeded}


def test_a_turn_reads_its_history_and_session_filters(client):
    state = turn(client, S1, "start_step").state
    history = [{"question": f"q{index}", "answer": f"a{index}"} for index in range(10)]

    streamed = turn(
        client,
        S1,
        "user_message",
        state,
        message="What is the cost of capital?",
        history=history,
        session_filters={"module": COURSE_SLUG, "source_kind": "transcript"},
    )

    assert {chunk["source_kind"] for chunk in streamed.sources["chunks"]} == {"transcript"}  # the request's kind


@pytest.mark.parametrize(
    ("action", "extra", "expected_query"),
    [
        ("user_message", {"message": "  What is the cost of capital?  "}, "What is the cost of capital?"),
        (
            "user_message",
            {"message": "  Can you explain that simpler?  "},
            f"{LESSON.step(S1).retrieval_query} Can you explain that simpler?",
        ),
        (
            "widget_interaction",
            {"widget_interaction": INTERACTION},
            f"{LESSON.step(S1).retrieval_query} {INTERACTION['summary']}",
        ),
    ],
    ids=["substantive_user_message", "thin_user_message", "widget_interaction"],
)
def test_a_turn_retrieves_for_the_learners_words_and_gives_the_tutor_the_recent_history(action, extra, expected_query):
    instructions: list[str] = []
    seen_messages: list[list[ModelMessage]] = []

    def capture(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        instructions.append(info.instructions or "")
        seen_messages.append(list(messages))
        return tutor_function(messages, info)

    retriever = StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])
    client = stub_client(retriever, course_models={"tutor": function_model(capture, "capturing-tutor")})
    history = [{"question": f"q{index}", "answer": f"a{index}"} for index in range(10)]

    turn(client, S1, action, started_state(), history=history, **extra)

    assert retriever.calls[0]["query"] == expected_query
    # Native message_history: prior turns travel as ModelRequest/ModelResponse pairs, not XML in instructions.
    assert "<conversation_history>" not in instructions[0]
    prior = seen_messages[0][:-1]  # everything before the current turn's UserPromptPart
    pairs = [
        {
            "question": next(p.content for p in req.parts if isinstance(p, UserPromptPart)),
            "answer": next(p.content for p in resp.parts if isinstance(p, TextPart)),
        }
        for req, resp in zip(prior[0::2], prior[1::2], strict=True)
        if isinstance(req, ModelRequest) and isinstance(resp, ModelResponse)
    ]
    assert pairs == history[-HISTORY_TURNS:]  # the last turns, oldest first


def test_acc_01_step_1_retrieves_pure_session_1_and_caps_sources_at_four(client):
    acc_lesson_id = "acc-01-financial-statements-overview"
    step_id = f"{acc_lesson_id}--s1"

    streamed = turn(client, step_id, "start_step", lesson_id=acc_lesson_id)

    chunks = streamed.sources["chunks"]
    assert 2 <= len(chunks) <= LESSON_TOP_N
    sessions = [
        chunk_session_key(
            RetrievedChunk(
                id=c["id"],
                text=c["text"],
                source_kind=c["source_kind"],
                module=c["module"],
                session=c.get("session") or "",
                title=c.get("title") or "",
                heading=c.get("heading") or "",
                file=c.get("file") or "",
                source=c.get("source") or "",
            )
        )
        for c in chunks
    ]
    assert sessions == ["1"] * len(chunks)


def test_widget_evidence_replaces_last_chunk_to_stay_within_four():
    four = [stub_chunk(n) for n in range(1, 5)]
    retriever = StubRetriever(chunks=four, narrow=[SLIDE_WITH_PNG])
    body = turn_body(SLIDE_STEP.id, "start_step", started_state(SLIDE_LESSON), lesson_id=SLIDE_LESSON.id)

    streamed = StreamedTurn(sse_frames(stub_client(retriever).post(TURN, json=body).text))

    ids = [chunk["id"] for chunk in streamed.sources["chunks"]]
    assert len(ids) == LESSON_TOP_N
    assert ids[-1] == SLIDE_WITH_PNG.id
    assert shown_widget(streamed.widgets_surface)["component"] == "SlideDeckViewer"


def test_assessment_excerpts_search_steps_in_parallel_and_preserve_step_order():
    barrier = threading.Barrier(len(LESSON.steps), timeout=5)
    by_query = {
        step.retrieval_query: [replace(stub_chunk(index * 10 + n), id=f"step-{index}-chunk-{n}") for n in range(1, 4)]
        for index, step in enumerate(LESSON.steps)
    }

    class BarrierRetriever:
        def search(self, query, *, session_filters=None, doc_types=None, candidates=50, top_n=8) -> RetrievalResult:
            barrier.wait()  # only succeeds if all step searches run concurrently
            return RetrievalResult(chunks=list(by_query[query]), backend="stub")

    course = CourseOrchestrator(OFFLINE, REPO_ROOT, retriever=BarrierRetriever())

    excerpts = course._assessment_excerpts(LESSON)

    expected = [f"step-{index}-chunk-{n}" for index in range(len(LESSON.steps)) for n in (1, 2)]
    assert [chunk.id for chunk in excerpts] == expected


def test_reaching_the_exam_from_a_reviewed_step_invites_the_mastery_test(client):
    # Only S2 was missed: once it is reviewed, advancing from it reaches the exam, though S2 is not the last step.
    result = AssessmentResult(
        assessment_id="x",
        lesson_id=LESSON_ID,
        score=0.4,
        passed=False,
        correct_count=2,
        total_count=5,
        pass_threshold=0.75,
        remediation_step_ids=(S2,),
        remediation_summary="Review the cost of equity.",
    )
    state = apply_assessment_result(exam_ready_state(LESSON), LESSON, result).model_dump(mode="json")
    review = turn(client, S2, "remediate", state)
    assert client.post(TURN, json=turn_body(S2, "advance_step", review.state)).status_code == 409
    checked = turn(
        client,
        S2,
        "widget_interaction",
        review.state,
        widget_interaction={**INTERACTION, "widget_name": LESSON.step(S2).target_widget},
    )

    final = turn(client, S2, "advance_step", checked.state)

    assert (final.view["lesson_status"], final.view["active_step_id"]) == ("ready_for_exam", EXAM)
    assert final.answer["next_action_hint"] == MASTERY_TEST_HINT  # not the tutor's "continue to step 3 of 4"
    assert final.answer["text"].endswith(MASTERY_TEST_INVITATION) and "continue to step" not in final.answer["text"]
    assert_shows_step_widget(final.widgets_surface, LESSON.step(S2), exam_ready=True)
    assert_offers_experiment(final, LESSON.step(S2), False)


@pytest.mark.parametrize(
    ("reply", "text"),
    [
        pytest.param("That was the last step.", f"That was the last step.\n\n{MASTERY_TEST_INVITATION}", id="added"),
        pytest.param("Now take the Mastery Test.", "Now take the Mastery Test.", id="the reply names the test"),
        pytest.param(REFUSAL, REFUSAL, id="a refusal"),
    ],
)
def test_the_mastery_test_invitation_ends_an_answer_only_when_it_lacks_one(reply, text):
    refusal = reply == REFUSAL
    tutor = output_model(
        "test-tutor",
        lambda info: {"answer_markdown": reply, "used_excerpt_numbers": [] if refusal else [1], "is_refusal": refusal},
    )
    client = stub_client(
        StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)]), course_models={"tutor": tutor}
    )

    streamed = StreamedTurn(
        sse_frames(client.post(TURN, json=turn_body(S4, "advance_step", ready_to_advance_on(S4))).text)
    )

    assert streamed.view["lesson_status"] == "ready_for_exam"
    assert (streamed.answer["text"], streamed.answer["refusal"]) == (text, refusal)


def test_a_turn_and_a_grade_return_the_learners_whole_state(client):
    other = get_lesson("acc-01-financial-statements-overview")
    elsewhere = start_lesson(LearnerCourseState(learner_id="ana"), other)  # a lesson in progress in another course
    state = start_lesson(elsewhere, LESSON).model_dump(mode="json")

    streamed = turn(client, S1, "start_step", state)

    assert streamed.state["learner_id"] == "ana"
    assert streamed.state["lessons"][other.id] == state["lessons"][other.id]
    ready = exam_ready_state(LESSON)
    ready = ready.model_copy(update={"learner_id": "ana", "lessons": {**elsewhere.lessons, **ready.lessons}})
    posted = ready.model_dump(mode="json")
    assessment_id = generate(client, state=posted)["assessment"]["assessment_id"]
    updated = grade(client, LESSON_ID, assessment_id, NOTHING_RIGHT, posted).json()["updated_state"]
    assert updated["learner_id"] == "ana"
    assert updated["lessons"][other.id] == posted["lessons"][other.id]


def test_a_failed_test_flags_steps_to_remediate_then_a_retake_passes(client):
    state = ready_state()
    first = generate(client, state=state)
    assessment_id = first["assessment"]["assessment_id"]

    failed = grade(client, LESSON_ID, assessment_id, NOTHING_RIGHT, state)  # every question is wrong

    assert failed.status_code == 200
    body = failed.json()
    result = body["result"]
    assert (result["score"], result["passed"], body["next_lesson_id"]) == (0.0, False, None)
    flagged = result["remediation_step_ids"]
    assert flagged and set(flagged) <= set(LESSON.step_ids) and result["remediation_summary"]
    progress = body["updated_state"]["lessons"][LESSON_ID]
    assert progress["status"] == "needs_remediation" and progress["attempts"] == 1
    assert {step_id for step_id, step in progress["steps"].items() if step["status"] == "needs_review"} == set(flagged)

    state = body["updated_state"]
    for step_id in flagged:
        review = turn(client, step_id, "remediate", state)
        assert review.view["active_step_id"] == step_id
        assert review.view["step_statuses"][step_id] == "needs_review"
        assert "Let's revisit this concept slowly" in review.answer["text"]
        assert_shows_simpler_widget(review, LESSON.step(step_id))
        checked = turn(
            client,
            step_id,
            "widget_interaction",
            review.state,
            widget_interaction={**INTERACTION, "widget_name": LESSON.step(step_id).target_widget},
        )
        moved = turn(client, step_id, "advance_step", checked.state)
        assert moved.view["step_statuses"][step_id] == "completed"
        state = moved.state
    assert moved.view["lesson_status"] == "ready_for_exam" and moved.view["active_step_id"] == EXAM
    assert moved.answer["next_action_hint"] == MASTERY_TEST_HINT

    retake = generate(client, state=state)["assessment"]["assessment_id"]
    passed = grade(client, LESSON_ID, retake, answer_key(client, retake), state).json()

    assert (passed["result"]["score"], passed["result"]["passed"]) == (1.0, True)
    progress = passed["updated_state"]["lessons"][LESSON_ID]
    assert (progress["status"], progress["mastered"], progress["attempts"]) == ("passed", True, 2)
    assert passed["next_lesson_id"] == NEXT_LESSON_ID


def test_a_failed_tests_summary_asks_to_redo_only_the_experiments_its_steps_offer(client, tmp_path):
    lessons = (LESSON, get_lesson("cf-01-objective-function-governance"))
    course = client.app.state.course  # type: ignore[attr-defined]
    seen_flags: set[bool] = set()
    for lesson in lessons:
        hidden = course.hidden_experiments(lesson)
        assessment_id = generate(client, lesson.id)["assessment"]["assessment_id"]
        result = grade(client, lesson.id, assessment_id, NOTHING_RIGHT).json()["result"]
        lines = result["remediation_summary"].splitlines()
        for step_id in result["remediation_step_ids"]:
            step = lesson.step(step_id)
            [line] = [line for line in lines if line.startswith(f"Step {step.order}: {step.title}")]
            is_hidden = step_id in hidden
            seen_flags.add(is_hidden)
            assert line.endswith(EXPLORE_AGAIN) is is_hidden, step_id
            assert ("Try it again: " in line) is not is_hidden, step_id

    # Without assets/ on disk, a SlideDeckViewer step is hidden and gets EXPLORE_AGAIN instead of "Try it again: ".
    no_assets_client = TestClient(
        create_app(OFFLINE, tmp_path, course_retriever=StubRetriever(chunks=[stub_chunk(1), stub_chunk(2)]))
    )
    gov = get_lesson("cf-01-objective-function-governance")
    assessment_id = generate(no_assets_client, gov.id)["assessment"]["assessment_id"]
    result = grade(no_assets_client, gov.id, assessment_id, NOTHING_RIGHT).json()["result"]
    lines = result["remediation_summary"].splitlines()
    slide_steps = [step for step in gov.steps if step.target_widget == "SlideDeckViewer"]
    assert slide_steps
    for step in slide_steps:
        if step.id in result["remediation_step_ids"]:
            [line] = [line for line in lines if line.startswith(f"Step {step.order}: {step.title}")]
            assert line.endswith(EXPLORE_AGAIN) and "Try it again: " not in line
            seen_flags.add(True)
    assert seen_flags == {True, False}  # both kinds of line were checked


def test_advancing_to_a_step_waiting_for_review_re_teaches_it(client):
    state = ready_state()
    assessment_id = generate(client, state=state)["assessment"]["assessment_id"]
    state = grade(client, LESSON_ID, assessment_id, NOTHING_RIGHT, state).json()["updated_state"]
    flagged = state["lessons"][LESSON_ID]["remediation_step_ids"]
    assert len(flagged) >= 2  # every question was missed, and the test covers every step

    first = turn(client, flagged[0], "remediate", state)
    checked = turn(
        client,
        flagged[0],
        "widget_interaction",
        first.state,
        widget_interaction={**INTERACTION, "widget_name": LESSON.step(flagged[0]).target_widget},
    )
    moved = turn(client, flagged[0], "advance_step", checked.state)

    assert moved.view["active_step_id"] == flagged[1]
    assert "Let's revisit this concept slowly" in moved.answer["text"]


REFUSED_TURNS = [
    ("step of another lesson", turn_body(f"{NEXT_LESSON_ID}--s1", "start_step"), 422),
    ("unknown step", turn_body(f"{LESSON_ID}--s9", "start_step"), 422),
    ("the exam step", turn_body(EXAM, "start_step"), 422),
    ("no message", turn_body(S1, "user_message", started_state()), 422),
    ("blank message", turn_body(S1, "user_message", started_state(), message="   "), 422),
    ("message too long", turn_body(S1, "user_message", started_state(), message="x" * 2001), 422),
    ("no interaction", turn_body(S1, "widget_interaction", started_state()), 422),
    (
        "interaction of another step",
        turn_body(S1, "widget_interaction", started_state(), widget_interaction={**INTERACTION, "step_id": S2}),
        422,
    ),
    (
        "interaction of another lesson",
        turn_body(S1, "widget_interaction", started_state(), widget_interaction={**INTERACTION, "lesson_id": "x"}),
        422,
    ),
    (
        "interaction with an unknown widget",
        turn_body(S1, "widget_interaction", widget_interaction={**INTERACTION, "widget_name": "Nope"}),
        422,
    ),
    ("unknown action", turn_body(S1, "jump"), 422),
    ("unknown key", {**turn_body(S1, "start_step"), "surprise": 1}, 422),
    ("module of another course", turn_body(S1, "start_step", session_filters={"module": "accounting"}), 422),
    (
        "a corpus module, not the course",
        turn_body(S1, "start_step", session_filters={"module": "corporate-finance-online"}),
        422,
    ),
    ("unknown module", turn_body(S1, "start_step", session_filters={"module": "nope"}), 422),
    ("history too long", turn_body(S1, "start_step", history=[{"question": "q", "answer": "a"}] * 51), 422),
    (
        "state filing a lesson under another id",
        turn_body(S1, "start_step", {"lessons": {LESSON_ID: {"lesson_id": "other", "status": "in_progress"}}}),
        422,
    ),
    ("state with a bad schema version", turn_body(S1, "start_step", {"schema_version": 0}), 422),
    ("advance a lesson not started", turn_body(S1, "advance_step"), 409),
    ("advance a step that is not active", turn_body(S2, "advance_step", started_state()), 409),
    ("remediate with nothing to review", turn_body(S1, "remediate", started_state()), 409),
    ("message on a locked step", turn_body(S2, "user_message", started_state(), message="Why?"), 409),
    ("message before the lesson starts", turn_body(S1, "user_message", message="Why?"), 409),
    (
        "interaction on a locked step",
        turn_body(S3, "widget_interaction", started_state(), widget_interaction=INTERACTION),
        409,
    ),
    ("start a locked step", turn_body(S3, "start_step", started_state()), 409),
]


@pytest.mark.parametrize(
    ("body", "status"), [pytest.param(body, status, id=case) for case, body, status in REFUSED_TURNS]
)
def test_a_refused_turn_is_an_http_error_before_any_frame(client, body, status):
    response = client.post(TURN, json=body)

    assert response.status_code == status, response.text
    assert response.headers["content-type"] == "application/json"
    assert response.json()["detail"]


# ---------------------------------------------------------------------------------------------------------------
# The widgets surface of every step
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("lesson_id", ordered_lesson_ids())
def test_every_concept_step_shows_its_widget_and_offers_its_experiment_only_with_it(client, lesson_id):
    lesson = get_lesson(lesson_id)
    state = ready_state(lesson)  # every step can be revisited
    for step in lesson.steps:
        streamed = turn(client, step.id, "start_step", state, lesson_id=lesson_id)

        widget, preset, stand_in = expected_widget(step)
        has_slide_png = any(
            chunk.get("source_kind") in ("slide", "image") and bool((chunk.get("image_path") or "").strip())
            for chunk in streamed.sources["chunks"]
        )
        if widget == "SlideDeckViewer" and not has_slide_png:
            # Without linked slide PNGs on disk, a slide step shows its evidence stand-in, the excerpt panel.
            widget, stand_in = "ExcerptComparisonPanel", True
        if step.id == "acc-02-cash-vs-profit--s1":
            # Completed lesson state resumes the post-prediction statement experiment.
            widget = "FinancialStatementViewer"
        validate_messages(streamed.widgets_surface)
        shown = shown_widget(streamed.widgets_surface)
        assert shown["component"] == widget, step.id
        if widget == "ValuationCalculator":
            assert shown["preset"] == preset, step.id
        if widget == "ConceptQuizCard":  # a quiz always has its evidence: an excerpt sentence, or the key takeaway
            assert shown["sourceChunkId"] in {chunk["id"] for chunk in streamed.sources["chunks"]}, step.id
        assert_offers_experiment(streamed, step, not stand_in)


SLIDE_LESSON = get_lesson("cf-03-regression-bottom-up-betas")
SLIDE_STEP = SLIDE_LESSON.step(f"{SLIDE_LESSON.id}--s1")  # a SlideDeckViewer step, the lesson's first
SLIDE_IMAGE = RetrievedChunk(
    id="assets/04-Corporate-Finance-Online/session1/page-003.png",
    text="Slide image: a regression beta, the slope of a stock's returns against the market's returns.",
    source_kind="image",
    module="04-Corporate-Finance-Online",
    image_path="assets/04-Corporate-Finance-Online/session1/page-003.png",
    source="session1.md",
    doc_type="slides",
    page=3,
)


# A slide chunk whose PNG is linked: what the committed corpus holds once ``assets/`` is mounted (it has no image chunks).
SLIDE_WITH_PNG = replace(SLIDE_IMAGE, id="04-Corporate-Finance-Online/slides/session1.md#0002", source_kind="slide")
SLIDE_WITHOUT_PNG = replace(SLIDE_WITH_PNG, id="04-Corporate-Finance-Online/slides/session1.md#0003", image_path="")


@pytest.mark.parametrize(
    ("found", "searched"),
    [(SLIDE_WITH_PNG, ["slide"]), (SLIDE_IMAGE, ["slide", "image"]), (SLIDE_WITHOUT_PNG, ["slide", "image"])],
    ids=["a slide with its PNG", "an image", "no PNG"],
)
def test_a_slide_step_looks_for_a_slide_with_its_png_and_shows_it_or_its_stand_in(found, searched):
    slug = "corporate-finance"  # the course: retrieval searches the four corpus modules it unifies
    retriever = StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)], narrow=[found])
    lesson = SLIDE_LESSON
    body = turn_body(SLIDE_STEP.id, "start_step", started_state(lesson), lesson_id=lesson.id)

    frames = sse_frames(stub_client(retriever).post(TURN, json=body).text)
    streamed = StreamedTurn(frames)

    assert SLIDE_STEP.target_widget == "SlideDeckViewer" and SLIDE_STEP.preferred_source_kind is None
    assert "error" not in [event for event, _data in frames]
    # One more search per evidence kind, slides first, until an excerpt with its PNG is found.
    searches = [call for call in retriever.calls if "source_kind" in call["filters"]]
    assert [call["filters"]["source_kind"] for call in searches] == searched
    for call in searches:
        assert (call["filters"]["module"], call["query"], call["top_n"]) == (
            slug,
            SLIDE_STEP.retrieval_query,
            EVIDENCE_CANDIDATES,
        )
    has_png = bool(found.image_path)
    assert (found.id in {chunk["id"] for chunk in streamed.sources["chunks"]}) is has_png  # kept, or nothing added
    shown = shown_widget(streamed.widgets_surface)
    assert shown["component"] == ("SlideDeckViewer" if has_png else "ExcerptComparisonPanel")
    assert_offers_experiment(streamed, SLIDE_STEP, has_png)


def test_a_slide_experiment_is_hidden_only_when_the_course_cannot_feed_a_slide_viewer(monkeypatch):
    import ragbot.ai.offline_models as offline_models

    asked: list[tuple[str, tuple[str, ...], Any]] = []
    answer = {"available": True}

    def available(widget, kinds, modules=(), *, corpus_root=None):
        asked.append((widget, tuple(modules), corpus_root))
        return answer["available"]

    monkeypatch.setattr(offline_models, "evidence_available", available)
    course = CourseOrchestrator(OFFLINE, REPO_ROOT, retriever=StubRetriever())

    assert SLIDE_STEP.id not in course.hidden_experiments(SLIDE_LESSON)
    answer["available"] = False
    assert SLIDE_STEP.id in course.hidden_experiments(SLIDE_LESSON)
    modules = tuple(course_catalog.get_course(SLIDE_LESSON.course_slug).corpus_modules)
    assert ("SlideDeckViewer", modules, course.corpus_root) in asked  # the course's modules, under this corpus root


TRANSCRIPTS = [stub_chunk(number, "transcript") for number in (4, 5, 6)]


@pytest.mark.parametrize(
    ("filters", "retriever", "kinds", "widget"),
    [
        pytest.param(
            {"source_kind": "transcript"},
            StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)], narrow=[SLIDE_IMAGE, *TRANSCRIPTS]),
            ["transcript"],
            "ExcerptComparisonPanel",
            id="the learner's source kind is kept",
        ),
        pytest.param(
            None,
            StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), SLIDE_IMAGE]),
            [None],
            "SlideDeckViewer",
            id="the slide image came back already",
        ),
    ],
)
def test_the_slide_image_search_runs_only_when_it_can_add_missing_evidence(filters, retriever, kinds, widget):
    lesson = SLIDE_LESSON
    extra = {"session_filters": filters} if filters else {}
    body = turn_body(SLIDE_STEP.id, "start_step", started_state(lesson), lesson_id=lesson.id, **extra)

    streamed = StreamedTurn(sse_frames(stub_client(retriever).post(TURN, json=body).text))

    assert [call["filters"].get("source_kind") for call in retriever.calls] == kinds  # no search for a slide image
    assert shown_widget(streamed.widgets_surface)["component"] == widget
    sources = {chunk["id"]: chunk["source_kind"] for chunk in streamed.sources["chunks"]}
    assert (SLIDE_IMAGE.id in sources) is (widget == "SlideDeckViewer")
    assert filters is None or set(sources.values()) == {"transcript"}


@pytest.mark.parametrize(
    ("step", "done", "hint"),
    [(LESSON.step(S4), False, LESSON_REFUSAL_HINT), (LESSON.step(S1), True, LESSON_REFUSAL_HINT_WITHOUT_EXPERIMENT)],
    ids=["experiment to do", "experiment done"],
)
def test_a_refusal_hints_at_the_experiment_only_when_the_step_offers_one(step, done, hint):
    client = stub_client(StubRetriever())
    state = state_on(step.id)
    if done:  # the learner has run the step's experiment: the step is "interacted"
        learner = LearnerCourseState.model_validate(state)
        state = record_interaction(learner, LESSON, step.id).model_dump(mode="json")

    streamed = StreamedTurn(sse_frames(client.post(TURN, json=turn_body(step.id, "start_step", state)).text))

    assert streamed.answer["refusal"] is True
    assert streamed.answer["next_action_hint"] == hint
    assert_shows_step_widget(streamed.widgets_surface, step, done=done)


def test_a_turn_without_excerpts_refuses_and_still_shows_the_step(capfire):
    step = LESSON.step(S4)  # a calculator: it needs no excerpt
    client = stub_client(StubRetriever())

    response = client.post(TURN, json=turn_body(S4, "user_message", state_on(S4), message="Why?"))

    frames = sse_frames(response.text)
    assert shape(frames) == TURN_FRAMES
    streamed = StreamedTurn(frames)
    assert streamed.answer["text"] == REFUSAL and streamed.answer["refusal"] is True
    assert (streamed.answer["used_indices"], streamed.answer["ready_to_advance"]) == ([], False)
    assert streamed.answer["model"] == "ragbot-offline-tutor"
    assert streamed.sources == {"used_indices": [], "chunks": [], "images": []}
    validate_messages(streamed.sources_surface)
    assert_shows_step_widget(streamed.widgets_surface, step)
    [span] = spans_named(capfire, "course.turn")
    assert (span["attributes"]["refusal"], span["attributes"]["widget.fallback"]) == (True, True)


def test_the_step_search_widens_to_every_source_kind_when_its_preferred_kind_is_thin(monkeypatch):
    # No v2 catalog step prefers a source kind (each course mixes slide and transcript modules), so S1 is given one.
    preferring = LESSON.step(S1).model_copy(update={"preferred_source_kind": "slide"})
    lesson = LESSON.model_copy(update={"steps": (preferring, *LESSON.steps[1:])})
    monkeypatch.setattr(course_catalog, "find_lesson", lambda lesson_id: lesson if lesson_id == LESSON_ID else None)
    retriever = StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)], narrow=[stub_chunk(9)])

    response = stub_client(retriever).post(TURN, json=turn_body(S1, "start_step"))

    assert shape(sse_frames(response.text)) == TURN_FRAMES
    first, second = retriever.calls[:2]
    assert first["filters"] == {"module": COURSE_SLUG, "source_kind": "slide"}
    assert second["filters"] == {"module": COURSE_SLUG}
    assert first["doc_types"] == second["doc_types"] == LESSON_DOC_TYPES
    assert first["query"].startswith(LESSON.step(S1).retrieval_query)
    assert first["top_n"] == OFFLINE.top_n


def test_a_requested_source_kind_is_kept_even_when_it_is_thin():
    retriever = StubRetriever(chunks=[stub_chunk(1)])

    body = turn_body(S1, "start_step", session_filters={"source_kind": "transcript"})
    response = stub_client(retriever).post(TURN, json=body)

    assert shape(sse_frames(response.text)) == TURN_FRAMES
    assert retriever.calls[0]["filters"] == {"module": COURSE_SLUG, "source_kind": "transcript"}
    assert all(call["filters"].get("source_kind") == "transcript" for call in retriever.calls)  # never widened


def test_after_the_final_step_the_turn_retrieves_for_the_mastery_test_topics():
    retriever = StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])

    response = stub_client(retriever).post(TURN, json=turn_body(S4, "advance_step", ready_to_advance_on(S4)))

    streamed = StreamedTurn(sse_frames(response.text))
    assert streamed.view["active_step_id"] == EXAM
    assert retriever.calls[0]["query"] == " ".join(LESSON.assessment.topics)
    assert retriever.calls[0]["filters"] == {"module": COURSE_SLUG}  # no step left to prefer a source kind


@pytest.mark.parametrize(
    ("error", "kind", "message", "retryable"),
    [
        (ProviderUnavailableError("LithosAI could not be reached."), "provider_unavailable", None, True),
        (RerankError("The reranker failed."), "rerank_failed", None, True),
        (IndexNotReadyError("The index is empty."), "index_not_ready", None, False),
        (
            MissingKeyError("Missing PINECONE_API_KEY. Set it in /secret/path/.env"),
            "missing_key",
            MISSING_KEY_MESSAGE,
            False,
        ),
        (AskError("Pinecone search failed."), "ask_error", None, False),
        (RuntimeError("a bug"), "internal", INTERNAL_ERROR_MESSAGE, True),
    ],
)
def test_a_failure_inside_the_stream_is_one_error_event_then_done(caplog, error, kind, message, retryable):
    response = stub_client(StubRetriever(error=error)).post(TURN, json=turn_body(S1, "start_step"))

    frames = sse_frames(response.text)
    assert response.status_code == 200
    assert shape(frames) == [("phase", "retrieving"), ("error", None), ("done", None)]  # no lesson_state: no move
    assert frames[1][1] == {"kind": kind, "message": message or str(error), "retryable": retryable}
    assert ("Course turn stream failed" in caplog.text) is (kind == "internal")


def test_an_empty_local_corpus_is_not_ready_rather_than_a_refusal(tmp_path):
    client = TestClient(create_app(OFFLINE, tmp_path))

    frames = sse_frames(client.post(TURN, json=turn_body(S1, "start_step")).text)

    assert shape(frames) == [("phase", "retrieving"), ("error", None), ("done", None)]
    assert frames[1][1]["kind"] == "index_not_ready"


@pytest.mark.parametrize(
    "make_messages",
    [
        pytest.param(lambda info: [], id="invalid surface"),
        pytest.param(
            lambda info: build_widget_surface(
                replace(
                    parse_widget_prompt(info.instructions or ""),
                    target_widget="ExcerptComparisonPanel",
                    target_preset=None,
                    guided_experiment=None,
                )
            )[0],
            id="valid surface of another widget",
        ),
        pytest.param(
            lambda info: build_widget_surface(
                replace(
                    parse_widget_prompt(info.instructions or ""),
                    target_widget="ValuationCalculator",
                    target_preset="npv_irr",  # S4's calculator is the wacc one
                    guided_experiment=None,
                )
            )[0],
            id="calculator with another preset",
        ),
        pytest.param(
            lambda info: [
                {"version": PROTOCOL_VERSION, "createSurface": {"surfaceId": "w", "catalogId": CUSTOM_CATALOG_ID}},
                {
                    "version": PROTOCOL_VERSION,
                    "updateComponents": {
                        "surfaceId": "w",
                        "components": [{"id": "root", "component": "Text", "text": "Hi"}],
                    },
                },
            ],
            id="surface without a widget",
        ),
    ],
)
@pytest.mark.parametrize("action", ["start_step", "advance_step"], ids=["start_step", "exam ready"])
def test_a_widget_agent_surface_without_the_step_widget_gives_way_to_the_builder(capfire, make_messages, action):
    retriever = StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])
    widget = output_model("test-widget", lambda info: {"messages": make_messages(info)})
    client = stub_client(retriever, course_models={"widget": widget})
    exam_ready = action == "advance_step"  # S4 is the final step: advancing from it reaches the Mastery Test

    step_state = ready_to_advance_on(S4) if action == "advance_step" else state_on(S4)
    streamed = StreamedTurn(sse_frames(client.post(TURN, json=turn_body(S4, action, step_state)).text))

    # S4's own calculator, offering its experiment as the rest of the turn does: none once the exam is next.
    assert_shows_step_widget(streamed.widgets_surface, LESSON.step(S4), exam_ready=exam_ready)
    assert_offers_experiment(streamed, LESSON.step(S4), not exam_ready)
    [span] = spans_named(capfire, "course.turn")
    assert span["attributes"]["widget.fallback"] is True


@pytest.mark.parametrize(
    ("action", "extra"),
    [("start_step", {}), ("widget_interaction", {"widget_interaction": INTERACTION})],
    ids=["start_step", "widget_interaction"],
)
def test_a_course_turn_span_carries_the_turn_attributes(client, capfire, action, extra):
    state = turn(client, S1, "start_step").state
    capfire.exporter.clear()

    turn(client, S1, action, state, **extra)

    [span] = spans_named(capfire, "course.turn")
    attributes = span["attributes"]
    assert {key: attributes[key] for key in TURN_SPAN_KEYS} == {
        "course.slug": COURSE_SLUG,
        "lesson.id": LESSON_ID,
        "step.id": S1,
        "turn.action": action,
        "backend.mode": "offline",
        "has_widget_interaction": action == "widget_interaction",
    }
    widget, _preset, stand_in = expected_widget(LESSON.step(S1))
    assert attributes["widget"] == widget
    assert (attributes["widget.fallback"], attributes["refusal"]) == (stand_in, False)  # a stand-in is the builder's


@pytest.mark.parametrize(
    ("lesson_id", "step_id", "widget"),
    [
        pytest.param(NEXT_LESSON_ID, f"{NEXT_LESSON_ID}--s2", "CashFlowTimelineChart", id="a chart widget"),
        pytest.param(NEXT_LESSON_ID, f"{NEXT_LESSON_ID}--s3", "ValuationCalculator", id="a calculator preset"),
        pytest.param(SLIDE_LESSON.id, SLIDE_STEP.id, "ExcerptComparisonPanel", id="for a missing slide image"),
        pytest.param(LESSON_ID, S3, "ValuationCalculator", id="own widget"),
    ],
)
def test_the_widget_agent_runs_only_for_the_steps_own_widget(capfire, lesson_id, step_id, widget):
    # It is asked for the step's target: a stand-in it could never build, so none is asked for (no live spend).
    asked: list[tuple[str | None, str | None]] = []

    def counting(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        request = parse_widget_prompt(info.instructions or "")
        asked.append((request.target_widget, request.target_preset))
        return widget_function(messages, info)

    retriever = StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)], narrow=[])
    client = stub_client(retriever, course_models={"widget": function_model(counting, "counting-widget")})
    lesson = get_lesson(lesson_id)
    step = lesson.step(step_id)
    body = turn_body(step_id, "start_step", ready_state(lesson), lesson_id=lesson_id)

    streamed = StreamedTurn(sse_frames(client.post(TURN, json=body).text))

    stand_in = widget != step.target_widget
    assert shown_widget(streamed.widgets_surface)["component"] == widget
    assert asked == ([] if stand_in else [(step.target_widget, step.calculator_preset)])
    [span] = spans_named(capfire, "course.turn")
    assert span["attributes"]["widget.fallback"] is stand_in
    assert_offers_experiment(streamed, step, not stand_in)


def test_a_turn_whose_client_goes_away_stops_before_the_widget_agent_runs():
    widget_calls: list[str] = []
    retriever = StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])
    body = json.dumps(turn_body(S4, "start_step", state_on(S4))).encode()

    async def drop_after_the_first_frame() -> list[bytes]:
        release = asyncio.Event()

        async def slow_stream(messages: list[ModelMessage], info: AgentInfo):
            await release.wait()  # the tutor is still writing when the client leaves
            async for piece in stream_function(tutor_function)(messages, info):
                yield piece

        def counting_widget(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
            widget_calls.append("called")
            return widget_function(messages, info)

        models = {
            "tutor": FunctionModel(tutor_function, stream_function=slow_stream, model_name="slow-tutor"),
            "widget": function_model(counting_widget, "counting-widget"),
        }
        app = create_app(OFFLINE, REPO_ROOT, course_retriever=retriever, course_models=models)
        sent: list[bytes] = []
        first_frame = asyncio.Event()
        requests = [{"type": "http.request", "body": body, "more_body": False}]

        async def receive() -> dict[str, Any]:
            if requests:
                return requests.pop()
            await first_frame.wait()
            return {"type": "http.disconnect"}

        async def send(message: dict[str, Any]) -> None:
            if message["type"] == "http.response.body" and message.get("body"):
                sent.append(message["body"])
                first_frame.set()

        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.3"},  # uvicorn's: the response listens for the disconnect
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": TURN,
            "raw_path": TURN.encode(),
            "query_string": b"",
            "root_path": "",
            "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
            "client": ("testclient", 50000),
            "server": ("testserver", 80),
        }
        await app(scope, receive, send)  # returns once the disconnect cancels the stream
        release.set()
        return sent

    sent = asyncio.run(drop_after_the_first_frame())

    assert sent and sent[0].startswith(b"event: phase")
    assert widget_calls == []


def test_a_live_course_turn_searches_pinecone_and_runs_the_injected_models(world, capfire):  # noqa: F811
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID)
    world.sparse = ranked(TRANSCRIPT_ID, SLIDE_ID)
    models = {
        "tutor": function_model(tutor_function, "live-tutor-stand-in"),
        "widget": function_model(widget_function, "live-widget-stand-in"),
        "assessment": function_model(assessment_function, "live-assessment-stand-in"),
    }
    client = TestClient(create_app(live_settings(), REPO_ROOT, course_models=models))

    streamed = turn(client, S1, "start_step")

    assert streamed.answer["model"] == "live-tutor-stand-in"
    assert {chunk["id"] for chunk in streamed.sources["chunks"]} == {SLIDE_ID, TRANSCRIPT_ID}
    assert set(world.pinecone_keys) == {"pc-test"} and world.llm_inits == []  # Pinecone, but no LithosAI client
    allowlist = {"doc_type": {"$in": list(LESSON_DOC_TYPES)}}
    assert all(allowlist in search.filter["$and"] for search in world.searches)
    raw_modules = [name for module in sorted(CORPUS_MODULES) for name in MODULE_MAP[module]]
    assert all(all(name in json.dumps(search.filter) for name in raw_modules) for search in world.searches)
    assert_shows_step_widget(streamed.widgets_surface, LESSON.step(S1))
    [span] = spans_named(capfire, "course.turn")
    assert span["attributes"]["backend.mode"] == "live"

    generated = generate(client)
    assert len(generated["assessment"]["questions"]) == LESSON.assessment.question_count
    [span] = spans_named(capfire, "course.assessment.generate")
    assert span["attributes"]["backend.mode"] == "live"


@pytest.mark.parametrize(
    ("error", "kind", "message"),
    [
        (ModelConnectionError("m", "connection refused"), "provider_unavailable", LITHOSAI_UNAVAILABLE_MESSAGE),
        (ModelRequestTimeout("m", 30.0), "provider_unavailable", LITHOSAI_UNAVAILABLE_MESSAGE),
        (ModelHTTPError(402, "m", {"error": {"code": "insufficient_quota"}}), "ask_error", "credit or quota"),
        (ModelAPIError("m", "stream ended early"), "ask_error", "LithosAI request failed: stream ended early"),
        (OutputTokenLimitExceeded("the reply was cut off"), "ask_error", OUT_OF_OUTPUT_TOKENS),
    ],
)
def test_a_tutor_provider_failure_is_reported_as_the_chat_stream_reports_it(error, kind, message):
    retriever = StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])
    client = stub_client(retriever, course_models={"tutor": raising_model(error)})

    frames = sse_frames(client.post(TURN, json=turn_body(S1, "start_step")).text)

    assert shape(frames)[3:] == [("error", None), ("done", None)]
    assert frames[3][1]["kind"] == kind and message in frames[3][1]["message"]


@pytest.mark.parametrize(
    ("settings", "models", "model"),
    [
        (OFFLINE, {}, "ragbot-offline-tutor"),
        (OFFLINE, {"tutor": function_model(tutor_function, "injected-tutor")}, "injected-tutor"),
        (live_settings(), {}, live_settings().answer_model),
    ],
    ids=["offline", "injected", "live"],
)
def test_a_refusal_names_the_model_that_would_have_answered_without_running_one(settings, models, model):
    client = TestClient(create_app(settings, REPO_ROOT, course_retriever=StubRetriever(), course_models=models))

    streamed = StreamedTurn(sse_frames(client.post(TURN, json=turn_body(S1, "start_step")).text))

    assert (streamed.answer["refusal"], streamed.answer["model"]) == (True, model)
    validate_messages(streamed.widgets_surface)


def test_chat_and_course_turns_search_the_one_index_the_server_warms(monkeypatch):
    warmed: list[LocalCorpusRetriever] = []
    searched: list[LocalCorpusRetriever] = []
    real_load, real_search = LocalCorpusRetriever.load, LocalCorpusRetriever.search

    def spy_load(self):
        warmed.append(self)
        return real_load(self)

    def spy_search(self, *args, **kwargs):
        searched.append(self)
        return real_search(self, *args, **kwargs)

    monkeypatch.setattr(LocalCorpusRetriever, "load", spy_load)
    monkeypatch.setattr(LocalCorpusRetriever, "search", spy_search)
    with TestClient(create_app(OFFLINE, REPO_ROOT)) as client:
        wait_for_warmup()
        turn(client, S1, "start_step")
        course_searches = len(searched)
        chat = sse_frames(client.post("/api/chat/stream", json={"question": "What is the cost of capital?"}).text)

    assert chat[-1] == ("done", {})
    assert 0 < course_searches < len(searched)  # both the course turn and the chat turn searched
    assert {id(retriever) for retriever in [*warmed, *searched]} == {id(warmed[0])}  # ... the one warmed retriever


def test_a_live_course_turn_without_a_lithosai_key_reports_the_missing_key():
    settings = replace(live_settings(), lithosai_api_key=None)
    client = TestClient(create_app(settings, REPO_ROOT, course_retriever=StubRetriever(chunks=[stub_chunk(1)])))

    frames = sse_frames(client.post(TURN, json=turn_body(S1, "start_step")).text)

    assert frames[-2] == ("error", {"kind": "missing_key", "message": MISSING_KEY_MESSAGE, "retryable": False})


# ---------------------------------------------------------------------------------------------------------------
# Mastery tests
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("lesson_id", ordered_lesson_ids())
def test_every_lesson_gets_a_gradable_mastery_test_without_answer_keys(client, lesson_id):
    lesson = get_lesson(lesson_id)

    body = generate(client, lesson_id)

    assert set(body) == {"assessment", "surface_messages", "source_chunks"}
    assert not keys_in(body) & ANSWER_KEY_FIELDS  # nothing in the response gives an answer away
    assessment = body["assessment"]
    questions = assessment["questions"]
    assert assessment["lesson_id"] == lesson_id and assessment["assessment_id"].startswith(f"{lesson_id}-")
    assert assessment["pass_threshold"] == lesson.assessment.pass_threshold
    assert len(questions) == lesson.assessment.question_count  # 4 or 5
    chunks = {chunk["id"]: chunk for chunk in body["source_chunks"]}
    for question in questions:
        assert question["kind"] in {"mcq", "numeric", "case_mcq"}
        assert question["remediation_step_id"] in lesson.step_ids
        assert question["source_chunk_id"] in chunks
        assert (len(question["options"]) >= 2) is (question["kind"] != "numeric")
        assert CROSS_REFERENCE.search(question["prompt"]) is None  # each question stands on its own
    assert [chunk["rank"] for chunk in body["source_chunks"]] == list(range(1, len(chunks) + 1))
    assert {chunk["doc_type"] for chunk in chunks.values()} <= {*LESSON_DOC_TYPES, *ASSESSMENT_DOC_TYPES}
    sourced = sum(chunks[question["source_chunk_id"]]["doc_type"] in ASSESSMENT_DOC_TYPES for question in questions)
    assert sourced >= 1 if lesson_id in KEYED_LESSONS else sourced == 0
    # Nor does a hint state its question's answer; and the right answers pass.
    right = answer_key(client, assessment["assessment_id"])
    keys = {key["question_id"]: key for key in right}
    for question in questions:
        key = keys[question["id"]]
        if "selected_option_id" in key:
            answer = next(option["text"] for option in question["options"] if option["id"] == key["selected_option_id"])
        else:
            answer = f"{key['numeric_value']:g}"
        assert question["hint"].strip() and not states_answer(question["hint"], answer), (question["id"], answer)
    graded = grade(client, lesson_id, assessment["assessment_id"], right)
    assert graded.status_code == 200 and graded.json()["result"]["score"] == 1.0

    messages = body["surface_messages"]
    validate_messages(messages)
    assert messages[0] == {
        "version": PROTOCOL_VERSION,
        "createSurface": {"surfaceId": WIDGETS_SURFACE_ID, "catalogId": CUSTOM_CATALOG_ID},
    }
    [card] = components(messages)
    assert (card["id"], card["component"]) == ("root", "LessonAssessmentCard")
    assert (card["assessmentId"], card["lessonId"], card["title"]) == (
        assessment["assessment_id"],
        lesson_id,
        assessment["title"],
    )
    assert card["passThreshold"] == assessment["pass_threshold"]
    assert card["sourceChunkIds"] == list(chunks)
    assert [question["id"] for question in card["questions"]] == [question["id"] for question in questions]
    assert [question["sourceChunkId"] for question in card["questions"]] == [q["source_chunk_id"] for q in questions]


@pytest.mark.parametrize(
    "prompt",
    [
        "Assume that the price of the bond described above increases to $1100. Estimate its yield to maturity.",
        "Two investors are offered the gamble described in the previous question. Which one is risk averse?",
        "Now assume that you can double the cash flows of the toll road investment described in problem 2.",
    ],
)
def test_a_post_class_item_that_leans_on_another_question_is_not_a_mastery_test_question(prompt):
    item = PostClassQuestionItem(
        id="foundations-of-finance-7-2",
        course_slug="foundations-of-finance",
        session="7",
        number=2,
        prompt=prompt,
        options=(PostClassOption(id="a", text="4%"), PostClassOption(id="b", text="5%")),
        correct_option_id="a",
        source_chunk_id="03-Foundations-of-Finance/postclass/session7test.md#0000",
    )

    assert not is_keyed(item)
    standalone = "A 10-year bond with a 2.5% coupon and a $1,000 face value trades at $1,100. Estimate its yield."
    assert is_keyed(item.model_copy(update={"prompt": standalone}))


def test_practice_replaces_mastery_form_and_retries_return_same_replacement(client):
    lesson_id = "acc-02-cash-vs-profit"
    original = generate(client, lesson_id)["assessment"]
    body = {"lesson_id": lesson_id, "replaces_assessment_id": original["assessment_id"]}
    response = client.post(GENERATE, json=body)
    assert response.status_code == 200, response.text
    replacement = response.json()["assessment"]
    assert replacement["assessment_id"] != original["assessment_id"]
    assert {q["prompt"] for q in original["questions"]}.isdisjoint(q["prompt"] for q in replacement["questions"])
    assert client.post(GENERATE, json=body).json()["assessment"] == replacement
    assert grade(client, lesson_id, original["assessment_id"], NOTHING_RIGHT).status_code == 409


def test_each_generated_test_has_its_own_id_and_stays_gradable(client):
    first = generate(client)["assessment"]["assessment_id"]
    second = generate(client)["assessment"]["assessment_id"]

    assert first != second
    for assessment_id in (first, second):
        # The lesson id and a random hex id: no digest of the test's content, which holds its answer key (a digest of
        # a test whose explanations say little could be matched against every answer key it may have).
        assert re.fullmatch(rf"{re.escape(LESSON_ID)}-[0-9a-f]{{32}}", assessment_id)
        cached = client.app.state.course.assessments.get(assessment_id)  # type: ignore[attr-defined]
        assert assessment_id_for(cached).removeprefix(f"{LESSON_ID}-") not in assessment_id
        assert grade(client, LESSON_ID, assessment_id, NOTHING_RIGHT).status_code == 200


def test_a_test_needs_its_unlocked_exam_when_a_state_is_posted(client):
    locked = client.post(GENERATE, json={"lesson_id": LESSON_ID, "session_state": started_state()})

    assert locked.status_code == 409
    assert generate(client, state=ready_state())["assessment"]["lesson_id"] == LESSON_ID
    assert client.post(GENERATE, json={"lesson_id": LESSON_ID, "surprise": 1}).status_code == 422


def test_a_passed_test_masters_the_lesson_and_names_the_next(client):
    state = ready_state()
    assessment_id = generate(client, state=state)["assessment"]["assessment_id"]

    response = grade(client, LESSON_ID, assessment_id, answer_key(client, assessment_id), state)

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"result", "updated_state", "next_lesson_id", "journey", "persisted"}
    assert body["persisted"] is False  # this server has no progress store: the client keeps the state
    assert body["journey"] == course_journey(
        LearnerCourseState.model_validate(body["updated_state"]), course_catalog.COURSES
    ).model_dump(mode="json")
    result = body["result"]
    assert (result["score"], result["passed"], result["correct_count"], result["total_count"]) == (1.0, True, 5, 5)
    assert result["remediation_step_ids"] == [] and all(item["explanation"] for item in result["question_results"])
    progress = body["updated_state"]["lessons"][LESSON_ID]
    assert (progress["status"], progress["mastered"], progress["best_score"]) == ("passed", True, 1.0)
    assert body["next_lesson_id"] == next_lesson_id(LESSON_ID) == NEXT_LESSON_ID


@pytest.mark.parametrize(("right_answers", "score", "passed"), [(4, 0.8, True), (3, 0.6, False)])
def test_four_of_five_right_passes_and_three_do_not(client, right_answers, score, passed):
    lesson_id = "stat-01-data-and-sampling"
    assessment_id = generate(client, lesson_id)["assessment"]["assessment_id"]
    right = answer_key(client, assessment_id)
    assert len(right) == 5

    result = grade(client, lesson_id, assessment_id, right[:right_answers]).json()["result"]

    assert (result["score"], result["passed"]) == (score, passed)


@pytest.mark.parametrize(("right_answers", "score", "passed"), [(3, 0.75, True), (2, 0.5, False)])
def test_three_of_four_right_passes_on_four_question_accounting_exam(client, right_answers, score, passed):
    lesson_id = "acc-01-financial-statements-overview"
    assessment_id = generate(client, lesson_id)["assessment"]["assessment_id"]
    right = answer_key(client, assessment_id)
    assert len(right) == 4

    result = grade(client, lesson_id, assessment_id, right[:right_answers]).json()["result"]

    assert (result["score"], result["passed"]) == (score, passed)


def test_passing_the_last_lesson_names_no_next_lesson(client):
    lesson_id = ordered_lesson_ids()[-1]
    assessment_id = generate(client, lesson_id)["assessment"]["assessment_id"]

    body = grade(client, lesson_id, assessment_id, answer_key(client, assessment_id)).json()

    assert body["result"]["passed"] is True and body["next_lesson_id"] is None


def test_a_stateless_grade_records_the_attempt_on_a_state_ready_for_the_exam(client):
    assessment_id = generate(client)["assessment"]["assessment_id"]

    body = grade(client, LESSON_ID, assessment_id, NOTHING_RIGHT).json()

    progress = body["updated_state"]["lessons"][LESSON_ID]
    assert (progress["status"], progress["attempts"], progress["exam_unlocked"]) == ("needs_remediation", 1, True)


def test_grading_refuses_an_unknown_test_a_foreign_test_and_a_locked_exam(client):
    assessment_id = generate(client)["assessment"]["assessment_id"]

    unknown = grade(client, LESSON_ID, f"{LESSON_ID}-000000000000", NOTHING_RIGHT)
    assert unknown.status_code == 404
    assert unknown.json()["detail"].startswith("Unknown or expired assessment_id")
    assert grade(client, NEXT_LESSON_ID, assessment_id, NOTHING_RIGHT).status_code == 422
    assert grade(client, LESSON_ID, assessment_id, NOTHING_RIGHT, started_state()).status_code == 409
    assert client.post(GRADE, json={"lesson_id": LESSON_ID, "assessment_id": assessment_id}).status_code == 422
    assert grade(client, LESSON_ID, assessment_id, []).status_code == 422  # an empty submission
    body = {"lesson_id": LESSON_ID, "assessment_id": assessment_id, "answers": [{"question_id": "q1", "x": 1}]}
    assert client.post(GRADE, json=body).status_code == 422
    # None of those refusals used the test up.
    assert grade(client, LESSON_ID, assessment_id, answer_key(client, assessment_id)).json()["result"]["passed"]


def test_a_test_is_graded_once_and_a_retry_gets_the_same_response(client):
    state = ready_state()
    assessment_id = generate(client, state=state)["assessment"]["assessment_id"]
    right = answer_key(client, assessment_id)

    first = grade(client, LESSON_ID, assessment_id, right, state)
    retry = grade(client, LESSON_ID, assessment_id, list(reversed(right)), state)  # the same answers, reordered
    other_answers = grade(client, LESSON_ID, assessment_id, NOTHING_RIGHT, state)
    other_state = grade(client, LESSON_ID, assessment_id, right)  # the same answers, recorded on another state

    assert first.status_code == retry.status_code == 200
    assert retry.json() == first.json() and first.json()["result"]["passed"] is True
    for refused in (other_answers, other_state):  # the keys are known by now: a retake needs a new test
        assert refused.status_code == 409
        assert refused.json()["detail"] == (
            f"assessment {assessment_id!r} was already graded with other answers. "
            "Generate a new mastery test to try again."
        )


def test_answering_a_question_twice_cannot_turn_a_graded_test_into_a_pass(client):
    # Grading counts a question's first answer: [wrong, right] then [right, wrong] are different submissions.
    assessment_id = generate(client)["assessment"]["assessment_id"]
    right = answer_key(client, assessment_id)
    wrong = {"question_id": right[0]["question_id"], "selected_option_id": "zz", "numeric_value": None}

    failed = grade(client, LESSON_ID, assessment_id, [wrong, *right])
    swapped = grade(client, LESSON_ID, assessment_id, [*right, wrong])
    last_answers = grade(client, LESSON_ID, assessment_id, right)  # the failed submission's last answers

    assert failed.status_code == 200 and failed.json()["result"]["question_results"][0]["correct"] is False
    assert swapped.status_code == 409
    assert last_answers.status_code == 409  # the graded submission is its first answers, as grading reads them


@pytest.mark.parametrize(
    ("recorded", "status", "detail"),
    [("another-digest", 409, "was already graded with other answers"), (None, 404, "Unknown or expired assessment_id")],
    ids=["another grade was recorded first", "the test expired meanwhile"],
)
def test_a_grade_that_loses_a_race_for_its_test_is_refused(client, monkeypatch, recorded, status, detail):
    # Concurrent grades of one test both pass the graded-once check before grading: only the one recorded first
    # counts, so a client cannot post several answer sets at once and keep whichever passed.
    assessment_id = generate(client)["assessment"]["assessment_id"]
    right = answer_key(client, assessment_id)
    monkeypatch.setattr(client.app.state.course.assessments, "mark_graded", lambda *_: recorded)  # type: ignore[attr-defined]

    response = grade(client, LESSON_ID, assessment_id, right)

    assert response.status_code == status and detail in response.json()["detail"]


def test_the_assessment_cache_remembers_the_submission_each_test_was_graded_with():
    cache = AssessmentCache(maxsize=1)
    first, second = (
        GeneratedAssessment(lesson_id=LESSON_ID, title="t", pass_threshold=0.75, questions=[], assessment_id=f"a{n}")
        for n in range(2)
    )
    cache.put(first)

    assert cache.graded_with("a0") is None
    assert cache.mark_graded("a0", "one") == "one" and cache.mark_graded("a0", "one") == "one"  # a retry
    assert cache.mark_graded("a0", "two") == "one" and cache.graded_with("a0") == "one"  # the first grade stays
    assert cache.mark_graded("a9", "one") is None  # no such test
    cache.put(second)  # evicts a0, with its grade
    assert cache.graded_with("a0") is None and cache.mark_graded("a0", "one") is None


def test_mastery_test_spans_carry_the_test_and_grade_attributes(client, capfire):
    state = ready_state()
    assessment_id = generate(client, state=state)["assessment"]["assessment_id"]
    right = answer_key(client, assessment_id)
    capfire.exporter.clear()

    made_body = generate(client, state=state)
    result = grade(client, LESSON_ID, assessment_id, right[:2], state).json()["result"]

    [made] = spans_named(capfire, "course.assessment.generate")
    assert {key: made["attributes"][key] for key in ("course.slug", "lesson.id", "question_count", "backend.mode")} == {
        "course.slug": COURSE_SLUG,
        "lesson.id": LESSON_ID,
        "question_count": 5,
        "backend.mode": "offline",
    }
    chunks = {chunk["id"]: chunk for chunk in made_body["source_chunks"]}
    questions = made_body["assessment"]["questions"]
    sourced = sum(chunks[question["source_chunk_id"]]["doc_type"] in ASSESSMENT_DOC_TYPES for question in questions)
    assert made["attributes"]["postclass_sourced_count"] == sourced >= 1
    [graded] = spans_named(capfire, "course.assessment.grade")
    attributes = graded["attributes"]
    assert (attributes["course.slug"], attributes["lesson.id"]) == (COURSE_SLUG, LESSON_ID)
    assert (attributes["assessment.score"], attributes["assessment.passed"]) == (0.4, False)
    assert attributes["remediation_step_count"] == len(result["remediation_step_ids"]) >= 1


@pytest.mark.parametrize(
    ("error", "status", "detail"),
    [
        (ProviderUnavailableError("LithosAI could not be reached."), 503, "LithosAI could not be reached."),
        (IndexNotReadyError("The index is empty."), 503, "The index is empty."),
        (MissingKeyError("Missing PINECONE_API_KEY in /secret/path/.env"), 503, MISSING_KEY_MESSAGE),
        (AskError("Pinecone search failed."), 502, "Pinecone search failed."),
    ],
)
def test_a_provider_failure_while_writing_a_test_is_an_http_error(error, status, detail):
    response = stub_client(StubRetriever(error=error)).post(GENERATE, json={"lesson_id": LESSON_ID})

    assert (response.status_code, response.json()) == (status, {"detail": detail})


def test_an_assessment_model_that_never_returns_a_valid_test_is_an_ask_error():
    broken = output_model("broken-assessment", lambda info: {"lesson_id": LESSON_ID, "title": "x"})
    retriever = StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])

    response = stub_client(retriever, course_models={"assessment": broken}).post(
        GENERATE, json={"lesson_id": LESSON_ID}
    )

    assert response.status_code == 502
    assert response.json()["detail"].startswith("The mastery test model did not return a valid result")


def test_the_assessment_cache_is_bounded_and_keeps_the_recently_used():
    cache = AssessmentCache(maxsize=2)
    tests = [
        GeneratedAssessment(lesson_id=LESSON_ID, title="t", pass_threshold=0.75, questions=[], assessment_id=f"a{n}")
        for n in range(3)
    ]

    cache.put(tests[0])
    cache.put(tests[1])
    assert cache.get("a0") is tests[0]  # now the most recently used
    cache.put(tests[2])

    assert (cache.get("a0"), cache.get("a1"), cache.get("a2")) == (tests[0], None, tests[2])
    assert len(cache) == 2
    assert ASSESSMENT_CACHE_SIZE == 256


def test_the_tutor_lookups_of_a_lesson_turn_stay_in_teaching_material():
    retriever = StubRetriever()
    lookups = LessonRetriever(retriever, {"module": COURSE_SLUG})

    lookups.search("wacc")
    lookups.search("wacc", doc_types=("slides", "test"))
    lookups.search("wacc", doc_types="session")
    lookups.search("wacc", doc_types=("soln",), session_filters={"module": "accounting"})

    assert [call["doc_types"] for call in retriever.calls] == [LESSON_DOC_TYPES, ("slides",), ("session",), ()]
    assert all(call["filters"]["module"] == COURSE_SLUG for call in retriever.calls)  # held to the lesson's course


# ---------------------------------------------------------------------------------------------------------------
# The client actions (POST /api/a2ui/action) and the course requests they stand for
# ---------------------------------------------------------------------------------------------------------------

TURN_ACTION_OF = {
    "report_widget_interaction": "widget_interaction",
    "advance_lesson_step": "advance_step",
    "remediate_concept": "remediate",
}


def course_request(client: TestClient, name: str, state: dict[str, Any] | None, **context: Any) -> dict[str, Any]:
    """The course API body a client action stands for: the action endpoint's ``course_action`` without its
    ``type``, plus the turn ``action`` it names and the client's ``session_state``."""
    envelope = {
        "version": PROTOCOL_VERSION,
        "action": {"name": name, "surfaceId": WIDGETS_SURFACE_ID, "context": context},
    }
    response = client.post("/api/a2ui/action", json=envelope)
    assert response.status_code == 200, response.text
    body = dict(response.json()["course_action"])
    assert body.pop("type") == name
    if name in TURN_ACTION_OF:
        body["action"] = TURN_ACTION_OF[name]
    if state is not None:
        body["session_state"] = state
    return body


def camel_answers(answers: list[dict[str, Any]]) -> list[dict[str, Any]]:
    keys = {"question_id": "questionId", "selected_option_id": "selectedOptionId", "numeric_value": "numericValue"}
    return [{keys[key]: value for key, value in answer.items()} for answer in answers]


def test_each_course_action_of_the_action_endpoint_is_a_valid_course_api_request(client):
    def streamed(body: dict[str, Any]) -> StreamedTurn:
        response = client.post(TURN, json=body)
        assert response.status_code == 200, response.text
        return assert_turn_frames(sse_frames(response.text))

    state = turn(client, S1, "start_step").state
    report = {**INTERACTION, "summary": "Raised the discount rate to 10%."}
    reacted = streamed(
        course_request(
            client,
            "report_widget_interaction",
            state,
            lessonId=LESSON_ID,
            stepId=S1,
            widget=report["widget_name"],
            interactionType=report["interaction_type"],
            summary=report["summary"],
            inputs=report["inputs"],
            outputs=report["outputs"],
            baselineOutputs=report["baseline_outputs"],
        )
    )
    assert reacted.view["step_statuses"][S1] == "interacted"
    moved = streamed(course_request(client, "advance_lesson_step", reacted.state, lessonId=LESSON_ID, stepId=S1))
    assert moved.view["active_step_id"] == S2

    ready = ready_state()
    generated = client.post(GENERATE, json=course_request(client, "start_lesson_assessment", ready, lessonId=LESSON_ID))
    assert generated.status_code == 200, generated.text
    assessment = generated.json()["assessment"]
    right = answer_key(client, assessment["assessment_id"])
    first = assessment["questions"][0]
    key = next(answer for answer in right if answer["question_id"] == first["id"])
    wrong = (
        {"questionId": first["id"], "numericValue": key["numeric_value"] + 1000}
        if first["kind"] == "numeric"
        else {
            "questionId": first["id"],
            "selectedOptionId": next(
                option["id"] for option in first["options"] if option["id"] != key["selected_option_id"]
            ),
        }
    )
    submit = {"lessonId": LESSON_ID, "assessmentId": assessment["assessment_id"]}
    failed = client.post(
        GRADE, json=course_request(client, "submit_lesson_assessment", ready, **submit, answers=[wrong])
    )
    assert failed.status_code == 200, failed.text
    assert failed.json()["result"]["passed"] is False
    after = failed.json()["updated_state"]
    flagged = after["lessons"][LESSON_ID]["remediation_step_ids"][0]
    review = streamed(course_request(client, "remediate_concept", after, lessonId=LESSON_ID, stepId=flagged))
    assert review.view["active_step_id"] == flagged

    # The graded test is used up; the retake is a new one.
    again = course_request(client, "submit_lesson_assessment", ready, **submit, answers=camel_answers(right))
    assert client.post(GRADE, json=again).status_code == 409
    retake = client.post(GENERATE, json=course_request(client, "start_lesson_assessment", ready, lessonId=LESSON_ID))
    retake_id = retake.json()["assessment"]["assessment_id"]
    passed = client.post(
        GRADE,
        json=course_request(
            client,
            "submit_lesson_assessment",
            ready,
            lessonId=LESSON_ID,
            assessmentId=retake_id,
            answers=camel_answers(answer_key(client, retake_id)),
        ),
    )
    assert passed.status_code == 200, passed.text
    assert passed.json()["result"]["passed"] is True


# ---------------------------------------------------------------------------------------------------------------
# Request bounds: numbers, sizes and text a response could not carry
# ---------------------------------------------------------------------------------------------------------------


def post_raw(client: TestClient, path: str, body: dict[str, Any], marker: str, literal: str) -> Any:
    """POST ``body`` as JSON text, with each JSON string ``marker`` replaced by the JSON text ``literal``: NaN, say
    (Python's JSON parser reads it as a float), or a string with a lone surrogate (which it reads into a str)."""
    raw = json.dumps(body).replace(json.dumps(marker), literal)
    assert literal in raw
    return client.post(path, content=raw, headers={"content-type": "application/json"})


def non_finite_bodies() -> list[Any]:
    def interaction(key: str) -> dict[str, Any]:
        event = {**INTERACTION, key: {"npv": "__number__"}}
        return turn_body(S1, "widget_interaction", started_state(), widget_interaction=event)

    answers = [{"question_id": "q1", "numeric_value": "__number__"}]
    return [
        pytest.param(TURN, interaction("inputs"), id="turn inputs"),
        pytest.param(TURN, interaction("outputs"), id="turn outputs"),
        pytest.param(TURN, interaction("baseline_outputs"), id="turn baseline_outputs"),
        pytest.param(GRADE, {"lesson_id": LESSON_ID, "assessment_id": "a", "answers": answers}, id="grade answer"),
        pytest.param(
            PROGRESS,
            {"state": {"lessons": {LESSON_ID: {"status": "in_progress", "best_score": "__number__"}}}},
            id="progress best_score",
        ),
    ]


@pytest.mark.parametrize("literal", ["NaN", "Infinity", "-Infinity", "1e999"])
@pytest.mark.parametrize(("path", "body"), non_finite_bodies())
def test_a_non_finite_number_is_a_422_that_names_it(client, path, body, literal):
    # FastAPI's own 422 echoes the invalid value, which JSON cannot carry: the client got a 500.
    response = post_raw(client, path, body, "__number__", literal)

    assert response.status_code == 422, response.text
    errors = response.json()["detail"]
    assert any(error["type"] == "finite_number" and error["input"] in {"nan", "inf", "-inf"} for error in errors)


def bounded_interaction_cases() -> list[Any]:
    too_many = {f"k{n}": n for n in range(INTERACTION_MAX_ENTRIES + 1)}
    return [
        pytest.param("inputs", too_many, id="too many inputs"),
        pytest.param("outputs", too_many, id="too many outputs"),
        pytest.param("baseline_outputs", too_many, id="too many baseline outputs"),
        pytest.param("inputs", {"k" * (INTERACTION_KEY_MAX_CHARS + 1): 1}, id="key too long"),
        pytest.param("inputs", {"": 1}, id="empty key"),
        pytest.param("inputs", {"scenario": "x" * (INTERACTION_TEXT_MAX_CHARS + 1)}, id="input text too long"),
        pytest.param("outputs", {"rating": "x" * (INTERACTION_TEXT_MAX_CHARS + 1)}, id="output text too long"),
    ]


@pytest.mark.parametrize(("key", "value"), bounded_interaction_cases())
def test_a_widget_interaction_beyond_its_bounds_is_a_422(client, key, value):
    # The tutor's prompt carries the whole event, on every model request of its turn.
    event = {**INTERACTION, key: value}
    response = client.post(TURN, json=turn_body(S1, "widget_interaction", started_state(), widget_interaction=event))

    assert response.status_code == 422, response.text


def test_the_largest_widget_interaction_is_accepted(client):
    largest = {
        f"{n:0{INTERACTION_KEY_MAX_CHARS}d}": "x" * INTERACTION_TEXT_MAX_CHARS for n in range(INTERACTION_MAX_ENTRIES)
    }
    event = {**INTERACTION, "inputs": largest, "outputs": largest, "baseline_outputs": largest}

    streamed = turn(client, S1, "widget_interaction", started_state(), widget_interaction=event)

    assert streamed.answer["refusal"] is False and streamed.view["step_statuses"][S1] == "interacted"


LONE_SURROGATE = '"x\\ud800"'  # valid JSON, but a str no response can encode: "\\ud800" alone is half a pair


def unicode_bodies() -> list[Any]:
    def interaction(inputs: dict[str, Any]) -> dict[str, Any]:
        event = {**INTERACTION, "inputs": inputs}
        return turn_body(S1, "widget_interaction", started_state(), widget_interaction=event)

    other_lesson = {"lessons": {"other": {"status": "in_progress", "active_step_id": "__text__"}}}
    return [
        pytest.param(TURN, turn_body(S1, "user_message", started_state(), message="__text__"), id="turn message"),
        pytest.param(TURN, turn_body(S1, "start_step", other_lesson), id="turn session_state"),
        pytest.param(TURN, interaction({"scenario": "__text__"}), id="turn interaction value"),
        pytest.param(
            GRADE, {"lesson_id": LESSON_ID, "assessment_id": "__text__", "answers": NOTHING_RIGHT}, id="grade"
        ),
        pytest.param(
            PROGRESS,
            {"state": {"lessons": {"other": {"status": "in_progress", "remediation_summary": "__text__"}}}},
            id="progress",
        ),
    ]


@pytest.mark.parametrize(("path", "body"), unicode_bodies())
def test_text_that_is_not_valid_unicode_is_a_422_rather_than_a_broken_response(client, path, body):
    # Before, a turn stream stopped after its phase frames (no error, no done), and the other requests got a 500.
    response = post_raw(client, path, body, "__text__", LONE_SURROGATE)

    assert response.status_code == 422, response.text
    assert response.headers["content-type"] == "application/json"
    assert response.json()["detail"]


@pytest.mark.parametrize(
    ("path", "body"),
    [
        pytest.param(PROGRESS, {"learner_id": "__text__", "state": {}}, id="progress learner_id"),
        pytest.param(
            TURN,
            turn_body(
                S1, "widget_interaction", started_state(), widget_interaction={**INTERACTION, "lesson_id": "__text__"}
            ),
            id="interaction lesson_id",
        ),
    ],
)
def test_text_json_cannot_encode_in_a_plain_string_field_is_the_bodys_own_422(client, path, body):
    # pydantic takes a lone surrogate into a plain str field: the body's check that it can be encoded refuses it,
    # where the response (or the progress store) would have failed with a 500.
    response = post_raw(client, path, body, "__text__", LONE_SURROGATE)

    assert response.status_code == 422, response.text
    [error] = response.json()["detail"]
    assert (error["type"], error["loc"]) == ("value_error", ["body"])


def test_a_widget_interaction_key_that_is_not_valid_unicode_is_a_422(client):
    body = turn_body(S1, "widget_interaction", started_state(), widget_interaction={**INTERACTION, "inputs": {"k": 1}})
    raw = json.dumps(body).replace('{"k": 1}', '{"k\\ud800": 1}')

    response = client.post(TURN, content=raw, headers={"content-type": "application/json"})

    assert response.status_code == 422, response.text


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/api/chat/stream", {"question": " ", "history": [{"question": "q"}]}),
        ("/api/chat/stream", {"question": "x" * (ECHO_MAX_CHARS + 1)}),  # the legacy 422 echoes any value whole
        (TURN, {**turn_body(S1, "jump"), "surprise": 1}),
        (GRADE, {"lesson_id": LESSON_ID, "assessment_id": "a", "answers": []}),
    ],
    ids=["chat", "chat long question", "turn", "grade"],
)
def test_a_422_is_fastapis_own_for_any_value_json_can_carry(tmp_path, path, body):
    app = create_app(OFFLINE, tmp_path)
    default = create_app(OFFLINE, tmp_path)
    default.exception_handlers[RequestValidationError] = request_validation_exception_handler

    ours, theirs = (TestClient(each).post(path, json=body) for each in (app, default))

    assert ours.status_code == theirs.status_code == 422
    assert ours.content == theirs.content


def test_a_course_422_lists_its_first_errors_and_echoes_only_small_values(client):
    short = client.post(TURN, json=turn_body(S1, "user_message", message="x" * (QUESTION_MAX_CHARS + 1)))
    long = client.post(TURN, json=turn_body(S1, "user_message", message="x" * (ECHO_MAX_CHARS + 1)))
    many = client.post(TURN, json={**turn_body(S1, "start_step"), **{f"k{n}": n for n in range(COURSE_ERRORS_MAX + 9)}})

    assert short.status_code == long.status_code == many.status_code == 422
    assert short.json()["detail"][0]["input"] == "x" * (QUESTION_MAX_CHARS + 1)  # echoed, as FastAPI does
    assert long.json()["detail"][0]["input"] == OMITTED_INPUT
    assert len(many.json()["detail"]) == COURSE_ERRORS_MAX


def test_a_course_body_of_too_many_values_is_refused_before_any_of_it_is_validated(client):
    # Each lesson entry would become models of its own: a few megabytes of them held the event loop for seconds,
    # took hundreds of megabytes, and the 422 echoed them all back.
    state = {"lessons": {f"not-a-lesson-{n}": {} for n in range(COURSE_BODY_MAX_VALUES)}}
    answers = NOTHING_RIGHT * COURSE_BODY_MAX_VALUES  # or one list of them
    bodies = [
        (TURN, turn_body(S1, "start_step", state)),
        (GENERATE, {"lesson_id": LESSON_ID, "session_state": state}),
        (GRADE, {"lesson_id": LESSON_ID, "assessment_id": "a", "answers": NOTHING_RIGHT, "session_state": state}),
        (GRADE, {"lesson_id": LESSON_ID, "assessment_id": "a", "answers": answers}),
        (PROGRESS, {"state": state}),
    ]

    for path, body in bodies:
        response = client.post(path, json=body)

        assert response.status_code == 422, path
        [error] = response.json()["detail"]  # one error, from the bound checked first
        assert error["msg"] == f"Value error, the request holds more than {COURSE_BODY_MAX_VALUES} JSON values"
        assert error["input"] == OMITTED_INPUT and len(response.content) < 1000


def test_a_course_body_over_its_byte_bound_is_a_413_before_it_is_parsed(client):
    padding = "x" * COURSE_BODY_MAX_BYTES

    for path in (TURN, GENERATE, GRADE, PROGRESS):
        assert client.post(path, json={"padding": padding}).status_code == 413, path


def failed_everywhere() -> LearnerCourseState:
    """Every lesson of the catalog failed once, each with a long remediation summary: about the largest learner
    state the course produces."""
    state = LearnerCourseState(learner_id="ana")
    for lesson in LESSONS.values():
        state = state.model_copy(update={"lessons": {**state.lessons, **exam_ready_state(lesson).lessons}})
        result = AssessmentResult(
            assessment_id="x",
            lesson_id=lesson.id,
            score=0.0,
            passed=False,
            correct_count=0,
            total_count=lesson.assessment.question_count,
            pass_threshold=lesson.assessment.pass_threshold,
            remediation_step_ids=lesson.step_ids,
            remediation_summary="r" * 2000,
        )
        state = apply_assessment_result(state, lesson, result)
    return state


def test_a_learner_state_over_the_size_bound_is_refused_and_nothing_is_stored(tmp_path):
    client = TestClient(create_app(replace(OFFLINE, state_db_path=tmp_path / "progress.db"), REPO_ROOT))
    lessons = {f"not-a-lesson-{n}": {"status": "passed", "remediation_summary": "x" * 1000} for n in range(600)}
    huge = {"lessons": lessons}
    assert len(LearnerCourseState.model_validate(huge).model_dump_json()) > STATE_MAX_JSON_CHARS
    largest = failed_everywhere().model_dump(mode="json")
    assert len(json.dumps(largest)) < STATE_MAX_JSON_CHARS / 2

    refused = [
        client.post(PROGRESS, json={"learner_id": "big", "state": huge}),
        client.post(TURN, json=turn_body(S1, "start_step", huge)),
        client.post(GENERATE, json={"lesson_id": LESSON_ID, "session_state": huge}),
        client.post(
            GRADE, json={"lesson_id": LESSON_ID, "assessment_id": "a", "answers": NOTHING_RIGHT, "session_state": huge}
        ),
    ]
    saved = client.post(PROGRESS, json={"state": largest})

    assert [response.status_code for response in refused] == [422] * 4
    assert client.get(PROGRESS, params={"learner_id": "big"}).json()["state"]["lessons"] == {}  # nothing stored
    assert saved.status_code == 200 and saved.json() == {
        "persisted": True,
        "state": largest,
        "journey": journey(largest),
    }


# ---------------------------------------------------------------------------------------------------------------
# Progress
# ---------------------------------------------------------------------------------------------------------------


def journey(state: dict[str, Any]) -> dict[str, Any]:
    """The journey a progress response sends with ``state`` (``state.course_journey``)."""
    return course_journey(LearnerCourseState.model_validate(state), COURSES).model_dump(mode="json")


def test_progress_is_stateless_without_a_store(client):
    state = started_state()
    fresh = LearnerCourseState().model_dump(mode="json")

    loaded = client.get(PROGRESS).json()
    assert loaded == {"persisted": False, "state": fresh, "journey": journey(fresh), "storage_backend": "none"}
    assert client.get(PROGRESS, params={"learner_id": " ana "}).json()["state"]["learner_id"] == "ana"
    assert client.post(PROGRESS, json={"state": state}).json() == {
        "persisted": False,
        "state": state,
        "journey": journey(state),
    }
    echoed = client.post(PROGRESS, json={"learner_id": "bo", "state": state}).json()
    assert echoed["state"] == {**state, "learner_id": "bo"}
    assert (
        client.post(PROGRESS, params={"learner_id": "cy"}, json={"state": state}).json()["state"]["learner_id"] == "cy"
    )
    body = {"learner_id": "bo", "state": state}
    assert client.post(PROGRESS, params={"learner_id": "cy"}, json=body).json()["state"]["learner_id"] == "bo"


@pytest.mark.parametrize(
    ("method", "kwargs"),
    [
        ("get", {"params": {"learner_id": ""}}),
        ("get", {"params": {"learner_id": "x" * 129}}),
        ("post", {"json": {"learner_id": "  ", "state": {}}}),
        ("post", {"json": {"state": {"schema_version": 0}}}),
        ("post", {"json": {"state": {}, "surprise": 1}}),
        ("post", {"json": {}}),
    ],
)
def test_progress_refuses_a_bad_learner_id_or_state(client, method, kwargs):
    assert getattr(client, method)(PROGRESS, **kwargs).status_code == 422


def test_progress_round_trips_through_the_store(tmp_path):
    settings = replace(OFFLINE, state_db_path=tmp_path / "state" / "progress.db")
    client = TestClient(create_app(settings, REPO_ROOT))
    state = started_state()

    saved = client.post(PROGRESS, json={"learner_id": "ana", "state": state}).json()

    ana = {**state, "learner_id": "ana"}
    assert saved == {"persisted": True, "state": ana, "journey": journey(ana)}
    assert client.get(PROGRESS, params={"learner_id": "ana"}).json() == {**saved, "storage_backend": "sqlite"}
    fresh = LearnerCourseState().model_dump(mode="json")
    loaded = client.get(PROGRESS).json()
    assert loaded == {"persisted": True, "state": fresh, "journey": journey(fresh), "storage_backend": "sqlite"}
    own = {**state, "learner_id": "zoe"}
    assert client.post(PROGRESS, json={"state": own}).json() == {
        "persisted": True,
        "state": own,
        "journey": journey(own),
    }
    assert client.get(PROGRESS, params={"learner_id": "zoe"}).json()["state"] == own


@pytest.mark.parametrize("path", ["directory", ":memory:"])
def test_an_unusable_store_is_a_503(tmp_path, path):
    settings = replace(OFFLINE, state_db_path=tmp_path if path == "directory" else Path(path))
    client = TestClient(create_app(settings, REPO_ROOT))

    for response in (client.get(PROGRESS), client.post(PROGRESS, json={"state": {}})):
        assert response.status_code == 503
        assert str(tmp_path) not in response.json()["detail"]


# ---------------------------------------------------------------------------------------------------------------
# Layering
# ---------------------------------------------------------------------------------------------------------------


WARM_UP_PROBE = """
import sys

import ragbot.server

print("pydantic_ai" in sys.modules)
from fastapi.testclient import TestClient

from ragbot.config import Settings

with TestClient(ragbot.server.create_app(Settings(offline=True), sys.argv[1])):
    print("ragbot.ai.agents" in sys.modules)  # no waiting for the index warm-up thread
"""


def test_the_server_imports_the_agents_at_startup_rather_than_at_import(tmp_path):
    # A fresh interpreter: this one imported the agents long ago. An empty corpus root keeps the index build trivial.
    run = subprocess.run(
        [sys.executable, "-c", WARM_UP_PROBE, str(tmp_path)],
        capture_output=True,
        text=True,
        cwd=REPO_ROOT,
        check=True,
        timeout=120,
    )

    # Importing the server loads no Pydantic AI. Startup imports the agents before the app serves a request: the
    # first turn need not, and no request imports Pydantic AI while a background thread does (its package imports
    # form a cycle: one of two concurrent importers could get a partially initialized module).
    assert run.stdout.split() == ["False", "True"]
