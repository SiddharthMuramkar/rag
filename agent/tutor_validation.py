"""Server-side TutorReply & TutorTurn validation (reassembly, pacing, inline plain-language scrub) and assembly (§5.1-§5.3, §6.3)."""

from __future__ import annotations

import logging
import re
from collections.abc import Sequence
from typing import TYPE_CHECKING

from pydantic_ai import ModelRetry

from agent.plain_language import find_internal_terms, replace_internal_terms
from agent.prefetch import resolve_allowed_widgets_for_beat
from core.domain import Paragraph, SourceRef, TutorReply, TutorTurn, WidgetMount
from widgets.registry import (
    UnknownWidgetError,
    WidgetValidationError,
    build_fixture_mount,
    validate_mount,
)

if TYPE_CHECKING:
    from agent.tutor import TutorDeps

logger = logging.getLogger(__name__)


def _allowed_widgets_for_deps(deps: TutorDeps) -> list[str]:
    return (
        list(deps.prefetched.allowed_widgets)
        if deps.prefetched is not None and deps.prefetched.allowed_widgets
        else resolve_allowed_widgets_for_beat(deps.beat, deps.recommended_widget)
    )


def validate_widget_mounts(
    mounts: Sequence[WidgetMount],
    *,
    allowed_widgets: Sequence[str] | None = None,
    final_attempt: bool = False,
) -> list[WidgetMount]:
    """Validate explicit widget props, enforce step allowed_widgets, or hydrate empty-props canonical mounts (§6.4)."""
    allowed_set = set(allowed_widgets) if allowed_widgets else None
    validated_mounts: list[WidgetMount] = []
    for mount in mounts:
        if allowed_set is not None and mount.widget not in allowed_set:
            if not final_attempt:
                raise ModelRetry(
                    f"Widget {mount.widget!r} is not allowed on this step. Allowed widgets: {list(allowed_widgets or [])}."
                )
            logger.warning("Dropped disallowed widget %r on final attempt (allowed=%s).", mount.widget, allowed_widgets)
            continue
        try:
            resolved = (
                validate_mount(mount)
                if mount.props
                else build_fixture_mount(
                    mount.widget,
                    anchor=mount.anchor,
                    interactive=mount.interactive,
                    report_events=mount.report_events,
                )
            )
            validated_mounts.append(resolved.mount)
        except (UnknownWidgetError, WidgetValidationError) as exc:
            raise ModelRetry(f"Invalid widget mount in TutorTurn: {exc}") from exc
    return validated_mounts


def resolve_step_visual_mounts(deps: TutorDeps) -> list[WidgetMount]:
    """Resolve server-validated visual mounts for a step (used both for pre-prose SSE visual and final TutorTurn)."""
    allowed = _allowed_widgets_for_deps(deps)
    if deps.tool_mounted_widgets:
        candidates = list(deps.tool_mounted_widgets)
    elif deps.recommended_widget and deps.active_remediation is not None:
        candidates = [WidgetMount(widget=deps.recommended_widget, props={})]
    elif deps.previous_step_mounts:
        candidates = list(deps.previous_step_mounts)
    elif deps.beat.widgets:
        candidates = list(deps.beat.widgets)
    elif deps.recommended_widget:
        candidates = [WidgetMount(widget=deps.recommended_widget, props={})]
    else:
        return []
    return validate_widget_mounts(candidates, allowed_widgets=allowed or None, final_attempt=True)


def validate_reassembly(deps: TutorDeps, output: TutorTurn | TutorReply) -> None:
    """Enforce that reassembly turns explicitly connect the frontier concept back to the target concept (§5.2)."""
    if not deps.needs_reassembly or deps.active_remediation is None:
        return
    if deps.active_remediation.frontier_concept_id == deps.active_remediation.target_concept_id:
        return
    combined = " ".join(p.text.lower() for p in output.say)
    target_name = deps.concept_graph.get(deps.active_remediation.target_concept_id).name.lower()
    frontier_name = deps.concept_graph.get(deps.active_remediation.frontier_concept_id).name.lower()
    if target_name not in combined or (
        deps.active_remediation.frontier_concept_id != deps.active_remediation.target_concept_id
        and frontier_name not in combined
    ):
        raise ModelRetry(f"Reassembly turn must explicitly connect {frontier_name!r} back to {target_name!r} (§5.2).")


def _count_new_unseen_terms(deps: TutorDeps, output: TutorTurn | TutorReply) -> list[str]:
    """Return distinct unseen technical concept IDs introduced beyond active concept, mastery, and callbacks."""
    allowed = {deps.active_concept_id, deps.beat.concept_id}
    allowed.update(deps.declared_callback_ids)
    allowed.update(deps.resurfaced_callback_ids)
    allowed.update(cb.concept_id for cb in deps.callbacks)
    allowed.update(cid for cid, m in deps.mastery.items() if m.level != "unseen")
    if deps.active_remediation is not None:
        allowed.update(step.concept_id for step in deps.active_remediation.steps)
    extra: list[str] = []
    for paragraph in output.say:
        for term in paragraph.terms:
            if term not in allowed and term not in extra:
                extra.append(term)
    return extra


def validate_brevity_and_pacing(
    deps: TutorDeps,
    output: TutorTurn | TutorReply,
    *,
    final_attempt: bool = False,
) -> None:
    """Enforce response pacing: adaptive brevity for v2_ladder, fixed word caps for v1_beats."""
    lower_msg = deps.user_message.lower()
    if "tell me more" in lower_msg or "dig deeper" in lower_msg:
        return

    para_count = len(output.say)
    word_count = sum(len(p.text.split()) for p in output.say)

    if deps.pedagogy_version == "v2_ladder":
        if deps.user_action == "confused" or deps.use_deep_tutor or deps.ladder_command == "dig_deeper":
            return
        if para_count <= 3 and word_count <= 260:
            return
        msg = (
            f"Reply is too dense for a scannable lesson turn: {para_count} paragraphs and {word_count} words "
            "(keep routine turns to 1-3 crisp paragraphs unless the learner asks to dig deeper)."
        )
        if not final_attempt:
            raise ModelRetry(msg)
        logger.warning("Adaptive brevity guard allowed reply on final attempt: %s", msg)
        return

    if deps.user_action == "confused":
        max_paras, max_words, label = 2, 85, "confused recap"
    elif deps.user_action in ("start", "continue", "jump_beat"):
        max_paras, max_words, label = 3, 160, "step opening"
    else:
        max_paras, max_words, label = 3, 120, "follow-up reply"

    issues: list[str] = []
    if para_count > max_paras or word_count > max_words:
        issues.append(
            f"Reply is too long for a {label}: {para_count} paragraphs and {word_count} words "
            f"(limit: <= {max_paras} paragraphs and <= {max_words} words)."
        )

    extra_terms = _count_new_unseen_terms(deps, output)
    if len(extra_terms) > 1:
        issues.append(
            f"Reply introduces {len(extra_terms)} extra unseen concepts ({extra_terms}); "
            "limit is at most 1 new concept beyond the current step's concept and callbacks."
        )

    if not issues:
        return
    msg = " ".join(issues)
    if not final_attempt:
        raise ModelRetry(f"{msg} Tighten your reply before returning (§5.3).")
    logger.warning("Brevity/pacing guard allowed reply on final attempt: %s", msg)


def validate_plain_language[T: (TutorTurn, TutorReply)](output: T, *, final_attempt: bool = False) -> T:
    """Scrub leaked internal system words inline without triggering a ModelRetry or SSE reset (§6.3)."""
    del final_attempt
    found: list[str] = []
    for paragraph in output.say:
        found.extend(term for term in find_internal_terms(paragraph.text) if term not in found)
    if not found:
        return output
    logger.warning("Plain-language guard scrubbed internal word(s) inline: %s", found)
    plain_say = [p.model_copy(update={"text": replace_internal_terms(p.text)}) for p in output.say]
    return output.model_copy(update={"say": plain_say})


def _split_long_single_paragraph(paragraph: Paragraph, *, min_words: int = 115) -> list[Paragraph]:
    """Split a dense single paragraph at the sentence boundary nearest its midpoint."""
    text = paragraph.text.strip()
    if len(text.split()) <= min_words:
        return [paragraph]
    mid = len(text) // 2
    hits = [(abs(m.start() - mid), m.start(), m.end()) for m in re.finditer(r"(?<=[.!?])\s+", text) if len(text[: m.start()].split()) >= 25 and len(text[m.end() :].split()) >= 25]
    if not hits:
        return [paragraph]
    _, s, e = min(hits)
    return [Paragraph(text=text[:s].rstrip(), terms=list(paragraph.terms), source_refs=list(paragraph.source_refs)), Paragraph(text=text[e:].lstrip())]


def _normalize_v2_paragraphs(deps: TutorDeps, output: TutorReply) -> TutorReply:
    """Normalize routine v2_ladder 1-para walls and short 4-para splits inline without ModelRetry."""
    msg = deps.user_message.lower()
    if deps.pedagogy_version != "v2_ladder" or deps.user_action == "confused" or deps.use_deep_tutor or deps.ladder_command == "dig_deeper" or "tell me more" in msg or "dig deeper" in msg:
        return output
    say = list(output.say)
    if len(say) == 4 and sum(len(p.text.split()) for p in say) <= 220:
        p2, p3 = say[2], say[3]
        seen = {r.chunk_id for r in p2.source_refs}
        merged = Paragraph(text=f"{p2.text.rstrip()} {p3.text.lstrip()}", terms=list(dict.fromkeys([*p2.terms, *p3.terms])), source_refs=[*p2.source_refs, *(r for r in p3.source_refs if r.chunk_id not in seen)])
        return output.model_copy(update={"say": [say[0], say[1], merged]})
    if len(say) == 1 and len(split := _split_long_single_paragraph(say[0], min_words=115)) > 1:
        return output.model_copy(update={"say": split})
    return output


def validate_tutor_reply(deps: TutorDeps, output: TutorReply, *, final_attempt: bool = False) -> TutorReply:
    """Run server-side semantic checks on strict NativeOutput TutorReply (reassembly, pacing, inline scrub)."""
    validate_reassembly(deps, output)
    output = validate_plain_language(output, final_attempt=final_attempt)
    output = _normalize_v2_paragraphs(deps, output)
    validate_brevity_and_pacing(deps, output, final_attempt=final_attempt)
    return output


def _hydrate_cited_sources(deps: TutorDeps, reply: TutorReply) -> list[SourceRef]:
    """Resolve cited chunk IDs and paragraph source refs against prefetched + tool-retrieved SourceRefs."""
    known: dict[str, SourceRef] = {}
    if deps.prefetched is not None:
        for ref in deps.prefetched.retrieve_result.source_refs:
            known[ref.chunk_id] = ref
    for cid, ref in deps.retrieved_sources.items():
        known[cid] = ref
    for paragraph in reply.say:
        for ref in paragraph.source_refs:
            known.setdefault(ref.chunk_id, ref)

    cited: list[SourceRef] = []
    seen: set[str] = set()
    for cid in reply.cited_chunk_ids:
        if cid in known and cid not in seen:
            seen.add(cid)
            cited.append(known[cid])
    for paragraph in reply.say:
        for ref in paragraph.source_refs:
            if ref.chunk_id not in seen:
                seen.add(ref.chunk_id)
                cited.append(ref)
    return cited


def assemble_tutor_turn(deps: TutorDeps, reply: TutorReply) -> TutorTurn:
    """Combine a validated NativeOutput TutorReply with server-owned mounts, check, and hydrated citations."""
    mounts = resolve_step_visual_mounts(deps)
    cited = _hydrate_cited_sources(deps, reply)
    return TutorTurn(
        say=list(reply.say),
        mount=mounts,
        check=deps.active_check,
        advance=reply.advance_suggestion,
        cited=cited,
    )


def validate_tutor_turn(deps: TutorDeps, output: TutorTurn, *, final_attempt: bool = False) -> TutorTurn:
    """Run all server-side TutorTurn checks (legacy v1_beats direct validation for unit tests & tools)."""
    allowed = _allowed_widgets_for_deps(deps)
    validated_mounts = validate_widget_mounts(
        output.mount,
        allowed_widgets=allowed or None,
        final_attempt=final_attempt,
    )
    if not validated_mounts:
        fallback_mounts = list(deps.previous_step_mounts) or list(deps.beat.widgets)
        if fallback_mounts:
            validated_mounts = validate_widget_mounts(
                fallback_mounts,
                allowed_widgets=allowed or None,
                final_attempt=True,
            )
    validate_reassembly(deps, output)

    output = validate_plain_language(output, final_attempt=final_attempt)
    validate_brevity_and_pacing(deps, output, final_attempt=final_attempt)
    return output.model_copy(update={"mount": validated_mounts, "check": deps.active_check})
