"""Takes a picture apart into the formulas it works out and the words a learner reads."""

from __future__ import annotations

import inspect
from collections.abc import Iterator
from dataclasses import dataclass
from functools import cache
from typing import Literal, get_args

from pydantic import BaseModel

from core.domain.scene_controls import Formula, SceneName, Template

Kind = Literal[
    "formula",  # worked out
    "template",  # words, with the numbers in {...} filled in
    "plain",  # words shown exactly as they're written
]
_SETTINGS = frozenset({"fmt", "icon"})  # text in the file, but never shown as words


@dataclass(frozen=True)
class Part:
    """One formula or one piece of writing, and the piece of the picture it belongs to."""

    owner: BaseModel
    field: str
    text: str
    kind: Kind


def pieces_of(piece: BaseModel) -> Iterator[BaseModel]:
    """A picture and everything inside it: its controls, its view, every bar, dot and label."""
    yield piece
    for _, value in piece:
        for item in value if isinstance(value, list) else [value]:
            if isinstance(item, BaseModel):
                yield from pieces_of(item)


def parts_of(picture: BaseModel) -> Iterator[Part]:
    """Every formula and every piece of writing in a picture."""
    for piece in pieces_of(picture):
        for field, kind in _text_fields(type(piece)).items():
            value = getattr(piece, field)
            for text in value if isinstance(value, list) else [value]:
                if isinstance(text, str):
                    yield Part(piece, field, text, kind)


def words_in(picture: BaseModel) -> list[str]:
    """Everything a learner can read in a picture."""
    return [part.text for part in parts_of(picture) if part.kind != "formula"]


@cache
def _text_fields(model: type[BaseModel]) -> dict[str, Kind]:
    """The fields that hold formulas or words. Names, colors and other settings are left out.

    The answer comes from the types in core/domain/scene*.py, so a new kind of picture needs no change here.
    """
    fields: dict[str, Kind] = {}
    for field, annotation in inspect.get_annotations(model, eval_str=True).items():
        if _holds(annotation, Formula):
            fields[field] = "formula"
        elif _holds(annotation, Template):
            fields[field] = "template"
        elif _holds(annotation, str) and not _holds(annotation, SceneName) and field not in _SETTINGS:
            fields[field] = "plain"
    return fields


def _holds(annotation: object, wanted: object) -> bool:
    """Whether a type is `wanted` or contains it, as `Formula | None` and `list[Formula]` contain Formula."""
    return annotation == wanted or any(_holds(inner, wanted) for inner in get_args(annotation))
