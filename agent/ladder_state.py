"""Pure v2_ladder state serialization and synthetic Beat projection helpers (#95)."""

from __future__ import annotations

import logging
import re
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from agent.decomposition import build_decomposition_check
from agent.ladder_evidence import init_goal_evidence
from agent.tutor_types import LadderCommand, LadderPhase, PlannedTurn
from core.dag import ConceptGraph
from core.domain import (
    Beat,
    BeatId,
    CheckQuestion,
    ConceptId,
    LadderRung,
    Lesson,
    LessonProgress,
    Paragraph,
    PracticeQuestion,
    RemediationPath,
    RungNumber,
    SessionId,
)

__all__ = [
    "LadderRuntimeState",
    "add_visited_rung",
    "append_unique_id",
    "build_practice_check",
    "build_rung_beat",
    "coerce_rung",
    "get_rung",
    "initial_step_beat_id",
    "ladder_rung_beat_id",
    "ladder_rung_from_beat_id",
    "make_ladder_plan",
    "plan_ladder_start_turn",
    "read_ladder_state",
    "resolve_ladder_pending_check",
    "write_ladder_state",
]

_LOGGER = logging.getLogger(__name__)
_RUNG_BEAT_RE = re.compile(r"\.rung_([123])$")


def coerce_rung(value: int) -> RungNumber:
    """Narrow an integer rung value into a strict RungNumber Literal[1, 2, 3]."""
    if value == 2:
        return 2
    if value == 3:
        return 3
    return 1


def _default_rungs_visited() -> list[RungNumber]:
    return [1]


class LadderRuntimeState(BaseModel):
    """Persisted inside `LessonProgress.visual_state['ladder']` without colliding with surface state."""

    model_config = ConfigDict(extra="forbid")

    phase: LadderPhase = "rung"
    rungs_visited: list[RungNumber] = Field(default_factory=_default_rungs_visited)
    wrap_up_reached: bool = False
    practice_index: int = Field(default=0, ge=0)
    practice_completed_ids: list[str] = Field(default_factory=list)
    practice_skipped: bool = False
    last_revealed_answer: str | None = None


def ladder_rung_beat_id(session_id: SessionId, rung: RungNumber) -> BeatId:
    """Return the deterministic synthetic BeatId anchoring a v2_ladder rung in SQL FK tables."""
    slug = session_id.removeprefix("session.")
    return f"beat.{slug}.rung_{rung}"


def ladder_rung_from_beat_id(beat_id: str | None) -> RungNumber | None:
    """Parse a synthetic rung BeatId back to 1, 2, or 3."""
    if not beat_id:
        return None
    match = _RUNG_BEAT_RE.search(beat_id)
    if match is None:
        return None
    num = int(match.group(1))
    return num if num in (1, 2, 3) else None  # type: ignore[return-value]


def initial_step_beat_id(lesson: Lesson) -> BeatId:
    """Return Beat 1's beat_id for v1_beats or Rung 1's synthetic beat_id for v2_ladder."""
    if lesson.pedagogy_version == "v2_ladder":
        return ladder_rung_beat_id(lesson.session_id, 1)
    return sorted(lesson.beats, key=lambda b: b.order)[0].beat_id


def get_rung(lesson: Lesson, rung_number: RungNumber) -> LadderRung:
    """Return the authored LadderRung matching `rung_number` (1..3)."""
    for rung in lesson.rungs:
        if rung.rung == rung_number:
            return rung
    return lesson.rungs[0]


def build_practice_check(item: PracticeQuestion) -> CheckQuestion:
    """Adapt an optional PracticeQuestion into a CheckQuestion for deterministic or rubric feedback."""
    return CheckQuestion(
        prompt=item.prompt,
        concept_id=item.concept_id,
        expected_idea=item.expected_idea,
        choices=list(item.choices) if item.choices else None,
        correct_choice=item.correct_choice,
    )


def build_rung_beat(
    lesson: Lesson,
    rung_number: RungNumber,
    *,
    practice: PracticeQuestion | None = None,
    concept_id: ConceptId | None = None,
) -> Beat:
    """Project a v2_ladder LadderRung into a virtual Beat for shared turn/telemetry interfaces."""
    rung = get_rung(lesson, rung_number)
    resolved_cid = practice.concept_id if practice is not None else (concept_id or rung.concept_ids[0])
    return Beat(
        beat_id=ladder_rung_beat_id(lesson.session_id, rung.rung),
        session_id=lesson.session_id,
        order=rung.rung,
        concept_id=resolved_cid,
        title=rung.title,
        paragraphs=[
            Paragraph(text=rung.guiding_question, terms=list(rung.concept_ids)),
            Paragraph(text=rung.summary, terms=list(rung.concept_ids)),
        ],
        widgets=[],
        check=build_practice_check(practice) if practice is not None else None,
    )


def read_ladder_state(progress: LessonProgress) -> LadderRuntimeState:
    """Read typed LadderRuntimeState from `progress.visual_state['ladder']` safely."""
    raw = progress.visual_state.get("ladder")
    if isinstance(raw, dict):
        try:
            return LadderRuntimeState.model_validate(raw)
        except Exception:
            _LOGGER.warning(
                "Corrupt persisted ladder state; resetting to active_rung=%s",
                progress.active_rung,
                exc_info=True,
            )
    return LadderRuntimeState(rungs_visited=[coerce_rung(progress.active_rung)])


def write_ladder_state(visual_state: Mapping[str, Any], state: LadderRuntimeState) -> dict[str, Any]:
    """Return a copy of `visual_state` with updated `ladder` runtime metadata."""
    merged = dict(visual_state)
    merged["ladder"] = state.model_dump(mode="json")
    return merged


def append_unique_id(items: Sequence[str], value: str) -> list[str]:
    """Return a copy of `items` with `value` appended if not already present."""
    return list(items) if value in items else [*items, value]


def add_visited_rung(rungs: Sequence[RungNumber], target: RungNumber) -> list[RungNumber]:
    """Return a copy of visited rungs with `target` appended if not already present."""
    return list(rungs) if target in rungs else [*rungs, target]


def make_ladder_plan(
    *,
    lesson: Lesson,
    progress: LessonProgress,
    rung_num: RungNumber,
    state: LadderRuntimeState,
    user_message: str,
    completed_ids: list[BeatId] | None = None,
    practice: PracticeQuestion | None = None,
    command: LadderCommand | None = None,
    progress_changed: bool = True,
    enrollment_changed: bool = False,
    check_passed: bool | None = None,
    check_grade_reason: str | None = None,
    demonstrated_cid: ConceptId | None = None,
    active_concept_id: ConceptId | None = None,
    review_handoff: bool = False,
) -> PlannedTurn:
    """Construct a `PlannedTurn` with synchronized rung progress and visual_state metadata."""
    updated = progress.model_copy(
        update={
            "current_beat_id": ladder_rung_beat_id(lesson.session_id, rung_num),
            "completed_beat_ids": completed_ids if completed_ids is not None else list(progress.completed_beat_ids),
            "active_rung": rung_num,
            "visual_state": write_ladder_state(progress.visual_state, state),
            "goal_evidence": init_goal_evidence(lesson, progress.goal_evidence),
            "updated_at": datetime.now(UTC),
        }
    )
    beat = build_rung_beat(lesson, rung_num, practice=practice, concept_id=active_concept_id)
    return PlannedTurn(
        beat=beat,
        progress=updated,
        active_concept_id=beat.concept_id,
        user_message=user_message,
        progress_changed=progress_changed,
        enrollment_changed=enrollment_changed,
        active_check=beat.check,
        check_passed=check_passed,
        check_grade_reason=check_grade_reason,
        demonstrated_concept_id=demonstrated_cid,
        active_rung=rung_num,
        ladder_phase=state.phase,
        ladder_command=command,
        active_practice=practice,
        practice_passed=check_passed if practice is not None else None,
        review_handoff=review_handoff,
    )


def plan_ladder_start_turn(lesson: Lesson, progress: LessonProgress) -> PlannedTurn:
    """Start a v2_ladder Lesson strictly at Rung 1 with initialized Learning Goal evidence."""
    state = LadderRuntimeState(phase="rung", rungs_visited=[1], wrap_up_reached=False)
    return make_ladder_plan(
        lesson=lesson, progress=progress, rung_num=1, state=state, user_message="", enrollment_changed=True
    )


def resolve_ladder_pending_check(
    graph: ConceptGraph,
    lesson: Lesson,
    progress: LessonProgress,
    active_remediation: RemediationPath | None,
) -> tuple[CheckQuestion | None, ConceptId]:
    """Return the pending remediation or optional-practice CheckQuestion for a v2_ladder turn."""
    if active_remediation is not None:
        pending = next((s for s in active_remediation.steps if not s.demonstrated), active_remediation.steps[-1])
        return build_decomposition_check(graph, pending.concept_id), pending.concept_id
    state = read_ladder_state(progress)
    if state.phase == "practice" and state.practice_index < len(lesson.optional_practice):
        item = lesson.optional_practice[state.practice_index]
        return build_practice_check(item), item.concept_id
    return None, get_rung(lesson, coerce_rung(progress.active_rung)).concept_ids[0]
