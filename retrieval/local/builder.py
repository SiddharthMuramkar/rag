"""Build the compact local index from enriched chunks, the curriculum, and the everyday lexicon."""

from __future__ import annotations

import json
import zlib
from array import array
from collections import Counter, defaultdict
from collections.abc import Sequence
from pathlib import Path

from core.domain import Chunk
from retrieval.local.container import pack_sections
from retrieval.local.everyday import load_everyday_language
from retrieval.local.postings import build_postings
from retrieval.local.profiles import group_stems, lesson_profiles, lesson_titles, load_catalog, topic_profile
from retrieval.local.text import STOP_WORDS, pairs, terms, words

TITLE_WEIGHT = 0.5
BODY_LENGTH_PENALTY = 0.5
PAIR_MIN = 5
_MIN_DOCUMENTS_FOR_A_KNOWN_WORD = 3
_LEXICON_WORD_COUNT = 20
_RARE_NAME_SHARE = 0.02
_NAME_WORDS = 4
_LEGAL_WORDS = frozenset(terms("inc ltd plc dr laboratories motor interactive south united kingdom january"))
_STOP_WORD_COUNT = 1000


def _bitmask(numbers: Sequence[int], size: int) -> int:
    mask = bytearray((size + 7) // 8)
    for n in numbers:
        mask[n >> 3] |= 1 << (n & 7)
    return int.from_bytes(mask, "little")


def _filter_masks(chunks: Sequence[Chunk]) -> dict[str, bytes]:
    """Store one bit per chunk for every filter value, so any filter is a few integer operations."""
    members: dict[str, list[int]] = defaultdict(list)
    for number, chunk in enumerate(chunks):
        keys = [f"track:{chunk.track_id}", f"kind:{chunk.source_kind}", f"difficulty:{chunk.difficulty}"]
        keys += [f"session:{s}" for s in chunk.session_ids] + [f"concept:{c}" for c in chunk.concept_ids]
        for key in keys:
            members[key].append(number)
    names = sorted(members)
    width = (len(chunks) + 7) // 8
    blob = b"".join(_bitmask(members[name], len(chunks)).to_bytes(width, "little") for name in names)
    return {"filters.names": json.dumps(names).encode(), "filters.bits": blob}


def _exhibit_names(chunks: Sequence[Chunk], body: Sequence[Counter[str]]) -> dict[str, list[int]]:
    """Map each rare name (company, country) that data sheets are about to those sheets: "netflix" -> its tables."""
    use = Counter(term for counts in body for term in counts)
    sheets: dict[str, list[int]] = defaultdict(list)
    for number, chunk in enumerate(chunks):
        title = chunk.text.partition("(")[0]
        if chunk.source_kind != "sheet" or len(title.split()) > _NAME_WORDS:
            continue
        for term in sorted(set(terms(title)) - _LEGAL_WORDS):
            if use[term] <= len(chunks) * _RARE_NAME_SHARE:
                sheets[term].append(number)
    return dict(sorted(sheets.items()))


def _known_words(chunks: Sequence[Chunk], lexicon_texts: Sequence[str]) -> bytes:
    counts: Counter[str] = Counter()
    for chunk in chunks:
        counts.update(set(words(chunk.text)))
    known = {w: c for w, c in counts.items() if c >= _MIN_DOCUMENTS_FOR_A_KNOWN_WORD and w.isalpha()}
    for text in lexicon_texts:
        for word in words(text):
            if word.isalpha():
                known[word] = known.get(word, 0) + _LEXICON_WORD_COUNT
    for word in STOP_WORDS:
        known[word] = known.get(word, 0) + _STOP_WORD_COUNT
    ordered = sorted(known)
    return json.dumps({"words": " ".join(ordered), "counts": [known[w] for w in ordered]}).encode()


def build_local_index(chunks: Sequence[Chunk], content_root: Path, *, source: dict[str, int] | None = None) -> bytes:
    """Return the whole index as bytes. Chunks are numbered in chunk_id order, which also breaks score ties."""
    ordered = sorted(chunks, key=lambda c: c.chunk_id)
    catalog = load_catalog(content_root)
    lexicon = load_everyday_language(content_root)
    groups = group_stems(lexicon.same_meaning) if lexicon else {}
    topics = lexicon.all_topics(lesson_titles(catalog)) if lexicon else []

    profiles = lesson_profiles(catalog)
    sessions = sorted({s for c in ordered for s in c.session_ids} | set(profiles))
    session_number = {s: i for i, s in enumerate(sessions)}

    body: list[Counter[str]] = []
    neighbours: list[Counter[str]] = []
    spoken: list[Counter[str]] = [Counter() for _ in sessions]
    blob, offsets = bytearray(), array("I", [0])
    for chunk in ordered:
        stems = terms(chunk.text)
        counts: Counter[str] = Counter(stems)
        if chunk.source_kind in ("lecture", "slide"):
            for session_id in chunk.session_ids:
                spoken[session_number[session_id]].update(groups.get(t, t) for t in counts.elements())
        header = chunk.text_for_embedding[: -len(chunk.text)] if chunk.text_for_embedding.endswith(chunk.text) else ""
        heading = [terms(line.partition(":")[2]) for line in header.split("Locator:")[0].splitlines()]
        for term in (t for line in heading for t in line):
            counts[term] += TITLE_WEIGHT  # type: ignore[assignment]
        body.append(counts)
        neighbours.append(Counter(p for line in (stems, *heading) for p in pairs(line)))
        blob += zlib.compress(chunk.model_dump_json(exclude_defaults=True).encode(), 6)
        offsets.append(len(blob))

    pair_use = Counter(p for doc in neighbours for p in doc)
    neighbours = [Counter({p: n for p, n in doc.items() if pair_use[p] >= PAIR_MIN}) for doc in neighbours]
    described: list[Counter[str]] = []
    for session_id in sessions:
        folded: Counter[str] = Counter()
        for term, weight in profiles.get(session_id, Counter()).items():
            folded[groups.get(term, term)] += weight
        described.append(folded)

    topic_rows, topic_counts = [], []
    for topic in topics:
        counts, phrases = topic_profile(topic, groups)
        topic_counts.append(counts)
        topic_rows.append(
            {
                "name": topic.topic,
                "lessons": [session_number[s] for s in topic.lessons if s in session_number],
                "terms": dict(Counter(terms(f"{topic.lecture_words} {topic.topic}"))) if topic.lecture_words else {},
                "phrases": phrases,
            }
        )

    lexicon_texts = [t for topic in topics for t in (topic.topic, topic.lecture_words, *topic.ways_to_say_it)]
    lexicon_texts += [
        w for name, members in (lexicon.same_meaning if lexicon else {}).items() for w in (name, *members)
    ]
    meta = {
        "chunks": len(ordered),
        "sessions": sessions,
        "source": source or {},
        "exhibit_names": _exhibit_names(ordered, body),
    }
    return pack_sections(
        {
            "meta": json.dumps(meta).encode(),
            "chunks.offsets": offsets.tobytes(),
            "chunks.json": bytes(blob),
            **_filter_masks(ordered),
            **build_postings(body, name="body", length_penalty=BODY_LENGTH_PENALTY),
            **build_postings(neighbours, name="pairs", length_penalty=0.5),
            **build_postings(described, name="lesson", length_penalty=0.6),
            **build_postings(spoken, name="spoken", length_penalty=0.6),
            **build_postings(topic_counts, name="topic", length_penalty=0.3),
            "topics": json.dumps(topic_rows, separators=(",", ":")).encode(),
            "groups": json.dumps(groups, separators=(",", ":")).encode(),
            "words": _known_words(ordered, lexicon_texts),
        }
    )
