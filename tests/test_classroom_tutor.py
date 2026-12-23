"""The parts of the tutor that can be checked without a model: what it is offered, how it is routed and repaired."""

from __future__ import annotations

from collections.abc import Collection, Sequence
from datetime import UTC, datetime
from typing import Any

import pytest

from classroom.context import PROMPT_PATH, Ideas, find_ideas
from classroom.library import PictureLibrary, content_words, load_readable_lessons
from classroom.maths import work_out_sum
from classroom.models import PictureMove, PictureRef
from classroom.passages import readable_money
from classroom.repair import repair_moves
from classroom.routing import choose_route
from classroom.wording import count_words, fit, split_sentences
from core.domain.scene_cards import Scene
from core.loader import load_concept_graph, load_curriculum
from core.progression import ordered_catalog_sessions
from core.scene.state import describe_scene
from persistence.classroom import SavedTurn
from persistence.progression import set_unlock_all
from tests._classroom_helpers import FIRST, FOURTH, RIGHT, SECOND, THIRD, Room, make_lesson, make_library, open_room

# --- One from earlier ---------------------------------------------------------------------------------------------


def _warmup(room: Room, sid: str) -> dict[str, Any] | None:
    return room.get(sid).json()["warmup"]


def test_there_is_no_earlier_question_before_the_third_lesson_or_before_any_work() -> None:
    room = open_room()
    set_unlock_all(room.app.state.db, user_id=room.learner, unlock_all=True)
    assert [_warmup(room, sid) for sid in (FIRST, SECOND, THIRD, FOURTH)] == [None] * 4
    room.put(FIRST, step=1, answers={"1": 1}, positions={})
    assert [_warmup(room, sid) for sid in (FIRST, SECOND)] == [None] * 2
    assert _warmup(room, THIRD) == {"session_id": FIRST, "step": 1}


def test_a_step_first_got_wrong_comes_back_before_the_longest_unseen_one() -> None:
    room = open_room()
    room.walk_through(FIRST)
    room.put(SECOND, step=2, answers={"2": 0}, positions={})
    room.walk_through(SECOND)

    picks = [_warmup(room, THIRD) for _ in range(3)]
    assert picks == [{"session_id": SECOND, "step": 2}] * 3, "the same record always gives the same question"

    # Getting it right this time settles it, and the longest unseen step is next.
    room.put(THIRD, step=3, answers=RIGHT, positions={})
    room.clock.forward(minutes=5)
    room.put(SECOND, step=2, answers={"2": 2})
    assert _warmup(room, THIRD) == {"session_id": FIRST, "step": 1}
    # Getting an old one wrong brings it back.
    room.put(FIRST, step=3, answers={"3": 1})
    assert _warmup(room, FOURTH if room.get(FOURTH).status_code == 200 else THIRD) == {"session_id": FIRST, "step": 3}


def test_a_page_repeating_old_answers_does_not_settle_a_shaky_step() -> None:
    room = open_room()
    room.walk_through(FIRST)
    room.put(SECOND, step=2, answers={"2": 0}, positions={})
    room.walk_through(SECOND)
    room.put(THIRD, step=1, positions={})
    room.clock.forward(days=1)
    room.put(SECOND, step=2, answers={"2": 2}, positions={"2": {"rule": "done"}})  # they came back and moved a control
    assert _warmup(room, THIRD) == {"session_id": SECOND, "step": 2}


def test_a_lesson_whose_file_is_missing_is_never_offered() -> None:
    room = open_room(lessons=make_library(FIRST, SECOND, THIRD))
    room.walk_through(FIRST, SECOND)
    room.service._lessons = make_library(SECOND, THIRD)
    assert _warmup(room, THIRD) == {"session_id": SECOND, "step": 1}


# --- Finding a picture that fits ------------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def pictures() -> PictureLibrary:
    def lesson(sid: str, *titles: str) -> Any:
        goals = [f"You can explain this: {title.lower()}." for title in titles]
        return make_lesson(sid, titles=list(titles), goals=goals, concepts=[["concept.balance_sheet"]] * 3)

    return PictureLibrary(
        make_library(
            a=lesson(FIRST, "How a mortgage shrinks", "Interest eats the first payments", "Paying a loan back early"),
            b=lesson(SECOND, "What inflation does to savings", "A dollar later is worth less", "Money loses value"),
            c=lesson(THIRD, "Counting sales before the cash", "A scanner lasts five years", "Three kinds of profit"),
            d=lesson(FOURTH, "A mortgage on a clinic", "Paying staff in shares", "Rent is a promise too"),
        ),
        load_concept_graph(),
    )


def _found(pictures: PictureLibrary, question: str, here: tuple[str, int] = (THIRD, 1)) -> list[tuple[str, int]]:
    ref = PictureRef(session_id=here[0], step=here[1])  # type: ignore[arg-type]
    return [(p.ref.session_id, p.ref.step) for p in pictures.find(question, here=ref)]


@pytest.mark.parametrize(
    ("question", "best"),
    [
        ("How does my mortgage get smaller?", (FIRST, 1)),
        ("what does inflation do to my savings", (SECOND, 1)),
        ("Can I pay staff with shares?", (FOURTH, 2)),
        ("MORTGAGES???", (FIRST, 1)),
    ],
)
def test_a_question_finds_the_picture_that_answers_it(
    pictures: PictureLibrary, question: str, best: tuple[str, int]
) -> None:
    found = _found(pictures, question)
    assert found[0] == best
    assert len(found) <= 3 and len({sid for sid, _ in found}) == len(found), "one per lesson at most"


@pytest.mark.parametrize(
    "question",
    [
        "",
        "why?",
        "I don't get it",
        "what is this thing about?",
        "Who won the football?",
        "🤷",
        "the the the",
        "%_'\";--",
    ],
)
def test_a_question_with_no_real_match_finds_nothing(pictures: PictureLibrary, question: str) -> None:
    assert _found(pictures, question) == []


def test_the_picture_on_screen_is_never_offered(pictures: PictureLibrary) -> None:
    assert (FIRST, 1) not in _found(pictures, "How does a mortgage shrink?", here=(FIRST, 1))
    assert _found(pictures, "How does a mortgage shrink?", here=(FIRST, 1))[0] == (FOURTH, 1)


def test_a_broken_lesson_file_closes_one_lesson_not_the_course(tmp_path: Any) -> None:
    (tmp_path / "1_00_preview.json").write_text(make_lesson(FIRST).model_dump_json())
    (tmp_path / "1_02_income_statements.json").write_text('{"session_id": "session.1_02_income_statements"')
    (tmp_path / "1_01_wrong_name.json").write_text(make_lesson(SECOND).model_dump_json())
    assert set(load_readable_lessons(tmp_path).lessons) == {FIRST}
    assert len(load_readable_lessons(tmp_path / "nowhere")) == 0


def test_word_endings_and_case_do_not_matter() -> None:
    assert content_words("Loans, LOANED loan loans'") == content_words("loan")


# --- Ideas met and still ahead --------------------------------------------------------------------------------------

_CATALOG = load_curriculum()
_ORDER = [session.session_id for session in ordered_catalog_sessions(_CATALOG)]


def _ideas(message: str, *, here: str = THIRD, met: Sequence[str] = (), soon: Collection[str] = ()) -> Ideas:
    course = next(track for track in _CATALOG.tracks if track.track_id == _CATALOG.get_session(here).track_id)
    return find_ideas(
        _CATALOG.concept_graph, met=met, soon=soon, course=course, message=message, here=here, order=_ORDER
    )


@pytest.mark.parametrize(
    ("message", "named"),
    [
        ("What's WACC?", "Weighted Average Cost of Capital (WACC) (coming later in the course)"),
        ("what is a balance sheet", "Balance Sheet (coming later in the course)"),
        ("what is ebit", "Operating Income (EBIT)"),
        ("why is tax worked out after interest?", None),
        ("is that a fair price?", None),
        ("is the bank near me", None),
        ("my TV is on", None),
        ("", None),
    ],
)
def test_only_an_idea_named_outright_is_said_to_come_later(message: str, named: str | None) -> None:
    found = _ideas(message).asked_early
    assert (found == []) if named is None else (len(found) == 1 and found[0].startswith(named)), found


def test_where_an_idea_is_taught_is_said_correctly() -> None:
    sheet = "concept.balance_sheet"
    assert _ideas("what is a balance sheet?", soon={sheet}).asked_early == ["Balance Sheet (coming up in this lesson)"]
    assert (
        "(from an earlier lesson they skipped)"
        in _ideas("what is a balance sheet?", here="session.2_00_preview").asked_early[0]
    )
    knows = _ideas("what is a balance sheet?", met=[sheet])
    assert (knows.asked_early, knows.met) == ([], ["Balance Sheet"]) and "Balance Sheet" not in knows.ahead


def test_a_timeline_is_described_by_the_amounts_it_shows() -> None:
    raw = make_lesson(FIRST).steps[2].scene.model_dump()
    raw["view"] = {"kind": "timeline", "count": "3", "value": "15000/3", "total_label": "The full price"}
    assert "3 bars, one per year: $5,000 each\nThe full price: $15,000" in describe_scene(Scene.model_validate(raw))
    raw["view"] = {"kind": "timeline", "count": "9", "value": "100", "rate": "0.08"}
    assert "worth today: $93, $86, $79 and so on, down the line to $50" in describe_scene(Scene.model_validate(raw))


# --- Quick or deep ------------------------------------------------------------------------------------------------


def _asked(*questions: str) -> list[SavedTurn]:
    return [
        SavedTurn(
            turn_id=f"cturn.{n}",
            session_id=FIRST,
            step=1,
            kind="simpler" if question == "SIMPLER" else "ask",
            question=question,
            answer={},
            client_turn_id=str(n),
            created_at=datetime(2026, 12, 1, tzinfo=UTC),
        )
        for n, question in enumerate(questions)
    ]


@pytest.mark.parametrize(
    ("kind", "message", "earlier", "site", "words"),
    [
        ("ask", "Is the loan mine?", (), "tutor", 70),
        ("ask", "Why?", (), "tutor", 70),
        ("ask", "I don't get it", (), "tutor", 70),
        ("simpler", "", (), "tutor", 130),
        ("example", "", ("Why?",), "tutor", 70),
        ("deeper", "", (), "tutor_deep", 130),
        ("ask", "I still don't get it", (), "tutor_deep", 130),
        ("ask", "I'm lost", ("SIMPLER",), "tutor_deep", 130),
        ("simpler", "", ("SIMPLER",), "tutor_deep", 130),
        ("ask", "but why?", ("why is that?", "Why would they?"), "tutor_deep", 130),
        ("ask", "but why?", ("why is that?", "ok who pays?"), "tutor", 70),
        ("ask", "If I borrow 5000 at 8% for 3 years what do I owe?", (), "tutor_deep", 130),
        ("ask", "Can you walk me through the math step by step?", (), "tutor_deep", 130),
        ("ask", "bhai samajh nahi aaya", (), "tutor", 70),
        ("ask", "abhi bhi samajh nahi aaya", (), "tutor_deep", 130),
        ("ask", "मुझे अभी भी समझ में नहीं आया", (), "tutor_deep", 130),
        ("ask", "no entiendo", ("no lo entiendo",), "tutor_deep", 130),
    ],
)
def test_hard_or_repeated_questions_get_the_careful_tutor(
    kind: Any, message: str, earlier: tuple[str, ...], site: str, words: int
) -> None:
    route = choose_route(kind, message, _asked(*earlier))
    assert (route.call_site, route.word_limit) == (site, words)


# --- Moving the picture ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("control", "value", "becomes"),
    [
        ("loan", "$50,000", "50000"),
        ("loan", "60k", "60000"),
        ("loan", "$2M", "90000"),
        ("loan", "-10", "0"),
        ("loan", "42,000 dollars", "40000"),
        ("broken", "ON", "on"),
        ("broken", "false", "off"),
    ],
)
def test_a_move_is_read_the_way_it_was_meant_and_kept_in_range(control: str, value: str, becomes: str) -> None:
    scene = make_lesson(FIRST).steps[0].scene
    assert repair_moves([PictureMove(control=control, value=value)], scene) == [
        PictureMove(control=control, value=becomes)
    ]


@pytest.mark.parametrize(
    ("control", "value"),
    [("loan", "lots"), ("loan", ""), ("loan", "NaN"), ("loan", "1e9"), ("broken", "maybe"), ("colour", "1"), ("", "1")],
)
def test_a_move_that_makes_no_sense_is_dropped(control: str, value: str) -> None:
    scene = make_lesson(FIRST).steps[0].scene
    assert repair_moves([PictureMove(control=control, value=value)], scene) == []


def test_a_slider_that_counts_in_millions_reads_two_million_as_two() -> None:
    raw = make_lesson(FIRST).steps[0].scene.model_dump()
    raw["controls"] = [
        {"type": "slider", "id": "loan", "label": "Millions", "min": 0, "max": 50, "step": 1, "start": 5}
    ]
    raw["task"], raw["say"], raw["values"] = None, [{"text": "Hi."}], []
    raw["view"]["items"] = [{"label": "a", "value": "loan"}, {"label": "b", "value": "1"}]
    scene = Scene.model_validate(raw)
    for written in ("$2M", "2 million", "2"):
        assert repair_moves([PictureMove(control="loan", value=written)], scene)[0].value == "2"


def test_a_percentage_slider_understands_both_ways_of_writing_a_rate() -> None:
    scene = Scene.model_validate(
        {
            "title": "Rates",
            "controls": [
                {
                    "type": "slider",
                    "id": "rate",
                    "label": "Rate",
                    "min": 0,
                    "max": 0.2,
                    "step": 0.01,
                    "start": 0.05,
                    "fmt": "%",
                }
            ],
            "view": {"kind": "bars", "items": [{"label": "a", "value": "rate"}, {"label": "b", "value": "1"}]},
            "say": [{"text": "Hi."}],
        }
    )
    for written in ("12%", "0.12", "12", "12 percent"):
        assert repair_moves([PictureMove(control="rate", value=written)], scene)[0].value == "0.12"


# --- Words ----------------------------------------------------------------------------------------------------------

_MESSY = [
    ["Great question! Profit isn't cash — it's a *promise*!!! See [this](https://x.y)."],
    ["Sure thing. You owe the bank $30,000.\n\n- First, pay them.\n- Then, what's left is yours."],
    ["**Receivables** are what patients still owe you, e.g. $20,000 vs. $10,000 paid. Prof. D. calls it that."],
    ["In step 2 you saw concept.accrual_vs_cash and `loan_rate`, so the passage [chunk.t1_lec_00] says no."],
    ["One " * 200],
    ["A short one.", "Another short one.", "A third.", "A fourth.", "A fifth."],
    ["You keep what's left after the bank. " * 14],
    ["Yes. That's a great way to think about it. It costs 1.5 times as much, i.e. more 🙂."],
    ["मुनाफ़ा वह है जो आपने कमाया। पैसा अभी आया नहीं है! इसे **receivables** कहते हैं 🙂।", "अगले हफ़्ते मिलेगा।"],
    ["利润是你赚到的钱。现金是银行里的钱！它们不一样。" * 6],
    ["الربح ليس نقدًا. هل دفع لك أحد؟ ليس بعد."],
]


@pytest.mark.parametrize("say", _MESSY)
@pytest.mark.parametrize("limit", [12, 70])
def test_text_never_jumps_while_it_is_being_written(say: list[str], limit: int) -> None:
    """Cut a reply off after every character: each version starts with the one before, and so does the finished one."""
    final = " ".join(fit(say, limit))
    runaway = max(len(sentence.split()) for text in say for sentence in split_sentences(text)) > limit
    before = ""
    for i, paragraph in enumerate(say):
        for end in range(len(paragraph) + 1):
            now = " ".join(fit([*say[:i], paragraph[:end]], limit, whole=False))
            assert now.startswith(before), (before, now)
            before = now
    assert runaway or final.startswith(before)
    assert count_words(fit(say, limit)) <= limit


@pytest.mark.parametrize("say", _MESSY)
def test_a_finished_reply_is_plain(say: list[str]) -> None:
    text = " ".join(fit(say, 70))
    for unwanted in (
        "!",
        "—",
        "http",
        "`",
        "_",
        "Great question",
        "Sure thing",
        "step 2",
        "chunk",
        "passage",
        "🙂",
        "- ",
    ):
        assert unwanted not in text, text
    assert text and text[-1] in ".?…।。"


def test_a_long_reply_ends_at_a_sentence() -> None:
    assert fit(["One two three. Four five six. Seven eight nine."], 7) == ["One two three. Four five six."]


@pytest.mark.parametrize(
    ("say", "limit", "shown"),
    [
        ("पैसा आपका है। बैंक का हिस्सा अलग है। बाकी बाद में।", 8, "पैसा आपका है। बैंक का हिस्सा अलग है।"),
        ("你赚到了钱。钱还没到。以后再说。", 5, "你赚到了钱。钱还没到。"),
    ],
)
def test_a_reply_in_another_language_ends_at_a_sentence_too(say: str, limit: int, shown: str) -> None:
    assert fit([say], limit) == [shown]


def test_a_word_in_hindi_keeps_its_shape_when_emoji_go() -> None:
    assert fit(["दुकानदार की क्‍यारी 👩‍⚕️ सूख गई।"], 70) == ["दुकानदार की क्‍यारी सूख गई।"]


# --- Sums -----------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("asked", "answer"),
    [
        ("30000 * 8%", "2,400"),
        ("$20,000 - $12,000", "8,000"),
        ("pv(100, 8%, 10)", "46.32"),
        ("(120 - 100) / 100", "0.2 (that is 20.00%)"),
        ("bond(1000, 5%, 10, 6%)", "926.40"),
        ("cost_of_equity(4%, 1.2, 5%)", "0.1 (that is 10.00%)"),
        ("cost_of_capital(10%, 6%, 25%, 40%)", "0.078 (that is 7.80%)"),
        ("cost_of_capital(cost_of_equity(4%, 1.2, 5%), 6%, 25%, 40%)", "0.078 (that is 7.80%)"),
        ("bond(1000, 5%, 10, 6%) - bond(1000, 5%, 10, 7%)", "66.87"),
    ],
)
def test_the_calculator_gets_sums_right(asked: str, answer: str) -> None:
    assert work_out_sum(asked) == f"{asked} = {answer}"


@pytest.mark.parametrize(
    "asked",
    ["1/0", "10^400", "import os", "__import__('os')", "", "(" * 150, "pv(1)", "loan * 2", "9" * 300, "a.b", "1;2"],
)
def test_the_calculator_refuses_what_it_cannot_do(asked: str) -> None:
    answer = work_out_sum(asked)
    assert "=" not in answer and answer.endswith((".", "out.")), answer


@pytest.mark.parametrize(
    "asked",
    [
        # Something is missing, or there is too much.
        *("bond()", "bond(1000, 5%, 10)", "cost_of_equity(4%, 1.2)", "cost_of_capital(10%, 6%, 25%)"),
        "bond(1000, 5%, 10, 6%, 1)",
        # Not a number, or no end to it.
        *("bond(x, 5%, 10, 6%)", "bond([1000], 5%, 10, 6%)", "bond(1e999, 5%, 10, 6%)", "bond(1000, 5%, 10, 1e999)"),
        *("cost_of_equity(1e999, 1.2, 5%)", "cost_of_capital(10%, 1e999, 25%, 40%)"),
        # No such bond, loan, tax or share.
        *("bond(0, 5%, 10, 6%)", "bond(-1000, 5%, 10, 6%)", "bond(1000, -5%, 10, 6%)", "bond(1000, 5%, 10, -100%)"),
        *("bond(1000, 5%, 0, 6%)", "bond(1000, 5%, 101, 6%)", "cost_of_capital(10%, -6%, 25%, 40%)"),
        *("cost_of_capital(10%, 6%, 125%, 40%)", "cost_of_capital(10%, 6%, 25%, 140%)"),
    ],
)
def test_a_bond_or_a_cost_that_cannot_be_is_refused(asked: str) -> None:
    assert work_out_sum(asked) == (
        "That sum could not be read. Use numbers, + - * / ^ and the listed functions, or leave the number out."
    )


@pytest.mark.parametrize(
    "asked",
    [
        *("bond(1000, 5%, 1e999, 6%)", "bond(1e308, 50%, 10, 0%)", "bond(1000, 5%, 99, -99.99%)"),
        *("bond(1e-300, 1e300, 10, -99.99%)", "cost_of_equity(4%, 1e300, 1e300)", "bond(1000, 5%, 10, 6%) / 0"),
    ],
)
def test_an_answer_too_big_to_mean_anything_is_refused(asked: str) -> None:
    assert work_out_sum(asked) == "That sum has no sensible answer. Leave the number out."


@pytest.mark.parametrize(
    ("printed", "read"),
    [
        ("$924,745 thousand", "$924.7M"),
        ("a loss of -$1,500 (in thousands)", "a loss of -$1.5M"),
        ("$2,040,000,000 thousand in all", "$2.04T in all"),
        ("$45,000 a year", "$45,000 a year"),
    ],
)
def test_amounts_printed_in_thousands_reach_the_tutor_in_full(printed: str, read: str) -> None:
    assert readable_money(printed) == read


# --- The prompt file --------------------------------------------------------------------------------------------------


def test_the_prompt_is_short_and_shows_what_good_and_bad_look_like() -> None:
    text = PROMPT_PATH.read_text(encoding="utf-8")
    examples = text.split("# Examples")[1]
    good, bad = examples.split("**Never like this:**")
    assert len(text.split()) < 1500
    assert 6 <= good.count("\n**") <= 9 and "**Or this:**" in bad
