"""Correct misspelled learner words against the words the course and the everyday lexicon really use."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Mapping

_LETTERS = "abcdefghijklmnopqrstuvwxyz"
_MIN_LENGTH = 4
_TWO_EDITS_FROM = 9


def _within_two_edits(a: str, b: str) -> bool:
    """Return True when a and b differ by at most two inserted, dropped, swapped, or changed letters."""
    if abs(len(a) - len(b)) > 2:
        return False
    before: list[int] = []
    previous = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        current = [i] + [0] * len(b)
        for j, y in enumerate(b, 1):
            current[j] = min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (x != y))
            if i > 1 and j > 1 and x == b[j - 2] and a[i - 2] == y:
                current[j] = min(current[j], before[j - 2] + 1)
        if min(current) > 2:
            return False
        before, previous = previous, current
    return previous[-1] <= 2


class TypoFixer:
    """Maps an unknown word to the most common known word one or two edits away, or leaves it alone.

    The first letter must match: people rarely mistype it, and requiring it stops real words that
    the course never uses ("dumping") from turning into other words ("jumping").
    """

    def __init__(self, known_words: Mapping[str, int]) -> None:
        self._known = known_words
        self._by_letter: dict[str, list[str]] | None = None
        self._cache: dict[str, str] = {}

    def fix(self, word: str) -> str:
        if word in self._known or len(word) < _MIN_LENGTH or not word.isalpha():
            return word
        fixed = self._cache.get(word)
        if fixed is None:
            candidates = self._one_edit(word) or (self._two_edits(word) if len(word) >= _TWO_EDITS_FROM else [])
            fixed = max(candidates, key=lambda w: (self._known[w], w)) if candidates else word
            if len(self._cache) < 4096:
                self._cache[word] = fixed
        return fixed

    def _one_edit(self, word: str) -> list[str]:
        splits = [(word[:i], word[i:]) for i in range(1, len(word) + 1)]
        edits = {head + c + tail for head, tail in splits for c in _LETTERS}
        edits |= {head + tail[1] + tail[0] + tail[2:] for head, tail in splits if len(tail) > 1}
        if len(word) > _MIN_LENGTH:
            edits |= {head + tail[1:] for head, tail in splits if tail}
            edits |= {head + c + tail[1:] for head, tail in splits if tail for c in _LETTERS}
        return [w for w in edits if w in self._known]

    def _two_edits(self, word: str) -> list[str]:
        if self._by_letter is None:
            grouped: dict[str, list[str]] = defaultdict(list)
            for known in self._known:
                grouped[known[0]].append(known)
            self._by_letter = grouped
        return [w for w in self._by_letter.get(word[0], ()) if _within_two_edits(word, w)]
