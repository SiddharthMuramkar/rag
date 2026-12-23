"""Load content/everyday_language.json: how beginners say each idea, and which lessons teach it."""

from __future__ import annotations

from collections.abc import Mapping
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field

from core.domain import SessionId

EVERYDAY_LANGUAGE_FILE = "everyday_language.json"


class EverydayTopic(BaseModel):
    """One idea of the course in the words of a beginner and in the words of the lectures."""

    model_config = ConfigDict(extra="forbid")

    topic: str = Field(min_length=1)
    lecture_words: str
    lessons: list[SessionId] = Field(min_length=1)
    ways_to_say_it: list[str] = Field(min_length=1)


class LearnerQuestion(BaseModel):
    """Questions beginners ask, with the lessons that answer them (best lesson first)."""

    model_config = ConfigDict(extra="forbid")

    lessons: list[SessionId] = Field(min_length=1)
    asked_as: list[str] = Field(min_length=1)


class EverydayLanguage(BaseModel):
    """The whole everyday lexicon: topics, learner questions, and groups of words that mean the same to a beginner."""

    model_config = ConfigDict(extra="forbid")

    about: str
    same_meaning: dict[str, list[str]]
    topics: list[EverydayTopic] = Field(min_length=1)
    questions: list[LearnerQuestion] = Field(default_factory=list)

    def all_topics(self, lesson_titles: Mapping[SessionId, str]) -> list[EverydayTopic]:
        """Return the topics plus one topic per set of learner questions, which points at lessons only."""
        asked = [
            EverydayTopic(
                topic=lesson_titles.get(q.lessons[0], q.lessons[0]),
                lecture_words="",
                lessons=q.lessons,
                ways_to_say_it=q.asked_as,
            )
            for q in self.questions
        ]
        return [*self.topics, *asked]


def load_everyday_language(content_root: Path) -> EverydayLanguage | None:
    """Read the lexicon, or return None when the content folder has none (small test corpora)."""
    path = content_root / EVERYDAY_LANGUAGE_FILE
    if not path.is_file():
        return None
    return EverydayLanguage.model_validate_json(path.read_text(encoding="utf-8"))
