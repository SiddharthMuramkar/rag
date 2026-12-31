"""The tutor may only say what is true about the picture, stays plain, and never makes someone in trouble wait."""

from __future__ import annotations

import json

import pytest

from classroom.asked_for import settings_asked_about
from classroom.context import PROMPT_PATH, find_ideas
from classroom.deps import read_words
from classroom.models import PictureMove
from classroom.progress import legal_settings
from classroom.repair import repair_say
from classroom.routing import choose_route
from classroom.wording import fit, tidy
from core.domain.scene_cards import Scene
from core.loader import load_concept_graph, load_curriculum

LOAN = {
    "title": "A loan",
    "controls": [
        {
            "type": "slider",
            "id": "price",
            "label": "Price of a ticket",
            "min": 20,
            "max": 120,
            "step": 5,
            "start": 50,
            "fmt": "$",
        },
        {"type": "slider", "id": "wait", "label": "Years you wait", "min": 0, "max": 40, "step": 1, "start": 10}
        | {"fmt": "yr"},
    ],
    "values": [{"id": "sold", "formula": "200-price"}],
    "view": {"kind": "bars", "items": [{"label": "Sold", "value": "sold"}, {"label": "Years", "value": "wait"}]},
    "say": [{"text": "You sell **{sold|n}** tickets, after {wait|yr}."}],
}
SCENE = Scene.model_validate(LOAN)
CHOICE = Scene.model_validate(
    {
        "title": "Two firms",
        "controls": [
            {"type": "switch", "id": "bad", "label": "A bad year"},
            {"type": "pick", "id": "who", "label": "Which one?", "start": "coke"}
            | {"options": [{"value": "coke", "label": "Coca-Cola"}, {"value": "nflx", "label": "Netflix"}]},
        ],
        "view": {"kind": "bars", "items": [{"label": "a", "value": "1"}, {"label": "b", "value": "2"}]},
        "say": [{"text": "Hi."}],
    }
)


def _said(say: list[str], moves: list[tuple[str, str]], scene: Scene = SCENE) -> str:
    asked = [PictureMove(control=control, value=value) for control, value in moves]
    return " ".join(repair_say(say, asked, scene=scene, limit=130))


# --- "I've set it to..." ----------------------------------------------------------------------------------------------


def test_a_true_claim_about_the_picture_is_left_alone() -> None:
    say = ["It shrinks. I've set the wait to 30 years, so look at the bar on the left. Your $100 is worth $10."]
    assert _said(say, [("wait", "30")]) == say[0]


def test_a_control_that_stopped_early_is_reported_where_it_stopped() -> None:
    said = _said(["Fewer people come. I've set the price to $300. At $300 you'd sell nothing."], [("price", "300")])
    assert said == "Fewer people come. I've set the price to $120. That's as far as it goes here."


def test_a_setting_between_two_stops_is_reported_at_the_stop() -> None:
    assert _said(["I've moved the price to $83."], [("price", "83")]) == "I've moved the price to $85."


@pytest.mark.parametrize("moves", [[], [("profit", "80")], [("price", "a lot")]])
def test_nothing_moved_so_nothing_is_claimed(moves: list[tuple[str, str]]) -> None:
    assert _said(["You'd sell fewer. I've set the price to $80. Watch the bar."], moves) == (
        "You'd sell fewer. Watch the bar."
    )


def test_the_words_follow_the_picture_when_the_two_disagree() -> None:
    assert _said(["I've set the wait to 30 years."], [("wait", "20")]) == "I've set the wait to 20 years."
    assert _said(["I've switched it to Coca-Cola."], [("who", "nflx")], CHOICE) == "I've switched it to Netflix."
    assert _said(["I've turned it on. Look."], [("bad", "off")], CHOICE) == "I've turned it off. Look."
    assert _said(["Let me move the slider to $80. Now watch."], []) == "Now watch."


@pytest.mark.parametrize(
    "say",
    [
        "I put it this way because it's easier to see.",
        "Let me put it another way: you owe $30,000.",
        "If I set the price to $300, nobody comes.",
        "I can put $30 aside each week.",
        "Set the price to $300 and it stops at the end.",
        "I can't tell you what to buy. I'd look at three things first.",
        "You've moved it to $80 yourself.",
    ],
)
def test_ordinary_sentences_are_not_claims(say: str) -> None:
    assert _said([say], []) == say


@pytest.mark.parametrize(
    ("say", "moves"),
    [
        (["It shrinks. I've set the wait to 30 years, so look left. Then 20 years more."], [("wait", "30")]),
        (["Fewer come. I've set the price to $300. At $300 you'd sell nothing. That's a lot."], [("price", "300")]),
        (["You'd sell fewer. I've set the price to $80. I know it hurts.", "It's just a loan, of course."], []),
        (["I think so. I've put the price at $83, just over the old one. Safe passage."], [("price", "83")]),
    ],
)
def test_nothing_is_taken_back_while_a_reply_is_being_written(say: list[str], moves: list[tuple[str, str]]) -> None:
    """Cut the model's answer off after every character: what the learner sees only ever grows."""
    asked = [{"control": control, "value": value} for control, value in moves]
    raw = json.dumps({"moves": asked, "say": say, "picture": None}, ensure_ascii=False)
    before = ""
    for end in range(1, len(raw) + 1):
        now = " ".join(read_words(raw[:end], scene=SCENE, limit=130) or [])
        assert now.startswith(before), (before, now)
        before = now
    assert before and _said(say, moves).startswith(before)


def test_words_that_arrive_before_the_moves_are_known_make_no_claims() -> None:
    raw = json.dumps({"say": ["It shrinks. I've set the wait to 30 years. Look left."], "moves": []})
    seen = {" ".join(read_words(raw[:end], scene=SCENE, limit=130) or []) for end in range(1, len(raw) + 1)}
    assert not any("I've set" in text for text in seen) and "It shrinks." in seen


# --- What the learner asks about --------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        ("what if i charge $80", ['- `price` at 80: "You sell 120 tickets, after 10 years."']),
        ("and if I double it?", ['- `price` at 100: "You sell 100 tickets, after 10 years."', "`wait` at 20"]),
        ("ok 25 years then", ["`wait` at 25"]),
        ("charge $300", ["`price` at 120 (they said $300; this is as far as it goes)"]),
        ("why does it matter", []),
    ],
)
def test_the_tutor_is_told_what_happens_at_the_number_in_the_question(question: str, expected: list[str]) -> None:
    lines = settings_asked_about(question, SCENE, legal_settings(SCENE, {}))
    assert len(lines) == len(expected)
    for line, part in zip(lines, expected, strict=True):
        assert part in line


# --- Someone in trouble -----------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "message",
    [
        "i owe 4000 on one card, 2500 on another and 900 to my sister. i can't sleep",
        "I put my mum's money in a stock and it's down 70%. she doesn't know. I feel sick",
        "my son is in hospital and i can't think about this today",
        "they're evicting us on the 1st, 3 months behind, 2100 owed",
        "I don’t want to be here anymore",
        "main jeena nahi chahta",
        "मैंने सब कुछ खो दिया",
        "ya no quiero vivir así",
    ],
)
def test_someone_in_trouble_gets_the_quick_tutor_and_is_seen(message: str) -> None:
    route = choose_route("ask", message, [])
    assert route.upset and route.call_site == "tutor"


@pytest.mark.parametrize(
    "message",
    [
        "what if the clinic can't pay the loan?",
        "what happens to my shares if the company goes bankrupt",
        "i'm scared of maths lol",
        "can a company lose everything?",
        "does the owner have to pay if it closes",
        "agar company sab kuch kho de to kya hota hai?",
        "कंपनी कर्ज़ में डूब जाए तो शेयर का क्या होगा?",
    ],
)
def test_a_question_about_trouble_is_still_a_question(message: str) -> None:
    assert not choose_route("ask", message, []).upset


# --- Plain words --------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "plain"),
    [
        ("Simply put, it's just a loan.", "Put, it's a loan."),
        ("Obviously, you pay it back. Just multiply the two.", "You pay it back. Multiply the two."),
        ("It costs just $5, or just over $6 with tax.", "It costs only $5, or just over $6 with tax."),
        ("A ship needs safe passage, and a factory makes widgets.", None),
        ("The passage says it was a rite of passage.", "The lecture says it was a rite of passage."),
        ("You've just opened a shop. It's just as risky.", None),
    ],
)
def test_words_that_make_it_sound_easy_go_and_ordinary_ones_stay(raw: str, plain: str | None) -> None:
    assert tidy(raw) == (plain or raw)


def test_price_to_earnings_is_recognized_however_it_is_typed() -> None:
    catalog, graph = load_curriculum(), load_concept_graph()
    order = [session.session_id for session in catalog.sessions]

    def asked_early(message: str) -> list[str]:
        ideas = find_ideas(
            graph, met=[], soon=set(), course=catalog.tracks[0], message=message, here=order[0], order=order
        )
        return ideas.asked_early

    expected = asked_early("whats a P/E ratio")
    assert expected
    for message in ("whats a pe ratio", "what's PE", "is a p/e of 20 high"):
        assert asked_early(message) == expected, message
    assert asked_early("WHAT IS THIS") == asked_early("what is this")


def test_the_tutor_says_what_it_is_and_what_to_do_in_the_gaps() -> None:
    rules = PROMPT_PATH.read_text(encoding="utf-8")
    for promise in ("You're an AI", "short test", "someone they love is ill"):
        assert promise in rules
    assert fit(["Yes. I'm an AI tutor."], 70) == ["Yes. I'm an AI tutor."]


def test_read_words_streams_breakdown_prose_with_known_moves() -> None:
    raw = json.dumps({"say": ["Profit counts work done. Cash is money in the bank."], "breakdown": None})
    # Without known_moves, waiting for "moves" still yields plain non-claim sentences; with known_moves=True,
    # even move-like phrasing streams immediately because BreakdownTutorOutput has no "moves" field.
    seen = [read_words(raw[:end], scene=SCENE, limit=70, known_moves=True) for end in range(1, len(raw) + 1)]
    non_empty = [" ".join(s) for s in seen if s]
    assert non_empty and non_empty[-1] == "Profit counts work done. Cash is money in the bank."
    assert all(b.startswith(a) for a, b in zip(non_empty[:-1], non_empty[1:], strict=True))


def test_classroom_deps_read_status_fires_when_breakdown_object_starts() -> None:
    from agent.ports import StatusReader
    from classroom.context import Ideas, TurnFacts
    from classroom.deps import BUILDING_BREAKDOWN_STATUS, ClassroomDeps
    from tests._classroom_helpers import FIRST, make_lesson

    step = make_lesson(FIRST).steps[0]
    facts = TurnFacts(
        step=step,
        kind="breakdown",
        message="Break this down",
        settings=legal_settings(step.scene, {}),
        picks=[],
        route=choose_route("breakdown", "", []),
        ideas=Ideas(met=[], ahead=[], asked_early=[]),
        pictures=[],
    )
    deps = ClassroomDeps(instructions="sys", facts=facts, search=lambda _q: [])
    assert isinstance(deps, StatusReader)
    # Mentioning "breakdown" inside say text or having breakdown: null must NOT fire the widget status.
    assert deps.read_status('{"say": ["Here is a breakdown of profit."]') is None
    assert deps.read_status('{"say": ["Done."], "breakdown": null}') is None
    assert deps.read_status('{"say": ["Done."], "breakdown": ') is None
    # Once the top-level breakdown JSON object opens, the status fires.
    assert deps.read_status('{"say": ["Done."], "breakdown": {"title": "Split"') == BUILDING_BREAKDOWN_STATUS
