"""V2-A1: mastery tests and graded states live in the progress store, so a test written by one server instance is
graded by another (a serverless cold start); every course route acts for the signed learner; a grade is durable.

SQLite runs on a file under tmp_path; Postgres on FakePostgres (tests/test_progress_store.py). No network.
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import closing
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from ragbot.ai.offline_models import offline_model
from ragbot.ai.schemas import GeneratedAssessment
from ragbot.answer import AskError
from ragbot.config import REPO_ROOT
from ragbot.course import service, storage
from ragbot.course.models import AssessmentAnswer, AssessmentResult, LearnerCourseState, LearnerProfile
from ragbot.course.service import CourseOrchestrator, CourseRequestError, exam_ready_state
from ragbot.course.storage import (
    ASSESSMENT_TTL_SECONDS,
    ASSESSMENTS_PER_LEARNER_MAX,
    PostgresStateStore,
    ProgressStore,
    SQLiteStateStore,
)
from ragbot.server import INVALID_LEARNER_SIGNATURE, create_app
from tests.test_course_api import (
    GENERATE,
    GRADE,
    LESSON,
    LESSON_ID,
    NOTHING_RIGHT,
    OFFLINE,
    TURN,
    StubRetriever,
    started_state,
    stub_chunk,
)
from tests.test_progress_store import DSN, SECRET, FakePostgres, signed
from tests.test_progress_store import live_settings as live
from tests.test_server import sse_frames

ADA = {"x-learner-id": "ada"}
EVE = {"x-learner-id": "eve"}
STORE_DOWN = "The progress store (RAGBOT_STATE_DB) cannot be read or written. Check the server log."
OFFLINE_MODELS = {role: offline_model(role) for role in ("tutor", "widget", "assessment")}


def retriever() -> StubRetriever:
    return StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])


def instance(path: Any = None) -> TestClient:
    """A brand-new offline server: with ``path``, all it shares with another instance is that SQLite file."""
    settings = OFFLINE if path is None else replace(OFFLINE, state_db_path=path)
    return TestClient(create_app(settings, REPO_ROOT, course_retriever=retriever()))


def right_answers(store: ProgressStore, learner: str, assessment_id: str) -> list[dict[str, Any]]:
    found = store.load_assessment(learner, assessment_id)
    assert found is not None, assessment_id
    return [
        {"question_id": question.id, "selected_option_id": question.correct_option_id}
        if question.correct_option_id is not None
        else {"question_id": question.id, "numeric_value": question.expected_numeric}
        for question in GeneratedAssessment.model_validate_json(found[0]).questions
    ]


def grade_body(assessment_id: str, answers: list[dict[str, Any]], **extra: Any) -> dict[str, Any]:
    return {"lesson_id": LESSON_ID, "assessment_id": assessment_id, "answers": answers, **extra}


def ready(path: Any, learner: str = "ada") -> SQLiteStateStore:
    """A store in which ``learner`` has done every concept step of LESSON: the Mastery Test is next."""
    store = SQLiteStateStore(path)
    store.save(learner, exam_ready_state(LESSON))
    return store


# ---------------------------------------------------------------------------------------------------------------
# The cold start: generate on one instance, grade on another
# ---------------------------------------------------------------------------------------------------------------


def test_a_test_written_by_one_instance_is_graded_and_stored_by_a_brand_new_one(tmp_path):
    path = tmp_path / "progress.db"
    store = ready(path)
    first = instance(path)
    generated = first.post(GENERATE, json={"lesson_id": LESSON_ID}, headers=ADA)  # from ada's stored state
    assert generated.status_code == 200, generated.text
    assessment_id = generated.json()["assessment"]["assessment_id"]
    assert len(first.app.state.course.assessments) == 0  # type: ignore[attr-defined]  # not the process's cache

    second = instance(path)  # a cold start
    answers = right_answers(store, "ada", assessment_id)
    graded = second.post(GRADE, json=grade_body(assessment_id, answers), headers=ADA)

    assert graded.status_code == 200, graded.text
    body = graded.json()
    assert set(body) == {"result", "updated_state", "next_lesson_id", "journey", "persisted"}
    assert (body["persisted"], body["result"]["passed"]) == (True, True)
    stored = SQLiteStateStore(path).load("ada")  # saved before the response: no later request is needed
    assert stored.model_dump(mode="json") == body["updated_state"]
    assert (stored.lessons[LESSON_ID].mastered, stored.lessons[LESSON_ID].attempts) == (True, 1)
    assert body["journey"] == second.get("/api/course/journey", headers=ADA).json()["journey"]

    third = instance(path)  # the client sends the grade again (its first request was aborted), with its new state
    again = third.post(GRADE, json=grade_body(assessment_id, answers, session_state=body["updated_state"]), headers=ADA)
    assert again.status_code == 200 and again.json() == body  # the stored result
    assert SQLiteStateStore(path).load("ada").lessons[LESSON_ID].attempts == 1  # no second attempt
    with closing(sqlite3.connect(path)) as connection:
        attempts = connection.execute(
            "SELECT assessment_id, workos_user_id, passed, details FROM test_attempts"
        ).fetchall()
        assert len(attempts) == 1 and attempts[0][:3] == (assessment_id, "ada", 1)
        assert json.loads(attempts[0][3]) == body["result"]["question_results"]
    other_answers = third.post(GRADE, json=grade_body(assessment_id, NOTHING_RIGHT), headers=ADA)
    assert other_answers.status_code == 409  # graded once: its keys are known


def test_another_learners_test_is_an_unknown_test(tmp_path):
    path = tmp_path / "progress.db"
    store = ready(path)
    client = instance(path)
    assessment_id = client.post(GENERATE, json={"lesson_id": LESSON_ID}, headers=ADA).json()["assessment"][
        "assessment_id"
    ]
    answers = right_answers(store, "ada", assessment_id)
    state = exam_ready_state(LESSON).model_dump(mode="json")

    stolen = client.post(GRADE, json=grade_body(assessment_id, answers, session_state=state), headers=EVE)
    unknown = client.post(GRADE, json=grade_body("no-such-test", answers, session_state=state), headers=EVE)

    assert stolen.status_code == unknown.status_code == 404
    assert stolen.json()["detail"].replace(assessment_id, "ID") == unknown.json()["detail"].replace(
        "no-such-test", "ID"
    )
    assert store.load("eve") == LearnerCourseState(learner_id="eve")  # nothing was recorded for her
    assert store.load_assessment("ada", assessment_id) == (store.load_assessment("ada", assessment_id)[0], None)


def test_a_stored_test_needs_the_stored_state_to_be_ready_and_readable(tmp_path, capfire):
    path = tmp_path / "progress.db"
    client = instance(path)
    locked = client.post(GENERATE, json={"lesson_id": LESSON_ID}, headers=ADA)  # ada's stored state: nothing done
    assert locked.status_code == 409 and "unlocks after the final concept step" in locked.json()["detail"]

    store = ready(path)
    store.save_assessment("ada", "garbled", LESSON_ID, '{"not": "a test"}')
    unreadable = client.post(GRADE, json=grade_body("garbled", NOTHING_RIGHT), headers=ADA)
    assert unreadable.status_code == 404
    names = [span["name"] for span in capfire.exporter.exported_spans_as_dict()]
    assert "Unreadable stored mastery test {assessment_id}: {reason}" in names


def test_a_store_that_fails_while_grading_is_a_503_and_nothing_is_reported_persisted(tmp_path, monkeypatch):
    path = tmp_path / "progress.db"
    store = ready(path)
    client = instance(path)
    assessment_id = client.post(GENERATE, json={"lesson_id": LESSON_ID}, headers=ADA).json()["assessment"][
        "assessment_id"
    ]
    answers = right_answers(store, "ada", assessment_id)

    def broken(self: Any, *args: Any) -> Any:
        raise sqlite3.OperationalError("disk I/O error")

    with monkeypatch.context() as patched:
        patched.setattr(SQLiteStateStore, "record_grade", broken)
        failed = client.post(GRADE, json=grade_body(assessment_id, answers), headers=ADA)
    assert failed.status_code == 503 and failed.json() == {"detail": STORE_DOWN}
    assert store.load("ada") == exam_ready_state(LESSON).model_copy(update={"learner_id": "ada"})  # as it was

    graded = client.post(GRADE, json=grade_body(assessment_id, answers), headers=ADA)  # the test was not used up
    assert graded.status_code == 200 and graded.json()["persisted"] is True


@pytest.mark.parametrize(("recorded", "status"), [(None, 404), ("another-digest", 409)], ids=["gone", "raced"])
def test_a_grade_that_loses_its_test_between_the_read_and_the_write_is_refused(tmp_path, monkeypatch, recorded, status):
    path = tmp_path / "progress.db"
    store = ready(path)
    course = CourseOrchestrator(replace(OFFLINE, state_db_path=path), REPO_ROOT, retriever=retriever())
    assessment_id = course.generate_assessment(LESSON_ID, None, "ada")["assessment"]["assessment_id"]
    answers = [AssessmentAnswer.model_validate(answer) for answer in right_answers(store, "ada", assessment_id)]
    monkeypatch.setattr(SQLiteStateStore, "record_grade", lambda self, *args: (recorded, None))

    with pytest.raises(CourseRequestError) as refused:
        course.grade(LESSON_ID, assessment_id, answers, None, "ada")

    assert refused.value.status_code == status


def test_postgres_keeps_a_test_between_instances_too(monkeypatch):
    postgres = FakePostgres()
    monkeypatch.setattr(storage, "_psycopg_connect", postgres.connect)  # the default driver, looked up per connection
    settings = live(database_url=DSN)

    def cold_start() -> CourseOrchestrator:
        models = {"assessment": offline_model("assessment")}
        return CourseOrchestrator(settings, REPO_ROOT, retriever=retriever(), model_overrides=models)

    store = PostgresStateStore(DSN, connect_fn=postgres.connect)
    store.save("ada", exam_ready_state(LESSON))
    assessment_id = cold_start().generate_assessment(LESSON_ID, None, "ada")["assessment"]["assessment_id"]
    assert (postgres.tests[assessment_id]["learner_id"], postgres.tests[assessment_id]["graded_digest"]) == (
        "ada",
        None,
    )
    answers = [AssessmentAnswer.model_validate(answer) for answer in right_answers(store, "ada", assessment_id)]

    with pytest.raises(CourseRequestError) as stolen:
        cold_start().grade(LESSON_ID, assessment_id, answers, None, "eve")
    graded = cold_start().grade(LESSON_ID, assessment_id, answers, None, "ada")

    assert stolen.value.status_code == 404
    assert (graded["persisted"], graded["result"]["passed"]) == (True, True)
    assert postgres.rows["ada"][0] == graded["updated_state"]  # the graded state, in the same transaction
    assert postgres.tests[assessment_id]["graded_digest"] is not None
    assert cold_start().grade(LESSON_ID, assessment_id, answers, None, "ada") == graded  # a retry: the stored result
    assert postgres.rows["ada"][0]["lessons"][LESSON_ID]["attempts"] == 1
    assert list(postgres.attempts) == [assessment_id]
    assert all(connection.closed for connection in postgres.connections)


def test_without_a_learner_the_orchestrator_stays_stateless_even_with_a_store(tmp_path):
    path = tmp_path / "progress.db"
    course = CourseOrchestrator(replace(OFFLINE, state_db_path=path), REPO_ROOT, retriever=retriever())

    assessment_id = course.generate_assessment(LESSON_ID)["assessment"]["assessment_id"]  # a stateless preview
    graded = course.grade(LESSON_ID, assessment_id, [AssessmentAnswer.model_validate(NOTHING_RIGHT[0])])

    assert course.assessments.get(assessment_id) is not None
    assert graded["persisted"] is False and not path.exists()  # nothing is read or kept for no learner


def test_without_a_store_the_process_cache_still_serves_the_test():
    client = instance()
    state = exam_ready_state(LESSON).model_dump(mode="json")
    generated = client.post(GENERATE, json={"lesson_id": LESSON_ID, "session_state": state}, headers=ADA)
    assessment_id = generated.json()["assessment"]["assessment_id"]
    assert client.app.state.course.assessments.get(assessment_id) is not None  # type: ignore[attr-defined]

    graded = client.post(GRADE, json=grade_body(assessment_id, NOTHING_RIGHT, session_state=state), headers=ADA)

    assert graded.status_code == 200
    body = graded.json()
    assert body["persisted"] is False and body["journey"]["learner_id"] == body["updated_state"]["learner_id"]
    assert body["updated_state"]["lessons"][LESSON_ID]["attempts"] == 1


# ---------------------------------------------------------------------------------------------------------------
# The store's course_assessments table, on both backends
# ---------------------------------------------------------------------------------------------------------------


@pytest.fixture(params=["sqlite", "postgres"])
def backend(request, tmp_path) -> tuple[ProgressStore, Any]:
    """A store and a count of the rows of its course_assessments table."""
    if request.param == "sqlite":
        path = tmp_path / "progress.db"

        def rows() -> int:
            with closing(sqlite3.connect(path)) as connection:
                return connection.execute("SELECT COUNT(*) FROM course_assessments").fetchone()[0]

        return SQLiteStateStore(path), rows
    postgres = FakePostgres()
    return PostgresStateStore(DSN, connect_fn=postgres.connect), lambda: len(postgres.tests)


def test_a_stored_test_belongs_to_its_learner_and_is_graded_once(backend):
    store, _rows = backend
    store.save_assessment(" ada ", "t-1", LESSON_ID, '{"a": 1}')
    state = exam_ready_state(LESSON)
    result = sample_grade("t-1")

    assert store.load_assessment("ada", "t-1") == ('{"a": 1}', None)
    assert store.load_assessment("eve", "t-1") is None and store.load_assessment("ada", "t-2") is None
    assert store.record_grade("eve", "t-1", "d1", state, LESSON, result) == (None, None)
    assert store.load("eve") == LearnerCourseState(learner_id="eve")
    digest, saved = store.record_grade("ada", "t-1", "d1", state, LESSON, result)
    assert digest == "d1" and saved is not None
    assert saved.learner_id == "ada" and saved.lessons[LESSON_ID].attempts == 1
    assert store.load("ada") == saved and store.load_assessment("ada", "t-1") == ('{"a": 1}', "d1")
    later = LearnerCourseState(learner_id="ada", unlock_all_mode=True)
    assert store.record_grade("ada", "t-1", "d2", later, LESSON, result) == ("d1", None)  # the first digest stays
    assert store.record_grade("ada", "t-1", "d1", later, LESSON, result) == ("d1", None)  # same retry writes nothing
    assert store.load("ada") == saved
    assert [attempt["assessment_id"] for attempt in store.history("ada", 20, 0)[1]] == ["t-1"]
    for bad in ("", "x" * 129):
        with pytest.raises(ValueError, match="learner id"):
            store.save_assessment(bad, "t-3", LESSON_ID, "{}")


def test_cleanup_is_bounded_by_a_ttl_and_a_cap_per_learner(backend, monkeypatch):
    store, rows = backend
    start = datetime(2026, 1, 1, tzinfo=UTC)
    clock = {"now": start}
    monkeypatch.setattr(storage, "_now", lambda: clock["now"])
    total = ASSESSMENTS_PER_LEARNER_MAX + 3
    for number in range(total):
        clock["now"] = start + timedelta(seconds=number)
        store.save_assessment("ada", f"t-{number:02d}", LESSON_ID, "{}")
    store.save_assessment("eve", "e-1", LESSON_ID, "{}")

    kept = [number for number in range(total) if store.load_assessment("ada", f"t-{number:02d}") is not None]
    assert kept == list(range(3, total))  # the newest ASSESSMENTS_PER_LEARNER_MAX, whatever is generated
    assert store.load_assessment("eve", "e-1") is not None and rows() == ASSESSMENTS_PER_LEARNER_MAX + 1

    clock["now"] = start + timedelta(seconds=ASSESSMENT_TTL_SECONDS + total + 1)
    assert store.load_assessment("eve", "e-1") is None  # expired: never read, even before it is deleted
    assert store.record_grade("eve", "e-1", "d", LearnerCourseState(), LESSON, sample_grade("e-1")) == (None, None)
    store.save_assessment("eve", "e-2", LESSON_ID, "{}")  # an insert deletes what expired, whoever owns it
    assert rows() == 1


def sample_grade(assessment_id: str, *, correct_count: int = 4) -> AssessmentResult:
    return AssessmentResult(
        assessment_id=assessment_id,
        lesson_id=LESSON_ID,
        score=correct_count / 4,
        passed=correct_count >= 3,
        correct_count=correct_count,
        total_count=4,
        pass_threshold=0.75,
    )


def test_distinct_grades_merge_under_lock_and_outlive_generated_tests(backend, monkeypatch):
    store, rows = backend
    start = datetime(2026, 1, 1, tzinfo=UTC)
    clock = {"now": start}
    monkeypatch.setattr(storage, "_now", lambda: clock["now"])
    stale = exam_ready_state(LESSON)
    for number in range(2):
        assessment_id = f"test-{number}"
        store.save_assessment("ada", assessment_id, LESSON_ID, "{}")
        clock["now"] += timedelta(seconds=1)
        store.record_grade(
            "ada",
            assessment_id,
            f"digest-{number}",
            stale,
            LESSON,
            sample_grade(assessment_id, correct_count=4 - number),
            LearnerProfile(email="ada@example.com", first_name="Ada"),
        )

    progress = store.load("ada").lessons[LESSON_ID]
    assert (progress.attempts, progress.best_score, progress.last_score, progress.last_attempt_at) == (
        2,
        1.0,
        0.75,
        clock["now"],
    )
    clock["now"] += timedelta(seconds=ASSESSMENT_TTL_SECONDS + 1)
    store.save_assessment("eve", "another-test", LESSON_ID, "{}")

    assert rows() == 1
    assert store.history("eve", 10, 0)[1] == []
    assert [attempt["assessment_id"] for attempt in store.history("ada", 1, 0)[1]] == ["test-1"]
    assert [attempt["assessment_id"] for attempt in store.history("ada", 1, 1)[1]] == ["test-0"]


def test_an_old_tab_cannot_overwrite_a_grade_even_with_a_future_client_timestamp(tmp_path):
    path = tmp_path / "progress.db"
    store = ready(path)
    client = instance(path)
    generated = client.post(GENERATE, json={"lesson_id": LESSON_ID}, headers=ADA).json()
    assessment_id = generated["assessment"]["assessment_id"]
    graded = client.post(GRADE, json=grade_body(assessment_id, right_answers(store, "ada", assessment_id)), headers=ADA)
    assert graded.status_code == 200

    stale = exam_ready_state(LESSON).model_dump(mode="json")
    stale["lessons"][LESSON_ID].update(last_score=0.25, last_attempt_at="2099-01-01T00:00:00Z")
    saved = client.post("/api/course/progress", json={"state": stale}, headers=ADA)

    assert saved.status_code == 200
    assert saved.json()["state"] == graded.json()["updated_state"]


# ---------------------------------------------------------------------------------------------------------------
# The signed learner on every course route, and on the routes that act for no learner
# ---------------------------------------------------------------------------------------------------------------


def live_client(tmp_path, **seams: Any) -> TestClient:
    settings = live(bff_hmac_secret=SECRET, state_db_path=tmp_path / "progress.db")
    return TestClient(create_app(settings, REPO_ROOT, course_retriever=retriever(), **seams))


def test_the_turn_and_test_routes_need_a_signed_learner_when_live_with_a_secret(tmp_path):
    client = live_client(tmp_path, course_models=OFFLINE_MODELS)
    state = exam_ready_state(LESSON).model_dump(mode="json")
    turn = {
        "lesson_id": LESSON_ID,
        "step_id": LESSON.steps[0].id,
        "action": "start_step",
        "session_state": started_state(),
    }
    generate = {"lesson_id": LESSON_ID, "session_state": state}
    unsigned = [{}, {"x-learner-id": "user_01HBFFTEST"}, {**signed(), "x-learner-sig": "0" * 64}]
    for path, body in ((TURN, turn), (GENERATE, generate), (GRADE, grade_body("any", NOTHING_RIGHT))):
        for headers in unsigned:  # missing, unsigned, forged
            refused = client.post(path, json=body, headers=headers)
            assert (refused.status_code, refused.json()) == (401, {"detail": INVALID_LEARNER_SIGNATURE}), path
    assert not (tmp_path / "progress.db").exists()  # refused before any work

    streamed = client.post(TURN, json=turn, headers=signed())
    assert streamed.status_code == 200 and sse_frames(streamed.text)[-1] == ("done", {})
    generated = client.post(GENERATE, json=generate, headers=signed())
    assert generated.status_code == 200, generated.text
    assessment_id = generated.json()["assessment"]["assessment_id"]
    graded = client.post(GRADE, json=grade_body(assessment_id, NOTHING_RIGHT, session_state=state), headers=signed())
    assert graded.status_code == 200 and graded.json()["persisted"] is True
    signed_user = signed()["x-learner-id"]
    assert graded.json()["updated_state"]["learner_id"] == signed_user  # the signed learner's state is the one saved
    assert SQLiteStateStore(tmp_path / "progress.db").load(signed_user).lessons[LESSON_ID].attempts == 1
    assert SQLiteStateStore(tmp_path / "progress.db").load("default") == LearnerCourseState()


def test_offline_the_test_routes_need_no_signature():
    client = instance()
    state = exam_ready_state(LESSON).model_dump(mode="json")
    assert client.post(GENERATE, json={"lesson_id": LESSON_ID, "session_state": state}).status_code == 200
    assert client.post(GRADE, json=grade_body("unknown", NOTHING_RIGHT)).status_code == 404  # reached the service


def test_live_with_a_secret_the_chat_action_asset_and_facet_routes_need_a_signed_caller(tmp_path):
    def down(*args: Any, **kwargs: Any) -> Any:
        raise AskError("the pipeline is down")

    client = live_client(tmp_path, pipeline=down, llm_factory=lambda settings: None)
    chat = {"question": "What is beta?"}

    assert client.get("/health").status_code == 200  # uptime checks stay open
    assert client.post("/api/chat/stream", json=chat).status_code == 401
    assert client.post("/api/a2ui/action", json={}).status_code == 401
    assert client.get("/api/assets/missing.png").status_code == 401
    assert client.get("/api/corpus/facets").status_code == 401
    assert client.post("/api/chat/stream", json=chat, headers=signed()).status_code == 200
    assert client.post("/api/a2ui/action", json={}, headers=signed()).status_code == 422
    assert client.get("/api/assets/missing.png", headers=signed()).status_code == 404
    assert client.get("/api/corpus/facets", headers=signed()).status_code == 200


# ---------------------------------------------------------------------------------------------------------------
# One store per orchestrator
# ---------------------------------------------------------------------------------------------------------------


def test_the_orchestrator_opens_its_store_once_and_again_when_the_settings_name_another(tmp_path, monkeypatch):
    opened: list[Any] = []
    real = service.open_state_store

    def counting(settings: Any) -> Any:
        opened.append(settings.state_db_path)
        return real(settings)

    monkeypatch.setattr(service, "open_state_store", counting)
    client = instance(tmp_path / "progress.db")
    for _ in range(3):
        assert client.get("/api/course/journey", headers=ADA).json()["persisted"] is True
    assert opened == [tmp_path / "progress.db"]

    course = client.app.state.course  # type: ignore[attr-defined]
    course.settings = replace(course.settings, state_db_path=tmp_path / "other.db")
    assert client.get("/api/course/journey", headers=ADA).json()["persisted"] is True
    assert opened == [tmp_path / "progress.db", tmp_path / "other.db"] and (tmp_path / "other.db").exists()
