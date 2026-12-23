"""Somebody may still have an older page open. Whatever it asks for gets one short, kind answer, and nothing breaks."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from api.app import create_app

LESSON = "session.1_00_preview"
OLD_CALLS = [
    ("POST", f"/api/lesson/{LESSON}/start", None),
    ("POST", f"/api/lesson/{LESSON}/turn", {"action": "message", "message": "Why?"}),
    ("POST", f"/api/lesson/{LESSON}/turn/stream", {"action": "continue"}),
    ("POST", f"/api/lesson/{LESSON}/progress", {"current_beat_id": "beat.1_00_preview.rung_2"}),
    ("POST", f"/api/lesson/{LESSON}/complete", None),
    ("GET", "/api/lesson/lesson.1_00_preview/visual-state", None),
    ("POST", "/api/lesson/lesson.1_00_preview/visual-state", {"snapshot": {}}),
    ("GET", "/api/widgets/catalog", None),
    ("POST", "/api/widgets/events", {"widget": "ClinicInvoice"}),
    ("GET", "/api/curriculum/concepts/concept.balance_sheet", None),
    ("GET", "/api/mastery/concept.balance_sheet", None),
    ("GET", f"/api/assessment/session/{LESSON}", None),
    ("POST", "/api/assessment/asmt.0123456789abcdef/discard", None),
    ("POST", "/api/assessment/asmt.0123456789abcdef/review-handoff", {"objective_id": "obj.1_00_preview"}),
    ("POST", "/api/finance/compute", {"operation": "price_bond", "params": {}}),
    ("GET", "/api/labs", None),
    ("POST", "/api/labs/anchor", {"ticker": "COST"}),
    ("POST", "/api/labs/lab.1_1/start", None),
    ("POST", "/api/labs/lab.1_1/checkpoint", {"inputs": {}}),
    ("POST", "/api/labs/lab.1_1/commit", {"inputs": {}}),
    ("POST", "/api/labs/lab.1_1/skip", {}),
    ("POST", "/api/labs/lab.1_1/turn/stream", {"message": "Why?"}),
]


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    app = create_app(":memory:")
    with TestClient(app, headers={"x-learner-id": "learner.old_tab"}, raise_server_exceptions=False) as opened:
        yield opened
    app.state.db.close()


@pytest.mark.parametrize(("method", "address", "body"), OLD_CALLS)
def test_an_older_page_is_asked_to_refresh(client: TestClient, method: str, address: str, body: object) -> None:
    answer = client.request(method, address, json=body)
    assert answer.status_code == 410
    assert answer.json() == {
        "detail": {"error": "page_updated", "message": "This page has been updated. Refresh it to carry on."}
    }


def test_the_addresses_next_to_them_still_work(client: TestClient) -> None:
    for address in ("/api/mastery", "/api/curriculum", f"/api/classroom/{LESSON}", "/api/labs/briefs"):
        assert client.get(address).status_code == 200, address
    assert client.get("/api/assessment/asmt.0123456789abcdef").status_code == 404
    assert client.get("/api/no-such-address").status_code == 404
