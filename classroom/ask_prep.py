"""Assembles a lesson ask into a PreparedAsk, including breakdown instructions and active breakdown context."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime

from classroom import context as ctx
from classroom.asking import AskedPage, PreparedAsk, ideas_met, question_text, readable_turns
from classroom.asking import resolve_active_breakdown as resolve_active_breakdown
from classroom.errors import UnknownLessonError
from classroom.library import PictureLibrary
from classroom.models import AskRequest, PictureRef
from classroom.passages import SearchScope
from classroom.progress import legal_settings, step_key
from classroom.routing import choose_route
from core.domain import Session, SessionId, Track, UserId
from core.lessons import LessonLibrary
from core.loader import CurriculumCatalog, load_curriculum
from core.progression import ordered_catalog_sessions
from persistence.classroom import LearnerRecord, load_learner_record
from persistence.db import Connection


def gather_ask(
    *,
    catalog: CurriculumCatalog,
    lessons: LessonLibrary,
    pictures: PictureLibrary,
    order: Sequence[SessionId],
    user_id: UserId,
    session: Session,
    course: Track,
    record: LearnerRecord,
    request: AskRequest,
    page: AskedPage,
    stream_scope: str,
) -> PreparedAsk:
    """Gather everything the tutor may know about one question (lesson or lab), except lecture passages."""
    here = session.session_id
    met = ideas_met(catalog, lessons, record, order=order, here=here, step=page.reached)
    act_scene, act_pos = resolve_active_breakdown(
        page.turns, request.active_breakdown_turn_id, request.breakdown_positions
    )
    step_turns = [t for t in page.turns if t.step == request.step]
    pics = pictures.find(request.message, here=PictureRef(session_id=here, step=request.step)) if page.pictures else []
    ideas = ctx.find_ideas(
        catalog.concept_graph, met=met, soon=page.ahead, course=course, message=request.message, here=here, order=order
    )
    facts = ctx.TurnFacts(
        step=page.step,
        kind=request.kind,
        message=question_text(request),
        settings=legal_settings(page.step.scene, page.positions),
        picks=[p for p in page.picks if p < len(page.step.question.choices)],
        route=choose_route(request.kind, request.message, step_turns, allow_breakdown=page.allow_breakdown),
        ideas=ideas,
        pictures=pics,
        active_breakdown=act_scene,
        breakdown_positions=act_pos,
    )
    earlier = [t.track_id for t in catalog.tracks if t.number < course.number]
    history = ctx.build_history([(t.question, t.answer) for t in readable_turns(page.turns)])
    scope = SearchScope(session_id=here, track_id=session.track_id, earlier_track_ids=earlier)
    return PreparedAsk(
        user_id=user_id,
        session_id=here,
        request=request,
        instructions=page.instructions,
        breakdown_instructions=page.breakdown_instructions,
        facts=facts,
        history=history,
        scope=scope,
        stream_scope=stream_scope,
    )


def prepare_lesson_ask(
    conn: Connection,
    lessons: LessonLibrary,
    course: Track,
    session_id: SessionId,
    user_id: UserId,
    req: AskRequest,
    *,
    now: datetime,
    catalog: CurriculumCatalog | None = None,
    session: Session | None = None,
    record: LearnerRecord | None = None,
    pictures: PictureLibrary | None = None,
    order: Sequence[SessionId] | None = None,
    allow_breakdown: bool = True,
) -> PreparedAsk:
    """Prepare a lesson ask with breakdown instructions and active breakdown context."""
    _ = now
    cat = catalog or load_curriculum()
    sess = session or next((s for s in cat.sessions if s.session_id == session_id), None)
    if sess is None or session_id not in lessons:
        raise UnknownLessonError(session_id)
    lesson, rec = lessons.get(session_id), record or load_learner_record(conn, user_id, session_id)
    step = lesson.steps[req.step - 1]
    saved, key = rec.progress.get(session_id), step_key(step)
    page = AskedPage(
        step=step,
        instructions=ctx.build_instructions(sess, course, lesson),
        breakdown_instructions=ctx.build_breakdown_instructions(sess, course, lesson),
        positions={**(saved.positions.get(key, {}) if saved else {}), **req.positions},
        picks=saved.answers[key].picks if saved and key in saved.answers else [],
        turns=rec.turns,
        reached=req.step,
        ahead={cid for later in lesson.steps[req.step :] for cid in later.concept_ids},
        allow_breakdown=allow_breakdown,
    )
    ord_ids = order if order is not None else [s.session_id for s in ordered_catalog_sessions(cat)]
    pics = pictures or PictureLibrary(lessons, cat.concept_graph)
    return gather_ask(
        catalog=cat,
        lessons=lessons,
        pictures=pics,
        order=ord_ids,
        user_id=user_id,
        session=sess,
        course=course,
        record=rec,
        request=req,
        page=page,
        stream_scope=f"lesson:{session_id}",
    )
