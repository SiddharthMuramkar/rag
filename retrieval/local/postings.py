"""BM25 inverted index in flat arrays: quantised term impacts, no per-posting Python objects."""

from __future__ import annotations

import math
from array import array
from collections import defaultdict
from collections.abc import Mapping, Sequence
from itertools import pairwise

from retrieval.local.container import SectionFile

_K1 = 1.2
_MAX_IMPACT = _K1 + 1.0


def build_postings(documents: Sequence[Mapping[str, float]], *, name: str, length_penalty: float) -> dict[str, bytes]:
    """Build the sections for one field from per-document term weights (document number = position)."""
    if len(documents) > 0xFFFF:
        raise ValueError("The compact index stores document numbers in 16 bits.")
    lengths = [sum(doc.values()) for doc in documents]
    average = (sum(lengths) / len(lengths) if lengths else 0.0) or 1.0
    by_term: dict[str, list[tuple[int, int]]] = defaultdict(list)
    for number, doc in enumerate(documents):
        norm = _K1 * (1 - length_penalty + length_penalty * lengths[number] / average)
        for term, weight in doc.items():
            impact = weight * _MAX_IMPACT / (weight + norm)
            by_term[term].append((number, max(1, min(255, round(255 * impact / _MAX_IMPACT)))))
    vocabulary = sorted(by_term)
    offsets, numbers, impacts, idf = array("I", [0]), array("H"), array("B"), array("f")
    for term in vocabulary:
        postings = by_term[term]
        numbers.extend(n for n, _ in postings)
        impacts.extend(i for _, i in postings)
        offsets.append(len(numbers))
        idf.append(math.log(1 + (len(documents) - len(postings) + 0.5) / (len(postings) + 0.5)))
    return {
        f"{name}.terms": "\n".join(vocabulary).encode(),
        f"{name}.offsets": offsets.tobytes(),
        f"{name}.docs": numbers.tobytes(),
        f"{name}.impacts": impacts.tobytes(),
        f"{name}.idf": idf.tobytes(),
    }


class Postings:
    """Reads one field built by `build_postings`; scores are fractions of the best possible match."""

    def __init__(self, sections: SectionFile, name: str, size: int) -> None:
        text = bytes(sections.view(f"{name}.terms")).decode()
        self._terms = {term: i for i, term in enumerate(text.split("\n"))} if text else {}
        offsets = sections.view(f"{name}.offsets").cast("I").tolist()
        self._spans = list(pairwise(offsets))
        self._docs = sections.view(f"{name}.docs").cast("H")
        self._impacts = sections.view(f"{name}.impacts")
        self._idf = sections.view(f"{name}.idf").cast("f").tolist()
        self._size = size
        self.unknown_idf = max(self._idf, default=1.0)

    def __contains__(self, term: str) -> bool:
        return term in self._terms

    def __len__(self) -> int:
        return len(self._terms)

    def idf(self, term: str) -> float:
        """Return how telling a term is; a term nobody uses counts as the most telling one."""
        index = self._terms.get(term)
        return self.unknown_idf if index is None else self._idf[index]

    def score(self, query: Mapping[str, float]) -> list[float]:
        """Return, per document, the share (0..1) of the query's weight that the document covers."""
        scores = [0.0] * self._size
        total = sum(weight * self.idf(term) for term, weight in query.items())
        if total <= 0:
            return scores
        for term, weight in query.items():
            index = self._terms.get(term)
            if index is None:
                continue
            start, end = self._spans[index]
            gain = weight * self._idf[index] / (255 * total)
            for number, impact in zip(self._docs[start:end], self._impacts[start:end], strict=True):
                scores[number] += gain * impact
        return scores
