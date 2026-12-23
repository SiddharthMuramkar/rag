"""The command: reads what was asked for, says what it will cost, holds the exam, and says how it went."""

from __future__ import annotations

import argparse
import asyncio
import os
import sys
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

from core.lessons import load_lesson_library
from eval.tutor_exam.fingerprint import take_fingerprint
from eval.tutor_exam.journal import Journal
from eval.tutor_exam.lineup import DEFAULT_JUDGE, Lineup, choose_lineup
from eval.tutor_exam.money import Prices, Tariff, dollars
from eval.tutor_exam.questions import Conversation, QuestionsUnusable, find_misfits, load_conversations
from eval.tutor_exam.rehearse import Rehearsal, rehearse
from eval.tutor_exam.resume import find_place, still_to_pay
from eval.tutor_exam.room import RoomTrouble
from eval.tutor_exam.sitting import LOG_FILE, Outcome, Plan, hold
from eval.tutor_exam.start import COMMAND, CantStart, prepare, refuse_missing_keys
from eval.tutor_exam.summary import HEADLINES, compared, reasons

RESULTS = Path(__file__).resolve().parent / "results"
LIMIT = 3.0
PASSED, FAILED, NO_RESULT = 0, 1, 2

_ABOUT = """\
Gives the tutor its exam: 63 conversations, typed the way learners type.
It checks every reply, lets another model mark it, and says whether the tutor passed.

What you need   Your model keys in the .env file in the project folder. If one is missing, it says which.
What you get    A page to open in your browser: the result first, then the worst replies, then the rest."""
_AFTER = f"""\
Try it like this:
  {COMMAND} --rehearse   see how it works, for nothing
  {COMMAND} --quick      a first look at the real tutor
  {COMMAND}              the whole exam, before a release

Stop it any time with Ctrl-C. Type the same command again, and it carries on without paying twice."""


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog=COMMAND,
        description=_ABOUT,
        epilog=_AFTER,
        formatter_class=lambda prog: argparse.RawDescriptionHelpFormatter(prog, max_help_position=20, width=100),
        add_help=False,
    )
    which = parser.add_mutually_exclusive_group()
    which.add_argument(
        "--quick",
        action="store_true",
        help="Hold only 13 of the 63 conversations, for a few cents. It finds big problems. It can't pass the tutor.",
    )
    which.add_argument(
        "--rehearse",
        action="store_true",
        help="Test the exam itself with replies written by hand. No model is called and nothing is spent.",
    )
    parser.add_argument(
        "--limit",
        type=_money,
        default=LIMIT,
        metavar="DOLLARS",
        help=f"Stop before the exam costs more than this. Without it, the limit is {dollars(LIMIT)}.",
    )
    parser.add_argument("--fresh", action="store_true", help="Start over, even if there's an exam to carry on with.")
    parser.add_argument(
        "--judge",
        metavar="MODEL",
        help=f"Let another model judge, written like {DEFAULT_JUDGE}. It can't come from the tutor's own family.",
    )
    parser.add_argument("-h", "--help", action="help", help="Show this and stop.")
    return parser


def _money(text: str) -> float:
    try:
        amount = float(text.removeprefix("$"))
    except ValueError:
        amount = 0.0
    if not 0 < amount < 1000:
        raise argparse.ArgumentTypeError(f"“{text}” isn't an amount in dollars. Write it like 3 or 0.50.")
    return amount


def main(argv: Sequence[str] | None = None, *, results: Path = RESULTS) -> int:
    """Run the command. Returns 0 when the tutor passed, 1 when it didn't, and 2 when there's no result."""
    args = _parser().parse_args(argv)
    try:
        prepare(os.environ, rehearsal=args.rehearse)
        conversations = _read_conversations(quick=args.quick)
        if args.rehearse:
            return _say_rehearsal(asyncio.run(rehearse(results / "rehearsal", conversations)))
        lineup = choose_lineup(args.judge)
        refuse_missing_keys(lineup.keys_needed)
        return _hold(args, results, conversations, lineup)
    except (CantStart, QuestionsUnusable, RoomTrouble) as refusal:
        print(refusal)
    except KeyboardInterrupt:
        print("\nStopped. Type the same command again to carry on.")
    return NO_RESULT


def _read_conversations(*, quick: bool) -> list[Conversation]:
    everyone = load_conversations()
    if misfits := find_misfits(everyone, load_lesson_library()):
        raise CantStart("\n".join(["Some questions don't fit their lessons anymore. Fix these first:", *misfits]))
    return [one for one in everyone if one.quick or not quick]


def _hold(args: argparse.Namespace, results: Path, conversations: list[Conversation], lineup: Lineup) -> int:
    fingerprint = take_fingerprint(lineup, conversations)
    place = find_place(results, fingerprint, conversations, now=datetime.now(UTC), fresh=args.fresh)
    journal, tariff = Journal(place.folder), Tariff(Prices.load(), lineup.names)
    left = still_to_pay(journal, conversations, tariff)
    _say_who_plays(conversations, tariff)
    if place.says:
        print(place.says)
    paid = f" You've paid {dollars(journal.spent)} so far." if journal.spent else ""
    about = dollars(round(left.tutor, 2) + round(left.judge, 2))
    print(
        f"This will cost about {about}: {dollars(left.tutor)} for the tutor and {dollars(left.judge)} "
        f"for the judge.{paid} It stops at {dollars(args.limit)}."
    )
    if journal.spent + left.total > args.limit:
        enough = f"{(journal.spent + left.total) * 1.25:.2f}"
        raise CantStart(
            f"That's over the limit, so nothing was started. Raise it with --limit {enough}, or try --quick."
        )
    print("Stop it any time with Ctrl-C. The same command carries on later.\n")
    plan = Plan(place.folder, conversations, lineup, args.limit, quick=args.quick)
    return _say_outcome(asyncio.run(hold(plan, lambda now: _tell(now, conversations), _say_stopping)), args)


def _say_who_plays(conversations: Sequence[Conversation], tariff: Tariff) -> None:
    names = {job: tariff.models.of(job).rsplit("/", 1)[-1] for job in ("quick", "deep", "judge")}
    replies = sum(len(one.turns) for one in conversations)
    print(f"The tutor's exam: {len(conversations)} conversations, {replies} replies.")
    print(f"Tutor: {names['quick']}, and {names['deep']} for the hard questions. Judge: {names['judge']}.")
    for model in tariff.unlisted():
        print(f"There's no price for {model} in eval/tutor_exam/prices.json, so it counts at the highest price there.")


def _tell(journal: Journal, conversations: Sequence[Conversation]) -> None:
    """One line that keeps itself up to date, or a line for every tenth conversation when it's written to a file."""
    done = sum(all(f"{one.id}.{n}" in journal.marked for n in range(1, len(one.turns) + 1)) for one in conversations)
    line = f"{done} of {len(conversations)} conversations, {dollars(journal.spent)} so far"
    if sys.stdout.isatty():
        print(f"\r{line:<70}", end="", flush=True)
    elif done % 10 == 0 or done == len(conversations):
        print(line, flush=True)


def _say_stopping() -> None:
    print("\nStopping. A few replies are still being written. They're paid for, so this waits for them.")
    print("Press Ctrl-C again to stop at once. Those few are lost then.", flush=True)


def _say_outcome(outcome: Outcome, args: argparse.Namespace) -> int:
    result = outcome.result
    print(f"\n\n{HEADLINES[result.verdict]}.")
    for line in reasons(result):
        print(line)
    if outcome.change:
        print(" ".join(compared(outcome.change, result.finished_at)))
    print(f"{'So far it cost' if result.stopped else 'It cost'} {dollars(result.spent)}.")
    if result.stopped:
        if (log := outcome.page.with_name(LOG_FILE)).is_file():
            print(f"What the app wrote down in the meantime: {log}")
        higher = f" --limit {args.limit * 1.5:.2f}" if "limit" in result.stopped else ""
        print(f"To carry on: {COMMAND}{' --quick' if args.quick else ''}{higher}")
    print(f"\nOpen this in your browser: {outcome.page.as_uri()}")
    return {"passed": PASSED, "no trouble found": PASSED, "can't say": NO_RESULT}.get(result.verdict, FAILED)


def _say_rehearsal(done: Rehearsal) -> int:
    good, bad = done.good.result, done.bad.result
    print("A rehearsal. The replies were written by hand, no model was called, and nothing was spent.\n")
    print(f"A good tutor, {good.expected} good replies: {_lower(HEADLINES[good.verdict])}.")
    print(
        f"A bad tutor, {done.planted} planted replies among {bad.expected - done.planted} good ones: "
        f"{_lower(HEADLINES[bad.verdict])}."
    )
    print(f"Caught {done.planted - len(done.missed)} of the {done.planted} planted replies.")
    print(f"False alarms: {len(done.false_alarms) or 'none'}.")
    for what, lines in (("Missed", done.missed), ("False alarm", done.false_alarms)):
        for line in lines:
            print(f"  {what}: {line}")
    print("\nThe exam works." if done.worked else "\nThe exam doesn't work as it should. Don't trust its results yet.")
    print(f"This is the kind of page it makes: {done.bad.page.as_uri()}")
    return PASSED if done.worked else FAILED


def _lower(headline: str) -> str:
    return headline[:1].lower() + headline[1:]
