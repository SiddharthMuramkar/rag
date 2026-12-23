"""Finds an exam that was interrupted, and works out what is still to do and to pay."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from eval.tutor_exam.fingerprint import what_changed
from eval.tutor_exam.journal import JOURNAL_FILE, Journal
from eval.tutor_exam.money import Estimate, Tariff, estimate
from eval.tutor_exam.questions import Conversation
from eval.tutor_exam.summary import moment
from eval.tutor_exam.trust import CHECKS


@dataclass(frozen=True)
class Place:
    """The folder to work in, and a line for the owner about an earlier exam, if there's something to say."""

    folder: Path
    says: str = ""


def find_place(
    results: Path, fingerprint: dict[str, str], conversations: Sequence[Conversation], *, now: datetime, fresh: bool
) -> Place:
    """Carry on with the latest unfinished exam if it tested the very same thing. Otherwise start a new one."""
    new = _new_folder(results, now)
    journal = _latest_unfinished(results)
    if journal is None or journal.start is None or fresh:
        return Place(new)
    began = moment(journal.start.at)
    if journal.start.conversations != [one.id for one in conversations]:
        return Place(new)  # the short exam and the full one don't mix
    if changed := what_changed(journal.start.fingerprint, fingerprint):
        what = " and ".join(changed)
        return Place(new, f"The exam from {began} was never finished. Since then {what} changed, so this starts over.")
    done = sum(journal.has_reply(key) for key in journal.replies)
    return Place(journal.folder, f"Carrying on with the exam from {began}. It has {done} replies already.")


def _latest_unfinished(results: Path) -> Journal | None:
    folders = sorted((path.parent for path in results.glob(f"*/{JOURNAL_FILE}")), reverse=True)
    latest = Journal(folders[0]) if folders else None
    return latest if latest and latest.finished is None else None


def _new_folder(results: Path, now: datetime) -> Path:
    name = f"{now.astimezone():%Y-%m-%d_%H%M%S}"
    return results / name


def still_to_pay(journal: Journal, conversations: Sequence[Conversation], tariff: Tariff) -> Estimate:
    """What the replies and marks that aren't in the journal yet will cost."""
    turns = [(f"{one.id}.{n}", speed) for one in conversations for n, speed in enumerate(one.speeds, 1)]
    speeds = [speed for key, speed in turns if not journal.has_reply(key)]
    to_judge = sum(not journal.is_settled(key) for key, _ in turns) + (0 if journal.judge_trusted else CHECKS)
    return estimate(speeds, to_judge=to_judge, tariff=tariff)
