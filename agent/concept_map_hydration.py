"""Live ConceptMap widget hydration replacing static fixture mounts with current MasteryService state."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime

from core.domain import ConceptId, Lesson, UserId, WidgetMount
from core.loader import CurriculumCatalog
from mastery.service import MasteryService
from persistence.lessons import LessonTurnEntry
from persistence.mastery_repo import MasteryRepository


def hydrate_live_mounts(
    mounts: Sequence[WidgetMount],
    catalog: CurriculumCatalog,
    mastery_repo: MasteryRepository,
    user_id: UserId,
    now: datetime,
    concept_id: ConceptId | None = None,
    callback_ids: Sequence[ConceptId] = (),
    cache: dict[ConceptId | None, WidgetMount] | None = None,
) -> list[WidgetMount]:
    """Replace static ConceptMap fixture mounts with live learner MasteryService mounts."""
    if not any(m.widget == "ConceptMap" for m in mounts):
        return list(mounts)
    base = cache.get(concept_id) if cache is not None else None
    if base is None:
        svc = MasteryService(catalog=catalog, repo=mastery_repo)
        base = svc.get_overview(
            user_id, now=now, current_concept_id=concept_id, callback_concept_ids=tuple(callback_ids)
        ).concept_map_mount
        if cache is not None:
            cache[concept_id] = base
    return [
        base.model_copy(update={"anchor": m.anchor, "interactive": m.interactive, "report_events": m.report_events})
        if m.widget == "ConceptMap"
        else m
        for m in mounts
    ]


def hydrate_live_concept_maps(
    lesson: Lesson,
    turns: list[LessonTurnEntry],
    *,
    catalog: CurriculumCatalog,
    mastery_repo: MasteryRepository,
    user_id: UserId,
    now: datetime,
    callback_ids: tuple[ConceptId, ...],
) -> tuple[Lesson, list[LessonTurnEntry]]:
    """Replace any static ConceptMap fixture mounts in a lesson or its turns with live MasteryService mounts."""
    has_lesson_map = any(w.widget == "ConceptMap" for beat in lesson.beats for w in beat.widgets)
    has_turn_map = any(w.widget == "ConceptMap" for entry in turns for w in entry.tutor_turn.mount)
    if not has_lesson_map and not has_turn_map:
        return lesson, turns

    service = MasteryService(catalog=catalog, repo=mastery_repo)
    beat_concepts = {beat.beat_id: beat.concept_id for beat in lesson.beats}
    cache: dict[ConceptId | None, WidgetMount] = {}

    def _live_mount(concept_id: ConceptId | None, template: WidgetMount) -> WidgetMount:
        base = cache.get(concept_id)
        if base is None:
            base = service.get_overview(
                user_id,
                now=now,
                current_concept_id=concept_id,
                callback_concept_ids=callback_ids,
            ).concept_map_mount
            cache[concept_id] = base
        return base.model_copy(
            update={
                "anchor": template.anchor,
                "interactive": template.interactive,
                "report_events": template.report_events,
            }
        )

    hydrated_beats = [
        beat.model_copy(
            update={
                "widgets": [_live_mount(beat.concept_id, w) if w.widget == "ConceptMap" else w for w in beat.widgets]
            }
        )
        if any(w.widget == "ConceptMap" for w in beat.widgets)
        else beat
        for beat in lesson.beats
    ]
    hydrated_lesson = lesson.model_copy(update={"beats": hydrated_beats}) if has_lesson_map else lesson

    hydrated_turns = [
        entry.model_copy(
            update={
                "tutor_turn": entry.tutor_turn.model_copy(
                    update={
                        "mount": [
                            _live_mount(beat_concepts.get(entry.beat_id), w) if w.widget == "ConceptMap" else w
                            for w in entry.tutor_turn.mount
                        ]
                    }
                )
            }
        )
        if any(w.widget == "ConceptMap" for w in entry.tutor_turn.mount)
        else entry
        for entry in turns
    ]
    return hydrated_lesson, hydrated_turns
