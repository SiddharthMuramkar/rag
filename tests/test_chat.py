"""Multi-turn chat: ChatSession over the ask() core, and the run_chat loop. No network.

Pinecone and LithosAI are faked at the SDK boundary by the ``world`` fixture from test_answer.py.
"""

import io
import re

import httpx2
import pytest
from pinecone import RateLimitError

from ragbot.answer import AskError
from ragbot.chat import HISTORY_TURNS, ChatSession, run_chat
from ragbot.config import Settings
from tests.test_answer import slide_and_transcript_index, world  # noqa: F401  (fixture and helper)

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}


def settings() -> Settings:
    return Settings.from_env(KEYS)


def test_follow_up_turn_sends_the_previous_question_and_answer_to_the_model(world):
    slide_and_transcript_index(world)
    session = ChatSession(settings())
    world.llm_content = "Survivor bias is a sampling error."
    session.ask("What is survivor bias?")

    world.llm_content = "For example, a fund list built only from today's survivors."
    session.ask("Give me an example of it.")

    messages = world.llm_calls[1]["messages"]
    assert messages[2] == {"role": "user", "content": "What is survivor bias?"}
    assert messages[3] == {"role": "assistant", "content": "Survivor bias is a sampling error."}
    assert messages[-1] == {"role": "user", "content": "Give me an example of it."}


def test_history_keeps_only_the_most_recent_turns_in_the_window(world):
    slide_and_transcript_index(world)
    session = ChatSession(settings())
    total = HISTORY_TURNS + 2
    for i in range(total):
        world.llm_content = f"answer {i}"
        session.ask(f"question {i}")

    messages = world.llm_calls[-1]["messages"]
    assert len(messages) == 3 + 2 * HISTORY_TURNS, "two system messages, one pair per kept turn, then current question"
    assert messages[2]["content"] == "question 1", "the two oldest turns fall out of the window"
    assert messages[-2]["content"] == f"answer {total - 2}"
    assert messages[-1]["content"] == f"question {total - 1}"


def test_a_failed_turn_is_not_carried_into_later_turns(world):
    slide_and_transcript_index(world)
    session = ChatSession(settings())
    world.search_error = RateLimitError("too many requests", 429)
    with pytest.raises(AskError):
        session.ask("What is survivor bias?")

    world.search_error = None
    session.ask("Give me an example of it.")

    messages = world.llm_calls[-1]["messages"]
    assert [m["role"] for m in messages] == ["system", "system", "user"]


def scripted(lines):
    """A stand-in for input(): returns the scripted lines, then fails loudly if asked for more."""
    remaining = list(lines)

    def read(prompt=""):
        if not remaining:
            raise AssertionError("the chat asked for more input after the script ended")
        return remaining.pop(0)

    return read


def test_each_question_prints_its_answer_and_quit_ends_the_chat(world):
    slide_and_transcript_index(world)
    world.llm_content = "Survivor bias is a sampling error."
    out, err = io.StringIO(), io.StringIO()

    run_chat(settings(), read=scripted(["What is survivor bias?", "quit"]), out=out, err=err)

    assert out.getvalue() == "Survivor bias is a sampling error.\n"
    assert len(world.llm_calls) == 1


def test_end_of_input_exits_the_chat_without_error(world):
    def closed(prompt=""):
        raise EOFError

    run_chat(settings(), read=closed, out=io.StringIO(), err=io.StringIO())

    assert world.llm_calls == []


def test_ctrl_c_at_the_prompt_exits_cleanly_and_ends_the_line(world):
    def interrupted(prompt=""):
        raise KeyboardInterrupt

    out = io.StringIO()
    run_chat(settings(), read=interrupted, out=out, err=io.StringIO())

    assert out.getvalue() == "\n", "the shell prompt must start on a fresh line"


def terminal_line(stream_text: str) -> str:
    """What a reader sees on the status line: text after the last carriage return, minus escape codes."""
    last = stream_text.rsplit("\r", 1)[-1]
    return re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", last)


def test_status_line_shows_retrieving_then_generating_and_is_cleared_after_the_turn(world):
    slide_and_transcript_index(world)
    err = io.StringIO()

    run_chat(settings(), read=scripted(["What is survivor bias?", "quit"]), out=io.StringIO(), err=err)

    shown = err.getvalue()
    assert "retrieving..." in shown and "generating..." in shown
    assert shown.index("retrieving...") < shown.index("generating...")
    assert terminal_line(shown) == ""


def test_an_owner_facing_error_is_printed_and_the_chat_keeps_going(world):
    slide_and_transcript_index(world)
    world.search_error = RateLimitError("too many requests", 429)
    script = scripted(["What is survivor bias?", "Give me an example of it.", "quit"])

    def read(prompt=""):
        line = script(prompt)
        if line == "Give me an example of it.":
            world.search_error = None
        return line

    out, err = io.StringIO(), io.StringIO()
    run_chat(settings(), read=read, out=out, err=err)

    assert "rate limit" in err.getvalue().lower()
    assert out.getvalue() == "A grounded answer from the excerpts.\n"
    assert "generating...Pinecone" not in err.getvalue() and "retrieving...Pinecone" not in err.getvalue(), (
        "the status line must be cleared before the error is printed"
    )


def test_ctrl_c_during_an_answer_exits_cleanly_with_the_status_line_cleared(world):
    slide_and_transcript_index(world)
    world.llm_error = KeyboardInterrupt()
    out, err = io.StringIO(), io.StringIO()

    run_chat(settings(), read=scripted(["What is survivor bias?"]), out=out, err=err)

    assert terminal_line(err.getvalue()) == ""
    assert out.getvalue() == "\n"


def test_blank_lines_are_skipped_without_asking_the_model(world):
    slide_and_transcript_index(world)

    out = io.StringIO()
    run_chat(settings(), read=scripted(["", "   ", "What is survivor bias?", "quit"]), out=out, err=io.StringIO())

    assert len(world.llm_calls) == 1
    assert out.getvalue() == "A grounded answer from the excerpts.\n"


def test_reasoning_is_never_shown_in_the_chat(world):
    slide_and_transcript_index(world)
    world.llm_reasoning = "SECRET-TRACE: working through the excerpts"
    world.llm_content = "Final answer only."
    out, err = io.StringIO(), io.StringIO()

    run_chat(settings(), read=scripted(["What is survivor bias?", "quit"]), out=out, err=err)

    assert out.getvalue() == "Final answer only.\n"
    assert "SECRET-TRACE" not in out.getvalue() + err.getvalue()


def test_a_lithosai_connection_failure_is_printed_and_the_chat_does_not_crash(world):
    slide_and_transcript_index(world)
    world.llm_error = httpx2.ConnectError("connection refused")
    out, err = io.StringIO(), io.StringIO()

    run_chat(settings(), read=scripted(["What is survivor bias?", "quit"]), out=out, err=err)

    assert "could not be reached" in err.getvalue()
    assert out.getvalue() == ""
