"""The course API's logic (SPEC 5.2): catalog and lesson payloads, the lesson-turn stream, mastery tests and
learner progress. ``ragbot.server`` keeps the HTTP layer only (request bodies, status codes, SSE framing) and calls
one ``CourseOrchestrator``.

``CourseOrchestrator(settings, corpus_root, *, retriever=None, model_overrides=None)``: ``retriever`` defaults to
``build_retriever(settings, corpus_root)`` (the local BM25 index offline, Pinecone live); the server passes the one
its chat stream uses, so the startup warm-up covers both. ``model_overrides`` maps an agent role ("tutor",
"widget", "assessment") to the Pydantic AI model to run instead of ``build_model(settings, role=...)`` (tests).

Decisions (the contract the web app builds on)
- Request bodies refuse unknown top-level keys (HTTP 422), so a client typo never passes silently; a course action's
  ``course_action`` payload is posted without its ``type`` key (request_simpler_widget's type is its turn action,
  still_confused, and its ``focus_concept`` the words that turn reads). The nested ``session_filters`` and
  ``history`` items are the chat stream's shapes, and ``session_state`` ignores keys it does not know
  (``LearnerCourseState``).
- The v1 turn route keeps no learner progress between requests: a turn takes the client's ``session_state`` (a
  fresh state when absent) and returns the state after it. The stores (``RAGBOT_STATE_DB``, or ``DATABASE_URL``
  live) are written by ``POST /api/course/progress`` and ``POST /api/course/preferences``, by the v2 lesson route
  ``POST /api/course/lessons/{lesson_id}/turn`` and by a grade. A lesson turn starts from the request's
  ``session_state``, else from the learner's stored state (a fresh one without a store), and saves the state it
  reaches under that learner once the answer is ready (``ragbot.server.resolve_request_learner_id``): the stored
  state is merged under a lock, so progress made while the tutor wrote is kept, and a
  store that fails then costs the save, not the answer (the turn goes on with the unsaved state). The orchestrator
  opens its store once and reuses it.
- HTTP status of a refused request (``CourseRequestError``): 404 for an unknown lesson or an unknown or expired
  assessment_id; 422 for an invalid request (a step the lesson does not have, the exam step as a turn's step, a
  user_message without a message, a widget_interaction without its event or naming another lesson or step, a
  session_filters.module that is not the lesson's course, a test graded for another lesson, a bad learner id);
  409 for a transition the lesson state does not allow, and for a test graded already with other answers; 503
  when the progress store cannot be used. Body shape errors are FastAPI's 422, among them a widget interaction
  outside the bounds of ``WidgetInteractionEvent``, text that is not valid Unicode, a learner state over the
  server's size bound, and a body of more JSON values than the server's bound; a body over its byte bound is a 413
  (``ragbot.server``: COURSE_BODY_MAX_VALUES, COURSE_BODY_MAX_BYTES).
- A turn is validated and its transition applied before the first frame, so a refused turn is an HTTP error, never
  an SSE ``error`` event. The transitions: start_step starts the lesson (idempotent) and focuses the step;
  user_message changes nothing (the step must be unlocked); widget_interaction records the interaction;
  advance_step needs the step to be the active one (a stale double click is a 409), completes it and moves on;
  remediate focuses a step the failed test flagged; still_confused (the "I don't understand" button) changes nothing,
  as user_message; welcome_lesson starts the lesson (idempotent) and teaches its active concept step (the first for a
  lesson not started), and is a 409 for a lesson the sequential journey keeps locked (``state.is_lesson_unlocked``:
  the previous lesson, or a course's previous course, not mastered) unless the state's ``unlock_all_mode`` is on.
  A welcome needs no ``step_id``; every other action names its step.
- The step a turn teaches is the request's step, except for advance_step: it teaches the step it moves to (as a
  start_step, or as a remediate while that step waits for review). Once no step is left (the final concept step,
  or the last step a failed test flagged) it recaps the step it completed, retrieving for the lesson's assessment
  topics, and its ``next_action_hint`` invites the Mastery Test whatever the model wrote.
- Turn retrieval: the taught step's retrieval_query (plus the learner's message or the interaction summary) over
  teaching material (LESSON_DOC_TYPES) in the lesson's course, of the step's preferred source kind, searched again
  without it when that yields fewer than MIN_STEP_CHUNKS; a request ``source_kind`` replaces the preference and is
  kept. When the step's widget shows evidence of one kind (a slide image for a SlideDeckViewer, a transcript for a
  LectureVideoCard) and no excerpt is of that kind, one more search for the step's retrieval query adds the best
  such excerpt (not when the request names a source kind). No excerpt at all is the refusal, with no model run: the
  REFUSAL answer and no sources, but a widgets surface for the step all the same.
- Every turn streams the same frames, in order (v2 SPEC 7.2): phase retrieving, reranking, generating; answer_delta
  ``{delta}`` (one or more, joining up to the answer's text: the tutor's pieces as it writes them); lesson_state (with
  the learner's ``journey``); answer (with ``confusion_detected``); sources; a2ui sources-surface; phase composing_ui;
  adaptive_widget (only when the turn adapts, below); a2ui widgets-surface (then the server's done). lesson_state
  is sent once the answer is ready, so a turn that fails (``event: error``) never moves the learner on.
- A confused learner gets a simpler widget (v2 SPEC 7.2): on still_confused, and whenever the tutor reports
  confusion or chooses a simpler widget (its AdaptiveConfusionCapability does so for a remediation, a confused
  phrase and a repeated question too). The turn's widgets surface then shows the directive's widget instead of the
  step's, composed like a step's own (the widget agent, its STRICT-valid surface checked to show that widget, else the
  builder), without the step's experiment. When the directive's widget is the step's own, or one the catalog lacks
  yet, the first of ADAPTIVE_FALLBACK_ANGLES whose widget can be drawn is shown instead, with that angle's directive:
  the surface always swaps. A request's ``shown_widgets`` (the widgets the learner has been shown on this step, least
  recently shown first; the client keeps the list) are passed over too, so repeated presses show a different widget
  each time; once every candidate has been shown the least recently shown comes again, never the one on screen. The
  ``adaptive_widget`` frame names the widget the learner was looking at (``previous_widget``: the last of
  ``shown_widgets``, else the step's widget) and the directive shown: its ``widget``, reason, simplification angle
  and focus concept. A refusal runs no tutor, so it never adapts.
- The widgets surface shows the taught step's widget, as ``offline_models.plan_widget`` plans it from the step and
  the excerpts: the step's target, with its preset. One case shows a documented stand-in instead: an evidence
  widget none of the excerpts can feed (the excerpt panel; without any excerpt, the formula card). The only such
  case on the committed corpus is a SlideDeckViewer: it shows the PNG of a slide (or image) excerpt, linked only
  where ``assets/`` is mounted; without one its slide steps show the excerpt panel with the slide's text. A quiz always has its
  evidence: when no excerpt holds a whole sentence to blank, it asks about the step's key takeaway. The surface is
  the widget agent's when it passes STRICT validation and shows the planned widget, else the deterministic
  ``build_widget_surface``'s, in both modes. A stand-in is always the builder's: the agent is asked for the step's
  target, so its surface could never be the stand-in, and no model runs for it. On a widget_interaction turn the
  calculator shows the values the learner shared (``seed_calculator``), not its preset's defaults.
- The step's guided experiment is offered only with the step's own widget, until the learner has done it, and not
  once the exam is next (``_offered_experiment``): for a stand-in, on the widget_interaction turn that reports it
  and the turns after it while the step is "interacted" (SPEC 7.1: the banner shows until then), and on the turn
  that reaches the Mastery Test, the tutor is not given it, the hint does not offer it and the widgets surface does
  not show it. The lesson_state frame's ``guided_experiment`` is the experiment the turn offers while the step it
  teaches is the active one, else None (a turn about another step does not offer the active step's). The turn that
  reaches the Mastery Test ends its answer with MASTERY_TEST_INVITATION (unless the tutor's text names the Mastery
  Test already).
- Mastery tests: generating one with a ``session_state`` whose exam is still locked is a 409; without one it is a
  stateless preview. The writer gets two excerpts per concept step and the keyed post-class items (``is_keyed``: a
  self-contained prompt, two or more options, a known answer) of the blueprint's sessions. Each test gets an
  assessment_id of its own, the lesson id and a random hex id (nothing in it derives from the test's content, which
  holds the answer key), and is kept, answer keys included, for grading: with a progress store in its
  ``course_assessments`` table, for the request's learner (any server instance can grade it; another learner's id
  is an unknown id; bounded by a TTL and a cap per learner), else in a bounded in-memory LRU (256 tests). With a
  store, a request without ``session_state`` starts from the learner's stored state (409 while its exam is locked). The
  response never carries an answer key: ``assessment`` drops correct_option_id, expected_numeric and explanation
  (tolerance_pct stays: it tells the learner how exact a numeric answer must be), and the LessonAssessmentCard has
  no prop for one. ``postclass_sourced_count`` counts the questions that cite a post-class item's chunk. A mastery
  test is open book: it reuses keyed post-class items word for word, and the free-form chat (``/api/chat/stream``)
  searches every document type, the post-class solutions among them, so the UI must not present it as closed book.
- Grading reveals the keys (``AssessmentResult``) and records the attempt on the posted state, which must have its
  exam unlocked (409 otherwise). Without a ``session_state`` the attempt is recorded on a fresh state walked
  through every concept step. A submission has at least one answer (an empty one is FastAPI's 422). A test is
  graded once: the same request again (a retry: the same answers and state) gets the same response, and any other
  submission for that assessment_id is a 409, since its keys are known by then: a retake needs a new test. A
  refused grade (404, 409, 422) does not use the test up. With a progress store the graded state is saved under the
  request's learner in one transaction with marking the test graded and recording permanent history, before the
  response (``persisted`` true; a store failure is a 503 and saves nothing). The same answers again get the stored
  result without a second attempt, whatever state they post. The
  response also carries the state's ``journey``. A failed test's remediation summary asks the learner to
  redo a step's experiment only when its turns offer it (``hidden_experiments``): for a stand-in it points to the
  step's widget instead.
- Progress: GET answers ``persisted`` true with the stored state when a store is configured, else false with a
  fresh state; POST saves the state under ``learner_id`` (the body's, else the query parameter's, else the state's
  own) when a store is configured, else echoes it. The state returned always carries that learner id. Both send the
  state's ``journey`` (``state.course_journey``: every course and lesson in order, open or locked); GET also the
  ``storage_backend`` ("sqlite", "postgres" or "none"). ``GET /api/course/journey`` answers as GET progress does.
  ``POST /api/course/preferences`` sets ``unlock_all_mode`` on the posted ``session_state``, else on the stored
  state, and saves it as POST progress does.
- Provider failures (a missing key, Pinecone or LithosAI down) are the chat stream's ``AskError`` and
  ``MissingKeyError``: an ``error`` event inside a turn stream, an HTTP 503 (502 for other ask errors) from the
  JSON endpoints.

Importing this module loads no Pydantic AI: the agents, the model factory and the offline models are imported where
they run, as ``ragbot.server`` and the composer do.
"""

from __future__ import annotations

import asyncio
import contextvars
import copy
import dataclasses
import hashlib
import itertools
import json
import logging
import math
import re
import sqlite3
import threading
import uuid
from collections import OrderedDict
from collections.abc import AsyncGenerator, Generator, Iterator, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib import aclosing, closing, contextmanager, suppress
from dataclasses import dataclass
from os import PathLike
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, Any, cast

import logfire
from pydantic import StringConstraints

from ragbot.a2ui_composer import build_sources_surface, validate_messages
from ragbot.a2ui_contract import (
    CUSTOM_CATALOG_ID,
    PROTOCOL_VERSION,
    SOURCES_SURFACE_ID,
    WIDGET_NAMES,
    WIDGETS_SURFACE_ID,
)
from ragbot.ai.deps import AssessmentDeps, TutorDeps, WidgetDeps, lesson_step_context, widget_target
from ragbot.ai.schemas import (
    AdaptiveWidgetDirective,
    AdaptiveWidgetName,
    GeneratedAssessment,
    ModelRole,
    SimplificationAngle,
)
from ragbot.answer import (
    EMPTY_LOCAL_CORPUS_MESSAGE,
    PROMPT_VERSION,
    REFUSAL,
    Answer,
    AnswerTrace,
    AskError,
    IndexNotReadyError,
    RetrievedChunk,
    Turn,
    Usage,
    _agent_usage,
    supporting_images,
)
from ragbot.config import DEFAULT_CANDIDATES, DEFAULT_TOP_N, REPO_ROOT, MissingKeyError, Settings
from ragbot.corpus_index import ModuleFacet, canonical_module, load_corpus_index
from ragbot.course import catalog, postclass_loader
from ragbot.course.assessment_bank import apply_guided_assessment_case, build_verified_assessment
from ragbot.course.guided_cases import CLINIC_INVOICE_STEP_ID, guided_case_for
from ragbot.course.guided_exercise import guided_surface, reviewed_interaction
from ragbot.course.models import (
    CALCULATOR_WIDGET,
    DEFAULT_LEARNER_ID,
    LESSON_DOC_TYPES,
    AssessmentAnswer,
    AssessmentResult,
    AssessmentSubmission,
    ConceptStepSpec,
    CourseSpec,
    CourseTrackSpec,
    LearnerCourseState,
    LearnerProfile,
    LessonSpec,
    PostClassQuestionItem,
    TurnAction,
    WidgetInteractionEvent,
)
from ragbot.course.spaced_review import select_warmup_questions
from ragbot.course.state import (
    IllegalTransitionError,
    LessonStateError,
    activate_step,
    advance_step,
    apply_assessment_result,
    complete_detour,
    course_journey,
    grade_assessment,
    is_lesson_unlocked,
    lesson_progress,
    lesson_view,
    record_interaction,
    record_step_check,
    remediate,
    set_unlock_all_mode,
    set_world_context,
    start_detour,
    start_lesson,
)
from ragbot.course.storage import (
    ASSESSMENT_REPLACEMENT_PREFIX,
    AssessmentReplacementConflict,
    ProgressStore,
    ProgressStoreUnavailable,
    learner_key,
    open_state_store,
)
from ragbot.dto import answer_event, chunk_dto, sources_event
from ragbot.filters import MODULE_MAP, SourceKind
from ragbot.observability import (
    ADAPTIVE_WIDGET_SPAN,
    COURSE_ASSESSMENT_GENERATE_SPAN,
    COURSE_ASSESSMENT_GRADE_SPAN,
    COURSE_JOURNEY_SPAN,
    COURSE_TURN_SPAN,
    adaptive_widget_attributes,
    assessment_generate_attributes,
    assessment_grade_attributes,
    backend_mode,
    course_turn_attributes,
)
from ragbot.retrieval import LocalCorpusRetriever, RetrievalResult, Retriever, build_retriever, scoped
from ragbot.retrieval.base import chunk_session_key, session_base

if TYPE_CHECKING:
    from pydantic_ai.models import Model

    from ragbot.ai.agents import TutorStreamEvent, TutorTurn
    from ragbot.ai.offline_models import WidgetRequest
    from ragbot.ai.provider import ModelPool

ASSESSMENT_CACHE_SIZE = 256  # generated mastery tests kept for grading, least recently used out first
MIN_STEP_CHUNKS = 3  # fewer excerpts of the step's preferred source kind: search every kind
LESSON_SEARCH_POOL = 8  # initial search pool fetched before soft session boost and score pruning
LESSON_TOP_N = 4  # maximum teaching excerpts passed to the tutor and widget for one lesson turn
MIN_LESSON_CHUNKS = 2  # minimum excerpts kept when the search returned enough (never over-prune below 2)
SESSION_EXACT_BOOST = 1.25  # soft boost for a chunk matching the step's canonical preferred session
SESSION_BASE_BOOST = 1.15  # soft boost for a chunk matching the preferred session's base number ("2" vs "2A")
USER_MESSAGE_SESSION_EXACT_BOOST = 1.15  # gentle preferred-session tie-breaker on learner follow-up questions
USER_MESSAGE_SESSION_BASE_BOOST = 1.08  # gentle base-session tie-breaker on learner follow-up questions
LESSON_MIN_RELATIVE_SCORE = 0.33  # prune tail chunks below this fraction of the top boosted score
PINECONE_MIN_RERANK_SCORE = 0.15  # absolute floor on Pinecone bge-reranker-v2-m3 scores (in [0, 1])
MIN_SUBSTANTIVE_QUERY_TOKENS = 2  # learner questions with >=2 content tokens search directly without step bag
ASSESSMENT_EXCERPTS_PER_STEP = 2  # teaching excerpts per concept step a mastery test is written from
INTERACTION_SUMMARY_MAX_CHARS = 2000  # as long as a chat question
LESSON_REFUSAL_HINT = "Try the hands-on activity, or ask about this step in other words."
LESSON_REFUSAL_HINT_WITHOUT_EXPERIMENT = "Ask about this step in other words."
MASTERY_TEST_HINT = "Every concept is complete. Take the Mastery Test next."
MASTERY_TEST_INVITATION = MASTERY_TEST_HINT  # ends the answer once the exam is next
ANSWER_KEY_FIELDS = frozenset({"correct_option_id", "expected_numeric", "explanation"})
# The simplification angles a confused learner's widget is chosen by, in order, when the adaptive directive's widget
# cannot be shown: it is the step's own widget, one the learner has been shown on this step already, or one the
# excerpts cannot feed (``_adaptive_plan``). All five angles; the first three are the order used before the learner
# has seen any. A formula card and a comparison table always plan as themselves, so one of them differs from the step's.
ADAPTIVE_FALLBACK_ANGLES: tuple[SimplificationAngle, ...] = (
    "analogy_map",
    "formula_parts",
    "concrete_numbers",
    "visual_distribution",
    "growth_curve",
)
EVIDENCE_CANDIDATES = 3  # excerpts looked at, per source kind, for the evidence a step's widget shows
MODEL_TRIGGER = "model"  # the adaptive span's trigger when the tutor, not a fixed rule, found the learner confused
ASSESSMENT_WIDGET = catalog.EXAM_WIDGET
MIN_KEYED_OPTIONS = 2
# A post-class prompt that leans on another question of its test ("the bond described above", "the gamble described
# in the previous question", "the investment described in problem 2") cannot stand alone in a mastery test.
CROSS_REFERENCE = re.compile(
    r"\b(?:described above|(?:previous|prior|preceding) (?:question|problem)|(?:in|from) problem \d+)\b", re.I
)

logger = logging.getLogger("ragbot.course")

Event = tuple[str, dict[str, Any]]


class CourseRequestError(Exception):
    """A course request refused before any work is done. ``status_code`` is its HTTP status (module docstring);
    ``detail`` is the message for the client."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class CourseWidgetInteraction(WidgetInteractionEvent):
    """A turn's widget interaction: a WidgetInteractionEvent (SPEC 4.3) that may also name the lesson and step it
    was reported from; when it names them they must be the turn's own (HTTP 422)."""

    summary: Annotated[str, StringConstraints(max_length=INTERACTION_SUMMARY_MAX_CHARS)]
    lesson_id: str | None = None
    step_id: str | None = None

    def event(self) -> WidgetInteractionEvent:
        """The plain WidgetInteractionEvent, for the state machine and the tutor."""
        return WidgetInteractionEvent.model_validate(self.model_dump(exclude={"lesson_id", "step_id"}))


@dataclass(frozen=True)
class TurnRequest:
    """One lesson turn as the HTTP layer parsed it (``ragbot.server.CourseTurnRequest`` or ``LessonTurnRequest``).
    ``step_id`` may be None only for welcome_lesson. ``focus_concept`` is what a still_confused turn reads as the
    learner's words (the concept a request_simpler_widget action names). ``history`` is already cut to the turns the
    tutor sees; ``module`` and ``source_kind`` are the request's session filters. ``learner_id`` is set by the v2
    lesson route only: the learner whose stored progress a turn without ``session_state`` starts from, and whose
    progress the turn saves when a progress store is configured. ``shown_widgets`` names the catalog widgets the
    learner has been shown on this step in this visit, least recently shown first (the client keeps the list): a
    turn that adapts shows another one."""

    lesson_id: str
    step_id: str | None
    action: TurnAction
    message: str | None = None
    widget_interaction: CourseWidgetInteraction | None = None
    focus_concept: str | None = None
    session_state: LearnerCourseState | None = None
    history: tuple[Turn, ...] = ()
    module: str | None = None
    source_kind: SourceKind | None = None
    learner_id: str | None = None
    shown_widgets: tuple[str, ...] = ()


@dataclass(frozen=True)
class PreparedTurn:
    """A validated turn with its transition applied: everything the stream needs, nothing streamed yet.

    ``step`` is the request's step (a welcome's: the step it teaches); ``focus`` the step the turn teaches, with
    ``tutor_action`` as the tutor sees it; ``exam_ready`` says advance_step completed the final step (the answer
    invites the Mastery Test). ``confusion_trigger`` is what shows the learner is confused before any model runs
    (``ragbot.ai.capabilities.detect_confusion``: the "I don't understand" button, a remediation, a confused phrase, a
    repeated question), else None. ``store`` and ``learner_id`` are where the turn saves the state it reaches (the v2
    lesson route, with a progress store), else None. ``shown_widgets`` is the request's (``TurnRequest``)."""

    lesson: LessonSpec
    step: ConceptStepSpec
    action: TurnAction
    message: str
    interaction: WidgetInteractionEvent | None
    history: tuple[Turn, ...]
    source_kind: SourceKind | None
    state: LearnerCourseState
    focus: ConceptStepSpec
    tutor_action: TurnAction
    exam_ready: bool
    confusion_trigger: str | None = None
    store: ProgressStore | None = None
    learner_id: str | None = None
    shown_widgets: tuple[str, ...] = ()
    diagnosis: dict[str, Any] | None = None
    warmup_questions: tuple[dict[str, Any], ...] = ()
    detour_focus_step: ConceptStepSpec | None = None


@dataclass(frozen=True)
class WidgetPlan:
    """The widget a turn shows for its step (``offline_models.plan_widget``): the catalog widget, its calculator
    preset, and whether it stands in for the step's target (the catalog lacks the target, or the excerpts lack the
    evidence it shows, such as a slide image)."""

    widget: str
    preset: str | None
    stand_in: bool


@dataclass(frozen=True)
class LessonRetriever:
    """The tutor's own lookups in a lesson turn: held to the turn's filters (``retrieval.scoped``) and to teaching
    material (LESSON_DOC_TYPES), so a supplementary excerpt is never an annual report or a post-class test."""

    retriever: Retriever
    scope: Mapping[str, str | Sequence[str]]

    def search(
        self,
        query: str,
        *,
        session_filters: Mapping[str, str | Sequence[str]] | None = None,
        doc_types: Sequence[str] | None = None,
        candidates: int = DEFAULT_CANDIDATES,
        top_n: int = DEFAULT_TOP_N,
    ) -> RetrievalResult:
        requested = LESSON_DOC_TYPES if doc_types is None else (doc_types,) if isinstance(doc_types, str) else doc_types
        allowed = tuple(kind for kind in requested if kind in LESSON_DOC_TYPES)  # () allows nothing
        return scoped(self.retriever, self.scope).search(
            query, session_filters=session_filters, doc_types=allowed, candidates=candidates, top_n=top_n
        )


class AssessmentCache:
    """Generated mastery tests, answer keys included, by assessment_id: thread-safe and bounded; the least recently
    used test goes first. Each test remembers the submission it was graded with (a digest): a test is graded once."""

    def __init__(self, maxsize: int = ASSESSMENT_CACHE_SIZE) -> None:
        self._maxsize = maxsize
        self._tests: OrderedDict[str, GeneratedAssessment] = OrderedDict()
        self._graded: dict[str, str] = {}
        self._lock = threading.Lock()

    def put(self, assessment: GeneratedAssessment, replaces_assessment_id: str | None = None) -> None:
        with self._lock:
            if replaces_assessment_id is not None:
                if replaces_assessment_id not in self._tests or replaces_assessment_id in self._graded:
                    raise AssessmentReplacementConflict
                self._graded[replaces_assessment_id] = ASSESSMENT_REPLACEMENT_PREFIX + assessment.assessment_id
            self._tests[assessment.assessment_id] = assessment
            self._tests.move_to_end(assessment.assessment_id)
            while len(self._tests) > self._maxsize:
                evicted, _ = self._tests.popitem(last=False)
                self._graded.pop(evicted, None)

    def get(self, assessment_id: str) -> GeneratedAssessment | None:
        with self._lock:
            assessment = self._tests.get(assessment_id)
            if assessment is not None:
                self._tests.move_to_end(assessment_id)
            return assessment

    def graded_with(self, assessment_id: str) -> str | None:
        """The digest of the submission the test was graded with, or None while it is ungraded (or unknown)."""
        with self._lock:
            return self._graded.get(assessment_id)

    def mark_graded(self, assessment_id: str, submission: str) -> str | None:
        """Record that the test was graded with ``submission`` (a digest), unless it was graded already. Returns the
        digest it is graded with (another submission's when that came first), or None when it is no longer cached."""
        with self._lock:
            if assessment_id not in self._tests:
                return None
            return self._graded.setdefault(assessment_id, submission)

    def __len__(self) -> int:
        with self._lock:
            return len(self._tests)


@dataclass(frozen=True)
class _Reply:
    """The tutor's reply to a turn, or the refusal when nothing was retrieved (no model runs: nothing is detected).
    ``directive`` is the simpler widget a confused learner gets instead of the step's (v2 SPEC 7.2), else None. The
    tutor's AdaptiveConfusionCapability sets it whenever the turn shows confusion (the "I don't understand" button,
    a remediation, a confused phrase, a repeated question) or the tutor finds the learner confused or chooses a
    simpler widget itself: never the step's own widget."""

    text: str
    used: tuple[int, ...]
    usage: Usage
    model: str
    key_takeaway: str
    next_action_hint: str
    ready_to_advance: bool
    directive: AdaptiveWidgetDirective | None = None


class CourseOrchestrator:
    """Everything behind the nine ``/api/course/*`` routes (module docstring). Thread-safe: the catalog payload and
    the corpus counts are built once under a lock, and the assessment cache locks itself."""

    def __init__(
        self,
        settings: Settings,
        corpus_root: str | PathLike[str] = REPO_ROOT,
        *,
        retriever: Retriever | None = None,
        model_overrides: Mapping[str, Model] | None = None,
        model_pool: ModelPool | None = None,
    ) -> None:
        self.settings = settings
        self.corpus_root = Path(corpus_root)
        self.retriever: Retriever = retriever if retriever is not None else build_retriever(settings, corpus_root)
        self.model_overrides: dict[str, Model] = dict(model_overrides or {})
        self.model_pool: ModelPool | None = model_pool
        self.assessments = AssessmentCache()
        self._lock = threading.RLock()
        self._counts: dict[str, int] | None = None
        self._kinds: dict[str, frozenset[str]] | None = None
        self._catalog: dict[str, Any] | None = None
        self._store_cache: ProgressStore | None = None
        self._store_named: tuple[Any, ...] | None = None  # the settings the cached store was opened for

    # -----------------------------------------------------------------------------------------------------------
    # Catalog and lessons
    # -----------------------------------------------------------------------------------------------------------

    def corpus_counts(self) -> dict[str, int]:
        """Chunks per corpus module (every MODULE_MAP slug), from the committed corpus, never Pinecone: the local
        index's counts when this orchestrator searches it, else the counts of ``prepared/`` (``corpus_index``)."""
        with self._lock:
            if self._counts is None:
                if isinstance(self.retriever, LocalCorpusRetriever):
                    counts = self.retriever.module_counts()
                else:
                    counts = {facet.slug: facet.total_chunks for facet in load_corpus_index(self.corpus_root).modules}
                self._counts = {slug: int(counts.get(slug, 0)) for slug in MODULE_MAP}
            return dict(self._counts)

    def course_chunk_count(self, course: CourseSpec) -> int:
        """The chunks a course teaches from: the sum over its corpus modules (``CourseSpec.corpus_modules``)."""
        counts = self.corpus_counts()
        return sum(counts[module] for module in course.corpus_modules)

    def source_kinds(self, course_slug: str) -> frozenset[str]:
        """The source kinds (slide, transcript, image) the course's committed corpus holds (``corpus_index``), over
        every corpus module the course unifies: the evidence an evidence widget can show when a turn retrieves it."""
        with self._lock:
            if self._kinds is None:
                self._kinds = {facet.slug: _facet_kinds(facet) for facet in load_corpus_index(self.corpus_root).modules}
            modules = catalog.get_course(course_slug).corpus_modules
            return frozenset().union(*(self._kinds.get(module, frozenset()) for module in modules))

    def hidden_experiments(self, lesson: LessonSpec) -> frozenset[str]:
        """The concept steps whose guided experiment no turn offers, whatever it retrieves: their widget stands in for
        a target no widget builder makes (``resolve_widget``), or is an evidence widget the course cannot feed at all
        (``offline_models.evidence_available``, from the course's ``source_kinds`` and corpus modules: a
        SlideDeckViewer of a course without one linked slide PNG)."""
        from ragbot.ai.offline_models import evidence_available, resolve_widget

        kinds = self.source_kinds(lesson.course_slug)
        modules = catalog.get_course(lesson.course_slug).corpus_modules
        hidden = set()
        for step in lesson.steps:
            widget, _preset, stand_in = resolve_widget(_widget_request(step, "", "", (), None))
            if stand_in or not evidence_available(widget, kinds, modules, corpus_root=self.corpus_root):
                hidden.add(step.id)
        return frozenset(hidden)

    def catalog_payload(self) -> dict[str, Any]:
        """``GET /api/course/catalog``: tracks, courses with their lessons' previews, totals, corpus counts and the
        run mode. Built once and cached: the caller must not change it."""
        with self._lock:
            if self._catalog is None:
                self._catalog = {
                    "tracks": [_track_entry(track) for track in catalog.TRACKS],
                    "courses": [self._course_entry(course) for course in catalog.COURSES],
                    "total_lessons": catalog.total_lessons(),
                    "total_steps": catalog.total_steps(),
                    "corpus_counts_by_module": self.corpus_counts(),
                    "mode": backend_mode(self.settings),
                }
            return self._catalog

    def lesson_payload(self, lesson_id: str) -> dict[str, Any]:
        """``GET /api/course/lessons/{lesson_id}``: the full lesson blueprint, its course and track, the course's
        corpus chunk count, its post-class question availability and its neighbours in catalog order."""
        lesson = _lesson(lesson_id)
        course = catalog.course_for_lesson(lesson.id)
        items = self._session_items(lesson)
        keyed = [item for item in items if is_keyed(item)]
        return {
            "lesson": lesson.model_dump(mode="json"),
            "course": _course_summary(course),
            "track": _track_entry(catalog.track_for_course(course.slug)),
            "corpus_chunk_count": self.course_chunk_count(course),
            "postclass": {
                "available": bool(keyed),
                "item_count": len(items),
                "keyed_item_count": len(keyed),
                "sessions": list(lesson.assessment.postclass_sessions),
            },
            "previous_lesson_id": catalog.previous_lesson_id(lesson.id),
            "next_lesson_id": catalog.next_lesson_id(lesson.id),
        }

    def _course_entry(self, course: CourseSpec) -> dict[str, Any]:
        lessons = [_lesson_entry(lesson, has_postclass=bool(self._keyed_items(lesson))) for lesson in course.lessons]
        return {**_course_fields(course), "lessons": lessons}

    def _session_items(self, lesson: LessonSpec) -> tuple[PostClassQuestionItem, ...]:
        """The post-class items of the sessions the lesson's blueprint names (none when it names none)."""
        sessions = lesson.assessment.postclass_sessions
        if not sessions:
            return ()
        return postclass_loader.items_for_course(lesson.course_slug, sessions, self.corpus_root)

    def _keyed_items(self, lesson: LessonSpec) -> tuple[PostClassQuestionItem, ...]:
        return tuple(item for item in self._session_items(lesson) if is_keyed(item))

    # -----------------------------------------------------------------------------------------------------------
    # Lesson turns
    # -----------------------------------------------------------------------------------------------------------

    def prepare_turn(self, request: TurnRequest) -> PreparedTurn:
        """Validate a turn and apply its transition (module docstring). Raises CourseRequestError (404, 409, 422;
        503 when the v2 route's progress store cannot be read)."""
        lesson = _lesson(request.lesson_id)
        welcome = request.action == "welcome_lesson"
        if request.step_id is None and not welcome:
            raise CourseRequestError(422, f"a {request.action} turn needs a step_id")
        named = _concept_step(lesson, request.step_id) if request.step_id is not None else None
        if request.module is not None and request.module != lesson.course_slug:
            raise CourseRequestError(
                422,
                f"session_filters.module must be the lesson's course {lesson.course_slug!r}, not {request.module!r}",
            )
        message = _turn_words(request)
        if request.action == "user_message" and not message:
            raise CourseRequestError(422, "a user_message turn needs a non-blank message")
        key = _learner(request.learner_id) if request.learner_id is not None else None
        store = self._store() if key is not None else None
        state = request.session_state
        if state is None and store is not None and key is not None:
            with _store_errors():
                state = store.load(key)
        state = state if state is not None else LearnerCourseState(learner_id=key or DEFAULT_LEARNER_ID)
        warmup_questions: tuple[dict[str, Any], ...] = ()
        detour_focus_step: ConceptStepSpec | None = None
        diagnosis: dict[str, Any] | None = None
        if welcome:
            unlocked, reason = is_lesson_unlocked(state, lesson, catalog.COURSES)
            if not unlocked:
                raise CourseRequestError(409, f"lesson {lesson.id} is locked. {reason}")
            updated = start_lesson(state, lesson)
            step = focus = _welcome_step(updated, lesson)
            interaction, tutor_action, exam_ready = None, request.action, False
            if lesson.order >= 2 and not lesson_progress(updated, lesson).warmup_completed:
                warmup_questions = tuple(select_warmup_questions(updated, lesson, count=2))
        else:
            assert named is not None  # every action but welcome_lesson names its step (checked above)
            step = named
            interaction = _interaction(request, lesson, step) if request.action == "widget_interaction" else None
            with _transition_errors():
                updated = _transition(state, lesson, step, request.action, interaction)
            updated, diagnosis, detour_focus_step = _resolve_detour_and_diagnosis(
                updated, lesson, step, request.action, message, interaction
            )
            focus, tutor_action, exam_ready = _taught_step(updated, lesson, step, request.action)
        trigger = _confusion_trigger(updated, lesson, focus, tutor_action, message, interaction, request.history)
        return PreparedTurn(
            lesson=lesson,
            step=step,
            action=request.action,
            message=message,
            interaction=interaction,
            history=request.history,
            source_kind=request.source_kind,
            state=updated,
            focus=focus,
            tutor_action=tutor_action,
            exam_ready=exam_ready,
            confusion_trigger=trigger,
            store=store,
            learner_id=key if store is not None else None,
            shown_widgets=request.shown_widgets,
            diagnosis=diagnosis,
            warmup_questions=warmup_questions,
            detour_focus_step=detour_focus_step,
        )

    def turn_events(self, turn: PreparedTurn) -> Generator[Event, None, None]:
        """The frames of one prepared turn, in stream order, as (event, data) pairs; blocking (retrieval and model
        runs), for synchronous callers and tests. Raises the errors the chat stream reports."""
        lesson = turn.lesson
        attributes: dict[str, Any] = course_turn_attributes(
            course_slug=lesson.course_slug,
            lesson_id=lesson.id,
            step_id=turn.step.id,
            action=turn.action,
            mode=backend_mode(self.settings),
            has_widget_interaction=turn.interaction is not None,
        )
        with logfire.span(COURSE_TURN_SPAN, **attributes) as span:
            yield "phase", {"phase": "retrieving"}
            query = _turn_query(turn)
            chunks, filters = self._retrieve_with_reviewed_fallback(turn, query)
            yield "phase", {"phase": "reranking"}  # the retriever's order is final (live: it reranked already)
            yield "phase", {"phase": "generating"}
            plan = (
                WidgetPlan("PredictCheckCard", None, False)
                if turn.warmup_questions
                else _widget_plan(turn.focus, chunks)
            )
            experiment = _offered_experiment(turn, plan)
            reply = yield from self._streamed_reply(turn, chunks, filters, experiment)
            refusal = reply.text == REFUSAL
            directive = reply.directive  # the simpler/diagnostic widget of a confused learner: never on a refusal
            if directive is not None or turn.warmup_questions:
                experiment = None
            answer = Answer(
                text=reply.text,
                images=supporting_images(chunks, reply.used),
                prompt_version=PROMPT_VERSION,
                model=reply.model,
                chunks=list(chunks),
            )
            trace = AnswerTrace(answer=answer, used_indices=reply.used, usage=reply.usage, search_query=query)
            try:
                state = self._saved_state(turn)  # once the answer is ready: a failed turn never moves the learner on
            except CourseRequestError:  # the store failed (logged): the answer is written, so the turn goes on
                logger.warning("Course progress was not saved for this turn; it goes on with the unsaved state")
                state = turn.state
            yield (
                "lesson_state",
                lesson_state_payload(state, lesson, focus_step_id=turn.focus.id, experiment=experiment),
            )
            yield (
                "answer",
                {
                    **answer_event(trace),
                    "key_takeaway": reply.key_takeaway,
                    # The state knows what comes next: after the final concept step it is the Mastery Test.
                    "next_action_hint": MASTERY_TEST_HINT if turn.exam_ready else reply.next_action_hint,
                    "ready_to_advance": reply.ready_to_advance,
                    "confusion_detected": directive is not None,
                },
            )
            yield "sources", sources_event(trace)
            yield (
                "a2ui",
                {
                    "surfaceId": SOURCES_SURFACE_ID,
                    "messages": build_sources_surface(answer, reply.used, corpus_root=self.corpus_root),
                },
            )
            yield "phase", {"phase": "composing_ui"}
            question = _widget_question(turn)
            if turn.warmup_questions:
                messages, widget, built = self._step_widget(
                    turn.focus,
                    question,
                    answer.text,
                    chunks,
                    plan,
                    None,
                    refusal=False,
                    target=("PredictCheckCard", None),
                    world_context=turn.state.world_context,
                    diagnosis=turn.diagnosis,
                    warmup_questions=turn.warmup_questions,
                )
            elif directive is None:
                messages, widget, built = self._step_widget(
                    turn.focus,
                    question,
                    answer.text,
                    chunks,
                    plan,
                    experiment,
                    refusal=refusal,
                    world_context=turn.state.world_context,
                    diagnosis=turn.diagnosis,
                )
            else:
                messages, shown, built = self._adaptive_widget(turn, directive, question, answer.text, chunks, plan)
                widget = shown.widget
                yield "adaptive_widget", _adaptive_event_payload(shown, turn, plan.widget)
            messages = seed_calculator(messages, turn.interaction)
            messages = self._guided_surface(turn, messages, chunks, adapted=directive is not None)
            span.set_attributes(
                {"widget": widget, "widget.fallback": built, "refusal": refusal, "adaptive": directive is not None}
            )
            yield "a2ui", {"surfaceId": WIDGETS_SURFACE_ID, "messages": messages}

    async def aturn_events(self, turn: PreparedTurn) -> AsyncGenerator[Event, None]:
        """Native async stream of one prepared turn directly on the event loop: offloads blocking retrieval/state
        calls via ``asyncio.to_thread``, streams the tutor via ``stream_tutor_turn``, and composes widgets via
        ``arun_widget_composition``. When ``settings.parallel_widgets`` is enabled, launches speculative step widget
        composition as an ``asyncio.Task`` that is cancelled cleanly in ``finally`` on disconnect, refusal, or
        dynamic confusion."""
        lesson = turn.lesson
        attributes: dict[str, Any] = course_turn_attributes(
            course_slug=lesson.course_slug,
            lesson_id=lesson.id,
            step_id=turn.step.id,
            action=turn.action,
            mode=backend_mode(self.settings),
            has_widget_interaction=turn.interaction is not None,
        )
        speculative_task: asyncio.Task[tuple[list[dict[str, Any]], str, bool]] | None = None
        with logfire.span(COURSE_TURN_SPAN, **attributes) as span:
            try:
                yield "phase", {"phase": "retrieving"}
                query = _turn_query(turn)
                chunks, filters = await asyncio.to_thread(self._retrieve_with_reviewed_fallback, turn, query)
                yield "phase", {"phase": "reranking"}
                yield "phase", {"phase": "generating"}
                plan = (
                    WidgetPlan("PredictCheckCard", None, False)
                    if turn.warmup_questions
                    else await asyncio.to_thread(_widget_plan, turn.focus, chunks)
                )
                experiment = _offered_experiment(turn, plan)
                question = _widget_question(turn)
                if (
                    self.settings.parallel_widgets
                    and chunks
                    and turn.confusion_trigger is None
                    and not plan.stand_in
                    and not turn.warmup_questions
                    and turn.diagnosis is None
                ):
                    speculative_task = asyncio.create_task(
                        self._astep_widget(
                            turn.focus,
                            question,
                            turn.focus.key_takeaway or turn.focus.learning_objective,
                            chunks,
                            plan,
                            experiment,
                            refusal=False,
                            world_context=turn.state.world_context,
                        )
                    )
                reply: _Reply | None = None
                async with aclosing(self._astreamed_reply(turn, chunks, filters, experiment)) as stream:
                    async for item in stream:
                        if isinstance(item, _Reply):
                            reply = item
                        else:
                            yield item
                assert reply is not None, "stream_tutor_turn ends with the validated turn"
                refusal = reply.text == REFUSAL
                directive = reply.directive
                if directive is not None or turn.warmup_questions:
                    experiment = None
                if speculative_task is not None and (refusal or directive is not None):
                    await _cancel_task(speculative_task)
                    speculative_task = None
                answer = Answer(
                    text=reply.text,
                    images=supporting_images(chunks, reply.used),
                    prompt_version=PROMPT_VERSION,
                    model=reply.model,
                    chunks=list(chunks),
                )
                trace = AnswerTrace(answer=answer, used_indices=reply.used, usage=reply.usage, search_query=query)
                try:
                    state = await asyncio.to_thread(self._saved_state, turn)
                except CourseRequestError:
                    logger.warning("Course progress was not saved for this turn; it goes on with the unsaved state")
                    state = turn.state
                yield (
                    "lesson_state",
                    lesson_state_payload(state, lesson, focus_step_id=turn.focus.id, experiment=experiment),
                )
                yield (
                    "answer",
                    {
                        **answer_event(trace),
                        "key_takeaway": reply.key_takeaway,
                        "next_action_hint": MASTERY_TEST_HINT if turn.exam_ready else reply.next_action_hint,
                        "ready_to_advance": reply.ready_to_advance,
                        "confusion_detected": directive is not None,
                    },
                )
                yield "sources", sources_event(trace)
                sources_messages = await asyncio.to_thread(
                    build_sources_surface, answer, reply.used, corpus_root=self.corpus_root
                )
                yield "a2ui", {"surfaceId": SOURCES_SURFACE_ID, "messages": sources_messages}
                yield "phase", {"phase": "composing_ui"}
                if turn.warmup_questions:
                    messages, widget, built = await self._astep_widget(
                        turn.focus,
                        question,
                        answer.text,
                        chunks,
                        plan,
                        None,
                        refusal=False,
                        target=("PredictCheckCard", None),
                        world_context=turn.state.world_context,
                        diagnosis=turn.diagnosis,
                        warmup_questions=turn.warmup_questions,
                    )
                elif directive is None:
                    if speculative_task is not None:
                        messages, widget, built = await speculative_task
                        speculative_task = None
                    else:
                        messages, widget, built = await self._astep_widget(
                            turn.focus,
                            question,
                            answer.text,
                            chunks,
                            plan,
                            experiment,
                            refusal=refusal,
                            world_context=turn.state.world_context,
                            diagnosis=turn.diagnosis,
                        )
                else:
                    messages, shown, built = await self._aadaptive_widget(
                        turn, directive, question, answer.text, chunks, plan
                    )
                    widget = shown.widget
                    yield "adaptive_widget", _adaptive_event_payload(shown, turn, plan.widget)
                messages = seed_calculator(messages, turn.interaction)
                messages = self._guided_surface(turn, messages, chunks, adapted=directive is not None)
                span.set_attributes(
                    {"widget": widget, "widget.fallback": built, "refusal": refusal, "adaptive": directive is not None}
                )
                yield "a2ui", {"surfaceId": WIDGETS_SURFACE_ID, "messages": messages}
            finally:
                if speculative_task is not None:
                    await _cancel_task(speculative_task)

    def _guided_surface(
        self,
        turn: PreparedTurn,
        messages: list[dict[str, Any]],
        chunks: Sequence[RetrievedChunk],
        *,
        adapted: bool,
    ) -> list[dict[str, Any]]:
        if adapted or turn.warmup_questions or turn.exam_ready:
            return messages
        progress = lesson_progress(turn.state, turn.lesson).steps[turn.focus.id]
        tried = progress.check_status != "pending"
        return guided_surface(messages, turn.focus.id, tried=tried, excerpt_ids=[chunk.id for chunk in chunks])

    def _retrieve_with_reviewed_fallback(
        self, turn: PreparedTurn, query: str
    ) -> tuple[list[RetrievedChunk], dict[str, str]]:
        try:
            return self._retrieve_for_turn(turn, query)
        except (AskError, MissingKeyError) as error:
            if guided_case_for(turn.focus.id) is None:
                raise
            logger.warning("Lesson evidence unavailable for %s (%s)", turn.focus.id, type(error).__name__)
            return [], {"module": turn.lesson.course_slug}

    def _retrieve_for_turn(self, turn: PreparedTurn, query: str) -> tuple[list[RetrievedChunk], dict[str, str]]:
        """Retrieve precision-scoped teaching excerpts for ``turn`` and attach any missing widget evidence."""
        lesson = turn.lesson
        active_step = turn.detour_focus_step or turn.focus
        detour = turn.state.active_detour if turn.detour_focus_step is not None else None
        source_lesson = catalog.find_lesson(detour.prereq_lesson_id) if detour is not None else None
        course_slug = source_lesson.course_slug if source_lesson is not None else lesson.course_slug
        if turn.exam_ready:  # no concept left to explain: retrieve for what the Mastery Test covers
            chunks, filters = self._step_search(query, lesson.course_slug, None, turn.source_kind)
        else:
            is_user_message = turn.action == "user_message"
            preferred_sessions = catalog.preferred_sessions_for_step(active_step.id)
            chunks, filters = self._step_search(
                query,
                course_slug,
                active_step.preferred_source_kind,
                turn.source_kind,
                preferred_sessions=preferred_sessions,
                allow_anchor=(not is_user_message) and not preferred_sessions,
                exact_boost=USER_MESSAGE_SESSION_EXACT_BOOST if is_user_message else SESSION_EXACT_BOOST,
                base_boost=USER_MESSAGE_SESSION_BASE_BOOST if is_user_message else SESSION_BASE_BOOST,
            )
        chunks = self._widget_evidence(active_step, course_slug, chunks, turn.source_kind)
        return chunks, filters

    def _step_search(
        self,
        query: str,
        course_slug: str,
        preferred: SourceKind | None,
        requested: SourceKind | None,
        *,
        preferred_sessions: Sequence[str] = (),
        allow_anchor: bool = False,
        exact_boost: float = SESSION_EXACT_BOOST,
        base_boost: float = SESSION_BASE_BOOST,
        top_n: int = LESSON_TOP_N,
    ) -> tuple[list[RetrievedChunk], dict[str, str]]:
        """Teaching excerpts for ``query`` in the course: of the requested source kind (kept), else of the step's
        preferred one, searched again without it when that yields fewer than MIN_STEP_CHUNKS. Softly boosts chunks
        matching ``preferred_sessions`` (or rank-1's ``(module, session)`` anchor on multi-offering courses) and
        prunes low-relevance tail chunks down to ``top_n`` (keeping at least MIN_LESSON_CHUNKS when available)."""
        pool_size = min(self.settings.candidates, max(self.settings.top_n, LESSON_SEARCH_POOL, top_n))
        kind = requested or preferred
        filters = {"module": course_slug, **({"source_kind": kind} if kind else {})}
        result = self._search_result(query, filters, top_n=pool_size)
        if requested is None and kind is not None and len(result.chunks) < MIN_STEP_CHUNKS:
            filters = {"module": course_slug}
            result = self._search_result(query, filters, top_n=pool_size)
        if not result.chunks and isinstance(self.retriever, LocalCorpusRetriever) and not self.retriever.chunk_count():
            raise IndexNotReadyError(EMPTY_LOCAL_CORPUS_MESSAGE)  # as the chat stream: no corpus is not a refusal
        chunks = _select_lesson_chunks(
            result,
            preferred_sessions=preferred_sessions,
            allow_anchor=allow_anchor,
            exact_boost=exact_boost,
            base_boost=base_boost,
            top_n=top_n,
        )
        return chunks, filters

    def _search_result(self, query: str, filters: Mapping[str, str], top_n: int | None = None) -> RetrievalResult:
        return self.retriever.search(
            query,
            session_filters=filters,
            doc_types=LESSON_DOC_TYPES,
            candidates=self.settings.candidates,
            top_n=self.settings.top_n if top_n is None else top_n,
        )

    def _search(self, query: str, filters: Mapping[str, str], top_n: int | None = None) -> list[RetrievedChunk]:
        return list(self._search_result(query, filters, top_n=top_n).chunks)

    def _widget_evidence(
        self,
        step: ConceptStepSpec,
        course_slug: str,
        chunks: list[RetrievedChunk],
        requested: SourceKind | None,
    ) -> list[RetrievedChunk]:
        """The turn's excerpts (capped at ``LESSON_TOP_N``), plus the best one the step's widget can show when none
        of them is (a slide with its PNG for a SlideDeckViewer, a transcript for a LectureVideoCard): one more search
        per source kind of ``offline_models.EVIDENCE_SEARCH_KINDS``, in order, for the step's retrieval query, until
        one of its first EVIDENCE_CANDIDATES excerpts is such evidence (``shows_evidence``). Replaces the last chunk
        when already at ``LESSON_TOP_N`` so total sources stay bounded. Nothing is added when none is (no slide PNG
        is linked: the widget's stand-in shows), nor when the request names a source kind (it is kept)."""
        from ragbot.ai.offline_models import EVIDENCE_SEARCH_KINDS, resolve_widget, shows_evidence

        widget = resolve_widget(_widget_request(step, "", "", (), None))[0]
        kinds = EVIDENCE_SEARCH_KINDS.get(widget, ())
        if not kinds or requested is not None or any(shows_evidence(widget, chunk) for chunk in chunks):
            return chunks[:LESSON_TOP_N]
        for kind in kinds:
            filters = {"module": course_slug, "source_kind": kind}
            for chunk in self._search(step.retrieval_query, filters, top_n=EVIDENCE_CANDIDATES):
                if shows_evidence(widget, chunk):
                    if len(chunks) >= LESSON_TOP_N:
                        return [*chunks[: LESSON_TOP_N - 1], chunk]
                    return [*chunks, chunk]
        return chunks[:LESSON_TOP_N]

    def _tutor_deps(
        self,
        turn: PreparedTurn,
        chunks: Sequence[RetrievedChunk],
        filters: Mapping[str, str],
        experiment: str | None,
    ) -> TutorDeps:
        base_step = turn.detour_focus_step or turn.focus
        active_lesson = (
            catalog.find_lesson(turn.state.active_detour.prereq_lesson_id)
            if turn.detour_focus_step is not None and turn.state.active_detour is not None
            else turn.lesson
        ) or turn.lesson
        context = lesson_step_context(
            active_lesson,
            base_step.id,
            turn.tutor_action,
            world_context=turn.state.world_context,
            active_detour=turn.state.active_detour.model_dump(mode="json") if turn.state.active_detour else None,
            warmup_questions=turn.warmup_questions,
        )
        return TutorDeps(
            settings=self.settings,
            retriever=LessonRetriever(self.retriever, dict(filters)),
            chunks=tuple(chunks),
            lesson_context=dataclasses.replace(context, guided_experiment=experiment or ""),
            widget_interaction=turn.interaction,
            history=turn.history,
            step_interaction_count=lesson_progress(turn.state, turn.lesson).steps[turn.focus.id].interaction_count,
            shown_widgets=turn.shown_widgets,
            world_context=turn.state.world_context,
            active_detour=turn.state.active_detour.model_dump(mode="json") if turn.state.active_detour else None,
            diagnosis=turn.diagnosis,
        )

    def _streamed_reply(
        self,
        turn: PreparedTurn,
        chunks: Sequence[RetrievedChunk],
        filters: Mapping[str, str],
        experiment: str | None,
    ) -> Generator[Event, None, _Reply]:
        """Stream the tutor's reply on the retrieved excerpts as ``answer_delta`` frames, then return it whole; the
        refusal, without running a model, when there are none. The deltas join up to the answer's text: the reply's
        own pieces as the model writes them (``stream_tutor_turn``), then whatever the reply gains at the end. When
        the tutor voids what it streamed (a ``reset`` event: a rejected attempt), or the final text does not start
        with what was streamed, one frame ``{"delta": "", "reset": True}`` tells the client to drop it: the deltas
        after the last such frame join up to the answer's text. The
        tutor is told the step's experiment only when the turn offers it (``experiment``), and knows how often the
        learner used the step's widget (``detect_confusion``'s repeated question). Once the exam is next, the reply
        invites the Mastery Test (MASTERY_TEST_INVITATION) unless the tutor's own text already names it."""
        from ragbot.ai.agents import word_chunks  # loads Pydantic AI (module docstring)

        if not chunks:
            fallback = self._reviewed_reply(turn)
            for piece in word_chunks(fallback.text if fallback is not None else REFUSAL):
                yield "answer_delta", {"delta": piece}
            if fallback is not None:
                return fallback
            return _Reply(
                text=REFUSAL,
                used=(),
                usage=Usage(),
                model=self._model_name("tutor"),
                key_takeaway="",
                next_action_hint=LESSON_REFUSAL_HINT if experiment else LESSON_REFUSAL_HINT_WITHOUT_EXPERIMENT,
                ready_to_advance=False,
            )
        deps = self._tutor_deps(turn, chunks, filters, experiment)
        written: list[str] = []
        tutor: TutorTurn | None = None
        try:
            with closing(self._tutor_events(deps, _tutor_message(turn))) as events:
                for event in events:
                    if event.reset:  # everything streamed so far in this turn is void
                        written.clear()
                        yield "answer_delta", {"delta": "", "reset": True}
                    if event.delta:
                        written.append(event.delta)
                        yield "answer_delta", {"delta": event.delta}
                    if event.turn is not None:
                        tutor = event.turn
        except (AskError, MissingKeyError) as error:
            fallback = self._reviewed_reply(turn)
            if fallback is None:
                raise
            logger.warning("Tutor unavailable for %s (%s)", turn.focus.id, type(error).__name__)
            if written:
                yield "answer_delta", {"delta": "", "reset": True}
            for piece in word_chunks(fallback.text):
                yield "answer_delta", {"delta": piece}
            return fallback
        assert tutor is not None, "stream_tutor_turn ends with the validated turn"
        reply, extra_deltas, needs_reset = _finalize_tutor_reply(turn, tutor, "".join(written))
        if needs_reset:
            yield "answer_delta", {"delta": "", "reset": True}
        for piece in extra_deltas:
            yield "answer_delta", {"delta": piece}
        return reply

    async def _astreamed_reply(
        self,
        turn: PreparedTurn,
        chunks: Sequence[RetrievedChunk],
        filters: Mapping[str, str],
        experiment: str | None,
    ) -> AsyncGenerator[Event | _Reply, None]:
        """Async counterpart to ``_streamed_reply``: yields ``answer_delta`` frames directly on the event loop,
        followed by one final ``_Reply`` item."""
        from ragbot.ai.agents import word_chunks  # loads Pydantic AI (module docstring)

        if not chunks:
            fallback = self._reviewed_reply(turn)
            for piece in word_chunks(fallback.text if fallback is not None else REFUSAL):
                yield "answer_delta", {"delta": piece}
            if fallback is not None:
                yield fallback
                return
            yield _Reply(
                text=REFUSAL,
                used=(),
                usage=Usage(),
                model=self._model_name("tutor"),
                key_takeaway="",
                next_action_hint=LESSON_REFUSAL_HINT if experiment else LESSON_REFUSAL_HINT_WITHOUT_EXPERIMENT,
                ready_to_advance=False,
            )
            return
        deps = self._tutor_deps(turn, chunks, filters, experiment)
        written: list[str] = []
        tutor: TutorTurn | None = None
        try:
            async with aclosing(self._atutor_events(deps, _tutor_message(turn))) as events:
                async for event in events:
                    if event.reset:
                        written.clear()
                        yield "answer_delta", {"delta": "", "reset": True}
                    if event.delta:
                        written.append(event.delta)
                        yield "answer_delta", {"delta": event.delta}
                    if event.turn is not None:
                        tutor = event.turn
        except (AskError, MissingKeyError) as error:
            fallback = self._reviewed_reply(turn)
            if fallback is None:
                raise
            logger.warning("Tutor unavailable for %s (%s)", turn.focus.id, type(error).__name__)
            if written:
                yield "answer_delta", {"delta": "", "reset": True}
            for piece in word_chunks(fallback.text):
                yield "answer_delta", {"delta": piece}
            yield fallback
            return
        assert tutor is not None, "stream_tutor_turn ends with the validated turn"
        reply, extra_deltas, needs_reset = _finalize_tutor_reply(turn, tutor, "".join(written))
        if needs_reset:
            yield "answer_delta", {"delta": "", "reset": True}
        for piece in extra_deltas:
            yield "answer_delta", {"delta": piece}
        yield reply

    def _reviewed_reply(self, turn: PreparedTurn) -> _Reply | None:
        if turn.source_kind is not None:
            return None
        case = guided_case_for((turn.detour_focus_step or turn.focus).id)
        if case is None:
            return None
        plain_text = f"{case.hook}\n\n{case.definition} That is what **{case.term}** means."
        if turn.interaction is not None and turn.interaction.interaction_type == "statement_what_if":
            plain_text = f"{turn.interaction.summary}\n\n{plain_text}"
        return _Reply(
            text=f"I couldn’t check the course notes for this reply. Here’s the reviewed practice example.\n\n{plain_text}",
            used=(),
            usage=Usage(),
            model="reviewed-example",
            key_takeaway=case.definition,
            next_action_hint="Try the practice example.",
            ready_to_advance=False,
        )

    async def _atutor_events(self, deps: TutorDeps, message: str) -> AsyncGenerator[TutorStreamEvent, None]:
        """The tutor's streamed run (``stream_tutor_turn``) directly on the event loop, with provider failures
        mapped via ``_agent_errors``."""
        from ragbot.ai.agents import stream_tutor_turn  # loads Pydantic AI (module docstring)

        with _agent_errors(self.settings, "answer"):
            stream = stream_tutor_turn(deps, message, model=self._resolve_model("tutor"))
            try:
                async for event in stream:
                    yield event
            finally:
                aclose = getattr(stream, "aclose", None)
                if aclose is not None:
                    await aclose()

    def _tutor_events(self, deps: TutorDeps, message: str) -> Generator[TutorStreamEvent, None, None]:
        """The tutor's streamed run (``stream_tutor_turn``) as a blocking generator, for synchronous callers. The
        run goes whole in one task of an event loop of this generator's own (``asyncio.Runner``), which runs until
        the next event is ready; so the run's context managers enter and exit in one task. Closing the generator
        early (the client went away) cancels the run and closes the loop. Provider failures are the chat stream's
        errors (``_agent_errors``)."""
        from ragbot.ai.agents import stream_tutor_turn  # loads Pydantic AI (module docstring)

        events: asyncio.Queue[TutorStreamEvent | Exception | None] = asyncio.Queue()

        async def run() -> None:
            try:
                async for event in stream_tutor_turn(deps, message, model=self._resolve_model("tutor")):
                    events.put_nowait(event)
            except Exception as err:  # raised again in the caller's thread, where _agent_errors maps it
                events.put_nowait(err)
            events.put_nowait(None)

        with asyncio.Runner() as runner, _agent_errors(self.settings, "answer"):
            runner.get_loop().create_task(run())  # closing the runner cancels it if it is still running
            while (item := runner.run(events.get())) is not None:
                if isinstance(item, Exception):
                    raise item
                yield item

    def _adaptive_widget(
        self,
        turn: PreparedTurn,
        directive: AdaptiveWidgetDirective,
        question: str,
        answer_text: str,
        chunks: Sequence[RetrievedChunk],
        step_plan: WidgetPlan,
    ) -> tuple[list[dict[str, Any]], AdaptiveWidgetDirective, bool]:
        """The widgets surface of a confused learner's turn, the directive it shows, and whether the deterministic
        builder made it: a simpler widget instead of the one the step shows (``step_plan``), composed as a step's
        own (``_step_widget``: the widget agent's STRICT-valid surface when it shows the widget, else the
        builder's), without the step's experiment. The widget is the directive's (``_adaptive_plan``) unless that
        cannot be drawn instead of the step's, so the surface always swaps and the directive always names the
        widget shown."""
        step = turn.detour_focus_step or turn.focus
        shown, plan = _adaptive_plan(turn, directive, chunks, step_plan.widget)
        attributes: dict[str, Any] = adaptive_widget_attributes(
            course_slug=turn.lesson.course_slug,
            lesson_id=turn.lesson.id,
            step_id=step.id,
            previous_widget=step_plan.widget,
            adapted_widget=shown.widget,
            trigger=turn.confusion_trigger or MODEL_TRIGGER,
            angle=shown.simplification_angle,
        )
        with logfire.span(ADAPTIVE_WIDGET_SPAN, **attributes) as span:
            target = (shown.widget, shown.calculator_preset)
            diag_payload = shown.diagnosis.model_dump(mode="json") if shown.diagnosis else turn.diagnosis
            messages, _widget, built = self._step_widget(
                step,
                question,
                answer_text,
                chunks,
                plan,
                None,
                refusal=False,
                target=target,
                world_context=turn.state.world_context,
                diagnosis=diag_payload,
            )
            span.set_attribute("widget.fallback", built)
        return messages, shown, built

    async def _aadaptive_widget(
        self,
        turn: PreparedTurn,
        directive: AdaptiveWidgetDirective,
        question: str,
        answer_text: str,
        chunks: Sequence[RetrievedChunk],
        step_plan: WidgetPlan,
    ) -> tuple[list[dict[str, Any]], AdaptiveWidgetDirective, bool]:
        """Async counterpart to ``_adaptive_widget`` awaiting ``_astep_widget`` directly on the event loop."""
        step = turn.detour_focus_step or turn.focus
        shown, plan = await asyncio.to_thread(_adaptive_plan, turn, directive, chunks, step_plan.widget)
        attributes: dict[str, Any] = adaptive_widget_attributes(
            course_slug=turn.lesson.course_slug,
            lesson_id=turn.lesson.id,
            step_id=step.id,
            previous_widget=step_plan.widget,
            adapted_widget=shown.widget,
            trigger=turn.confusion_trigger or MODEL_TRIGGER,
            angle=shown.simplification_angle,
        )
        with logfire.span(ADAPTIVE_WIDGET_SPAN, **attributes) as span:
            target = (shown.widget, shown.calculator_preset)
            diag_payload = shown.diagnosis.model_dump(mode="json") if shown.diagnosis else turn.diagnosis
            messages, _widget, built = await self._astep_widget(
                step,
                question,
                answer_text,
                chunks,
                plan,
                None,
                refusal=False,
                target=target,
                world_context=turn.state.world_context,
                diagnosis=diag_payload,
            )
            span.set_attribute("widget.fallback", built)
        return messages, shown, built

    def _saved_state(self, turn: PreparedTurn) -> LearnerCourseState:
        """The state the turn reached, saved under its learner when the turn has a progress store (the v2 lesson
        route): the store merges it with any changes made while the tutor generated its reply."""
        if turn.store is None or turn.learner_id is None:
            return turn.state
        clear_detour = (
            turn.interaction is not None
            and turn.interaction.interaction_type == "detour_complete"
            and turn.state.active_detour is None
        )
        with _store_errors():
            if clear_detour:
                return turn.store.save(turn.learner_id, turn.state, clear_detour=True)
            return turn.store.save(turn.learner_id, turn.state)

    def _step_widget(
        self,
        step: ConceptStepSpec,
        question: str,
        answer_text: str,
        chunks: Sequence[RetrievedChunk],
        plan: WidgetPlan,
        experiment: str | None,
        *,
        refusal: bool,
        target: tuple[str, str | None] | None = None,
        world_context: str = "",
        diagnosis: dict[str, Any] | None = None,
        warmup_questions: tuple[dict[str, Any], ...] = (),
    ) -> tuple[list[dict[str, Any]], str, bool]:
        """The widgets surface for ``step``, the widget it shows, and whether the deterministic builder made it."""
        from ragbot.ai.agents import check_widget_messages, run_widget_composition
        from ragbot.ai.offline_models import build_widget_surface

        widget, preset = target if target is not None else (step.target_widget, step.calculator_preset)
        deps = WidgetDeps(
            settings=self.settings,
            question=question,
            answer_text=answer_text,
            excerpts=tuple(chunks),
            target_widget=widget_target(widget, preset),
            guided_experiment=experiment,
            step_id=step.id,
            step_title=step.title,
            world_context=world_context,
            diagnosis=diagnosis,
            warmup_questions=warmup_questions,
        )
        compose = self.settings.parallel_widgets or "widget" in self.model_overrides
        if compose and not refusal and not plan.stand_in and not warmup_questions and step.id != CLINIC_INVOICE_STEP_ID:
            try:
                messages = run_widget_composition(deps, model=self._resolve_model("widget")).messages
                messages = check_widget_messages(
                    messages, frozenset(chunk.id for chunk in chunks), guided_experiment=experiment
                )
                check_step_widget(messages, plan.widget, plan.preset)
                return messages, plan.widget, False
            except Exception as err:  # any failure, or a surface without the step's widget: the builder's
                logger.info("Step %s: the widget agent's surface is not used (%s)", step.id, _reason(err))
        request = _widget_request(
            step,
            question,
            answer_text,
            chunks,
            experiment,
            target,
            world_context=world_context,
            diagnosis=diagnosis,
            warmup_questions=warmup_questions,
        )
        messages, names = build_widget_surface(request, corpus_root=self.corpus_root)
        return messages, names[0], compose or refusal or plan.stand_in or bool(warmup_questions)

    async def _astep_widget(
        self,
        step: ConceptStepSpec,
        question: str,
        answer_text: str,
        chunks: Sequence[RetrievedChunk],
        plan: WidgetPlan,
        experiment: str | None,
        *,
        refusal: bool,
        target: tuple[str, str | None] | None = None,
        world_context: str = "",
        diagnosis: dict[str, Any] | None = None,
        warmup_questions: tuple[dict[str, Any], ...] = (),
    ) -> tuple[list[dict[str, Any]], str, bool]:
        """Async counterpart to ``_step_widget`` awaiting ``arun_widget_composition`` directly on the event loop."""
        from ragbot.ai.agents import arun_widget_composition, check_widget_messages
        from ragbot.ai.offline_models import build_widget_surface

        widget, preset = target if target is not None else (step.target_widget, step.calculator_preset)
        deps = WidgetDeps(
            settings=self.settings,
            question=question,
            answer_text=answer_text,
            excerpts=tuple(chunks),
            target_widget=widget_target(widget, preset),
            guided_experiment=experiment,
            step_id=step.id,
            step_title=step.title,
            world_context=world_context,
            diagnosis=diagnosis,
            warmup_questions=warmup_questions,
        )
        compose = self.settings.parallel_widgets or "widget" in self.model_overrides
        if compose and not refusal and not plan.stand_in and not warmup_questions and step.id != CLINIC_INVOICE_STEP_ID:
            try:
                messages = (await arun_widget_composition(deps, model=self._resolve_model("widget"))).messages
                messages = check_widget_messages(
                    messages, frozenset(chunk.id for chunk in chunks), guided_experiment=experiment
                )
                check_step_widget(messages, plan.widget, plan.preset)
                return messages, plan.widget, False
            except Exception as err:
                logger.info("Step %s: the widget agent's surface is not used (%s)", step.id, _reason(err))
        request = _widget_request(
            step,
            question,
            answer_text,
            chunks,
            experiment,
            target,
            world_context=world_context,
            diagnosis=diagnosis,
            warmup_questions=warmup_questions,
        )
        messages, names = await asyncio.to_thread(build_widget_surface, request, corpus_root=self.corpus_root)
        return messages, names[0], compose or refusal or plan.stand_in or bool(warmup_questions)

    # -----------------------------------------------------------------------------------------------------------
    # Mastery tests
    # -----------------------------------------------------------------------------------------------------------

    def generate_assessment(
        self,
        lesson_id: str,
        session_state: LearnerCourseState | None = None,
        learner_id: str | None = None,
        replaces_assessment_id: str | None = None,
    ) -> dict[str, Any]:
        """``POST /api/course/assessment/generate``: a new mastery test for the lesson (module docstring). With a
        ``learner_id`` and a progress store, a request without ``session_state`` starts from the learner's stored
        state, and the test is kept in the store, for that learner (else in this process's cache)."""
        lesson = _lesson(lesson_id)
        kept = self._learner_store(learner_id)
        state = session_state
        if state is None and kept is not None:
            with _store_errors():
                state = kept[1].load(kept[0])
        if state is not None and not lesson_progress(state, lesson).exam_unlocked:
            raise CourseRequestError(409, f"lesson {lesson.id}: the mastery test unlocks after the final concept step")
        mode = backend_mode(self.settings)
        opened: dict[str, Any] = {"course.slug": lesson.course_slug, "lesson.id": lesson.id, "backend.mode": mode}
        with logfire.span(COURSE_ASSESSMENT_GENERATE_SPAN, **opened) as span:
            previous, replacement = self._assessment_replacement(lesson, kept, replaces_assessment_id)
            items, excerpts = self._assessment_inputs(lesson)
            deps = AssessmentDeps(
                settings=self.settings,
                lesson=lesson,
                excerpts=tuple(excerpts),
                postclass_items=items,
            )
            assessment = replacement
            if assessment is None:
                seen = lesson_progress(state, lesson).seen_question_ids if state is not None else ()
                seen = (*seen, *previous)
                verified = build_verified_assessment(lesson, excerpts, items, seen_question_ids=seen)
                generated = verified if verified is not None else self._run_assessment(deps)
                generated = apply_guided_assessment_case(
                    lesson, generated, seen_question_ids=seen, postclass_items=items
                )
                assessment = self._keep_assessment(lesson, kept, generated, replaces_assessment_id)
            postclass_ids = {item.source_chunk_id for item in items}
            span.set_attributes(
                assessment_generate_attributes(
                    course_slug=lesson.course_slug,
                    lesson_id=lesson.id,
                    question_count=len(assessment.questions),
                    postclass_sourced_count=sum(q.source_chunk_id in postclass_ids for q in assessment.questions),
                    mode=mode,
                )
            )
        return _assessment_response(assessment, deps.excerpts)

    async def agenerate_assessment(
        self,
        lesson_id: str,
        session_state: LearnerCourseState | None = None,
        learner_id: str | None = None,
        replaces_assessment_id: str | None = None,
    ) -> dict[str, Any]:
        """Async counterpart to ``generate_assessment``: offloads store/retrieval I/O via ``asyncio.to_thread`` and
        awaits ``arun_assessment_generation`` directly on the event loop."""
        lesson = _lesson(lesson_id)
        kept = await asyncio.to_thread(self._learner_store, learner_id)
        state = session_state
        if state is None and kept is not None:
            state = await asyncio.to_thread(_load_stored_state, kept[1], kept[0])
        if state is not None and not lesson_progress(state, lesson).exam_unlocked:
            raise CourseRequestError(409, f"lesson {lesson.id}: the mastery test unlocks after the final concept step")
        mode = backend_mode(self.settings)
        opened: dict[str, Any] = {"course.slug": lesson.course_slug, "lesson.id": lesson.id, "backend.mode": mode}
        with logfire.span(COURSE_ASSESSMENT_GENERATE_SPAN, **opened) as span:
            previous, replacement = await asyncio.to_thread(
                self._assessment_replacement, lesson, kept, replaces_assessment_id
            )
            items, excerpts = await asyncio.to_thread(self._assessment_inputs, lesson)
            deps = AssessmentDeps(
                settings=self.settings,
                lesson=lesson,
                excerpts=tuple(excerpts),
                postclass_items=items,
            )
            assessment = replacement
            if assessment is None:
                seen = lesson_progress(state, lesson).seen_question_ids if state is not None else ()
                seen = (*seen, *previous)
                verified = build_verified_assessment(lesson, excerpts, items, seen_question_ids=seen)
                generated = verified if verified is not None else await self._arun_assessment(deps)
                generated = apply_guided_assessment_case(
                    lesson, generated, seen_question_ids=seen, postclass_items=items
                )
                assessment = await asyncio.to_thread(
                    self._keep_assessment, lesson, kept, generated, replaces_assessment_id
                )
            postclass_ids = {item.source_chunk_id for item in items}
            span.set_attributes(
                assessment_generate_attributes(
                    course_slug=lesson.course_slug,
                    lesson_id=lesson.id,
                    question_count=len(assessment.questions),
                    postclass_sourced_count=sum(q.source_chunk_id in postclass_ids for q in assessment.questions),
                    mode=mode,
                )
            )
        return _assessment_response(assessment, deps.excerpts)

    def _assessment_replacement(
        self, lesson: LessonSpec, kept: tuple[str, ProgressStore] | None, assessment_id: str | None
    ) -> tuple[tuple[str, ...], GeneratedAssessment | None]:
        if assessment_id is None:
            return (), None
        assessment, marker = self._load_assessment(kept, assessment_id)
        if assessment is None or assessment.lesson_id != lesson.id:
            raise CourseRequestError(404, _unknown_assessment(assessment_id))
        if marker is None:
            return tuple(question.id for question in assessment.questions), None
        if marker.startswith(ASSESSMENT_REPLACEMENT_PREFIX):
            replacement, _ = self._load_assessment(kept, marker.removeprefix(ASSESSMENT_REPLACEMENT_PREFIX))
            if replacement is not None:
                return (), replacement
        raise CourseRequestError(409, "This test is no longer active. Open a fresh mastery test.")

    def _load_assessment(
        self, kept: tuple[str, ProgressStore] | None, assessment_id: str
    ) -> tuple[GeneratedAssessment | None, str | None]:
        if kept is None:
            return self.assessments.get(assessment_id), self.assessments.graded_with(assessment_id)
        return _stored_assessment(*kept, assessment_id)

    def _keep_assessment(
        self,
        lesson: LessonSpec,
        kept: tuple[str, ProgressStore] | None,
        generated: GeneratedAssessment,
        replaces_assessment_id: str | None,
    ) -> GeneratedAssessment:
        # Keep the answer key and any content-derived identifier server-side.
        assessment = generated.model_copy(update={"assessment_id": f"{lesson.id}-{uuid.uuid4().hex}"})
        try:
            if kept is None:
                self.assessments.put(assessment, replaces_assessment_id)
            else:
                key, store = kept
                with _store_errors():
                    store.save_assessment(
                        key,
                        assessment.assessment_id,
                        lesson.id,
                        assessment.model_dump_json(),
                        replaces_assessment_id=replaces_assessment_id,
                    )
        except AssessmentReplacementConflict:
            _, existing = self._assessment_replacement(lesson, kept, replaces_assessment_id)
            if existing is not None:
                return existing
            raise CourseRequestError(409, "This test is no longer active. Open a fresh mastery test.") from None
        return assessment

    def _assessment_inputs(self, lesson: LessonSpec) -> tuple[tuple[PostClassQuestionItem, ...], list[RetrievedChunk]]:
        return self._keyed_items(lesson), self._assessment_excerpts(lesson)

    def _assessment_excerpts(self, lesson: LessonSpec) -> list[RetrievedChunk]:
        """The best ASSESSMENT_EXCERPTS_PER_STEP teaching excerpts of each concept step, each chunk once.
        Searches steps in parallel with copied contextvars, then deduplicates in deterministic step order."""
        steps = lesson.steps
        if not steps:
            return []

        def search_step(step: ConceptStepSpec) -> list[RetrievedChunk]:
            preferred_sessions = catalog.preferred_sessions_for_step(step.id)
            found, _ = self._step_search(
                step.retrieval_query,
                lesson.course_slug,
                step.preferred_source_kind,
                None,
                preferred_sessions=preferred_sessions,
                allow_anchor=not preferred_sessions,
            )
            return found

        if len(steps) == 1:
            per_step = [search_step(steps[0])]
        else:
            with ThreadPoolExecutor(max_workers=min(len(steps), 4)) as executor:
                futures = [executor.submit(contextvars.copy_context().run, search_step, step) for step in steps]
                per_step = [future.result() for future in futures]

        chosen: dict[str, RetrievedChunk] = {}
        for found in per_step:
            for chunk in [chunk for chunk in found if chunk.id not in chosen][:ASSESSMENT_EXCERPTS_PER_STEP]:
                chosen[chunk.id] = chunk
        return list(chosen.values())

    def _run_assessment(self, deps: AssessmentDeps) -> GeneratedAssessment:
        from ragbot.ai.agents import run_assessment_generation  # loads Pydantic AI (module docstring)

        with _agent_errors(self.settings, "mastery test"):
            return run_assessment_generation(deps, model=self._resolve_model("assessment"))

    async def _arun_assessment(self, deps: AssessmentDeps) -> GeneratedAssessment:
        from ragbot.ai.agents import arun_assessment_generation  # loads Pydantic AI (module docstring)

        with _agent_errors(self.settings, "mastery test"):
            return await arun_assessment_generation(deps, model=self._resolve_model("assessment"))

    def grade(
        self,
        lesson_id: str,
        assessment_id: str,
        answers: Sequence[AssessmentAnswer],
        session_state: LearnerCourseState | None = None,
        learner_id: str | None = None,
        profile: LearnerProfile | None = None,
    ) -> dict[str, Any]:
        """``POST /api/course/assessment/grade``: grade the answers against the kept test and record the attempt
        (module docstring). With a ``learner_id`` and a progress store the test is the store's, the attempt is
        recorded on the learner's merged state, and saved with that state before this returns (``persisted``).
        Retrying the same answers fetches the result without adding an attempt."""
        lesson = _lesson(lesson_id)
        kept = self._learner_store(learner_id)
        assessment, graded_with = self._load_assessment(kept, assessment_id)
        digest = submission_digest(answers, session_state if kept is None else None)
        if assessment is None:
            raise CourseRequestError(404, _unknown_assessment(assessment_id))
        if assessment.lesson_id != lesson.id:
            raise CourseRequestError(
                422, f"assessment {assessment_id!r} is the test of lesson {assessment.lesson_id!r}, not {lesson.id!r}"
            )
        if graded_with not in (None, digest):
            if graded_with.startswith(ASSESSMENT_REPLACEMENT_PREFIX):
                raise CourseRequestError(409, "This test was replaced with a fresh form after practice.")
            raise CourseRequestError(409, _already_graded(assessment_id))
        submission = AssessmentSubmission(assessment_id=assessment_id, lesson_id=lesson.id, answers=tuple(answers))
        opened: dict[str, Any] = {"course.slug": lesson.course_slug, "lesson.id": lesson.id}
        with logfire.span(COURSE_ASSESSMENT_GRADE_SPAN, **opened) as span:
            with _transition_errors():
                result = grade_assessment(
                    lesson, assessment, submission, hidden_experiments=self.hidden_experiments(lesson)
                )
            if kept is None:
                state = session_state if session_state is not None else exam_ready_state(lesson)
                if learner_id is not None and state.learner_id != learner_id:
                    state = state.model_copy(update={"learner_id": _learner(learner_id)})
                with _transition_errors():
                    updated = apply_assessment_result(state, lesson, result)
                recorded = self.assessments.mark_graded(assessment_id, digest)  # a concurrent grade may come first
                if recorded is None:
                    raise CourseRequestError(404, _unknown_assessment(assessment_id))
                if recorded != digest:
                    raise CourseRequestError(409, _already_graded(assessment_id))
            else:
                key, store = kept
                with _store_errors():
                    updated = _recorded_grade(
                        store,
                        key,
                        lesson,
                        assessment_id,
                        digest,
                        result,
                        session_state,
                        profile,
                        retry=graded_with == digest,
                    )
            span.set_attributes(
                assessment_grade_attributes(
                    course_slug=lesson.course_slug,
                    lesson_id=lesson.id,
                    score=result.score,
                    passed=result.passed,
                    remediation_step_count=len(result.remediation_step_ids),
                )
            )
        return {
            "result": result.model_dump(mode="json"),
            "updated_state": updated.model_dump(mode="json"),
            "next_lesson_id": catalog.next_lesson_id(lesson.id) if result.passed else None,
            "journey": journey_payload(updated),
            "persisted": kept is not None,
        }

    # -----------------------------------------------------------------------------------------------------------
    # Progress
    # -----------------------------------------------------------------------------------------------------------

    def journey(self, learner_id: str, profile: LearnerProfile | None = None) -> dict[str, Any]:
        """``GET /api/course/journey``: the learner's journey (``journey_payload``) and state, the stored one
        (``persisted`` true) or a fresh one without a store, and the store's backend."""
        key = _learner(learner_id)
        state, store = self._loaded_state(key, profile)
        journey = journey_payload(state)
        attributes = {
            "storage.backend": storage_backend(store),
            "journey.unlock_all_mode": state.unlock_all_mode,
            "journey.mastered_lessons": journey["mastered_lessons"],
            "journey.completed_courses": journey["completed_courses"],
        }
        with logfire.span(COURSE_JOURNEY_SPAN, **attributes):
            return {
                "journey": journey,
                "state": state.model_dump(mode="json"),
                "persisted": store is not None,
                "storage_backend": storage_backend(store),
            }

    def set_preferences(
        self,
        learner_id: str,
        unlock_all_mode: bool | None = None,
        session_state: LearnerCourseState | None = None,
        world_context: str | None = None,
    ) -> dict[str, Any]:
        """``POST /api/course/preferences``: set ``unlock_all_mode`` and/or ``world_context``."""
        key = _learner(learner_id)
        if session_state is not None:
            state = session_state
        else:
            state, _store = self._loaded_state(key)
        if world_context is not None:
            state = set_world_context(state, world_context)
        saved = self.save_progress(key, state, unlock_all_mode=unlock_all_mode)
        return {"state": saved["state"], "journey": saved["journey"], "persisted": saved["persisted"]}

    def load_progress(self, learner_id: str, profile: LearnerProfile | None = None) -> dict[str, Any]:
        """``GET /api/course/progress``: the stored state (``persisted`` true), or a fresh one without a store; with
        the learner's journey and the store's backend."""
        key = _learner(learner_id)
        state, store = self._loaded_state(key, profile)
        return {
            "persisted": store is not None,
            "state": state.model_dump(mode="json"),
            "journey": journey_payload(state),
            "storage_backend": storage_backend(store),
        }

    def history(
        self, learner_id: str, limit: int = 20, offset: int = 0, profile: LearnerProfile | None = None
    ) -> dict[str, Any]:
        key = _learner(learner_id)
        store = self._store()
        if store is None:
            return {"lessons": [], "attempts": [], "next_offset": None}
        with _store_errors():
            state, attempts = store.history(key, limit + 1, offset, profile)
        return {
            "lessons": [
                {
                    "lesson_id": lesson_id,
                    "title": _history_lesson_title(lesson_id),
                    "started": progress.started,
                    "finished": progress.finished,
                    "mastered": progress.mastered,
                    "attempts": progress.attempts,
                    "best_score": progress.best_score,
                    "last_score": progress.last_score,
                }
                for lesson_id, progress in sorted(state.lessons.items())
            ],
            "attempts": [
                {**attempt, "title": _history_lesson_title(attempt["lesson_id"])} for attempt in attempts[:limit]
            ],
            "next_offset": offset + limit if len(attempts) > limit else None,
        }

    def save_progress(
        self, learner_id: str | None, state: LearnerCourseState, *, unlock_all_mode: bool | None = None
    ) -> dict[str, Any]:
        """``POST /api/course/progress``: store the state under the learner id (default: the state's) when a store
        is configured; else echo it. The state returned carries that learner id; the journey is the state's."""
        key = _learner(learner_id if learner_id is not None else state.learner_id)
        store = self._store()
        if store is None:
            owned = state if state.learner_id == key else state.model_copy(update={"learner_id": key})
            if unlock_all_mode is not None:
                owned = set_unlock_all_mode(owned, unlock_all_mode)
            return {"persisted": False, "state": owned.model_dump(mode="json"), "journey": journey_payload(owned)}
        with _store_errors():
            stored = store.save(key, state, unlock_all_mode)
        return {"persisted": True, "state": stored.model_dump(mode="json"), "journey": journey_payload(stored)}

    def _loaded_state(
        self, key: str, profile: LearnerProfile | None = None
    ) -> tuple[LearnerCourseState, ProgressStore | None]:
        """The learner's stored state and the store, or a fresh state (carrying ``key``) and None without a store."""
        store = self._store()
        if store is None:
            return LearnerCourseState(learner_id=key), None
        with _store_errors():
            return store.load(key, profile), store

    def _store(self) -> ProgressStore | None:
        """The progress store the settings name (``open_state_store``), opened once and reused by every request (a
        store makes its tables on its first operation only); opened again when the settings name another one."""
        named = (self.settings.offline, self.settings.database_url, self.settings.state_db_path)
        with self._lock:
            if self._store_named != named:
                try:
                    store = open_state_store(self.settings)
                except ValueError as err:  # RAGBOT_STATE_DB=:memory: is a server misconfiguration, not a client error
                    raise CourseRequestError(503, f"The progress store cannot be used: {err}") from err
                self._store_cache, self._store_named = store, named
            return self._store_cache

    def _learner_store(self, learner_id: str | None) -> tuple[str, ProgressStore] | None:
        """The learner's row key and the progress store, for a request that names its learner while a store is
        configured; else None (the stateless v1 contract: nothing is read or kept between requests)."""
        if learner_id is None:
            return None
        key = _learner(learner_id)
        store = self._store()
        return None if store is None else (key, store)

    # -----------------------------------------------------------------------------------------------------------
    # Models
    # -----------------------------------------------------------------------------------------------------------

    def _resolve_model(self, role: ModelRole) -> Model | None:
        """The model for ``role``: an explicit override (tests), else the shared ``ModelPool``, else None so the
        agent runner calls ``build_model``."""
        override = self.model_overrides.get(role)
        if override is not None:
            return override
        if self.model_pool is not None:
            return self.model_pool.model(role)
        return None

    def _model_name(self, role: ModelRole) -> str:
        """The name of the model a role runs on, without building a live one (a refusal runs no model)."""
        override = self.model_overrides.get(role)
        if override is not None:
            return override.model_name
        if self.settings.offline:
            from ragbot.ai.offline_models import offline_model  # loads Pydantic AI (module docstring)

            return offline_model(role).model_name
        return self.settings.model_for_role(role)


# ---------------------------------------------------------------------------------------------------------------
# Payloads
# ---------------------------------------------------------------------------------------------------------------


def lesson_state_payload(
    state: LearnerCourseState, lesson: LessonSpec, *, focus_step_id: str, experiment: str | None
) -> dict[str, Any]:
    """The ``lesson_state`` frame: the lesson's view (``state.lesson_view``), the whole learner state, and the
    learner's journey through every course (``journey_payload``). The view's ``guided_experiment`` is the experiment
    the turn offers (``experiment``, for the step it teaches, ``focus_step_id``) while that step is the active one,
    else None: a turn about another step does not offer the active step's experiment (its widgets surface shows the
    other step's widget)."""
    view = lesson_view(state, lesson)
    offered = experiment if view.active_step_id == focus_step_id else None
    if view.guided_experiment != offered:
        view = view.model_copy(update={"guided_experiment": offered})
    return {**view.model_dump(mode="json"), "state": state.model_dump(mode="json"), "journey": journey_payload(state)}


def journey_payload(state: LearnerCourseState) -> dict[str, Any]:
    """The learner's journey through the catalog's courses, in order (``state.course_journey``), as JSON."""
    return course_journey(state, catalog.COURSES).model_dump(mode="json")


def storage_backend(store: ProgressStore | None) -> str:
    """The progress store's backend ("sqlite" or "postgres"), or "none" without a store."""
    return store.backend_name if store is not None else "none"


def public_assessment(assessment: GeneratedAssessment) -> dict[str, Any]:
    """The test as the learner sees it: every question without correct_option_id, expected_numeric and
    explanation."""
    return assessment.model_dump(mode="json", exclude={"questions": {"__all__": set(ANSWER_KEY_FIELDS)}})


def assessment_surface(assessment: GeneratedAssessment, source_chunk_ids: Sequence[str]) -> list[dict[str, Any]]:
    """The widgets-surface messages of a LessonAssessmentCard for the test, checked with STRICT validation. Its
    props carry no answer key."""
    card = {
        "id": "root",
        "component": ASSESSMENT_WIDGET,
        "assessmentId": assessment.assessment_id,
        "lessonId": assessment.lesson_id,
        "title": assessment.title,
        "passThreshold": assessment.pass_threshold,
        "questions": [
            {
                "id": question.id,
                "kind": question.kind,
                "prompt": question.prompt,
                "topicLabel": question.topic_label,
                "difficulty": question.difficulty,
                "options": [
                    {"id": option.id, "label": option.label, "text": option.text} for option in question.options
                ],
                "expectedUnit": question.expected_unit,
                **(
                    {"tolerancePct": question.tolerance_pct}
                    if question.kind == "numeric"
                    and math.isfinite(question.tolerance_pct)
                    and question.tolerance_pct >= 0
                    else {}
                ),
                "hint": question.hint,
                "remediationStepId": question.remediation_step_id,
                "sourceChunkId": question.source_chunk_id,
            }
            for question in assessment.questions
        ],
        "sourceChunkIds": list(source_chunk_ids),
    }
    messages = [
        {
            "version": PROTOCOL_VERSION,
            "createSurface": {"surfaceId": WIDGETS_SURFACE_ID, "catalogId": CUSTOM_CATALOG_ID},
        },
        {"version": PROTOCOL_VERSION, "updateComponents": {"surfaceId": WIDGETS_SURFACE_ID, "components": [card]}},
    ]
    validate_messages(messages)
    return messages


def first_widget(messages: Sequence[Mapping[str, Any]]) -> Mapping[str, Any] | None:
    """The first catalog widget (a WIDGET_NAMES component) of a surface's components, or None."""
    for message in messages:
        update = message.get("updateComponents")
        components = update.get("components") if isinstance(update, Mapping) else None
        for component in components if isinstance(components, list) else ():
            if isinstance(component, Mapping) and component.get("component") in WIDGET_NAMES:
                return component
    return None


def check_step_widget(messages: Sequence[Mapping[str, Any]], widget: str, preset: str | None) -> None:
    """Raise ValueError unless the surface's first widget is ``widget`` (with ``preset`` for a calculator)."""
    component = first_widget(messages)
    shown = component.get("component") if component is not None else None
    if shown != widget:
        raise ValueError(f"the surface shows {shown or 'no widget'}, not the step's {widget}")
    if widget == CALCULATOR_WIDGET and component is not None and component.get("preset") != preset:
        raise ValueError(f"the calculator preset is {component.get('preset')!r}, not the step's {preset!r}")


def seed_calculator(messages: list[dict[str, Any]], event: WidgetInteractionEvent | None) -> list[dict[str, Any]]:
    """The surface with its calculator at the values the learner shared (``event``), so the turn that answers a
    widget interaction shows the calculator as the learner left it rather than at its preset's defaults. Only for a
    calculator's own event: a ValuationCalculator event whose input keys are all the shown calculator's; each finite
    number is kept within its input's range. Any other surface or event is returned as it is."""
    widget = first_widget(messages)
    if event is None or event.widget_name != CALCULATOR_WIDGET or widget is None:
        return messages
    keys = [item.get("key") for item in widget.get("inputs") or () if isinstance(item, Mapping)]
    if widget.get("component") != CALCULATOR_WIDGET or not event.inputs or not set(event.inputs) <= set(keys):
        return messages
    seeded = copy.deepcopy(messages)
    shown = first_widget(seeded)
    assert isinstance(shown, dict)
    for item in shown.get("inputs") or ():
        key = item.get("key") if isinstance(item, dict) else None
        value = event.inputs.get(key) if isinstance(key, str) else None
        if isinstance(value, bool) or not isinstance(value, int | float):
            continue
        low, high = item.get("min"), item.get("max")
        if isinstance(low, int | float):
            value = max(value, low)
        if isinstance(high, int | float):
            value = min(value, high)
        item["value"] = value
    return seeded


def submission_digest(answers: Sequence[AssessmentAnswer], session_state: LearnerCourseState | None) -> str:
    """A digest of a grade request's submission: the answers that count (a question's first answer, as grading
    reads them; their order otherwise does not matter) and the state the attempt is recorded on. Two submissions
    with one digest grade alike, so the same request sent again has the same digest."""
    counted: dict[str, AssessmentAnswer] = {}
    for answer in answers:
        counted.setdefault(answer.question_id, answer)
    payload = {
        "answers": [counted[question_id].model_dump(mode="json") for question_id in sorted(counted)],
        "state": None if session_state is None else session_state.model_dump(mode="json"),
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def is_keyed(item: PostClassQuestionItem) -> bool:
    """Whether a post-class item can be a graded question: a self-contained prompt (no CROSS_REFERENCE to another
    question), two or more options and a known answer."""
    option_ids = {option.id for option in item.options}
    keyed = len(option_ids) >= MIN_KEYED_OPTIONS and item.correct_option_id in option_ids
    return keyed and bool(item.prompt.strip()) and CROSS_REFERENCE.search(item.prompt) is None


def exam_ready_state(lesson: LessonSpec) -> LearnerCourseState:
    """A fresh state walked through every concept step of the lesson: its exam unlocked (``ready_for_exam``)."""
    state = start_lesson(LearnerCourseState(), lesson)
    for step in lesson.steps:
        state = record_step_check(state, lesson, step.id, passed=True)
        state = advance_step(state, lesson)
    return state


def _track_entry(track: CourseTrackSpec) -> dict[str, Any]:
    return {
        "id": track.id,
        "code": track.code,
        "label": track.label,
        "description": track.description,
        "course_slugs": list(track.course_slugs),
    }


def _course_fields(course: CourseSpec) -> dict[str, Any]:
    return {
        "slug": course.slug,
        "code": course.code,
        "title": course.title,
        "short_title": course.short_title,
        "track_id": course.track_id,
        "tagline": course.tagline,
        "outcome": course.outcome,
        "level": course.level,
        "estimated_hours": course.estimated_hours,
    }


def _facet_kinds(facet: ModuleFacet) -> frozenset[str]:
    counts = {"slide": facet.slide_chunks, "transcript": facet.transcript_chunks, "image": facet.image_chunks}
    return frozenset(kind for kind, count in counts.items() if count)


def _course_summary(course: CourseSpec) -> dict[str, Any]:
    return {**_course_fields(course), "lesson_ids": list(course.lesson_ids)}


def _lesson_entry(lesson: LessonSpec, *, has_postclass: bool) -> dict[str, Any]:
    return {
        "id": lesson.id,
        "order": lesson.order,
        "title": lesson.title,
        "summary": lesson.summary,
        "estimated_minutes": lesson.estimated_minutes,
        "level": lesson.level,
        "prerequisites": list(lesson.prerequisites),
        "has_postclass_tests": has_postclass,
        "steps": [
            {
                "id": step.id,
                "order": step.order,
                "title": step.title,
                "learning_objective": step.learning_objective,
                "target_widget": step.target_widget,
                "calculator_preset": step.calculator_preset,
            }
            for step in lesson.steps
        ],
        "assessment": {
            "step_id": lesson.assessment.step_id,
            "title": lesson.assessment.title,
            "question_count": lesson.assessment.question_count,
            "pass_threshold": lesson.assessment.pass_threshold,
        },
    }


# ---------------------------------------------------------------------------------------------------------------
# Turn internals
# ---------------------------------------------------------------------------------------------------------------


def _lesson(lesson_id: str) -> LessonSpec:
    lesson = catalog.find_lesson(lesson_id)
    if lesson is None:
        raise CourseRequestError(
            404, f"Unknown lesson {lesson_id!r}; a lesson id looks like 'acc-01-financial-statements-overview'"
        )
    return lesson


def _concept_step(lesson: LessonSpec, step_id: str) -> ConceptStepSpec:
    if step_id == lesson.assessment.step_id:
        raise CourseRequestError(
            422, f"{step_id!r} is the mastery test of lesson {lesson.id}; a turn is about one of its concept steps"
        )
    if step_id not in lesson.step_ids:
        raise CourseRequestError(
            422, f"lesson {lesson.id} has no step {step_id!r}; its steps are {', '.join(lesson.step_ids)}"
        )
    return lesson.step(step_id)


def _interaction(request: TurnRequest, lesson: LessonSpec, step: ConceptStepSpec) -> WidgetInteractionEvent:
    reported = request.widget_interaction
    if reported is None:
        raise CourseRequestError(422, "a widget_interaction turn needs its widget_interaction event")
    if reported.lesson_id is not None and reported.lesson_id != lesson.id:
        raise CourseRequestError(
            422, f"widget_interaction.lesson_id {reported.lesson_id!r} is not the turn's lesson {lesson.id!r}"
        )
    if reported.step_id is not None and reported.step_id != step.id:
        raise CourseRequestError(
            422, f"widget_interaction.step_id {reported.step_id!r} is not the turn's step {step.id!r}"
        )
    try:
        return reviewed_interaction(step.id, reported.event())
    except ValueError as error:
        raise CourseRequestError(422, str(error)) from error


def _transition(
    state: LearnerCourseState,
    lesson: LessonSpec,
    step: ConceptStepSpec,
    action: TurnAction,
    interaction: WidgetInteractionEvent | None,
) -> LearnerCourseState:
    """The state after the turn's action (module docstring). Raises LessonStateError."""
    if action == "start_step":
        started = start_lesson(state, lesson)
        if lesson_progress(started, lesson).active_step_id == step.id:
            return started
        return activate_step(started, lesson, step.id)
    if action in ("user_message", "still_confused"):
        if lesson_progress(state, lesson).steps[step.id].status == "locked":
            raise IllegalTransitionError(f"lesson {lesson.id}: step {step.id} is locked")
        return state
    if action == "widget_interaction":
        return record_interaction(state, lesson, step.id, interaction)
    if action == "advance_step":
        active = lesson_progress(state, lesson).active_step_id
        if active != step.id:
            raise IllegalTransitionError(
                f"lesson {lesson.id}: step {step.id} is not the active step ({active or 'none'}), so it cannot advance"
            )
        return advance_step(state, lesson)
    return remediate(state, lesson, step.id)


def _turn_words(request: TurnRequest) -> str:
    """The learner's words a turn reads: a user_message's message, a still_confused turn's focus concept (whitespace
    collapsed), else none."""
    if request.action == "user_message":
        return (request.message or "").strip()
    if request.action == "still_confused":
        return " ".join((request.focus_concept or "").split())
    return ""


def _welcome_step(state: LearnerCourseState, lesson: LessonSpec) -> ConceptStepSpec:
    """The step a welcome teaches: the started lesson's active concept step, else its first (the lesson is past
    its concept steps)."""
    active = lesson_progress(state, lesson).active_step_id
    return lesson.step(active) if active in lesson.step_ids else lesson.steps[0]


def _confusion_trigger(
    state: LearnerCourseState,
    lesson: LessonSpec,
    focus: ConceptStepSpec,
    tutor_action: TurnAction,
    message: str,
    interaction: WidgetInteractionEvent | None,
    history: Sequence[Turn],
) -> str | None:
    """What shows the learner is confused before any model runs, as the tutor's AdaptiveConfusionCapability reads
    the turn (``detect_confusion`` on the tutor's message and action, and the step's widget interactions), else
    None."""
    from ragbot.ai.capabilities import detect_confusion  # loads Pydantic AI (module docstring)

    words = interaction.summary if interaction is not None else message
    count = lesson_progress(state, lesson).steps[focus.id].interaction_count
    signal = detect_confusion(words.strip() or None, tutor_action, history, step_interaction_count=count)
    return signal.trigger if signal.detected else None


def _find_prereq_step(
    lesson: LessonSpec,
    step: ConceptStepSpec,
    explicit_step_id: str = "",
) -> tuple[LessonSpec, ConceptStepSpec] | None:
    target_id = explicit_step_id.strip() or (step.prerequisite_step_ids[0] if step.prerequisite_step_ids else "")
    if target_id:
        for course in catalog.COURSES:
            for item in course.lessons:
                if target_id in item.step_ids:
                    return item, item.step(target_id)
    found_course = catalog.find_course(lesson.course_slug)
    if found_course is not None and lesson.order > 1:
        prev = next((item for item in found_course.lessons if item.order == lesson.order - 1), None)
        if prev is not None and prev.steps:
            return prev, prev.steps[0]
    if step.order > 1 and lesson.steps:
        return lesson, lesson.steps[0]
    return None


def _resolve_detour_and_diagnosis(
    state: LearnerCourseState,
    lesson: LessonSpec,
    step: ConceptStepSpec,
    action: TurnAction,
    message: str,
    interaction: WidgetInteractionEvent | None,
) -> tuple[LearnerCourseState, dict[str, Any] | None, ConceptStepSpec | None]:
    """Resolve diagnostic signals and activate or return from a prerequisite detour when needed."""
    if interaction is not None and interaction.interaction_type == "detour_complete":
        return complete_detour(state), None, None

    if interaction is not None and interaction.interaction_type == "confusion_diagnosis":
        gap_kind = str(interaction.inputs.get("gap_kind", "example_gap"))
        diag: dict[str, Any] = {
            "gap_kind": gap_kind,
            "target_term": str(interaction.inputs.get("target_term", "")),
            "target_prereq_step_id": str(interaction.inputs.get("target_prereq_step_id", "")),
            "misconception_tag": str(interaction.inputs.get("misconception_tag", "")),
            "learner_world": str(interaction.inputs.get("learner_world", "")) or state.world_context,
        }
        if gap_kind == "prerequisite_gap":
            found = _find_prereq_step(lesson, step, diag["target_prereq_step_id"])
            if found is not None:
                prereq_lesson, prereq_step = found
                diag["target_prereq_step_id"] = prereq_step.id
                next_state = start_detour(
                    state,
                    prereq_lesson_id=prereq_lesson.id,
                    prereq_step_id=prereq_step.id,
                    return_lesson_id=lesson.id,
                    return_step_id=step.id,
                    reason=interaction.summary,
                )
                return next_state, diag, prereq_step
        return state, diag, None

    clinic_question = step.id == CLINIC_INVOICE_STEP_ID and action in ("user_message", "still_confused")
    clinic_lower = " ".join(message.replace("’", "'").split()).lower()
    clinic_double_sale = clinic_question and any(
        phrase in clinic_lower for phrase in ("second sale", "count it twice", "counted twice", "revenue again")
    )
    if clinic_question and any(word in clinic_lower for word in ("83,000", "83000", "arithmetic", "numbers")):
        return state, {"gap_kind": "math_gap", "learner_world": state.world_context}, None
    if clinic_question and (
        ("profit" in clinic_lower and any(w in clinic_lower for w in ("cash", "bank", "checking")))
        or ("same thing" in clinic_lower and any(w in clinic_lower for w in ("cash", "bank", "checking")))
    ):
        return (
            state,
            {
                "gap_kind": "misconception",
                "misconception_tag": "profit_equals_cash",
                "learner_world": state.world_context,
            },
            None,
        )
    if clinic_question and "receivable" in clinic_lower:
        return (
            state,
            {
                "gap_kind": "vocab_gap",
                "target_term": "accounts receivable",
                "learner_world": state.world_context,
            },
            None,
        )
    if action == "still_confused" or clinic_double_sale:
        clean_msg = " ".join(message.split()).strip()
        if not clean_msg or clean_msg.lower() in (step.title.strip().lower(), "this concept"):
            return state, {"gap_kind": "needs_diagnosis", "learner_world": state.world_context}, None
        lower = clean_msg.lower()
        if clinic_double_sale or any(kw in lower for kw in ("earlier", "forgot", "before", "previous", "prerequisite")):
            found = _find_prereq_step(lesson, step)
            found_step = found[1] if found else None
            diag = {
                "gap_kind": "prerequisite_gap",
                "target_prereq_step_id": found_step.id if found_step else "",
                "learner_world": state.world_context,
            }
            if clinic_double_sale:
                diag["misconception_tag"] = "payment_creates_second_sale"
            if found is not None:
                next_state = start_detour(
                    state,
                    prereq_lesson_id=found[0].id,
                    prereq_step_id=found[1].id,
                    return_lesson_id=lesson.id,
                    return_step_id=step.id,
                    reason=clean_msg,
                )
                return next_state, diag, found[1]
            return state, diag, None
        return state, None, None

    # Keep focus on active prerequisite detour only within its return or prerequisite lesson
    if (
        state.active_detour is not None
        and not state.active_detour.completed
        and lesson.id in (state.active_detour.return_lesson_id, state.active_detour.prereq_lesson_id)
    ):
        detour_lesson = catalog.find_lesson(state.active_detour.prereq_lesson_id)
        if detour_lesson is not None and state.active_detour.prereq_step_id in detour_lesson.step_ids:
            detour_step = detour_lesson.step(state.active_detour.prereq_step_id)
            return state, {"gap_kind": "prerequisite_gap", "target_prereq_step_id": detour_step.id}, detour_step
    return state, None, None


def _adaptive_plan(
    turn: PreparedTurn, directive: AdaptiveWidgetDirective, chunks: Sequence[RetrievedChunk], step_widget: str
) -> tuple[AdaptiveWidgetDirective, WidgetPlan]:
    """Select an unrepeated diagnostic or tailored visual for a confused learner."""
    from ragbot.ai.capabilities import select_simplifying_widget  # loads Pydantic AI (module docstring)

    step = turn.detour_focus_step or turn.focus
    if (
        directive.widget == "PredictCheckCard"
        and directive.diagnosis is not None
        and directive.diagnosis.gap_kind == "needs_diagnosis"
    ):
        return directive, WidgetPlan("PredictCheckCard", None, False)
    candidates = itertools.chain(
        (directive,),
        (
            select_simplifying_widget(
                cast(AdaptiveWidgetName, step_widget),
                turn.lesson.course_slug,
                step.title,
                preferred_angle=angle,
                calculator_preset=step.calculator_preset,
            )
            for angle in ADAPTIVE_FALLBACK_ANGLES
        ),
    )
    shown = turn.shown_widgets
    drawable: dict[str, tuple[AdaptiveWidgetDirective, WidgetPlan]] = {}
    for candidate in candidates:
        if candidate.widget == step_widget and directive.diagnosis is None:
            continue
        if candidate.widget == step_widget and candidate.widget in shown:
            continue
        if candidate.widget in drawable:
            continue
        plan = _widget_plan(step, chunks, (candidate.widget, candidate.calculator_preset))
        if plan.stand_in or plan.widget != candidate.widget:
            continue
        if candidate.widget not in shown and (candidate.widget != step_widget or candidate.diagnosis is not None):
            return candidate, plan
        drawable[candidate.widget] = (candidate, plan)
    if not drawable:
        return directive, _widget_plan(step, chunks, (directive.widget, directive.calculator_preset))
    return drawable[min(drawable, key=lambda name: shown.index(name) if name in shown else -1)]


def _taught_step(
    state: LearnerCourseState, lesson: LessonSpec, step: ConceptStepSpec, action: TurnAction
) -> tuple[ConceptStepSpec, TurnAction, bool]:
    """The step the turn teaches, the action the tutor sees, and whether advance_step reached the Mastery Test."""
    if action != "advance_step":
        return step, action, False
    progress = lesson_progress(state, lesson)
    active = progress.active_step_id
    if active is None or active not in lesson.step_ids:
        return step, "advance_step", True
    following: TurnAction = "remediate" if progress.steps[active].status == "needs_review" else "start_step"
    return lesson.step(active), following, False


def _offered_experiment(turn: PreparedTurn, plan: WidgetPlan) -> str | None:
    """The taught step's guided experiment when the turn offers it (module docstring): not for a stand-in, which
    cannot run it; not once the learner has done it, on the widget_interaction turn that reports it and while the
    step is "interacted" (a step to review offers it again); not on the turn that reaches the Mastery Test; and not
    to a confused learner, who gets a simpler widget instead of the step's."""
    if plan.stand_in or turn.exam_ready or turn.interaction is not None or turn.confusion_trigger is not None:
        return None
    if lesson_progress(turn.state, turn.lesson).steps[turn.focus.id].status == "interacted":
        return None
    return turn.focus.guided_experiment


_QUERY_TOKEN = re.compile(r"[a-z0-9]+")
_CONVERSATIONAL_TOKENS = frozenset(
    """
    a about above after again against all also am an and any are as at be because been before being below
    between both but by can could did do does doing done down during each either else etc few for from further
    get gets give given go goes going had has have having he her here hers him his how however i if in into is
    it its itself just let like many may me might more most much must my no nor not now of off on once one only
    or other our out over own per please put same say says said see she should so some such take taken tell than
    that the their them then there these they this those through thus to too under until up upon us use used
    using very via vs want was we well were what when where whether which while who whom why will with within
    without would yes yet you your explain describe mean means meaning define definition example examples know
    need needs think really ok okay course courses class lecture lectures professor damodaran aswath material
    materials question questions answer help understand important matter matters way ways thing things make
    makes made come keep look find show try work call behind happen happens happened seem seems hmm
    don doesn didn isn aren wasn weren hasn haven hadn won wouldn couldn shouldn ll ve re
    simple simply simpler simplify basic basics basically overview summary summarize summarise recap idea
    ideas concept concepts intuition intuitive intuitively explained explaining elaborate clarify
    clarification clearer clearly confused confusing confusion lost slow slower slowly detail details
    break breakdown analogy analogies care thanks thank sense sure great cool nice got lesson lessons step steps
    teach teaching learn learning word words next previous repeat slider sliders widget button click input
    inputs eli5 walk through big picture layman plain english real world life
    """.split()
)


def _substantive_tokens(text: str) -> set[str]:
    """Non-conversational content tokens in ``text`` (pure Python, zero pydantic_ai imports)."""
    return {
        token for token in _QUERY_TOKEN.findall(text.lower()) if len(token) >= 2 and token not in _CONVERSATIONAL_TOKENS
    }


def _session_boost(
    chunk: RetrievedChunk,
    *,
    exact_sessions: frozenset[str],
    base_sessions: frozenset[str],
    anchor: tuple[str, str] | None,
    exact_boost: float = SESSION_EXACT_BOOST,
    base_boost: float = SESSION_BASE_BOOST,
) -> float:
    key = chunk_session_key(chunk)
    if key is None:
        return 1.0
    if exact_sessions:
        if key in exact_sessions:
            return exact_boost
        if session_base(key) in base_sessions:
            return base_boost
        return 1.0
    if anchor is not None and canonical_module(chunk.module) == anchor[0]:
        if key == anchor[1]:
            return exact_boost
        if session_base(key) == session_base(anchor[1]):
            return base_boost
    return 1.0


def _select_lesson_chunks(
    result: RetrievalResult,
    *,
    preferred_sessions: Sequence[str] = (),
    allow_anchor: bool = False,
    exact_boost: float = SESSION_EXACT_BOOST,
    base_boost: float = SESSION_BASE_BOOST,
    top_n: int = LESSON_TOP_N,
) -> list[RetrievedChunk]:
    """Precision selection over a lesson search pool: applies soft session boost for ``preferred_sessions`` (or a
    rank-1 ``(canonical_module, session)`` anchor on multi-offering courses when ``allow_anchor`` is True), then
    prunes low-relevance tail chunks while preserving at least ``MIN_LESSON_CHUNKS`` when available."""
    if not result.chunks:
        return []
    if len(result.scores) != len(result.chunks):
        return list(result.chunks[:top_n])

    exact_sessions = frozenset(preferred_sessions)
    base_sessions = frozenset(session_base(key) for key in exact_sessions)
    anchor: tuple[str, str] | None = None
    if not exact_sessions and allow_anchor:
        first_session = chunk_session_key(result.chunks[0])
        if first_session is not None:
            anchor = (canonical_module(result.chunks[0].module), first_session)

    scored: list[tuple[float, float, int, RetrievedChunk]] = []
    for index, (chunk, raw_score) in enumerate(zip(result.chunks, result.scores, strict=True)):
        boost = _session_boost(
            chunk,
            exact_sessions=exact_sessions,
            base_sessions=base_sessions,
            anchor=anchor,
            exact_boost=exact_boost,
            base_boost=base_boost,
        )
        boosted = raw_score * boost if raw_score > 0 else raw_score
        scored.append((boosted, raw_score, index, chunk))
    scored.sort(key=lambda item: (-item[0], item[2]))

    top_boosted = scored[0][0]
    min_keep = min(MIN_LESSON_CHUNKS, top_n, len(scored))
    pinecone_floor = result.backend == "pinecone"
    kept: list[RetrievedChunk] = []
    for boosted, raw_score, _index, chunk in scored:
        if len(kept) >= top_n:
            break
        if len(kept) >= min_keep:
            if top_boosted > 0 and boosted < top_boosted * LESSON_MIN_RELATIVE_SCORE:
                break
            if pinecone_floor and raw_score < PINECONE_MIN_RERANK_SCORE:
                continue
        kept.append(chunk)
    return kept


def _finalize_tutor_reply(turn: PreparedTurn, tutor: TutorTurn, streamed: str) -> tuple[_Reply, list[str], bool]:
    """Build the final ``_Reply`` and any trailing delta pieces (with a reset flag if final text diverged)."""
    from ragbot.ai.agents import word_chunks  # loads Pydantic AI (module docstring)

    output = tutor.output
    used = () if output.is_refusal else tuple(output.used_excerpt_numbers)
    text = output.answer_markdown
    if turn.exam_ready and not output.is_refusal and "Mastery Test" not in text:
        text = f"{text.rstrip()}\n\n{MASTERY_TEST_INVITATION}"
    needs_reset = not text.startswith(streamed)
    tail = text if needs_reset else text[len(streamed) :]
    reply = _Reply(
        text=text,
        used=used,
        usage=_agent_usage(tutor.usage, tutor.model_name),
        model=tutor.model_name,
        key_takeaway=output.key_takeaway,
        next_action_hint=output.next_action_hint,
        ready_to_advance=output.ready_to_advance,
        directive=output.adaptive_widget,
    )
    return reply, word_chunks(tail), needs_reset


def _adaptive_event_payload(shown: AdaptiveWidgetDirective, turn: PreparedTurn, step_widget: str) -> dict[str, Any]:
    return {
        "triggered": True,
        "reason": shown.reason,
        "simplification_angle": shown.simplification_angle,
        # What the learner was looking at: the last widget shown on this step, else the step's.
        "previous_widget": turn.shown_widgets[-1] if turn.shown_widgets else step_widget,
        "widget": shown.widget,
        "focus_concept": shown.focus_concept,
    }


def _assessment_response(assessment: GeneratedAssessment, excerpts: Sequence[RetrievedChunk]) -> dict[str, Any]:
    by_id = {chunk.id: chunk for chunk in excerpts}
    cited = list(dict.fromkeys(q.source_chunk_id for q in assessment.questions if q.source_chunk_id in by_id))
    return {
        "assessment": public_assessment(assessment),
        "surface_messages": assessment_surface(assessment, cited),
        "source_chunks": [
            chunk_dto(by_id[chunk_id], rank=rank, used=True) for rank, chunk_id in enumerate(cited, start=1)
        ],
    }


def _load_stored_state(store: ProgressStore, key: str) -> LearnerCourseState:
    with _store_errors():
        return store.load(key)


async def _cancel_task(task: asyncio.Task[Any]) -> None:
    if not task.done():
        task.cancel()
    with suppress(asyncio.CancelledError, Exception):
        await task


def _turn_query(turn: PreparedTurn) -> str:
    """The search text: for a substantive learner question (>=2 non-conversational tokens), search the learner's
    question directly without prepending the step's retrieval_query bag; otherwise combine the taught step's
    retrieval query (or the lesson's assessment topics once the exam is next) with the learner's words or
    interaction summary."""
    lesson = turn.lesson
    if turn.exam_ready:
        return " ".join(lesson.assessment.topics) or f"{lesson.title} {lesson.summary}"
    base = (turn.detour_focus_step or turn.focus).retrieval_query
    extra = turn.message or (turn.interaction.summary.strip() if turn.interaction is not None else "")
    if not extra:
        return base
    if turn.action == "user_message" and len(_substantive_tokens(extra)) >= MIN_SUBSTANTIVE_QUERY_TOKENS:
        return extra
    return f"{base} {extra}"


def _tutor_message(turn: PreparedTurn) -> str:
    """The learner's words for the tutor: the message, the interaction summary, or none (the step is taught)."""
    if turn.interaction is not None:
        return turn.interaction.summary
    return turn.message


def _widget_question(turn: PreparedTurn) -> str:
    base = _tutor_message(turn).strip() or f"{turn.focus.title}: {turn.focus.learning_objective}"
    if turn.interaction is not None and turn.interaction.inputs:
        pairs = ", ".join(f"{key}={value}" for key, value in turn.interaction.inputs.items())
        return f"{base} (Active inputs: {pairs})"
    return base


def _widget_request(
    step: ConceptStepSpec,
    question: str,
    answer: str,
    chunks: Sequence[RetrievedChunk],
    experiment: str | None,
    target: tuple[str, str | None] | None = None,
    *,
    world_context: str = "",
    diagnosis: dict[str, Any] | None = None,
    warmup_questions: tuple[dict[str, Any], ...] = (),
) -> WidgetRequest:
    """The offline builder's request for the step's widget (``target``, a widget and its preset, instead when given),
    carrying learner adaptation context (``world_context``, ``diagnosis``, ``warmup_questions``)."""
    from ragbot.ai.offline_models import WidgetRequest  # loads Pydantic AI (module docstring)

    widget, preset = target if target is not None else (step.target_widget, step.calculator_preset)
    return WidgetRequest(
        question=question,
        answer=answer,
        excerpts=tuple(chunks),
        target_widget=widget,
        target_preset=preset,
        guided_experiment=experiment,
        key_takeaway=step.key_takeaway,
        step_id=step.id,
        step_title=step.title,
        world_context=world_context,
        diagnosis=diagnosis,
        warmup_questions=warmup_questions,
    )


def _widget_plan(
    step: ConceptStepSpec, chunks: Sequence[RetrievedChunk], target: tuple[str, str | None] | None = None
) -> WidgetPlan:
    """The widget the turn shows for ``step`` (or for ``target`` instead) on these excerpts. It needs neither the
    question nor the answer: a course step always names its target."""
    from ragbot.ai.offline_models import plan_widget

    return WidgetPlan(*plan_widget(_widget_request(step, "", "", chunks, None, target)))


def _reason(err: BaseException) -> str:
    """A short reason for the log: a ValueError's own text, else the error's type (no client text in the log)."""
    if isinstance(err, ValueError):
        return " ".join(str(err).split())[:160] or type(err).__name__
    return type(err).__name__


def _stored_assessment(
    key: str, store: ProgressStore, assessment_id: str
) -> tuple[GeneratedAssessment | None, str | None]:
    """The learner's test in the progress store and the digest it was graded with (None while ungraded); no test
    when the learner has none of that id (unknown, expired, another learner's) or the stored one is unreadable (a
    Logfire warning)."""
    with _store_errors():
        found = store.load_assessment(key, assessment_id)
    if found is None:
        return None, None
    try:
        return GeneratedAssessment.model_validate_json(found[0]), found[1]
    except ValueError as error:
        logfire.warn(
            "Unreadable stored mastery test {assessment_id}: {reason}",
            assessment_id=assessment_id,
            reason=type(error).__name__,
        )
        return None, None


def _recorded_grade(
    store: ProgressStore,
    key: str,
    lesson: LessonSpec,
    assessment_id: str,
    digest: str,
    result: AssessmentResult,
    session_state: LearnerCourseState | None,
    profile: LearnerProfile | None,
    *,
    retry: bool,
) -> LearnerCourseState:
    """Record a first grade against the latest state under lock. A ``retry`` (the test was graded with this digest), or a grade that
    loses a race to its twin, changes nothing and gets the stored state: no attempt is counted twice. Raises
    CourseRequestError: 409 for a state whose exam is locked or a test graded with other answers meanwhile, 404 for
    a test that is gone."""
    if not retry:
        with _transition_errors():
            recorded, saved = store.record_grade(key, assessment_id, digest, session_state, lesson, result, profile)
        if recorded is None:
            raise CourseRequestError(404, _unknown_assessment(assessment_id))
        if recorded != digest:
            raise CourseRequestError(409, _already_graded(assessment_id))
        if saved is not None:
            return saved
    return store.load(key)


def _history_lesson_title(lesson_id: str) -> str:
    lesson = catalog.find_lesson(lesson_id)
    return lesson_id if lesson is None else lesson.title


def _unknown_assessment(assessment_id: str) -> str:
    return f"Unknown or expired assessment_id {assessment_id!r}. Generate a new mastery test."


def _already_graded(assessment_id: str) -> str:
    return (
        f"assessment {assessment_id!r} was already graded with other answers. Generate a new mastery test to try again."
    )


def _learner(learner_id: str) -> str:
    try:
        return learner_key(learner_id)
    except ValueError as err:
        raise CourseRequestError(422, str(err)) from err


@contextmanager
def _transition_errors() -> Iterator[None]:
    """LessonStateError as the HTTP status it stands for: 409 for an illegal transition, else 422."""
    try:
        yield
    except IllegalTransitionError as err:
        raise CourseRequestError(409, str(err)) from err
    except LessonStateError as err:  # UnknownStepError, AssessmentMismatchError
        raise CourseRequestError(422, str(err)) from err


@contextmanager
def _store_errors() -> Iterator[None]:
    """A database the store cannot use is a 503; the reason stays in the server log (it may name a path)."""
    try:
        yield
    except sqlite3.Error as err:
        logger.exception("The course progress store failed")
        raise CourseRequestError(
            503, "The progress store (RAGBOT_STATE_DB) cannot be read or written. Check the server log."
        ) from err
    except ProgressStoreUnavailable as err:
        logger.exception("The course progress store failed")
        raise CourseRequestError(
            503, "The progress store (DATABASE_URL) cannot be read or written. Check the server log."
        ) from err


@contextmanager
def _agent_errors(settings: Settings, what: str) -> Iterator[None]:
    """Pydantic AI failures as the chat stream reports them (``ragbot.answer.map_model_error``): AskError, and
    ProviderUnavailableError when the active provider cannot be reached."""
    from pydantic_ai.exceptions import (
        AgentRunError,
        ModelAPIError,
        ModelConnectionError,
        ModelHTTPError,
        ModelRequestTimeout,
        OutputTokenLimitExceeded,
    )

    try:
        yield
    except (
        ModelConnectionError,
        ModelRequestTimeout,
        ModelHTTPError,
        ModelAPIError,
        OutputTokenLimitExceeded,
        AgentRunError,
    ) as err:
        from ragbot.answer import map_model_error

        raise map_model_error(err, settings, what=what) from err


__all__ = [
    "ADAPTIVE_FALLBACK_ANGLES",
    "ASSESSMENT_CACHE_SIZE",
    "ASSESSMENT_EXCERPTS_PER_STEP",
    "EVIDENCE_CANDIDATES",
    "LESSON_MIN_RELATIVE_SCORE",
    "LESSON_SEARCH_POOL",
    "LESSON_TOP_N",
    "MIN_LESSON_CHUNKS",
    "MIN_STEP_CHUNKS",
    "MODEL_TRIGGER",
    "PINECONE_MIN_RERANK_SCORE",
    "SESSION_BASE_BOOST",
    "SESSION_EXACT_BOOST",
    "AssessmentCache",
    "CourseOrchestrator",
    "CourseRequestError",
    "CourseWidgetInteraction",
    "LessonRetriever",
    "PreparedTurn",
    "TurnRequest",
    "WidgetPlan",
    "assessment_surface",
    "check_step_widget",
    "exam_ready_state",
    "first_widget",
    "is_keyed",
    "journey_payload",
    "lesson_state_payload",
    "public_assessment",
    "seed_calculator",
    "storage_backend",
    "submission_digest",
]
