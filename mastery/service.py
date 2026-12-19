"""Mastery orchestration service: live decay evaluation, auditable evidence ledger, and ConceptMap projection (§9)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime

from core.domain import (
    AssessmentItemRole,
    AttemptId,
    Concept,
    ConceptId,
    ItemId,
    Mastery,
    MasteryEvidence,
    Session,
    SlugId,
    UserId,
)
from core.loader import CurriculumCatalog
from mastery.decay import (
    apply_decay,
    classify_concept_nodes,
    evaluate_decay,
    select_due_concepts_for_lesson,
)
from mastery.views import (
    ConceptEdgeInfo,
    ConceptMasteryDetailResponse,
    ConceptMasteryStatus,
    MasteryOverviewResponse,
    MasterySummary,
    build_concept_map_mount,
    derive_node_status,
)
from persistence.mastery_repo import LessonEvidenceKind, LessonMasteryTarget, MasteryRepository


class MasteryService:
    """Single source of truth for mastery reads, evidence writes, decay evaluation, and ConceptMap projection."""

    def __init__(self, *, catalog: CurriculumCatalog, repo: MasteryRepository) -> None:
        self._catalog = catalog
        self._repo = repo
        self._tracks_by_id = {track.track_id: track for track in catalog.tracks}

    def get_mastery(self, user_id: UserId) -> dict[ConceptId, Mastery]:
        """Return raw stored Mastery records keyed by concept_id (satisfies MasteryStorePort)."""
        return self._repo.get_mastery(user_id)

    def get_effective_mastery(
        self,
        user_id: UserId,
        *,
        now: datetime | None = None,
    ) -> dict[ConceptId, Mastery]:
        """Return Mastery records with time-decayed confidence while preserving certified levels (§9.3)."""
        return apply_decay(self._repo.get_mastery(user_id), now=now)

    def record_lesson_evidence(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        kind: LessonEvidenceKind,
        target_level: LessonMasteryTarget,
        source_id: str,
        summary: str,
        widget_event_id: SlugId | None = None,
        recorded_at: datetime | None = None,
    ) -> Mastery:
        """Record lesson evidence (introduced/working max) and append immutable mastery_evidence."""
        return self._repo.record_lesson_evidence(
            user_id=user_id,
            concept_id=concept_id,
            kind=kind,
            target_level=target_level,
            source_id=source_id,
            summary=summary,
            widget_event_id=widget_event_id,
            recorded_at=recorded_at,
        )

    def record_active_recall(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        source_id: str,
        summary: str,
        recorded_at: datetime | None = None,
    ) -> Mastery:
        """Advance expanding recall interval after verified active recall (Lab defense or in-Lesson check)."""
        return self._repo.record_active_recall(
            user_id=user_id,
            concept_id=concept_id,
            source_id=source_id,
            summary=summary,
            recorded_at=recorded_at,
        )

    def record_assessment_evidence(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        passed: bool,
        attempt_id: AttemptId,
        item_id: ItemId,
        source_id: str,
        summary: str,
        role: AssessmentItemRole = "current_lesson",
        recorded_at: datetime | None = None,
    ) -> Mastery:
        """Record isolated assessment evidence: passed grants 'solid' (§9.1); interleaved preserves solid."""
        return self._repo.record_assessment_evidence(
            user_id=user_id,
            concept_id=concept_id,
            passed=passed,
            attempt_id=attempt_id,
            item_id=item_id,
            source_id=source_id,
            summary=summary,
            role=role,
            recorded_at=recorded_at,
        )

    def list_evidence(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId | None = None,
        limit: int = 50,
    ) -> list[MasteryEvidence]:
        return self._repo.list_evidence(user_id=user_id, concept_id=concept_id, limit=limit)

    def resolve_session_callbacks(
        self,
        *,
        user_id: UserId,
        session: Session,
        now: datetime | None = None,
        max_resurfaced: int = 1,
    ) -> tuple[list[Concept], list[Concept]]:
        """Return (declared_session_callbacks, decayed_resurfaced_callbacks) for one Session (§3, §9.3)."""
        graph = self._catalog.concept_graph
        raw_mastery = self._repo.get_mastery(user_id)
        objectives = self._catalog.get_objectives(session.session_id)
        declared = [graph.get(cid) for cid in session.callbacks]
        due_ids = select_due_concepts_for_lesson(
            graph,
            session,
            objectives,
            raw_mastery,
            now=now,
            max_extra=max_resurfaced,
        )
        resurfaced = [graph.get(cid) for cid in due_ids]
        return declared, resurfaced

    def _build_statuses(self, user_id: UserId, *, now: datetime) -> list[ConceptMasteryStatus]:
        graph = self._catalog.concept_graph
        raw_mastery = self._repo.get_mastery(user_id)
        classifications = classify_concept_nodes(graph, raw_mastery)
        statuses: list[ConceptMasteryStatus] = []
        for concept in graph.all_concepts():
            cid = concept.concept_id
            record = raw_mastery.get(cid) or Mastery(user_id=user_id, concept_id=cid)
            eff = evaluate_decay(record, now=now)
            cls = classifications[cid]
            track = self._tracks_by_id[concept.track_id]
            statuses.append(
                ConceptMasteryStatus(
                    concept_id=cid,
                    name=concept.name,
                    track_id=concept.track_id,
                    track_number=track.number,
                    track_title=track.title,
                    plain_definition=concept.plain_definition,
                    difficulty=concept.difficulty,
                    introduced_in_session_id=concept.introduced_in_session_id,
                    level=eff.level,
                    status=derive_node_status(eff.level, is_locked=cls.is_locked),
                    stored_confidence=eff.stored_confidence,
                    effective_confidence=eff.effective_confidence,
                    decay_status=eff.decay_status,
                    days_since_seen=eff.days_since_seen,
                    days_until_due=eff.days_until_due,
                    needs_resurfacing=eff.needs_resurfacing,
                    last_seen=eff.last_seen,
                    decay_due_at=eff.decay_due_at,
                    evidence_count=eff.evidence_count,
                    review_stage=eff.review_stage,
                    is_frontier=cls.is_frontier,
                    is_locked=cls.is_locked,
                    unmet_prerequisite_ids=list(cls.unmet_prerequisite_ids),
                    prerequisite_ids=graph.direct_prerequisites(cid),
                    dependent_ids=graph.dependents_of(cid, recursive=False),
                )
            )
        return statuses

    def get_overview(
        self,
        user_id: UserId,
        *,
        current_concept_id: ConceptId | None = None,
        callback_concept_ids: Sequence[ConceptId] = (),
        now: datetime | None = None,
    ) -> MasteryOverviewResponse:
        """Build the full /api/mastery overview including live ConceptMap mount and due-for-refresh queue."""
        ref_now = now.astimezone(UTC) if now is not None else datetime.now(UTC)
        statuses = self._build_statuses(user_id, now=ref_now)
        due = sorted(
            (s for s in statuses if s.needs_resurfacing),
            key=lambda s: (s.effective_confidence, s.days_until_due or 0.0, s.concept_id),
        )
        summary = MasterySummary(
            total_concepts=len(statuses),
            solid_count=sum(1 for s in statuses if s.level == "solid"),
            working_count=sum(1 for s in statuses if s.level == "working"),
            introduced_count=sum(1 for s in statuses if s.level == "introduced"),
            unseen_count=sum(1 for s in statuses if s.level == "unseen"),
            frontier_count=sum(1 for s in statuses if s.is_frontier),
            locked_count=sum(1 for s in statuses if s.is_locked),
            due_for_refresh_count=len(due),
        )
        mount = build_concept_map_mount(
            graph=self._catalog.concept_graph,
            tracks_by_id=self._tracks_by_id,
            statuses=statuses,
            current_concept_id=current_concept_id,
            callback_concept_ids=callback_concept_ids,
        )
        return MasteryOverviewResponse(
            user_id=user_id,
            evaluated_at=ref_now,
            summary=summary,
            concepts=statuses,
            due_for_refresh=due,
            recent_evidence=self._repo.list_evidence(user_id=user_id, limit=20),
            concept_map_mount=mount,
        )

    def get_concept_detail(
        self,
        user_id: UserId,
        concept_id: ConceptId,
        *,
        now: datetime | None = None,
    ) -> ConceptMasteryDetailResponse:
        """Return one Concept's decay state, DAG edges, and full immutable MasteryEvidence ledger (§9.2)."""
        graph = self._catalog.concept_graph
        graph.get(concept_id)
        ref_now = now.astimezone(UTC) if now is not None else datetime.now(UTC)
        statuses = {s.concept_id: s for s in self._build_statuses(user_id, now=ref_now)}
        target = statuses[concept_id]
        prereqs: list[ConceptEdgeInfo] = []
        dependents: list[ConceptEdgeInfo] = []
        for edge in graph.all_edges():
            if edge.dependent_id == concept_id:
                other = statuses[edge.prerequisite_id]
                prereqs.append(
                    ConceptEdgeInfo(
                        concept_id=other.concept_id,
                        name=other.name,
                        track_id=other.track_id,
                        level=other.level,
                        reason=edge.reason,
                        cross_track=(other.track_id != target.track_id),
                    )
                )
            elif edge.prerequisite_id == concept_id:
                other = statuses[edge.dependent_id]
                dependents.append(
                    ConceptEdgeInfo(
                        concept_id=other.concept_id,
                        name=other.name,
                        track_id=other.track_id,
                        level=other.level,
                        reason=edge.reason,
                        cross_track=(other.track_id != target.track_id),
                    )
                )
        return ConceptMasteryDetailResponse(
            user_id=user_id,
            evaluated_at=ref_now,
            status=target,
            prerequisites=prereqs,
            dependents=dependents,
            evidence=self._repo.list_evidence(user_id=user_id, concept_id=concept_id, limit=50),
        )
