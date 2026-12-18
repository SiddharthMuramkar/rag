"""Assessment submit checks for conflicts and an interruption after grading."""

from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

import assessment.runtime as assessment_runtime
from api.app import create_app


@pytest.fixture
def assessment(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(f"sqlite:///{tmp_path / 'assessment.db'}")
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            assert client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200
            opened = client.post("/api/assessment/create", json={"session_id": "session.1_02_income_statements"})
            assert opened.status_code == 200
            yield app, client, opened.json()
    finally:
        app.state.db.close()


@pytest.mark.parametrize("concurrent_action", ["discard", "save"])
def test_submit_rejects_an_attempt_changed_during_grading(
    assessment, monkeypatch: pytest.MonkeyPatch, concurrent_action: str
) -> None:
    app, client, view = assessment
    assessment_id = view["assessment_id"]
    runtime = app.state.assessment_runtime
    user_id = "offline-learner"
    grade = assessment_runtime.grade_assessment

    def grade_while_attempt_changes(*args: Any, **kwargs: Any):
        result = grade(*args, **kwargs)
        if concurrent_action == "discard":
            runtime.discard_assessment(user_id=user_id, assessment_id=assessment_id)
        else:
            runtime.save_response(
                user_id=user_id,
                assessment_id=assessment_id,
                item_id=view["items"][0]["item_id"],
                answer={"value": 5},
            )
        return result

    monkeypatch.setattr(assessment_runtime, "grade_assessment", grade_while_attempt_changes)
    response = client.post(f"/api/assessment/{assessment_id}/submit")

    assert response.status_code == 409
    assert not app.state.mastery_repo.list_evidence(user_id=user_id)
    attempt = app.state.assessment_repo.get_attempt_for_assessment(assessment_id)
    assert attempt.status == ("discarded" if concurrent_action == "discard" else "in_progress")
    assert len(attempt.responses) == (1 if concurrent_action == "save" else 0)


def test_submit_rolls_back_result_and_mastery_on_an_interrupted_write(
    assessment, monkeypatch: pytest.MonkeyPatch
) -> None:
    app, client, view = assessment
    assessment_id = view["assessment_id"]
    user_id = "offline-learner"
    endpoint = f"/api/assessment/{assessment_id}/submit"
    record = app.state.mastery_repo.record_assessment_evidence
    written = 0

    def fail_after_first_evidence(*args: Any, **kwargs: Any):
        nonlocal written
        if written:
            raise RuntimeError("Simulate a failed mastery write")
        recorded = record(*args, **kwargs)
        written += 1
        return recorded

    with monkeypatch.context() as interrupted:
        interrupted.setattr(app.state.mastery_repo, "record_assessment_evidence", fail_after_first_evidence)
        assert client.post(endpoint).status_code == 500

    assert written == 1
    assert app.state.assessment_repo.get_attempt_for_assessment(assessment_id).status == "in_progress"
    assert not app.state.mastery_repo.list_evidence(user_id=user_id)
    assert client.post(endpoint).status_code == 200
    evidence = app.state.mastery_repo.list_evidence(user_id=user_id)
    assert len(evidence) > 1
    assert len(evidence) == len({entry.concept_id for entry in evidence})
