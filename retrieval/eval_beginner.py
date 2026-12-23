"""Scores local search on 120 questions the way total beginners ask them, with 30 kept out of all tuning."""

from __future__ import annotations

import json
from collections.abc import Sequence
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from core.domain import ChunkId, Hit, Query, SessionId, TrackId
from retrieval.service import RetrievalService

DEFAULT_BEGINNER_PATH = Path("eval/beginner_questions.json")
TOP_K = 5

Split = Literal["tuned", "held_out"]
Scope = Literal["whole course", "own subject"]


class BeginnerQuestion(BaseModel):
    """One beginner question and the passages or whole lessons that really answer it."""

    model_config = ConfigDict(extra="forbid")

    id: str
    track_id: TrackId
    split: Split
    question: str = Field(min_length=5)
    chunk_ids: list[ChunkId] = Field(default_factory=list)
    session_ids: list[SessionId] = Field(default_factory=list)

    @model_validator(mode="after")
    def _has_one_to_five_answers(self) -> BeginnerQuestion:
        if not 1 <= len(self.chunk_ids) + len(self.session_ids) <= 5:
            raise ValueError(f"{self.id}: give 1 to 5 acceptable passages or lessons")
        return self

    def answered_by(self, hit: Hit) -> bool:
        """Return True when the hit is one of the accepted passages or comes from an accepted lesson."""
        return hit.chunk.chunk_id in self.chunk_ids or not set(self.session_ids).isdisjoint(hit.chunk.session_ids)


class BeginnerQuestionSet(BaseModel):
    """The committed question file."""

    model_config = ConfigDict(extra="forbid")

    version: int
    about: str
    scoring: str
    held_out: str
    questions: list[BeginnerQuestion] = Field(min_length=1)


class BeginnerScore(BaseModel):
    """How one group of questions did in one search scope."""

    model_config = ConfigDict(extra="forbid")

    split: Split
    scope: Scope
    questions: int
    answered: int
    empty: int
    mean_reciprocal_rank: float
    missed_ids: list[str]

    @property
    def hit_rate(self) -> float:
        return self.answered / self.questions if self.questions else 0.0


def load_beginner_questions(path: Path) -> list[BeginnerQuestion]:
    """Read and validate the question file."""
    return BeginnerQuestionSet.model_validate(json.loads(path.read_text(encoding="utf-8"))).questions


def score_beginner_questions(
    service: RetrievalService, questions: Sequence[BeginnerQuestion], *, split: Split, scope: Scope
) -> BeginnerScore:
    """Ask every question of one split and count how many get an accepted answer in the top five hits."""
    asked = [q for q in questions if q.split == split]
    every_track = sorted({q.track_id for q in questions})
    answered = empty = 0
    reciprocal = 0.0
    missed: list[str] = []
    for question in asked:
        tracks = every_track if scope == "whole course" else [question.track_id]
        hits = service.search(Query(text=question.question, tracks=tracks, k=TOP_K))
        empty += not hits
        rank = next((i for i, hit in enumerate(hits, start=1) if question.answered_by(hit)), None)
        if rank is None:
            missed.append(question.id)
        else:
            answered += 1
            reciprocal += 1 / rank
    return BeginnerScore(
        split=split,
        scope=scope,
        questions=len(asked),
        answered=answered,
        empty=empty,
        mean_reciprocal_rank=round(reciprocal / len(asked), 4) if asked else 0.0,
        missed_ids=missed,
    )


def report_beginner_eval(service: RetrievalService, path: Path, *, min_hit_rate: float) -> int:
    """Print the scores and return 0 when tuned questions reach the bar and nothing comes back empty.

    Misses in the held-out split are counted but never listed: reading them would turn them into tuning data.
    """
    questions = load_beginner_questions(path)
    failed = False
    for split in ("tuned", "held_out"):
        for scope in ("whole course", "own subject"):
            score = score_beginner_questions(service, questions, split=split, scope=scope)
            print(
                f"{split:8s} {scope:12s} top-{TOP_K} hit rate {score.hit_rate:6.1%} "
                f"({score.answered}/{score.questions})  mrr {score.mean_reciprocal_rank:.3f}  empty {score.empty}"
            )
            if split == "tuned" and score.missed_ids:
                print(f"         missed: {', '.join(score.missed_ids)}")
            failed = failed or score.empty > 0 or (split == "tuned" and score.hit_rate < min_hit_rate)
    if failed:
        print(f"GATE FAIL: every split must return hits, and tuned questions must reach {min_hit_rate:.0%}.")
    return int(failed)
