"""The exam's diary: one line for everything that happened, written at once, so that stopping never loses a paid reply."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from eval.tutor_exam.record import Call
from eval.tutor_exam.replies import Marks, Reply

JOURNAL_FILE = "journal.jsonl"
DATABASE_FILE = "classroom.db"


class _Line(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Start(_Line):
    """What this exam is about. Written once, first."""

    at: datetime
    fingerprint: dict[str, str]
    conversations: list[str]
    quick: bool = False
    rehearsal: bool = False
    models: dict[str, str] = Field(default_factory=dict, description="Which model did which job.")


class JudgePaid(_Line):
    """One call to the judge."""

    reply: str
    usd: float


class Marked(_Line):
    """How the judge scored one reply, or why it couldn't."""

    reply: str
    marks: Marks | None = None
    unscored: str = ""


class Trusted(_Line):
    """The judge caught the planted replies, so its marks can be believed."""

    at: datetime


class Finished(_Line):
    """The last line of an exam that got to its end."""

    at: datetime


_KINDS: dict[str, type[BaseModel]] = {
    "start": Start,
    "call": Call,
    "reply": Reply,
    "judge": JudgePaid,
    "trusted": Trusted,
    "marked": Marked,
    "finished": Finished,
}


class Journal:
    """One exam's folder. What's in the diary is what happened; everything shown later is worked out from it."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.start: Start | None = None
        self.finished: datetime | None = None
        self.judge_trusted = False
        self.replies: dict[str, Reply] = {}
        self.marked: dict[str, Marked] = {}
        self.spent = 0.0
        self._calls: dict[str, Call] = {}
        self._mend = ""  # a line break, when the last line was left half written
        for name, line in self._read():
            self._take_in(name, line)

    @property
    def database(self) -> Path:
        """The classroom's own database for this exam. It holds the conversations, so an interrupted one can go on."""
        return self.folder / DATABASE_FILE

    def call_for(self, key: str) -> Call | None:
        """The paid call behind a reply."""
        return self._calls.get(key)

    def has_reply(self, key: str) -> bool:
        """Whether a question has its answer. One that failed is asked again when the exam goes on."""
        return key in self.replies and self.replies[key].trouble is None

    def is_settled(self, key: str) -> bool:
        """Whether nothing is left to do for a question."""
        return self.has_reply(key) and key in self.marked and self.marked[key].marks is not None

    def write(self, name: str, line: BaseModel) -> None:
        """Add a line and make sure it's on the disk before anything else happens."""
        self.folder.mkdir(parents=True, exist_ok=True)
        text = json.dumps({"what": name, **line.model_dump(mode="json")}, ensure_ascii=False)
        with (self.folder / JOURNAL_FILE).open("a", encoding="utf-8") as file:
            file.write(f"{self._mend}{text}\n")
            file.flush()
        self._mend = ""
        self._take_in(name, line)

    def _take_in(self, name: str, line: Any) -> None:
        if name == "start":
            self.start = line
        elif name == "call":
            key = f"{line.conversation}.{line.turn}"
            self._calls[key] = line
            self.spent += line.usd
        elif name == "reply":
            self.replies[line.key] = line.model_copy(update={"call": self._calls.get(line.key)})
        elif name == "judge":
            self.spent += line.usd
        elif name == "trusted":
            self.judge_trusted = True
        elif name == "marked":
            self.marked[line.reply] = line
        elif name == "finished":
            self.finished = line.at

    def _read(self) -> list[tuple[str, BaseModel]]:
        """Every line that can be read. A crash can leave the last one half written, and that one never counted."""
        path = self.folder / JOURNAL_FILE
        written = path.read_text(encoding="utf-8") if path.is_file() else ""
        self._mend = "" if written.endswith("\n") or not written else "\n"
        found: list[tuple[str, BaseModel]] = []
        for text in written.split("\n"):
            try:
                raw = json.loads(text)
                name = raw.pop("what")
                found.append((name, _KINDS[name].model_validate(raw)))
            except (ValueError, KeyError, AttributeError, ValidationError):
                continue
        return found
