"""Tells whether two exams tested the same thing, and if not, what changed in between."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from hashlib import sha256
from pathlib import Path

from classroom.context import BREAKDOWN_PROMPT_PATH, PROMPT_PATH
from core.lessons import DEFAULT_LESSONS_DIR
from eval.tutor_exam.judge import JUDGE_PROMPT
from eval.tutor_exam.lineup import Lineup
from eval.tutor_exam.questions import CONVERSATIONS_DIR, Conversation

_ROOT = Path(__file__).resolve().parents[2]
_HERE = Path(__file__).resolve().parent
_TUTOR_FOLDERS = ("classroom", "agent/adapters", "core/scene", "retrieval")
_TUTOR_FILES = ("agent/routing.py", "agent/plain_language.py")

# The parts of an exam in the owner's words. The order is the order in which a change matters to him.
INSTRUCTIONS, CODE, MODELS = "the tutor's instructions", "the tutor's code", "the models"
LESSONS, QUESTIONS, JUDGE = "the lessons", "the questions", "the judge"


def take_fingerprint(lineup: Lineup, conversations: Sequence[Conversation]) -> dict[str, str]:
    """A short code for each part of an exam. A code changes when anything in its part does."""
    lessons = sorted({DEFAULT_LESSONS_DIR / f"{one.lesson}.json" for one in conversations})
    code = [path for folder in _TUTOR_FOLDERS for path in sorted((_ROOT / folder).rglob("*.py"))]
    code += [_ROOT / name for name in _TUTOR_FILES]
    tutor = lineup.tutor
    settings = [tutor.tutor, tutor.tutor_deep, tutor.fallback_model]
    return {
        INSTRUCTIONS: _code_of([PROMPT_PATH, BREAKDOWN_PROMPT_PATH]),
        CODE: _code_of(code),
        MODELS: _short("|".join(site.model_dump_json(exclude={"api_key_env"}) for site in settings if site)),
        LESSONS: _code_of(lessons),
        QUESTIONS: _short(
            "|".join([_code_of(sorted(CONVERSATIONS_DIR.glob("*.toml"))), *(o.id for o in conversations)])
        ),
        JUDGE: _short(lineup.judge.model_id + _code_of([JUDGE_PROMPT, _HERE / "evidence.py", _HERE / "judge.py"])),
    }


def what_changed(before: dict[str, str], now: dict[str, str]) -> list[str]:
    """The parts that differ, in the owner's words."""
    return [part for part in now if before.get(part) != now[part]]


def _code_of(paths: Iterable[Path]) -> str:
    return _short("|".join(f"{path.name}:{sha256(path.read_bytes()).hexdigest()}" for path in paths))


def _short(text: str) -> str:
    return sha256(text.encode()).hexdigest()[:12]
