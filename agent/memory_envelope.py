"""Volatile three-layer cross-Class memory envelope injected strictly into the trailing user turn (#93, ADR-0004)."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core import domain as dom
from core.dag import ConceptGraph
from core.loader import CurriculumCatalog
from mastery.decay import apply_decay, evaluate_decay, select_due_concepts_for_lesson

EnvelopeMode = Literal["lesson", "lab"]
_MAX_OVERDUE = 1
_MAX_MISCONCEPTIONS = 3
_MAX_ECHO_CHARS = 320
_TABLE_PIPE_RE = re.compile(r"\s*\|+\s*")
_WHITESPACE_RE = re.compile(r"\s+")


class OverdueRecallCue(BaseModel):
    """One calmly resurfaced overdue prerequisite concept (capped at <= 1 per Lesson)."""

    model_config = ConfigDict(extra="forbid")
    concept_id: dom.ConceptId
    concept_name: str
    track_id: dom.TrackId
    plain_definition: str
    level: dom.MasteryLevel
    review_stage: int = Field(ge=0, le=5)
    days_overdue: int = Field(ge=0)


class MisconceptionCue(BaseModel):
    """One neutral active misconception cue scoped to the current Lesson and its recursive prerequisites."""

    model_config = ConfigDict(extra="forbid")
    misconception_id: dom.MisconceptionId
    concept_id: dom.ConceptId
    concept_name: str
    summary: str
    source_kind: dom.MisconceptionSourceKind


class AnchorBriefDigest(BaseModel):
    """Compact digest of one prior Decision Brief for Real-World Lab carryover (zero raw filing tables)."""

    model_config = ConfigDict(extra="forbid")
    brief_id: dom.BriefId
    lab_id: dom.LabId
    class_number: int = Field(ge=1, le=7)
    ticker: dom.TickerSymbol
    peer_ticker: dom.TickerSymbol
    primary_call: str
    secondary_call: str | None = None
    is_baseline_snapshot: bool = False
    evidence_highlights: list[str] = Field(default_factory=list, max_length=3)
    falsifier: str


class VolatileMemoryEnvelope(BaseModel):
    """Structured volatile cross-Class memory appended strictly to the trailing user message."""

    model_config = ConfigDict(extra="forbid")
    mode: EnvelopeMode = "lesson"
    mastery_snapshot: list[str] = Field(default_factory=list)
    overdue_callbacks: list[OverdueRecallCue] = Field(default_factory=list, max_length=_MAX_OVERDUE)
    misconception_cues: list[MisconceptionCue] = Field(default_factory=list, max_length=_MAX_MISCONCEPTIONS)
    anchor_ticker: dom.TickerSymbol | None = None
    anchor_brief_echo: str | None = None
    lab_brief_digests: list[AnchorBriefDigest] = Field(default_factory=list)

    def is_empty(self) -> bool:
        return not any(
            (
                self.mastery_snapshot,
                self.overdue_callbacks,
                self.misconception_cues,
                self.anchor_brief_echo,
                self.lab_brief_digests,
            )
        )


def _clean_single_line(text: str, *, max_chars: int) -> str:
    """Strip markdown table pipes and line breaks into one compact neutral sentence fragment."""
    collapsed = _WHITESPACE_RE.sub(" ", _TABLE_PIPE_RE.sub(" ", text)).strip(" .;-")
    if len(collapsed) <= max_chars:
        return collapsed
    return f"{collapsed[: max(1, max_chars - 1)].rsplit(' ', 1)[0].rstrip(' ,;:-')}…"


def _lesson_and_prereq_scope(
    catalog: CurriculumCatalog, session: dom.Session, *, active_concept_id: dom.ConceptId | None
) -> tuple[set[dom.ConceptId], set[dom.ConceptId]]:
    graph = catalog.concept_graph
    lesson_concepts = {cid for obj in catalog.get_objectives(session.session_id) for cid in obj.concept_ids}
    if active_concept_id is not None:
        lesson_concepts.add(active_concept_id)
    if (lesson := catalog.lessons_by_session.get(session.session_id)) is not None:
        lesson_concepts.update(b.concept_id for b in lesson.beats)
        lesson_concepts.update(cid for r in lesson.rungs for cid in r.concept_ids)
    in_scope = set(lesson_concepts)
    for cid in list(lesson_concepts):
        in_scope.update(graph.prerequisites_of(cid, recursive=True))
    return lesson_concepts, in_scope


def _select_misconception_cues(
    graph: ConceptGraph,
    misconceptions: Sequence[dom.MisconceptionEntry],
    *,
    lesson_concepts: set[dom.ConceptId],
    in_scope: set[dom.ConceptId],
    limit: int,
) -> list[MisconceptionCue]:
    cap = max(0, min(limit, _MAX_MISCONCEPTIONS))
    if cap == 0:
        return []
    eligible = sorted(
        (m for m in misconceptions if m.state == "active" and m.concept_id in in_scope),
        key=lambda m: (
            0 if m.concept_id in lesson_concepts else 1,
            -m.updated_at.timestamp(),
            m.concept_id,
            m.misconception_id,
        ),
    )
    cues: list[MisconceptionCue] = []
    seen: set[tuple[str, str]] = set()
    for entry in eligible:
        summary = _clean_single_line(entry.summary, max_chars=150)
        key = (entry.concept_id, summary.lower())
        if not summary or key in seen:
            continue
        seen.add(key)
        cues.append(
            MisconceptionCue(
                misconception_id=entry.misconception_id,
                concept_id=entry.concept_id,
                concept_name=graph.get(entry.concept_id).name,
                summary=summary,
                source_kind=entry.source_kind,
            )
        )
        if len(cues) >= cap:
            break
    return cues


def _build_brief_digest(brief: dom.DecisionBrief) -> AnchorBriefDigest:
    sec = brief.verdict.secondary_call
    return AnchorBriefDigest(
        brief_id=brief.brief_id,
        lab_id=brief.lab_id,
        class_number=brief.class_number,
        ticker=brief.ticker,
        peer_ticker=brief.peer_ticker,
        primary_call=_clean_single_line(brief.verdict.primary_call, max_chars=130),
        secondary_call=_clean_single_line(sec, max_chars=110) if sec else None,
        is_baseline_snapshot=brief.verdict.is_baseline_snapshot,
        evidence_highlights=[
            _clean_single_line(f"{p.label}: {p.formatted_value}", max_chars=52) for p in brief.evidence_pills[:3]
        ],
        falsifier=_clean_single_line(brief.falsifier, max_chars=130),
    )


def _format_anchor_brief_echo(brief: dom.DecisionBrief) -> str:
    """Format <= 1 single-line Anchor Brief Echo (~40-80 tokens, zero raw filing tables) for Classes 2-7 Lessons."""
    call = _clean_single_line(brief.verdict.primary_call, max_chars=105)
    pills = ", ".join(
        _clean_single_line(f"{p.label} {p.formatted_value}", max_chars=36) for p in brief.evidence_pills[:2]
    )
    falsifier = _clean_single_line(brief.falsifier, max_chars=85)
    kind = "baseline snapshot" if brief.verdict.is_baseline_snapshot else "brief"
    raw = f'Anchor {brief.ticker} (vs {brief.peer_ticker}, Class {brief.class_number} {kind}): "{call}" ({pills}); falsifier: {falsifier}.'
    return _clean_single_line(raw, max_chars=_MAX_ECHO_CHARS)


def assemble_memory_envelope(
    *,
    catalog: CurriculumCatalog,
    session: dom.Session,
    raw_mastery: Mapping[dom.ConceptId, dom.Mastery],
    now: datetime,
    misconceptions: Sequence[dom.MisconceptionEntry] = (),
    anchor_company: dom.AnchorCompanySelection | None = None,
    decision_briefs: Sequence[dom.DecisionBrief] = (),
    mode: EnvelopeMode = "lesson",
    active_concept_id: dom.ConceptId | None = None,
    current_lab_id: dom.LabId | None = None,
    max_overdue: int = _MAX_OVERDUE,
    max_misconceptions: int = _MAX_MISCONCEPTIONS,
) -> VolatileMemoryEnvelope:
    """Deterministically assemble the 3-layer volatile cross-Class memory envelope for one turn."""
    graph = catalog.concept_graph
    objectives = catalog.get_objectives(session.session_id)
    lesson_concepts, in_scope = _lesson_and_prereq_scope(catalog, session, active_concept_id=active_concept_id)

    due_ids = select_due_concepts_for_lesson(
        graph, session, objectives, raw_mastery, now=now, max_extra=max(0, min(max_overdue, _MAX_OVERDUE))
    )
    overdue_cues = [
        OverdueRecallCue(
            concept_id=cid,
            concept_name=graph.get(cid).name,
            track_id=graph.get(cid).track_id,
            plain_definition=_clean_single_line(graph.get(cid).plain_definition, max_chars=140),
            level=(eff := evaluate_decay(raw_mastery[cid], now=now)).level,
            review_stage=eff.review_stage,
            days_overdue=max(0, round(-(eff.days_until_due or 0.0))),
        )
        for cid in due_ids
    ]
    misconception_cues = _select_misconception_cues(
        graph, misconceptions, lesson_concepts=lesson_concepts, in_scope=in_scope, limit=max_misconceptions
    )

    track_num = {t.track_id: t.number for t in catalog.tracks}
    anchor_ticker = anchor_company.ticker if anchor_company is not None else None
    class_num = track_num[session.track_id]
    anchor_brief_echo: str | None = None
    lab_digests: list[AnchorBriefDigest] = []
    if anchor_ticker is not None and decision_briefs:
        matching = sorted(
            (
                b
                for b in decision_briefs
                if b.ticker == anchor_ticker
                and (current_lab_id is None or b.lab_id != current_lab_id)
                and (b.class_number <= class_num if mode == "lab" else b.class_number < class_num)
            ),
            key=lambda b: (b.class_number, b.created_at, b.brief_id),
        )
        if mode == "lab":
            lab_digests = [_build_brief_digest(b) for b in matching]
        elif class_num >= 2 and matching:
            prereq_classes = {track_num[graph.get(cid).track_id] for cid in in_scope}
            connected = [b for b in matching if b.class_number in prereq_classes] or matching
            anchor_brief_echo = _format_anchor_brief_echo(connected[-1])

    effective = apply_decay(raw_mastery, now=now)
    mastery_snapshot = [
        f"{cid}: {effective[cid].level} (stage={effective[cid].review_stage}, conf={effective[cid].confidence:.2f})"
        for cid in sorted((in_scope | set(due_ids)) & set(effective.keys()))[:12]
        if effective[cid].level != "unseen"
    ]
    return VolatileMemoryEnvelope(
        mode=mode,
        mastery_snapshot=mastery_snapshot,
        overdue_callbacks=overdue_cues,
        misconception_cues=misconception_cues,
        anchor_ticker=anchor_ticker,
        anchor_brief_echo=anchor_brief_echo,
        lab_brief_digests=lab_digests,
    )


def format_volatile_memory_envelope(envelope: VolatileMemoryEnvelope) -> str:
    """Render the volatile memory envelope for trailing user-message injection (never static system prompt)."""
    if envelope.is_empty():
        return ""
    lines = ["<volatile_memory_envelope>"]
    if envelope.mastery_snapshot:
        lines.append("Learner mastery in scope: " + "; ".join(envelope.mastery_snapshot))
    if envelope.overdue_callbacks:
        cue = envelope.overdue_callbacks[0]
        lines.append(
            f"Overdue recall cue (weave organically if helpful, zero shame): {cue.concept_id} ({cue.concept_name}, "
            f"{cue.track_id}, {cue.level} stage {cue.review_stage}, {cue.days_overdue}d overdue) — {cue.plain_definition}"
        )
    if envelope.misconception_cues:
        lines.append("Active misconception cues (address neutrally without shaming):")
        lines.extend(f"- {mc.concept_id} ({mc.concept_name}): {mc.summary}" for mc in envelope.misconception_cues)
    if envelope.anchor_brief_echo:
        lines.append(f"Anchor Brief Echo: {envelope.anchor_brief_echo}")
    if envelope.lab_brief_digests:
        lines.append("Prior Anchor Decision Briefs (compact digests, no raw filing tables):")
        for d in envelope.lab_brief_digests:
            kind = "baseline" if d.is_baseline_snapshot else "learner brief"
            lines.append(
                f'- Class {d.class_number} ({d.lab_id}, {d.ticker} vs {d.peer_ticker}, {kind}): "{d.primary_call}"; '
                f"Evidence: {'; '.join(d.evidence_highlights)}; Falsifier: {d.falsifier}"
            )
    lines.append("</volatile_memory_envelope>")
    return "\n".join(lines)


def attach_volatile_memory_envelope(user_prompt: str, envelope: VolatileMemoryEnvelope) -> str:
    """Append the volatile memory envelope strictly to the trailing user message."""
    rendered = format_volatile_memory_envelope(envelope)
    return f"{user_prompt}\n\n{rendered}" if rendered else user_prompt
