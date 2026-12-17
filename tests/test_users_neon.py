from __future__ import annotations

import base64
import hashlib
import hmac
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from fastapi.testclient import TestClient

from ragbot.course.service import exam_ready_state
from ragbot.course.storage import SQLiteStateStore
from ragbot.server import create_app
from tests.test_course_api import GENERATE, GRADE, LESSON, LESSON_ID, NOTHING_RIGHT
from tests.test_progress_store import SECRET, live_settings, signed
from tests.test_serverless_assessments import OFFLINE_MODELS, retriever

HISTORY = "/api/course/history"


def profile_headers(user: str, email: str) -> dict[str, str]:
    token = base64.urlsafe_b64encode(json.dumps({"email": email, "first_name": "First"}).encode()).decode().rstrip("=")
    mac = hmac.new(SECRET.encode(), f"learner-profile\0{user}\0{token}".encode(), hashlib.sha256).hexdigest()
    return {**signed(user), "x-learner-profile": token, "x-learner-profile-sig": mac}


def test_history_only_returns_the_authenticated_learners_own_progress_and_attempts(tmp_path: Path) -> None:
    db_path = tmp_path / "history.db"
    app = create_app(
        live_settings(state_db_path=db_path, bff_hmac_secret=SECRET),
        course_retriever=retriever(),
        course_models=OFFLINE_MODELS,
    )
    store = SQLiteStateStore(db_path)
    state = exam_ready_state(LESSON).model_dump(mode="json")
    with TestClient(app) as client:
        user_a, user_b = "user_a", "user_b"
        headers_a = profile_headers(user_a, "a@example.com")
        headers_b = profile_headers(user_b, "b@example.com")
        attempt_ids: dict[str, list[str]] = {user_a: [], user_b: []}
        for user, headers in ((user_a, headers_a), (user_b, headers_b)):
            assert client.get("/api/course/progress", headers=headers).status_code == 200
            for _ in range(2 if user == user_a else 1):
                test = client.post(GENERATE, headers=headers, json={"lesson_id": LESSON_ID, "session_state": state})
                assert test.status_code == 200, test.text
                attempt_id = test.json()["assessment"]["assessment_id"]
                attempt_ids[user].append(attempt_id)
                graded = client.post(
                    GRADE,
                    headers=headers,
                    json={
                        "lesson_id": LESSON_ID,
                        "assessment_id": attempt_id,
                        "answers": NOTHING_RIGHT,
                        "session_state": state,
                    },
                )
                assert graded.status_code == 200, graded.text

        assert client.get(HISTORY, params={"learner_id": user_a}).status_code == 401
        assert client.get(HISTORY, headers=headers_a, params={"limit": 0}).status_code == 422
        first = client.get(HISTORY, headers=headers_a, params={"learner_id": user_b, "limit": 1})
        assert first.headers["cache-control"] == "private, no-store"
        assert first.json()["lessons"][0]["attempts"] == 2
        assert first.json()["attempts"][0]["assessment_id"] == attempt_ids[user_a][1]
        second = client.get(HISTORY, headers=headers_a, params={"limit": 1, "offset": first.json()["next_offset"]})
        assert second.json()["attempts"][0]["assessment_id"] == attempt_ids[user_a][0]
        assert second.json()["next_offset"] is None
        own_b = client.get(HISTORY, headers=headers_b, params={"learner_id": user_a})
        assert own_b.json()["lessons"][0]["attempts"] == 1
        assert [attempt["assessment_id"] for attempt in own_b.json()["attempts"]] == attempt_ids[user_b]
        assert store.load(user_a).lessons[LESSON_ID].attempts == 2

        forged_profile = {**headers_a, **signed(user_b)}
        assert client.get(HISTORY, headers=forged_profile).status_code == 401

    with closing(sqlite3.connect(db_path)) as connection:
        profiles = connection.execute(
            "SELECT workos_user_id, email, first_name FROM user_profiles ORDER BY workos_user_id"
        ).fetchall()
        assert profiles == [("user_a", "a@example.com", "First"), ("user_b", "b@example.com", "First")]
