"""Describe every lesson and topic as weighted word stems, taken from the course itself and the everyday lexicon."""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterable, Mapping
from pathlib import Path

from core.domain.steps import StepLesson
from core.loader import CurriculumCatalog, load_curriculum
from retrieval.local.everyday import EverydayTopic
from retrieval.local.text import content_words, terms, to_stem

_NUMBERING = re.compile(r"^\s*\w{1,3}\.\s+")


def group_stems(groups: Mapping[str, Iterable[str]]) -> dict[str, str]:
    """Map each word's stem to the stem of its group ("ceo", "manager" -> "boss")."""
    mapping: dict[str, str] = {}
    for name, members in groups.items():
        target = to_stem(name)
        for word in (name, *members):
            for part in content_words(word):
                mapping.setdefault(to_stem(part), target)
    return mapping


def _add(profile: Counter[str], text: str, weight: float) -> None:
    for term in terms(text):
        profile[term] += weight  # type: ignore[assignment]


def _add_lesson(profile: Counter[str], lesson: StepLesson) -> None:
    for step in lesson.steps:
        _add(profile, f"{step.title} {step.question.prompt}", 3)
        _add(profile, " ".join([*step.opening, step.simpler, step.goal]), 1)
    _add(profile, " ".join([*(extra.title for extra in lesson.more), *(q.prompt for q in lesson.test)]), 1)


def load_catalog(content_root: Path) -> CurriculumCatalog | None:
    """Load the curriculum, or None for a small test corpus that ships without one."""
    return load_curriculum(content_root) if (content_root / "sessions").is_dir() else None


def lesson_titles(catalog: CurriculumCatalog | None) -> dict[str, str]:
    """Return each lesson's title without its number."""
    return {s.session_id: _NUMBERING.sub("", s.title) for s in catalog.sessions} if catalog else {}


def lesson_profiles(catalog: CurriculumCatalog | None) -> dict[str, Counter[str]]:
    """Return what each lesson says it is about: its title, summary and steps, and what its ideas mean."""
    if catalog is None:
        return {}
    titles = lesson_titles(catalog)
    concepts = {c.concept_id: c for c in catalog.concept_graph.all_concepts()}
    profiles: dict[str, Counter[str]] = {}
    for session in catalog.sessions:
        profile = profiles[session.session_id] = Counter()
        _add(profile, titles[session.session_id], 6)
        _add(profile, session.summary, 3)
        for objective in catalog.get_objectives(session.session_id):
            _add(profile, objective.description, 1)
        if session.session_id not in catalog.lessons:
            continue
        lesson = catalog.lessons.get(session.session_id)
        _add_lesson(profile, lesson)
        for concept_id in sorted({c for step in lesson.steps for c in step.concept_ids} & concepts.keys()):
            _add(profile, f"{concepts[concept_id].name} {concepts[concept_id].plain_definition}", 1)
    return profiles


def topic_profile(topic: EverydayTopic, groups: Mapping[str, str]) -> tuple[Counter[str], list[list[str]]]:
    """Return a topic's weighted stems and its phrases as stem lists, both folded into meaning groups."""

    def fold(text: str) -> list[str]:
        return [groups.get(t, t) for t in terms(text)]

    profile: Counter[str] = Counter()
    for term in fold(topic.topic):
        profile[term] += 2
    for term in fold(topic.lecture_words):
        profile[term] += 0.7  # type: ignore[assignment]
    phrases = [sorted(set(fold(p))) for p in (*topic.ways_to_say_it, topic.topic)]
    for phrase in phrases[:-1]:
        for term in phrase:
            profile[term] += 1
    return profile, [p for p in phrases if p]
