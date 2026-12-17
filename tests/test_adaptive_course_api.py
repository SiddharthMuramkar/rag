"""The v2 adaptive course API (v2 SPEC 7): the lesson-turn route ``POST /api/course/lessons/{lesson_id}/turn`` with
the warm welcome (``welcome_lesson``) and the "I don't understand" turn (``still_confused``), the ``answer_delta``
and ``adaptive_widget`` frames, ``GET /api/course/journey`` and ``POST /api/course/preferences`` (Unlock All), and
the progress the v2 route keeps. Offline throughout: the local corpus or a stub retriever, the offline models or
FunctionModels, SQLite in a temp directory; no network.
"""

import sqlite3
from collections.abc import Iterator
from dataclasses import replace
from typing import Any

import logfire
import pytest
from fastapi.testclient import TestClient
from pydantic_ai.exceptions import ModelAPIError
from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo

from ragbot.a2ui_contract import PROTOCOL_VERSION, WIDGET_NAMES, WIDGETS_SURFACE_ID
from ragbot.ai.capabilities import ANGLE_WIDGETS
from ragbot.ai.offline_models import tutor_function
from ragbot.answer import REFUSAL
from ragbot.config import REPO_ROOT
from ragbot.course.catalog import COURSES
from ragbot.course.models import LearnerCourseState
from ragbot.course.service import exam_ready_state
from ragbot.course.state import advance_step, record_interaction, start_lesson
from ragbot.course.storage import SQLiteStateStore
from ragbot.observability import scrubbing_policy
from ragbot.server import create_app
from tests.test_course_api import (
    ANSWER_KEYS,
    LESSON,
    LESSON_ID,
    OFFLINE,
    PROGRESS,
    S1,
    S2,
    TURN,
    VIEW_KEYS,
    StreamedTurn,
    StubRetriever,
    assert_shows_simpler_widget,
    assert_shows_step_widget,
    assert_turn_frames,
    function_model,
    raising_model,
    shape,
    shown_widget,
    spans_named,
    started_state,
    state_on,
    stub_chunk,
    wait_for_warmup,
)
from tests.test_progress_store import SECRET, SIGNED_USER, signed
from tests.test_progress_store import live_settings as live_progress_settings
from tests.test_server import sse_frames

JOURNEY = "/api/course/journey"
PREFERENCES = "/api/course/preferences"
SEQUENCE = [lesson for course in COURSES for lesson in course.lessons]  # the journey's order: Course 1 -> N
FIRST = SEQUENCE[0]
LOCKED = COURSES[1].lessons[0]  # the next course's first lesson: locked for a learner who mastered nothing
ANA = {"x-learner-id": "ana"}
CONFUSED = "I don't get it, can you break this down?"


def lesson_path(lesson_id: str) -> str:
    return f"/api/course/lessons/{lesson_id}/turn"


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    """The offline server on the committed corpus, without a progress store."""
    logfire.configure(send_to_logfire=False, console=False, scrubbing=scrubbing_policy())
    with TestClient(create_app(OFFLINE, REPO_ROOT)) as test_client:
        wait_for_warmup()
        yield test_client


def stub_retriever() -> StubRetriever:
    return StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])


def stored_client(tmp_path, retriever: StubRetriever | None = None, **seams: Any) -> TestClient:
    """An offline server that keeps progress in SQLite, on stub excerpts."""
    settings = replace(OFFLINE, state_db_path=tmp_path / "progress.db")
    return TestClient(create_app(settings, REPO_ROOT, course_retriever=retriever or stub_retriever(), **seams))


def lesson_turn(client: TestClient, lesson_id: str, body: dict[str, Any], headers: dict | None = None) -> StreamedTurn:
    """One successful turn of the v2 lesson route, its frames checked (``assert_turn_frames``)."""
    response = client.post(lesson_path(lesson_id), json=body, headers=headers or {})
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")
    streamed = assert_turn_frames(sse_frames(response.text))
    assert set(streamed.view) == VIEW_KEYS and set(streamed.answer) == ANSWER_KEYS
    return streamed


def with_directive(directive: dict[str, Any]):
    """The offline tutor, choosing ``directive`` as the learner's simpler widget."""

    def respond(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        [part] = tutor_function(messages, info).parts
        assert isinstance(part, ToolCallPart)
        args = {**part.args_as_dict(), "adaptive_widget": directive}
        return ModelResponse(parts=[ToolCallPart(part.tool_name, args, tool_call_id=part.tool_call_id)])

    return function_model(respond, "choosing-tutor")


# ---------------------------------------------------------------------------------------------------------------
# The warm welcome
# ---------------------------------------------------------------------------------------------------------------


def test_a_welcome_opens_the_lesson_and_streams_its_answer_before_the_answer_frame(client):
    streamed = lesson_turn(client, FIRST.id, {"action": "welcome_lesson"})

    events = [event for event, _ in streamed.frames]
    assert events.index("answer_delta") < events.index("lesson_state") < events.index("answer")
    deltas = [data["delta"] for event, data in streamed.frames if event == "answer_delta"]
    assert len(deltas) > 1 and "".join(deltas) == streamed.answer["text"]
    assert "Welcome" in streamed.answer["text"] and FIRST.title in streamed.answer["text"]
    assert "## Welcome to" not in streamed.answer["text"] and "### Step " not in streamed.answer["text"]
    assert (streamed.answer["refusal"], streamed.answer["confusion_detected"]) == (False, False)
    first = FIRST.steps[0]
    assert (streamed.view["lesson_id"], streamed.view["active_step_id"]) == (FIRST.id, first.id)
    assert streamed.view["lesson_status"] == "in_progress"
    assert_shows_step_widget(streamed.widgets_surface, first)
    journey = streamed.view["journey"]
    assert [course["slug"] for course in journey["courses"]] == [course.slug for course in COURSES]
    assert journey["recommended_lesson_id"] == FIRST.id
    assert streamed.adaptive is None


def test_a_welcome_resumes_the_active_step_and_moves_nothing(client):
    started = start_lesson(LearnerCourseState(), FIRST)
    state = advance_step(record_interaction(started, FIRST, FIRST.steps[0].id), FIRST).model_dump(mode="json")

    body = {"action": "welcome_lesson", "step_id": FIRST.steps[3].id, "session_state": state}
    streamed = lesson_turn(client, FIRST.id, body)  # a welcome teaches the active step, whatever step_id names

    assert streamed.view["active_step_id"] == FIRST.steps[1].id
    assert streamed.state == state
    assert shown_widget(streamed.widgets_surface)["component"] == FIRST.steps[1].target_widget


def test_a_welcome_past_the_concept_steps_teaches_the_first_one(client):
    state = exam_ready_state(FIRST).model_dump(mode="json")

    streamed = lesson_turn(client, FIRST.id, {"action": "welcome_lesson", "session_state": state})

    assert (streamed.view["lesson_status"], streamed.view["active_step_id"]) == (
        "ready_for_exam",
        FIRST.assessment.step_id,
    )
    assert streamed.state == state
    assert shown_widget(streamed.widgets_surface)["component"] == FIRST.steps[0].target_widget


def test_a_locked_lesson_is_a_409_unless_unlock_all_is_on(client):
    refused = client.post(lesson_path(LOCKED.id), json={"action": "welcome_lesson"})

    assert refused.status_code == 409
    assert LOCKED.id in refused.json()["detail"] and "Unlock All" in refused.json()["detail"]
    unlocked = LearnerCourseState(unlock_all_mode=True).model_dump(mode="json")
    opened = lesson_turn(client, LOCKED.id, {"action": "welcome_lesson", "session_state": unlocked})
    assert opened.view["lesson_status"] == "in_progress" and opened.state["unlock_all_mode"] is True


@pytest.mark.parametrize(
    ("path", "body", "status"),
    [
        (lesson_path(FIRST.id), {"action": "start_step"}, 422),  # only a welcome may leave out its step
        (lesson_path(FIRST.id), {"action": "still_confused"}, 422),
        (lesson_path(FIRST.id), {"action": "welcome_lesson", "step_id": FIRST.assessment.step_id}, 422),
        (lesson_path(FIRST.id), {"action": "welcome_lesson", "lesson_id": FIRST.id}, 422),  # the lesson is the path's
        (lesson_path(FIRST.id), {"action": "welcome_lesson", "focus_concept": "x" * 201}, 422),
        (lesson_path("not-a-lesson"), {"action": "welcome_lesson"}, 404),
        (lesson_path(LESSON_ID), {"step_id": S2, "action": "still_confused", "session_state": started_state()}, 409),
    ],
    ids=["no-step", "confused-without-step", "exam-step", "lesson-in-body", "long-focus", "unknown-lesson", "locked"],
)
def test_a_lesson_turn_is_refused_before_it_streams(client, path, body, status):
    response = client.post(path, json=body)

    assert response.status_code == status, response.text
    assert response.headers["content-type"].startswith("application/json")


# ---------------------------------------------------------------------------------------------------------------
# The "I don't understand" turn and the simpler widget
# ---------------------------------------------------------------------------------------------------------------


def test_the_i_dont_understand_turn_swaps_in_a_simpler_widget(capfire):
    client = TestClient(create_app(OFFLINE, REPO_ROOT, course_retriever=stub_retriever()))
    state = state_on(S1)

    streamed = lesson_turn(client, LESSON_ID, {"step_id": S1, "action": "still_confused", "session_state": state})

    assert_shows_simpler_widget(streamed, LESSON.step(S1))
    adaptive = streamed.adaptive
    assert adaptive is not None and adaptive["triggered"] is True
    assert adaptive["widget"] in {"PredictCheckCard", ANGLE_WIDGETS[adaptive["simplification_angle"]]}
    assert adaptive["focus_concept"] == LESSON.step(S1).title
    assert streamed.state == state  # the turn moves the learner nowhere
    [span] = spans_named(capfire, "course.adaptive_widget")
    attributes = span["attributes"]
    assert attributes["adaptive.trigger"] == "explicit_button"
    assert (attributes["adaptive.previous_widget"], attributes["adaptive.widget"]) == (
        adaptive["previous_widget"],
        adaptive["widget"],
    )
    [turn_span] = spans_named(capfire, "course.turn")
    assert turn_span["attributes"]["adaptive"] is True and turn_span["attributes"]["widget"] == adaptive["widget"]


def test_a_confused_question_adapts_the_turn_too(capfire):
    client = TestClient(create_app(OFFLINE, REPO_ROOT, course_retriever=stub_retriever()))

    body = {"step_id": S2, "action": "user_message", "message": CONFUSED, "session_state": state_on(S2)}
    streamed = lesson_turn(client, LESSON_ID, body)

    assert_shows_simpler_widget(streamed, LESSON.step(S2))
    [span] = spans_named(capfire, "course.adaptive_widget")
    assert span["attributes"]["adaptive.trigger"] == "confusion_phrase"
    assert CONFUSED not in str(span["attributes"])  # never the learner's words


def test_the_tutors_own_simpler_widget_is_the_one_shown(capfire):
    directive = {
        "widget": "FinancialComparisonTable",
        "calculator_preset": None,
        "reason": "A side-by-side table puts real numbers on the pre-tax and after-tax cost of debt.",
        "simplification_angle": "concrete_numbers",
        "focus_concept": "The tax benefit of debt",
    }
    models = {"tutor": with_directive(directive)}
    client = TestClient(create_app(OFFLINE, REPO_ROOT, course_retriever=stub_retriever(), course_models=models))

    streamed = lesson_turn(client, LESSON_ID, {"step_id": S2, "action": "start_step", "session_state": state_on(S2)})

    assert streamed.answer["confusion_detected"] is True
    assert streamed.adaptive == {
        "triggered": True,
        "reason": directive["reason"],
        "simplification_angle": "concrete_numbers",
        "previous_widget": "FormulaBreakdownCard",
        "widget": "FinancialComparisonTable",
        "focus_concept": directive["focus_concept"],
    }
    assert shown_widget(streamed.widgets_surface)["component"] == "FinancialComparisonTable"
    [span] = spans_named(capfire, "course.adaptive_widget")
    assert span["attributes"]["adaptive.trigger"] == "model"


def test_a_model_directive_for_a_concept_map_swaps_in_the_concept_map():
    directive = {
        "widget": "ConceptBreakdownMap",
        "calculator_preset": None,
        "reason": "A concept map links the risk-free rate and the premium.",
        "simplification_angle": "analogy_map",
        "focus_concept": "Risk-free rate and equity risk premium",
    }
    models = {"tutor": with_directive(directive)}
    client = TestClient(create_app(OFFLINE, REPO_ROOT, course_retriever=stub_retriever(), course_models=models))

    streamed = lesson_turn(client, LESSON_ID, {"step_id": S2, "action": "start_step", "session_state": state_on(S2)})

    adaptive = streamed.adaptive
    assert adaptive is not None and adaptive["previous_widget"] == "FormulaBreakdownCard"
    # The concept map is a catalog widget (SPEC 8.1): the model's own directive is drawn, reason and all.
    assert adaptive["widget"] == shown_widget(streamed.widgets_surface)["component"] == "ConceptBreakdownMap"
    assert adaptive["reason"] == directive["reason"]
    assert adaptive["widget"] == ANGLE_WIDGETS[adaptive["simplification_angle"]]


def test_a_refusal_never_adapts():
    client = TestClient(create_app(OFFLINE, REPO_ROOT, course_retriever=StubRetriever()))

    body = {"step_id": S1, "action": "still_confused", "session_state": state_on(S1)}
    streamed = lesson_turn(client, LESSON_ID, body)

    assert streamed.answer["text"] == REFUSAL and streamed.answer["confusion_detected"] is False
    assert streamed.streamed_text == REFUSAL and streamed.adaptive is None
    # The step's own widget, without its experiment: a confused learner is not sent off to experiment.
    assert shown_widget(streamed.widgets_surface)["component"] == LESSON.step(S1).target_widget
    assert streamed.view["guided_experiment"] is None
    assert LESSON.step(S1).guided_experiment not in str(streamed.widgets_surface)


def test_the_simpler_widget_action_is_a_still_confused_turn_on_its_concept():
    retriever = stub_retriever()
    client = TestClient(create_app(OFFLINE, REPO_ROOT, course_retriever=retriever))
    envelope = {
        "version": PROTOCOL_VERSION,
        "action": {
            "name": "request_simpler_widget",
            "surfaceId": WIDGETS_SURFACE_ID,
            "context": {"lessonId": LESSON_ID, "stepId": S1, "focusConcept": "interest coverage"},
        },
    }
    answered = client.post("/api/a2ui/action", json=envelope)
    assert answered.status_code == 200, answered.text
    course_action = dict(answered.json()["course_action"])

    action = course_action.pop("type")
    lesson_id = course_action.pop("lesson_id")
    body = {**course_action, "action": action, "session_state": state_on(S1)}
    streamed = lesson_turn(client, lesson_id, body)

    assert (action, lesson_id, body["focus_concept"]) == ("still_confused", LESSON_ID, "interest coverage")
    assert_shows_simpler_widget(streamed, LESSON.step(S1))
    assert retriever.calls[0]["query"] == f"{LESSON.step(S1).retrieval_query} interest coverage"


def test_the_v1_turn_route_takes_the_v2_actions_too(client):
    streamed = assert_turn_frames(
        sse_frames(
            client.post(
                TURN,
                json={"lesson_id": LESSON_ID, "step_id": S1, "action": "still_confused", "session_state": state_on(S1)},
            ).text
        )
    )

    assert_shows_simpler_widget(streamed, LESSON.step(S1))


# ---------------------------------------------------------------------------------------------------------------
# The progress the v2 route keeps
# ---------------------------------------------------------------------------------------------------------------


def test_the_lesson_route_starts_from_and_saves_the_learners_stored_progress(tmp_path):
    client = stored_client(tmp_path)

    welcomed = lesson_turn(client, FIRST.id, {"action": "welcome_lesson"}, ANA)
    first, second = FIRST.steps[0].id, FIRST.steps[1].id
    assert (
        client.post(lesson_path(FIRST.id), json={"step_id": first, "action": "advance_step"}, headers=ANA).status_code
        == 409
    )
    checked = lesson_turn(
        client,
        FIRST.id,
        {
            "step_id": first,
            "action": "widget_interaction",
            "widget_interaction": {
                "widget_name": FIRST.steps[0].target_widget,
                "interaction_type": "predict_answer",
                "summary": "Predicted recording past facts",
                "inputs": {"correct": True},
                "outputs": {"is_correct": 1.0},
            },
        },
        ANA,
    )
    moved = lesson_turn(client, FIRST.id, {"step_id": first, "action": "advance_step"}, ANA)  # from the stored state

    assert checked.view["can_advance"] is True
    assert welcomed.state["learner_id"] == moved.state["learner_id"] == "ana"
    assert moved.view["active_step_id"] == second and moved.view["step_statuses"][first] == "completed"
    loaded = client.get(PROGRESS, headers=ANA).json()
    assert (loaded["persisted"], loaded["state"], loaded["storage_backend"]) == (True, moved.state, "sqlite")
    assert client.get(PROGRESS, headers={"x-learner-id": "bo"}).json()["state"]["lessons"] == {}


def test_a_posted_session_state_guides_the_turn_without_erasing_stored_steps(tmp_path):
    client = stored_client(tmp_path)
    lesson_turn(client, FIRST.id, {"action": "welcome_lesson"}, ANA)
    first = FIRST.steps[0].id
    lesson_turn(
        client,
        FIRST.id,
        {
            "step_id": first,
            "action": "widget_interaction",
            "widget_interaction": {
                "widget_name": FIRST.steps[0].target_widget,
                "interaction_type": "predict_answer",
                "summary": "Completed step 1 check",
                "inputs": {"correct": True},
                "outputs": {"is_correct": 1.0},
            },
        },
        ANA,
    )
    lesson_turn(client, FIRST.id, {"step_id": first, "action": "advance_step"}, ANA)

    fresh = start_lesson(LearnerCourseState(learner_id="ana"), FIRST).model_dump(mode="json")
    streamed = lesson_turn(client, FIRST.id, {"action": "welcome_lesson", "session_state": fresh}, ANA)

    assert streamed.view["active_step_id"] == FIRST.steps[0].id
    assert client.get(PROGRESS, headers=ANA).json()["state"] == streamed.state
    steps = streamed.state["lessons"][FIRST.id]["steps"]
    assert steps[FIRST.steps[0].id]["status"] == "completed"
    assert steps[FIRST.steps[1].id]["status"] == "active"


def test_a_failed_turn_saves_nothing(tmp_path):
    client = stored_client(tmp_path, course_models={"tutor": raising_model(ModelAPIError("m", "stream ended early"))})

    response = client.post(lesson_path(FIRST.id), json={"action": "welcome_lesson"}, headers=ANA)

    frames = sse_frames(response.text)
    assert response.status_code == 200 and shape(frames)[-2:] == [("error", None), ("done", None)]
    assert "lesson_state" not in {event for event, _ in frames}
    assert client.get(PROGRESS, headers=ANA).json()["state"]["lessons"] == {}


def test_the_v1_turn_route_keeps_no_progress(tmp_path):
    client = stored_client(tmp_path)

    body = {"lesson_id": FIRST.id, "step_id": FIRST.steps[0].id, "action": "start_step"}
    assert_turn_frames(sse_frames(client.post(TURN, json=body, headers=ANA).text))

    assert client.get(PROGRESS, headers=ANA).json()["state"]["lessons"] == {}


# ---------------------------------------------------------------------------------------------------------------
# The journey and Unlock All
# ---------------------------------------------------------------------------------------------------------------


def test_the_journey_without_a_store_is_a_fresh_sequential_one(client):
    response = client.get(JOURNEY, params={"learner_id": "ana"})

    assert response.status_code == 200
    body = response.json()
    assert (body["persisted"], body["storage_backend"], body["state"]["learner_id"]) == (False, "none", "ana")
    journey = body["journey"]
    assert (journey["learner_id"], journey["unlock_all_mode"], journey["mastered_lessons"]) == ("ana", False, 0)
    assert (journey["total_courses"], journey["total_lessons"]) == (len(COURSES), len(SEQUENCE))
    assert [course["unlocked"] for course in journey["courses"]] == [True] + [False] * (len(COURSES) - 1)
    first_course = journey["courses"][0]
    assert [lesson["unlocked"] for lesson in first_course["lessons"]][:2] == [True, False]
    assert journey["recommended_lesson_id"] == FIRST.id
    locked = journey["courses"][1]
    assert locked["lock_reason"] and all(lesson["lock_reason"] for lesson in locked["lessons"])


def test_the_journey_reads_the_stored_progress(tmp_path, capfire):
    client = stored_client(tmp_path)
    mastered = {"lesson_id": FIRST.id, "status": "passed", "mastered": True, "best_score": 0.9, "attempts": 1}
    state = LearnerCourseState.model_validate({"learner_id": "ana", "lessons": {FIRST.id: mastered}})
    assert client.post(PROGRESS, json={"state": state.model_dump(mode="json")}, headers=ANA).status_code == 200

    body = client.get(JOURNEY, headers=ANA).json()

    assert (body["persisted"], body["storage_backend"]) == (True, "sqlite")
    journey = body["journey"]
    assert journey["mastered_lessons"] == 1 and journey["recommended_lesson_id"] == SEQUENCE[1].id
    lessons = {lesson["lesson_id"]: lesson for course in journey["courses"] for lesson in course["lessons"]}
    assert lessons[FIRST.id]["mastered"] is True and lessons[SEQUENCE[1].id]["unlocked"] is True
    assert lessons[SEQUENCE[2].id]["unlocked"] is False
    [span] = spans_named(capfire, "course.journey")
    assert span["attributes"]["storage.backend"] == "sqlite"
    assert span["attributes"]["journey.mastered_lessons"] == 1
    assert "ana" not in str(span["attributes"])  # never the learner id


def test_unlock_all_opens_every_lesson_and_is_kept(tmp_path):
    client = stored_client(tmp_path)
    assert client.post(lesson_path(LOCKED.id), json={"action": "welcome_lesson"}, headers=ANA).status_code == 409

    on = client.post(PREFERENCES, json={"unlock_all_mode": True}, headers=ANA)

    assert on.status_code == 200
    body = on.json()
    assert set(body) == {"state", "journey", "persisted"}
    assert (body["persisted"], body["state"]["unlock_all_mode"], body["state"]["learner_id"]) == (True, True, "ana")
    assert all(lesson["unlocked"] for course in body["journey"]["courses"] for lesson in course["lessons"])
    assert client.get(JOURNEY, headers=ANA).json()["journey"]["unlock_all_mode"] is True
    opened = lesson_turn(client, LOCKED.id, {"action": "welcome_lesson"}, ANA)
    assert opened.state["unlock_all_mode"] is True and LOCKED.id in opened.state["lessons"]

    off = client.post(PREFERENCES, json={"unlock_all_mode": False}, headers=ANA).json()
    assert off["state"]["unlock_all_mode"] is False and LOCKED.id in off["state"]["lessons"]  # progress is kept
    assert off["journey"]["courses"][-1]["unlocked"] is False


def test_preferences_apply_to_the_posted_state_without_a_store(client):
    posted = started_state(FIRST)

    body = client.post(PREFERENCES, json={"unlock_all_mode": True, "session_state": posted}).json()

    assert body["persisted"] is False
    assert body["state"] == {**posted, "unlock_all_mode": True}
    assert all(course["unlocked"] for course in body["journey"]["courses"])


@pytest.mark.parametrize(
    ("method", "path", "kwargs"),
    [
        ("post", PREFERENCES, {"json": {}}),
        ("post", PREFERENCES, {"json": {"unlock_all_mode": "maybe"}}),
        ("post", PREFERENCES, {"json": {"unlock_all_mode": True, "surprise": 1}}),
        ("post", PREFERENCES, {"json": {"unlock_all_mode": True}, "params": {"learner_id": " "}}),
        ("get", JOURNEY, {"params": {"learner_id": "x" * 129}}),
    ],
    ids=["no-mode", "mode-not-a-bool", "unknown-key", "blank-learner", "long-learner"],
)
def test_a_bad_journey_or_preferences_request_is_a_422(client, method, path, kwargs):
    assert getattr(client, method)(path, **kwargs).status_code == 422


def test_the_v2_routes_act_for_the_signed_learner_only(tmp_path):
    settings = live_progress_settings(bff_hmac_secret=SECRET, state_db_path=tmp_path / "progress.db")
    client = TestClient(create_app(settings, REPO_ROOT, course_retriever=stub_retriever()))

    forged = {"x-learner-id": SIGNED_USER, "x-learner-sig": "f" * 64}
    for headers in ({}, forged):
        assert client.get(JOURNEY, headers=headers).status_code == 401
        assert client.post(PREFERENCES, json={"unlock_all_mode": True}, headers=headers).status_code == 401
        assert client.post(lesson_path(FIRST.id), json={"action": "welcome_lesson"}, headers=headers).status_code == 401
    saved = client.post(PREFERENCES, params={"learner_id": "eve"}, json={"unlock_all_mode": True}, headers=signed())
    assert saved.status_code == 200 and saved.json()["state"]["learner_id"] == SIGNED_USER
    assert client.get(JOURNEY, headers=signed()).json()["journey"]["unlock_all_mode"] is True


# ---------------------------------------------------------------------------------------------------------------
# V2-A1: repeated "I don't understand" presses, a voided stream, a turn in flight
# ---------------------------------------------------------------------------------------------------------------


def confused_turn(client: TestClient, shown: list[str] | None) -> dict[str, Any]:
    body = {"step_id": S1, "action": "still_confused", "session_state": state_on(S1), "shown_widgets": shown}
    adaptive = lesson_turn(client, LESSON_ID, body).adaptive
    assert adaptive is not None
    return adaptive


def test_repeated_presses_show_a_different_simpler_widget_each_time_and_then_go_round():
    client = TestClient(create_app(OFFLINE, REPO_ROOT, course_retriever=stub_retriever()))
    own = LESSON.step(S1).target_widget
    shown = [own]
    for _press in range(3):
        adaptive = confused_turn(client, shown)
        assert adaptive["previous_widget"] == shown[-1]  # what the learner was looking at
        assert adaptive["widget"] not in shown  # never the step's own, never one shown before
        shown.append(adaptive["widget"])
    first, second, third = shown[1:]
    assert len({first, second, third}) == 3
    assert confused_turn(client, None)["widget"] == first == confused_turn(client, [])["widget"]  # as without a list

    # Every catalog widget has been shown: the rotation starts again with the least recently shown simpler widget,
    # never the one on screen and never the step's own.
    others = [name for name in WIDGET_NAMES if name not in (own, second, third)]
    everything = [own, second, *others, third]
    again = confused_turn(client, everything)
    assert (again["widget"], again["previous_widget"]) == (second, third)
    assert confused_turn(client, [own, third, *others, second])["widget"] == third
    # A name the catalog lacks is dropped, and a repeated one counts where it was last shown.
    assert confused_turn(client, ["NotAWidget", first, own, first])["widget"] == second


@pytest.mark.parametrize(
    "shown",
    [["ConceptBreakdownMap"] * 33, ["x" * 65], [""], "ConceptBreakdownMap", [1]],
    ids=["33 items", "65 characters", "empty name", "not a list", "not text"],
)
def test_shown_widgets_out_of_bounds_are_a_422(client, shown):
    body = {"step_id": S1, "action": "still_confused", "session_state": state_on(S1), "shown_widgets": shown}
    assert client.post(lesson_path(LESSON_ID), json=body).status_code == 422
    assert client.post("/api/course/turn/stream", json={**body, "lesson_id": LESSON_ID}).status_code == 422


@pytest.mark.parametrize("announced", [True, False], ids=["the tutor voids it", "the text is no continuation"])
def test_a_voided_stream_is_reset_on_the_wire(monkeypatch, announced):
    from ragbot.ai.agents import TutorStreamEvent
    from ragbot.course.service import CourseOrchestrator

    real = CourseOrchestrator._atutor_events

    async def events(self, deps, message):
        yield TutorStreamEvent(delta="A draft the tutor drops. ")
        if announced:
            yield TutorStreamEvent(reset=True)
        async for item in real(self, deps, message):
            yield item

    monkeypatch.setattr(CourseOrchestrator, "_atutor_events", events)
    client = TestClient(create_app(OFFLINE, REPO_ROOT, course_retriever=stub_retriever()))

    frames = sse_frames(client.post(lesson_path(FIRST.id), json={"action": "welcome_lesson"}).text)

    deltas = [data for event, data in frames if event == "answer_delta"]
    [reset] = [index for index, data in enumerate(deltas) if "reset" in data]
    assert deltas[reset] == {"delta": "", "reset": True}
    assert all(set(data) == {"delta"} for index, data in enumerate(deltas) if index != reset)  # ordinary frames
    assert deltas[0] == {"delta": "A draft the tutor drops. "} and reset > 0
    [answer] = [data for event, data in frames if event == "answer"]
    assert "".join(data["delta"] for data in deltas[reset + 1 :]) == answer["text"]  # the wire invariant
    assert "A draft" not in answer["text"]


def test_a_turn_in_flight_keeps_a_mastery_graded_meanwhile(tmp_path):
    from ragbot.course.models import LessonProgress
    from ragbot.course.service import TurnRequest

    client = stored_client(tmp_path)
    course = client.app.state.course  # type: ignore[attr-defined]
    prepared = course.prepare_turn(
        TurnRequest(lesson_id=FIRST.id, step_id=None, action="welcome_lesson", learner_id="ana")
    )
    other = SEQUENCE[1]
    mastered = LessonProgress(lesson_id=other.id, status="passed", mastered=True, best_score=1.0, attempts=1)
    store = SQLiteStateStore(tmp_path / "progress.db")
    store.save(
        "ana", LearnerCourseState(learner_id="ana", lessons={other.id: mastered})
    )  # graded while the tutor writes

    frames = list(course.turn_events(prepared))

    stored = store.load("ana")
    assert stored.lessons[other.id] == mastered and stored.lessons[FIRST.id].status == "in_progress"
    [view] = [data for event, data in frames if event == "lesson_state"]
    assert view["state"] == stored.model_dump(mode="json")  # the client gets the merged state


def test_a_store_that_fails_at_the_end_of_a_turn_still_delivers_the_answer(tmp_path, monkeypatch, caplog):
    client = stored_client(tmp_path)

    def broken(self, learner_id, state):
        raise sqlite3.OperationalError("disk I/O error")

    monkeypatch.setattr(SQLiteStateStore, "save", broken)

    streamed = lesson_turn(client, FIRST.id, {"action": "welcome_lesson"}, ANA)  # every frame, no error frame

    assert streamed.state["lessons"][FIRST.id]["status"] == "in_progress"  # the unsaved state: the client keeps it
    assert "Course progress was not saved for this turn" in caplog.text
    assert SQLiteStateStore(tmp_path / "progress.db").load("ana") == LearnerCourseState(learner_id="ana")
