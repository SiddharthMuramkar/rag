"""Records what a lesson has shown the learner, and what the learner has shown back, in their mastery record."""

from __future__ import annotations

from classroom.progress import MergedProgress
from core.dag import ConceptGraph
from core.domain.steps import StepLesson
from core.reading import step_id
from persistence.classroom import ClassroomVisit
from persistence.mastery_repo import MasteryRepository


def record_evidence(
    mastery: MasteryRepository,
    concepts: ConceptGraph,
    visit: ClassroomVisit,
    lesson: StepLesson,
    merged: MergedProgress,
) -> None:
    """Reaching a step introduces its ideas. The first right answer shows its main idea. Repeats record nothing.

    An idea the concept list doesn't have is skipped: a lesson must not fail to save over a label.
    """
    for step in merged.newly_reached:
        for concept_id in (cid for cid in step.concept_ids if cid in concepts):
            mastery.record_lesson_evidence(
                user_id=visit.user_id,
                concept_id=concept_id,
                kind="lesson_ack",
                target_level="introduced",
                source_id=step_id(lesson.session_id, step.step),
                summary=f"Introduced {concepts.get(concept_id).name} in the step “{step.title}”.",
                recorded_at=merged.progress.updated_at,
                connection=visit.conn,
            )
    for step in merged.newly_right:
        for concept_id in (cid for cid in step.concept_ids[:1] if cid in concepts):
            mastery.record_lesson_evidence(
                user_id=visit.user_id,
                concept_id=concept_id,
                kind="beat_check",
                target_level="working",
                source_id=step_id(lesson.session_id, step.step),
                summary=f"Showed {concepts.get(concept_id).name} with a correct answer in the step “{step.title}”.",
                recorded_at=merged.progress.updated_at,
                connection=visit.conn,
            )
