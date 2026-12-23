"""The practice labs' API: when a lab is open, saving a decision, older results, and asking the tutor."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest

from core.domain import DecisionBrief, EvidencePill, LabSessionState, LabVerdict, TrapOutcome
from labs.builder import build_practice
from labs.service import LabService
from persistence.progression import record_session_completion, set_unlock_all
from tests._classroom_helpers import (
    FIRST,
    SECOND,
    Room,
    fake_model,
    make_lesson,
    make_library,
    open_room,
    parse_sse,
    prompt_of,
    reply_json,
)

CASH, LEND = "lab.1_1", "lab.1_2"
AFTER_CASH = "session.1_04a_cashflow_statements_illustrations"
AFTER_LEND = "session.1_06a_financial_ratios_illustrations"
LONG_AGO = datetime(2026, 3, 1, 10, 0, tzinfo=UTC)


@dataclass
class Lab:
    """One learner in front of a practice page."""

    room: Room

    def get(self, lab_id: str = CASH) -> Any:
        return self.room.client.get(f"/api/labs/{lab_id}", headers=self.room.headers)

    def decide(
        self, lab_id: str = CASH, ticker: str = "COST", calls: tuple[str, ...] = ("Cash-Backed",), **more: Any
    ) -> Any:
        body = {"ticker": ticker, "calls": list(calls), **more}
        return self.room.client.put(f"/api/labs/{lab_id}/decision", headers=self.room.headers, json=body)

    def ask(self, lab_id: str = CASH, **more: Any) -> list[tuple[str, dict[str, Any]]]:
        body = {"ticker": "COST", "step": 1, "message": "Is that a lot?", "client_turn_id": "turn-1", **more}
        response = self.room.client.post(f"/api/labs/{lab_id}/ask", headers=self.room.headers, json=body)
        assert response.status_code == 200, response.text
        return parse_sse(response.text)

    def briefs(self) -> list[dict[str, Any]]:
        return self.room.client.get("/api/labs/briefs", headers=self.room.headers).json()["briefs"]

    @property
    def repo(self) -> Any:
        return self.room.app.state.lab_repo


def _calls(lab_id: str) -> list[list[str]]:
    """What each question on the decision page can be answered with."""
    return [[call.value for call in q.calls] for q in build_practice(lab_id, "COST").decision.questions]


def _finish_lesson(room: Room, session_id: str) -> None:
    db = room.app.state.db
    record_session_completion(db, user_id=room.learner, session_id=session_id, completion_kind="lesson_completed")


@pytest.fixture
def lab() -> Lab:
    """A learner who has finished the lessons both labs follow."""
    loans = make_lesson(
        SECOND, titles=["How a mortgage is repaid", "b", "c"], goals=["You can repay a mortgage.", "b", "c"]
    )
    room = open_room(lessons=make_library(FIRST, AFTER_CASH, AFTER_LEND, loans=loans))
    state = room.app.state
    state.labs = LabService(
        db=state.db,
        catalog=state.catalog,
        classroom=state.classroom,
        repo=state.lab_repo,
        mastery=state.mastery_repo,
        clock=room.clock,
    )
    for session_id in (AFTER_CASH, AFTER_LEND):
        _finish_lesson(room, session_id)
    return Lab(room)


def _older_brief(learner: str, **changes: Any) -> DecisionBrief:
    """A decision the way the first version of the labs saved it."""
    return DecisionBrief.model_validate(
        {
            "brief_id": f"brief.{learner.removeprefix('learner.')}",
            "user_id": learner,
            "lab_id": CASH,
            "class_number": 1,
            "ticker": "COST",
            "peer_ticker": "NVDA",
            "verdict": LabVerdict(primary_call="Cash Mirage"),
            "evidence_pills": [
                EvidencePill(label="A", computed_path="/computed/a", formatted_value="1"),
                EvidencePill(label="B", computed_path="/computed/b", formatted_value="2"),
            ],
            "falsifier": "If customers pay sooner.",
            "trap_outcomes": [
                TrapOutcome(
                    trap_id="trap.older", concept_id="concept.working_capital", severity="opinion_stress",
                    status="clear", note="Fine.",
                )
            ],
            "created_at": LONG_AGO,
            "updated_at": LONG_AGO,
            **changes,
        }
    )  # fmt: skip


# --- When a lab is open -------------------------------------------------------------------------------------------


def test_a_lab_opens_with_the_lesson_before_it_and_answers_like_a_closed_lesson_until_then() -> None:
    room = open_room()
    closed = Lab(room)
    refused = closed.get()
    assert refused.status_code == 403
    detail = refused.json()["detail"]
    assert detail["error"] == "session_locked" and detail["finish_first"]["id"] == AFTER_CASH
    assert closed.decide().status_code == 403 and closed.briefs() == []

    _finish_lesson(room, AFTER_CASH)
    assert closed.get().status_code == 200
    assert closed.get(LEND).status_code == 403
    set_unlock_all(room.app.state.db, user_id=room.learner, unlock_all=True)
    assert closed.get(LEND).status_code == 200


def test_a_mistyped_lab_or_company_is_not_found(lab: Lab) -> None:
    for answer in (lab.get("lab.9_9"), lab.get("lab.2_1"), lab.get("no such thing"), lab.decide(ticker="ZZZ")):
        assert answer.status_code == 404, answer.text


# --- Decisions ----------------------------------------------------------------------------------------------------


def test_a_decision_is_saved_at_once_and_finishes_the_lab(lab: Lab) -> None:
    before = lab.get().json()
    assert (before["finished"], before["decisions"], before["company"], before["talk"]) == (False, [], None, None)

    after = lab.decide().json()
    assert after["finished"] is True and after["company"] == "COST"
    assert [(d["ticker"], d["calls"], d["change_mind"]) for d in after["decisions"]] == [("COST", ["Cash-Backed"], "")]
    assert after == lab.get().json()

    course = lab.room.client.get("/api/curriculum", headers=lab.room.headers).json()["tracks"][0]
    assert {found["lab_id"]: found["completed"] for found in course["labs"]} == {CASH: True, LEND: False}
    assert [b["verdict"]["primary_call"] for b in lab.briefs()] == ["Cash-Backed"]


def test_what_would_change_their_mind_can_follow_later_and_is_never_wiped_by_a_repeat(lab: Lab) -> None:
    lab.decide()
    lab.decide(change_mind="  If less cash came in. \u0000 ")
    lab.decide()  # an older tab sends the bare decision again
    (saved,) = lab.briefs()
    assert saved["falsifier"] == "If less cash came in." and saved["revision_count"] == 0

    lab.decide(calls=("Cash Mirage",))
    (changed,) = lab.briefs()
    assert changed["brief_id"] == saved["brief_id"]
    assert (changed["verdict"]["primary_call"], changed["falsifier"], changed["revision_count"]) == (
        "Cash Mirage",
        "",
        1,
    )


def test_each_company_keeps_its_own_decision_newest_first(lab: Lab) -> None:
    for ticker in ("COST", "NVDA"):
        lab.decide(ticker=ticker)
        lab.room.clock.forward(hours=1)
    lab.decide(ticker="COST", calls=("Mixed — Watch Closely",))
    view = lab.get().json()
    assert [(d["ticker"], d["calls"]) for d in view["decisions"]] == [
        ("COST", ["Mixed — Watch Closely"]),
        ("NVDA", ["Cash-Backed"]),
    ]
    assert lab.get(LEND).json()["company"] == "COST"  # the other lab can carry on with the same company


@pytest.mark.parametrize("lab_id", [CASH, LEND])
def test_every_choice_on_the_page_can_be_saved_and_nothing_else(lab: Lab, lab_id: str) -> None:
    questions = _calls(lab_id)
    for i in range(3):
        calls = tuple(values[i] for values in questions)
        assert lab.decide(lab_id, calls=calls).json()["decisions"][0]["calls"] == list(calls)
    for bad in (("Buy it",), (*(values[0] for values in questions), questions[0][0]), ()):
        assert lab.decide(lab_id, calls=bad).status_code == 422
    assert lab.get(lab_id).json()["decisions"][0]["calls"] == [values[2] for values in questions]


def test_a_right_answer_counts_as_remembering_once(lab: Lab) -> None:
    steps = build_practice(CASH, "COST").steps
    right = [next(i for i, c in enumerate(step.question.choices) if c.correct) for step in steps]
    answers = {"1": right[0], "2": (right[1] + 1) % 3}
    lab.decide(answers=answers)
    lab.decide(ticker="NVDA", answers=answers)
    recalled = [row["concept_id"] for row in lab.room.rows("mastery_evidence") if row["source_id"] == CASH]
    assert recalled == [steps[0].concept_ids[0]]


def test_nobody_sees_or_changes_somebody_elses(lab: Lab) -> None:
    lab.decide()
    other = Lab(open_room())
    _finish_lesson(other.room, AFTER_CASH)
    assert other.get().json()["decisions"] == [] and other.briefs() == []
    other.decide(calls=("Cash Mirage",))
    assert [b["verdict"]["primary_call"] for b in lab.briefs()] == ["Cash-Backed"]


# --- Results from before the labs were rebuilt --------------------------------------------------------------------


def test_an_older_result_stays_finished_and_readable_and_can_be_done_again(lab: Lab) -> None:
    brief = _older_brief(lab.room.learner)
    lab.repo.save_decision_brief(brief)
    lab.repo.record_lab_completion(user_id=lab.room.learner, lab_id=CASH, brief_id=brief.brief_id)

    view = lab.get().json()
    assert view["finished"] is True
    (shown,) = view["decisions"]
    assert (shown["calls"], shown["change_mind"]) == (["Cash Mirage"], "If customers pay sooner.")

    lab.decide(calls=("Cash-Backed",))
    (again,) = lab.briefs()
    assert again["brief_id"] == brief.brief_id and again["verdict"]["primary_call"] == "Cash-Backed"
    assert [outcome["trap_id"] for outcome in again["trap_outcomes"]] == ["trap.older"]
    assert datetime.fromisoformat(again["created_at"]) == LONG_AGO


def test_a_lab_that_was_skipped_left_no_decision(lab: Lab) -> None:
    blank = LabVerdict(primary_call="baseline_snapshot", is_baseline_snapshot=True)
    lab.repo.save_decision_brief(_older_brief(lab.room.learner, verdict=blank))
    assert lab.get().json()["decisions"] == [] and lab.get().json()["finished"] is False


def test_somebody_who_finished_a_lab_keeps_it_even_if_the_lesson_before_it_isnt_finished() -> None:
    room = open_room()
    brief = _older_brief(room.learner)
    room.app.state.lab_repo.save_decision_brief(brief)
    room.app.state.lab_repo.record_lab_completion(user_id=room.learner, lab_id=CASH, brief_id=brief.brief_id)
    assert Lab(room).get().json()["finished"] is True


# --- Asking the tutor ---------------------------------------------------------------------------------------------


def test_a_question_streams_like_in_a_lesson_and_stays_with_the_lab(lab: Lab, monkeypatch: pytest.MonkeyPatch) -> None:
    fake_model(monkeypatch, reply_json("It is. More cash came in than it counted as profit."))
    frames = lab.ask(message="Is that a lot?")
    names = [name for name, _ in frames]
    assert names[:2] == ["ack", "status"] and names[-1] == "final"
    turn = frames[-1][1]["turn"]
    assert turn["question"] == "Is that a lot?" and turn["step"] == 1

    talk = lab.get().json()["talk"]
    assert talk == {"ticker": "COST", "steps": [turn], "decision": []}
    assert lab.room.rows("classroom_turns") == []


def test_the_same_question_sent_twice_gets_one_reply(lab: Lab, monkeypatch: pytest.MonkeyPatch) -> None:
    seen = fake_model(monkeypatch, reply_json("Yes. It could pay its owners almost three times over."))
    first, second = lab.ask(), lab.ask()
    assert len(seen) == 1 and first[-1] == second[-1]


def test_the_tutor_knows_the_page_and_that_the_figures_are_real(lab: Lab, monkeypatch: pytest.MonkeyPatch) -> None:
    seen = fake_model(monkeypatch, reply_json("Look at the top line."))
    lab.ask(step=2, positions={"n": 2}, picks=[0])
    told = prompt_of(seen[0])
    step = build_practice(CASH, "COST").steps[1]
    for expected in (step.title, step.notes, step.question.choices[0].text, "the year to August 2026"):
        assert expected in told
    assert "They have decided" not in told


def test_their_own_words_about_the_decision_get_a_reply_that_knows_it(
    lab: Lab, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen = fake_model(monkeypatch, reply_json("Good thing to watch. Read the cash page next year."))
    lab.ask(message="Is that a lot?")
    lab.ask(step=3, message="If its stores get old", calls=["Cash Mirage"], client_turn_id="turn-2")
    call = build_practice(CASH, "COST").decision.questions[0].calls[2]
    told = prompt_of(seen[1])
    assert call.text in told and call.reply in told and "Is that a lot?" not in told

    talk = lab.get().json()["talk"]
    assert [t["question"] for t in talk["steps"]] == ["Is that a lot?"]
    assert [t["question"] for t in talk["decision"]] == ["If its stores get old"]


def test_pictures_from_other_lessons_stay_out_of_the_reply_about_a_decision(
    lab: Lab, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen = fake_model(monkeypatch, reply_json("Watch the loans."))
    question = "How does a mortgage work?"
    lab.ask(message=question)
    lab.ask(step=3, message=question, calls=["Cash Mirage"], client_turn_id="turn-2")
    assert ["<other_pictures>" in prompt_of(messages) for messages in seen] == [True, False]


def test_another_company_starts_a_new_conversation(lab: Lab, monkeypatch: pytest.MonkeyPatch) -> None:
    fake_model(monkeypatch, reply_json("Yes."))
    lab.ask()
    lab.ask(ticker="NVDA", client_turn_id="turn-2", message="And this one?")
    talk = lab.get().json()["talk"]
    assert talk["ticker"] == "NVDA" and [t["question"] for t in talk["steps"]] == ["And this one?"]


def test_when_the_tutor_is_away_the_written_version_comes_instead(lab: Lab, monkeypatch: pytest.MonkeyPatch) -> None:
    fake_model(monkeypatch, error=RuntimeError("the provider is down"))
    name, last = lab.ask(step=2)[-1]
    assert name == "error" and last["simpler"] == build_practice(CASH, "COST").steps[1].simpler
    assert lab.get().json()["talk"] is None


def test_what_an_older_version_kept_is_left_alone_and_a_damaged_turn_is_skipped(
    lab: Lab, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_model(monkeypatch, reply_json("Yes."))
    older = {
        "phase1_inputs": {"step": 4},
        "talk": {"ticker": "COST", "steps": [{"turn_id": "broken"}], "decision": None},
    }
    lab.repo.save_lab_session(
        LabSessionState(
            user_id=lab.room.learner, lab_id=CASH, anchor_ticker="COST", peer_ticker="NVDA", visual_state=older,
            updated_at=LONG_AGO,
        )
    )  # fmt: skip
    assert lab.get().json()["talk"] == {"ticker": "COST", "steps": [], "decision": []}
    lab.ask()
    saved = lab.repo.get_lab_session(user_id=lab.room.learner, lab_id=CASH).visual_state
    assert saved["phase1_inputs"] == {"step": 4} and len(saved["talk"]["steps"]) == 1


def test_a_question_nobody_can_read_is_refused_shortly(lab: Lab) -> None:
    for body in ({}, {"ticker": "COST", "step": 9, "message": "?", "client_turn_id": "a"}, {"ticker": "cost"}):
        answer = lab.room.client.post(f"/api/labs/{CASH}/ask", headers=lab.room.headers, json=body)
        assert answer.status_code == 422 and answer.json()["detail"]["error"] == "invalid_request"


def test_concurrent_lab_and_classroom_asks_with_same_client_turn_id_never_collide(
    lab: Lab, monkeypatch: pytest.MonkeyPatch
) -> None:
    gate = asyncio.Event()
    seen = fake_model(
        monkeypatch,
        reply_json("First reply: real company numbers."),
        reply_json("Second reply: lesson picture."),
        before=gate.wait,
    )

    async def _both() -> tuple[httpx.Response, httpx.Response]:
        transport = httpx.ASGITransport(app=lab.room.app)
        lab_body = {"ticker": "COST", "step": 1, "message": "Lab question?", "client_turn_id": "shared-1"}
        room_body = {"step": 1, "kind": "ask", "message": "Lesson question?", "client_turn_id": "shared-1"}
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            t_lab = asyncio.create_task(client.post(f"/api/labs/{CASH}/ask", headers=lab.room.headers, json=lab_body))
            t_room = asyncio.create_task(
                client.post(f"/api/classroom/{AFTER_CASH}/ask", headers=lab.room.headers, json=room_body)
            )
            while len(seen) < 2:
                await asyncio.sleep(0.01)
            gate.set()
            return await asyncio.gather(t_lab, t_room)

    r_lab, r_room = asyncio.run(asyncio.wait_for(_both(), timeout=20))
    assert r_lab.status_code == 200 and r_room.status_code == 200
    assert len(seen) == 2
    lab_turn = parse_sse(r_lab.text)[-1][1]["turn"]
    room_turn = parse_sse(r_room.text)[-1][1]["turn"]
    assert lab_turn["question"] == "Lab question?"
    assert room_turn["question"] == "Lesson question?"
    assert lab_turn["answer"]["say"] != room_turn["answer"]["say"]

    # Storage stays strictly separated and sequential replays return each stream's own reply.
    assert [row["question"] for row in lab.room.rows("classroom_turns")] == ["Lesson question?"]
    assert [t["question"] for t in lab.get().json()["talk"]["steps"]] == ["Lab question?"]

    lab_replay = lab.ask(message="Lab question?", client_turn_id="shared-1")
    room_replay = lab.room.ask(AFTER_CASH, message="Lesson question?", client_turn_id="shared-1")
    assert len(seen) == 2
    assert lab_replay[-1][1]["turn"]["answer"] == lab_turn["answer"]
    assert room_replay[-1][1]["turn"]["answer"] == room_turn["answer"]


def test_lab_same_client_turn_id_across_tickers_does_not_replay_wrong_company(
    lab: Lab, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen = fake_model(monkeypatch, reply_json("Costco cash figure."), reply_json("NVIDIA cash figure."))
    cost = lab.ask(ticker="COST", message="What about cash?", client_turn_id="same-id")
    nvda = lab.ask(ticker="NVDA", message="What about cash?", client_turn_id="same-id")
    assert len(seen) == 2
    assert cost[-1][1]["turn"]["answer"]["say"] == ["Costco cash figure."]
    assert nvda[-1][1]["turn"]["answer"]["say"] == ["NVIDIA cash figure."]
