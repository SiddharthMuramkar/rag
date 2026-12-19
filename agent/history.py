"""Multi-turn message history construction and fresh widget-event filtering for the tutor (B3)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime

from pydantic_ai.messages import ModelMessage, ModelRequest, ModelResponse, TextPart, UserPromptPart

from agent.lesson_ops import should_escalate_to_deep_tutor
from agent.memory_envelope import assemble_memory_envelope, attach_volatile_memory_envelope
from agent.ports import MasteryStorePort
from agent.prefetch import (
    PrefetchedTurnContext,
    prefetch_turn_context,
    record_deterministic_mastery,
    resolve_allowed_tracks,
)
from agent.tutor_types import PlannedTurn, TutorDeps, TutorTurnExecution, ViewportMode
from agent.weave import resolve_lesson_weave
from core.dag import ConceptGraph
from core.domain import Concept, Lesson, Mastery, Session, UserId, WidgetEvent, WidgetMount
from core.loader import CurriculumCatalog
from persistence.db import Connection, Database
from persistence.lab_repo import LabRepository
from persistence.lessons import LessonTurnEntry, UserTurnAction, list_lesson_turns
from persistence.mastery_repo import MasteryRepository
from persistence.misconception_repo import MisconceptionRepository
from persistence.progression import list_completed_session_ids, record_session_completion
from persistence.turn_tx import persist_turn_atomically
from persistence.widget_events import list_widget_events
from retrieval.ports import RetrievalPort
from retrieval.service import RetrievalService, SessionScopedRetrieval


def _utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _format_tutor_reply_compact(entry: LessonTurnEntry) -> str:
    """Summarize one prior tutor reply concisely without giant widget props JSON."""
    parts = [p.text.strip() for p in entry.tutor_turn.say if p.text.strip()]
    if entry.tutor_turn.mount:
        widgets = ", ".join(m.widget for m in entry.tutor_turn.mount)
        parts.append(f"[Picture shown: {widgets}]")
    if entry.tutor_turn.check is not None:
        mode = "choices" if entry.tutor_turn.check.choices else "open"
        parts.append(f"[Check asked ({mode}): {entry.tutor_turn.check.prompt}]")
    return "\n".join(parts) or "(empty reply)"


def build_message_history(turns: Sequence[LessonTurnEntry], *, max_turns: int = 6) -> list[ModelMessage]:
    """Convert the last `max_turns` lesson exchanges into alternating Pydantic AI ModelMessages (B3)."""
    if max_turns <= 0 or not turns:
        return []
    recent = turns[-max_turns:]
    history: list[ModelMessage] = []
    for entry in recent:
        user_body = entry.user_message.strip() or f"(action: {entry.user_action})"
        user_prompt = f"[Step {entry.beat_id} | action={entry.user_action}] {user_body}"
        history.append(ModelRequest(parts=[UserPromptPart(content=user_prompt)]))
        history.append(ModelResponse(parts=[TextPart(content=_format_tutor_reply_compact(entry))]))
    return history


def filter_fresh_widget_events(events: Sequence[WidgetEvent], turns: Sequence[LessonTurnEntry]) -> list[WidgetEvent]:
    """Keep only widget events recorded strictly after the most recent tutor turn (B3)."""
    if not events:
        return []
    if not turns:
        return list(events)
    last_turn_at = _utc(turns[-1].created_at)
    return [ev for ev in events if _utc(ev.recorded_at) > last_turn_at]


def previous_turn_check_had_choices(turns: Sequence[LessonTurnEntry]) -> bool:
    """Return True when the immediately preceding tutor turn offered multiple-choice buttons."""
    if not turns:
        return False
    prev_check = turns[-1].tutor_turn.check
    return bool(prev_check is not None and prev_check.choices)


def latest_step_mounts(turns: Sequence[LessonTurnEntry], beat_id: str) -> list[WidgetMount]:
    """Return the most recent non-empty widget mounts shown on `beat_id` so follow-up replies keep the picture (T6)."""
    for entry in reversed(turns):
        if entry.beat_id == beat_id and entry.tutor_turn.mount:
            return list(entry.tutor_turn.mount)
    return []


def build_tutor_deps(
    *,
    user_id: UserId,
    session: Session,
    plan: PlannedTurn,
    action: UserTurnAction,
    graph: ConceptGraph,
    mastery: dict[str, Mastery],
    mastery_store: MasteryStorePort,
    retrieval: RetrievalPort,
    declared_callbacks: list[Concept],
    resurfaced_callbacks: list[Concept],
    recent_events: list[WidgetEvent],
    prior_turns: Sequence[LessonTurnEntry],
    prefetched: PrefetchedTurnContext | None = None,
    viewport: ViewportMode = "split",
    total_beats: int = 3,
) -> TutorDeps:
    """Assemble stateless TutorDeps with fresh events and check-input context for one turn."""
    max_diff = graph.get(plan.active_concept_id).difficulty
    return TutorDeps(
        user_id=user_id,
        session=session,
        beat=plan.beat,
        mastery=mastery,
        retrieval=retrieval,
        callbacks=declared_callbacks + resurfaced_callbacks,
        declared_callback_ids=[c.concept_id for c in declared_callbacks],
        resurfaced_callback_ids=[c.concept_id for c in resurfaced_callbacks],
        concept_graph=graph,
        mastery_store=mastery_store,
        recent_widget_events=recent_events,
        widget_states=plan.progress.widget_states,
        active_remediation=plan.active_remediation,
        active_concept_id=plan.active_concept_id,
        user_action=action,
        user_message=plan.user_message,
        check_passed=plan.check_passed,
        check_grade_reason=plan.check_grade_reason,
        previous_check_had_choices=previous_turn_check_had_choices(prior_turns),
        demonstrated_concept_id=plan.demonstrated_concept_id,
        active_check=plan.active_check,
        needs_reassembly=plan.needs_reassembly,
        reassembly_completed=plan.reassembly_completed,
        reassembly_statement=plan.reassembly_statement,
        recommended_widget=plan.recommended_widget,
        previous_step_mounts=latest_step_mounts(prior_turns, plan.beat.beat_id),
        use_deep_tutor=should_escalate_to_deep_tutor(action, plan, prior_turns),
        prefetched=prefetched,
        max_difficulty=max_diff,
        viewport=viewport,
        total_beats=total_beats,
    )


def prepare_planned_turn_deps(
    db: Database,
    *,
    catalog: CurriculumCatalog,
    retrieval: RetrievalService,
    mastery_repo: MasteryRepository,
    now: datetime,
    user_id: UserId,
    session: Session,
    action: UserTurnAction,
    plan: PlannedTurn,
    viewport: ViewportMode = "split",
    total_beats: int = 3,
) -> tuple[TutorDeps, str, list[ModelMessage]]:
    """Assemble prefetched TutorDeps, prompt, and bounded message history for a planned turn."""
    graph = catalog.concept_graph
    raw_mastery = mastery_repo.get_mastery(user_id)
    mastery, declared_cbs, resurfaced_cbs = resolve_lesson_weave(
        catalog, session, raw_mastery, now=now, max_resurfaced=1
    )
    active_misconceptions = MisconceptionRepository(db).list_misconceptions(user_id=user_id, states=("active",))
    lab_repo = LabRepository(db)
    anchor_company = lab_repo.get_anchor_company(user_id)
    decision_briefs = (
        lab_repo.list_decision_briefs(user_id=user_id, ticker=anchor_company.ticker)
        if anchor_company is not None
        else []
    )
    memory_envelope = assemble_memory_envelope(
        catalog=catalog,
        session=session,
        raw_mastery=raw_mastery,
        now=now,
        misconceptions=active_misconceptions,
        anchor_company=anchor_company,
        decision_briefs=decision_briefs,
        mode="lesson",
        active_concept_id=plan.active_concept_id,
    )
    raw_events = list_widget_events(db, user_id=user_id, session_id=session.session_id, limit=5)
    prior_turns = list_lesson_turns(db, user_id=user_id, session_id=session.session_id)
    recent_events = filter_fresh_widget_events(raw_events, prior_turns)
    message_history = build_message_history(prior_turns, max_turns=6)
    scoped_retrieval = SessionScopedRetrieval(retrieval, session.session_id)
    max_diff = graph.get(plan.active_concept_id).difficulty
    completed_sessions = list_completed_session_ids(db, user_id=user_id)
    allowed_tracks = resolve_allowed_tracks(catalog, session, completed_sessions)
    prior_step_mounts = latest_step_mounts(prior_turns, plan.beat.beat_id)
    prefetched = prefetch_turn_context(
        retrieval=scoped_retrieval,
        session=session,
        beat=plan.beat,
        concept_graph=graph,
        active_concept_id=plan.active_concept_id,
        max_difficulty=max_diff,
        user_action=action,
        user_message=plan.user_message,
        active_remediation=plan.active_remediation,
        widget_states=plan.progress.widget_states,
        recent_widget_events=recent_events,
        previous_step_mounts=prior_step_mounts,
        recommended_widget=plan.recommended_widget,
        allowed_tracks=allowed_tracks,
    )
    deps = build_tutor_deps(
        user_id=user_id,
        session=session,
        plan=plan,
        action=action,
        graph=graph,
        mastery=mastery,
        mastery_store=mastery_repo,
        retrieval=scoped_retrieval,
        declared_callbacks=declared_cbs,
        resurfaced_callbacks=resurfaced_cbs,
        recent_events=recent_events,
        prior_turns=prior_turns,
        prefetched=prefetched,
        viewport=viewport,
        total_beats=total_beats,
    )
    base_prompt = (
        plan.user_message.strip() or f"Learner action: {action} on beat {plan.beat.beat_id} ({plan.beat.title})."
    )
    prompt = attach_volatile_memory_envelope(base_prompt, memory_envelope)
    return deps, prompt, message_history


def finalize_turn_persistence(
    db: Database,
    *,
    catalog: CurriculumCatalog,
    mastery_repo: MasteryRepository,
    now: datetime,
    user_id: UserId,
    session: Session,
    lesson: Lesson,
    action: UserTurnAction,
    plan: PlannedTurn,
    execution: TutorTurnExecution,
    client_turn_id: str | None = None,
) -> LessonTurnEntry | None:
    """Atomically persist turn outcome, deterministic mastery, and non-test session completion."""

    def _after_turn_inserted(conn: Connection) -> None:
        record_deterministic_mastery(
            mastery_store=mastery_repo,
            concept_graph=catalog.concept_graph,
            user_id=user_id,
            beat=plan.beat,
            user_action=action,
            active_concept_id=plan.active_concept_id,
            active_remediation=plan.active_remediation,
            check_passed=plan.check_passed,
            demonstrated_concept_id=plan.demonstrated_concept_id,
            connection=conn,
        )
        if plan.check_passed is True:
            misc_repo = MisconceptionRepository(db)
            reviewed_cids = {plan.active_concept_id}
            if plan.demonstrated_concept_id is not None:
                reviewed_cids.add(plan.demonstrated_concept_id)
            for cid in sorted(reviewed_cids):
                misc_repo.mark_concept_reviewed(user_id=user_id, concept_id=cid, updated_at=now, connection=conn)
        if not session.has_test and plan.active_remediation is None:
            if all(b.beat_id in set(plan.progress.completed_beat_ids) for b in lesson.beats):
                record_session_completion(
                    db,
                    user_id=user_id,
                    session_id=session.session_id,
                    completion_kind="lesson_completed",
                    completed_at=now,
                    conn=conn,
                )

    return persist_turn_atomically(
        db,
        user_id=user_id,
        track_id=session.track_id,
        session_id=session.session_id,
        beat_id=plan.beat.beat_id,
        user_action=action,
        user_message=plan.user_message,
        tutor_turn=execution.turn,
        progress=plan.progress,
        progress_changed=plan.progress_changed,
        enrollment_changed=plan.enrollment_changed,
        remediation_to_save=plan.remediation_to_save,
        remediation_path_id=plan.active_remediation.path_id if plan.active_remediation else None,
        model_call_id=execution.call_record.call_id,
        client_turn_id=client_turn_id,
        on_turn_inserted=_after_turn_inserted,
    )
