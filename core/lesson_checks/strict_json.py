"""Reads a JSON file someone edited by hand, and refuses the slips that JSON lets through."""

from __future__ import annotations

import json
from pathlib import Path


def read_json(path: Path) -> object:
    """Read one file. Raises ValueError, with the line and column, when it isn't valid."""
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=_each_name_once)


def _each_name_once(pairs: list[tuple[str, object]]) -> dict[str, object]:
    """JSON quietly keeps the last of two entries with one name, so an edit could seem to do nothing."""
    block = dict(pairs)
    if len(block) < len(pairs):
        names = [name for name, _ in pairs]
        twice = next(name for name in names if names.count(name) > 1)
        raise ValueError(f'"{twice}" is there twice in one block, and only the last one would count')
    return block
