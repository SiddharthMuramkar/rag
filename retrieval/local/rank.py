"""Rank passages for a learner question: word match, everyday-topic expansion, and which lesson explains it."""

from __future__ import annotations

import heapq
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass

from retrieval.local.index import LocalIndex, Topic
from retrieval.local.text import content_words, pairs, to_stem


@dataclass(frozen=True)
class Weights:
    """How much each signal counts, tuned on the 90 tuned beginner questions and eval/retrieval_eval.json only."""

    words: float = 0.7  # the passage uses the learner's own words
    expansion: float = 0.7  # the passage uses the lecture's words for the topics the question is about
    pairs: float = 1.0  # neighbouring words match too ("market risk"), which marks technical questions
    full_pair_match: float = 0.5  # share of matched word pairs that already counts as a full match
    lesson: float = 1.8  # the passage belongs to the lesson that explains the topic
    sure_topic: float = 0.6  # topic score from which lesson routing gets its full weight
    lesson_order: tuple[float, ...] = (1.0, 0.85, 0.7)  # first, second, and later lessons listed for a topic
    curriculum: float = 0.2  # lesson affinity from the lesson's own title, summary, and steps
    lecture: float = 0.2  # lesson affinity from what is said in its lecture and slides
    same_lesson_again: float = 0.75  # damping per passage already shown from the same lesson
    topics_used: int = 12
    expanding_topics: int = 5
    phrase_shape: float = 0.5  # how strongly long, half-matched phrases are discounted
    sheet: float = -0.5  # raw company and country tables, unless the learner asks for real figures
    sheet_wanted: float = 0.5  # any table, when the learner asks for a real example
    sheet_named: float = 1.0  # the tables of a company or country that the question names
    sheet_again: float = 0.5  # damping per table already shown...
    named_sheet_again: float = 0.9  # ...and the milder one for more tables of what the question names
    sheet_word_match: float = 0.4  # a table that covers this share of the question's words is not held back


@dataclass(frozen=True)
class Confidence:
    """Turns evidence into a 0..1 score that means the same for every question, so one floor fits all."""

    topic: float = 0.5  # a topic of the course explains the question, and the passage's lesson teaches it
    course_words: float = 0.15  # the question uses words this course talks about, unlike "how do birds fly"
    scope_words: float = 0.15  # some allowed passage uses the question's words
    passage_words: float = 0.25  # this passage does
    named_sheet: float = 0.2  # the question names a company or country, and this is its table
    enough_course_words: float = 2.5
    telling_weight: float = 12.0
    shared_words: float = 2.5


@dataclass(frozen=True)
class Question:
    """What a learner question says, before any filter: stems, word pairs, meaning groups, and topic scores."""

    stems: dict[str, float]
    pairs: dict[str, float]
    meanings: dict[str, float]
    topics: tuple[tuple[Topic, float], ...]
    wants_figures: bool
    named_sheets: frozenset[int]


@dataclass(frozen=True)
class Route:
    """Where the allowed part of the course answers a question: lesson affinity (best = 1) and lecture words."""

    lessons: dict[int, float]
    expansion: dict[str, float]
    topic_score: float
    topic_strength: float


_WEIGHTS = Weights()
_CONFIDENCE = Confidence()
_FIGURE_WORDS = frozenset(
    to_stem(w) for w in ("real", "actual", "example", "figure", "data", "latest", "current", "number", "table", "show")
)
_SHEETS = -1


def _topic_scores(index: LocalIndex, meanings: Mapping[str, float], weights: Weights) -> list[tuple[Topic, float]]:
    """Score every topic by how much of the question it explains, favouring its best matching phrase."""
    asked = set(meanings)
    total = sum(index.topic.idf(t) for t in asked)
    if total <= 0:
        return []
    rare = 0.75 * index.topic.unknown_idf
    scored: list[tuple[Topic, float]] = []
    for topic, overlap in zip(index.topics, index.topic.score(meanings), strict=True):
        if overlap <= 0:
            continue
        best = second = 0.0
        for phrase in topic.phrases:
            shared = phrase & asked
            if not shared:
                continue
            matched = sum(index.topic.idf(t) for t in shared)
            shape = matched / sum(index.topic.idf(t) for t in phrase)
            value = matched / total * shape**weights.phrase_shape
            if len(shared) == 1 and len(phrase) > 1 and matched <= rare:
                value *= 0.4
            if value > best:
                best, second = value, best
            elif value > second:
                second = value
        scored.append((topic, 0.66 * overlap + best + 0.25 * second))
    scored.sort(key=lambda item: -item[1])
    return scored


def _relative(scores: list[float]) -> list[float]:
    top = max(scores, default=0.0)
    return [s / top for s in scores] if top > 0 else scores


def understand(index: LocalIndex, text: str, weights: Weights = _WEIGHTS) -> Question:
    """Read a learner question: fix typos, fold everyday words into meaning groups, and score every topic."""
    found = [to_stem(index.typos.fix(w)) for w in content_words(text)]
    stems = dict.fromkeys(found, 1.0)
    meanings = dict.fromkeys((index.groups.get(t, t) for t in found), 1.0)
    return Question(
        stems=stems,
        pairs=dict.fromkeys(pairs(found), 1.0),
        meanings=meanings,
        topics=tuple(_topic_scores(index, meanings, weights)),
        wants_figures=not _FIGURE_WORDS.isdisjoint(stems),
        named_sheets=frozenset().union(*(index.exhibits[t] for t in stems if t in index.exhibits)),
    )


def _lecture_words(question: Question, weights: Weights) -> dict[str, float]:
    """Translate the question into lecture vocabulary. Its meaning does not depend on filters, so none apply here."""
    expansion: dict[str, float] = {}
    explaining = [(topic, score) for topic, score in question.topics if topic.terms][: weights.expanding_topics]
    top = max(explaining[0][1], 0.5) if explaining else 1.0
    for topic, score in explaining:
        for term, count in topic.terms.items():
            if term not in question.stems:
                expansion[term] = max(expansion.get(term, 0.0), (score / top) ** 2 * (0.5 + 0.25 * count))
    return expansion


def _route(
    index: LocalIndex, question: Question, in_scope: frozenset[int], weights: Weights, confidence: Confidence
) -> Route:
    """Pick the topics and lessons that answer the question, looking only at lessons the filters allow."""
    topics: list[tuple[Topic, float, list[int]]] = []
    for topic, score in question.topics:
        lessons = [n for n in topic.lessons if n in in_scope]
        if lessons:
            topics.append((topic, score, lessons))
            if len(topics) == weights.topics_used:
                break
    top = max(topics[0][1], 0.5) if topics else 1.0

    votes: dict[int, float] = {}
    for _, score, lessons in topics:
        for position, number in enumerate(lessons):
            vote = score / top * weights.lesson_order[min(position, len(weights.lesson_order) - 1)]
            held = votes.get(number, 0.0)
            votes[number] = max(held, vote) + 0.15 * min(held, vote)
    for field, weight in ((index.lesson, weights.curriculum), (index.spoken, weights.lecture)):
        fits = [s if n in in_scope else 0.0 for n, s in enumerate(field.score(question.meanings))]
        for number, fit in enumerate(_relative(fits)):
            if fit > 0:
                votes[number] = votes.get(number, 0.0) + weight * fit
    highest = max(votes.values(), default=0.0)

    strength = 0.0
    if topics:
        # One shared word proves little: full trust needs several shared words, or a few very telling ones.
        known = [index.topic.idf(t) for t in question.meanings if t in topics[0][0].vocabulary]
        trust = max(sum(known) / confidence.telling_weight, len(known) / confidence.shared_words)
        strength = topics[0][1] * min(1.0, trust)
    return Route(
        lessons={n: v / highest for n, v in votes.items()} if highest > 0 else {},
        expansion=_lecture_words(question, weights),
        topic_score=topics[0][1] if topics else 0.0,
        topic_strength=strength,
    )


def _spread(
    index: LocalIndex, pool: list[tuple[float, int]], k: int, named: frozenset[int], weights: Weights
) -> list[tuple[float, int]]:
    """Pick k passages, preferring a new lesson when two passages are about equally good."""
    shown: Counter[int] = Counter()
    picked: list[tuple[float, int]] = []

    def worth(item: tuple[float, int]) -> tuple[float, int]:
        score, chunk = item
        score *= weights.same_lesson_again ** max((shown[n] for n in index.chunk_lessons[chunk]), default=0)
        if chunk in index.sheets:
            score *= (weights.named_sheet_again if chunk in named else weights.sheet_again) ** shown[_SHEETS]
        return score, -chunk

    while pool and len(picked) < k:
        best = max(pool, key=worth)
        pool.remove(best)
        picked.append(best)
        shown.update(index.chunk_lessons[best[1]])
        shown[_SHEETS] += best[1] in index.sheets
    return picked


def rank(
    index: LocalIndex,
    question: Question,
    allowed: int,
    k: int,
    weights: Weights = _WEIGHTS,
    confidence: Confidence = _CONFIDENCE,
) -> list[tuple[int, float]]:
    """Return the best k allowed chunks as (chunk number, confidence score), best first."""
    if not question.stems or not allowed or k <= 0:
        return []
    in_scope = frozenset(n for n in range(len(index.sessions)) if index.session_bits(n) & allowed)
    route = _route(index, question, in_scope, weights, confidence)
    covered = index.body.score(question.stems)
    affinity = [0.0] * index.size
    for number, value in route.lessons.items():
        for chunk in index.session_chunks[number]:
            if value > affinity[chunk]:
                affinity[chunk] = value

    routing = weights.lesson * min(1.0, route.topic_score / weights.sure_topic)
    words, expanded = _relative(covered), _relative(index.body.score(route.expansion))
    pair_gain = weights.pairs / weights.full_pair_match
    totals = [
        weights.words * w + weights.expansion * e + routing * a + min(weights.pairs, pair_gain * p)
        for w, e, a, p in zip(words, expanded, affinity, index.pairs.score(question.pairs), strict=True)
    ]
    table_bias = weights.sheet_wanted if question.wants_figures and not question.named_sheets else weights.sheet
    for chunk in index.sheets:
        if chunk in question.named_sheets:
            totals[chunk] += weights.sheet_named
        elif totals[chunk] > 0:
            totals[chunk] += table_bias if covered[chunk] < weights.sheet_word_match else max(0.0, table_bias)

    open_to = f"{allowed:0{index.size}b}"[::-1]
    candidates = [i for i, total in enumerate(totals) if total > 0 and open_to[i] == "1"]
    best = heapq.nsmallest(max(60, 4 * k), candidates, key=lambda i: (-totals[i], i))
    picked = _spread(index, [(totals[i], i) for i in best], k, question.named_sheets, weights)
    if not picked:
        return []

    highest, first = picked[0]
    rarest = index.topic.unknown_idf
    course_words = sum(1 - index.topic.idf(t) / rarest for t in question.meanings) if index.topics else 0.0
    ceiling = min(
        1.0,
        confidence.topic * route.topic_strength * affinity[first]
        + confidence.course_words * min(1.0, course_words / confidence.enough_course_words)
        + confidence.scope_words * max(covered[i] for i in candidates)
        + confidence.passage_words * covered[first]
        + confidence.named_sheet * (first in question.named_sheets),
    )
    result: list[tuple[int, float]] = []
    level = ceiling
    for place, (score, chunk) in enumerate(picked):
        # Scores never rise down the list, so merging result lists by score keeps this order.
        level = min(level, ceiling * (0.75 + 0.25 * score / highest))
        result.append((chunk, round(max(0.0, level - 1e-6 * place), 6)))
    return result
