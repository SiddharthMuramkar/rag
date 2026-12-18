"""Server-side TutorTurn output validation: widget mounts, reassembly, callback weave, plain words (§5.1-§5.3)."""

from __future__ import annotations

import logging
from collections.abc import Sequence
from typing import TYPE_CHECKING

from pydantic_ai import ModelRetry

from agent.plain_language import find_internal_terms, replace_internal_terms
from agent.prefetch import resolve_allowed_widgets_for_beat
from agent.weave import validate_callback_weave
from core.domain import TutorTurn, WidgetMount
from widgets.registry import (
    UnknownWidgetError,
    WidgetValidationError,
    build_fixture_mount,
    validate_mount,
)

if TYPE_CHECKING:
    from agent.tutor import TutorDeps

logger = logging.getLogger(__name__)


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


def validate_reassembly(deps: TutorDeps, output: TutorTurn) -> None:
    """Enforce that reassembly turns explicitly connect the frontier concept back to the target concept (§5.2)."""
    if not deps.needs_reassembly or deps.active_remediation is None:
        return
    combined = " ".join(p.text.lower() for p in output.say)
    target_name = deps.concept_graph.get(deps.active_remediation.target_concept_id).name.lower()
    frontier_name = deps.concept_graph.get(deps.active_remediation.frontier_concept_id).name.lower()
    if target_name not in combined or (
        deps.active_remediation.frontier_concept_id != deps.active_remediation.target_concept_id
        and frontier_name not in combined
    ):
        raise ModelRetry(f"Reassembly turn must explicitly connect {frontier_name!r} back to {target_name!r} (§5.2).")


def _count_new_unseen_terms(deps: TutorDeps, output: TutorTurn) -> list[str]:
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
    output: TutorTurn,
    *,
    final_attempt: bool = False,
) -> None:
    """Enforce response length and one-new-term pacing limits with exact measured counts (T1, T2)."""
    if "tell me more" in deps.user_message.lower():
        return

    para_count = len(output.say)
    word_count = sum(len(p.text.split()) for p in output.say)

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


def validate_plain_language(output: TutorTurn, *, final_attempt: bool = False) -> TutorTurn:
    """Reject learner-facing text that leaks internal system words; on the last attempt, swap them instead.

    Only ``say`` is checked: the check shown to the learner is always replaced by the authored one.
    """
    found: list[str] = []
    for paragraph in output.say:
        found.extend(term for term in find_internal_terms(paragraph.text) if term not in found)
    if not found:
        return output
    if not final_attempt:
        raise ModelRetry(
            f"Learner-facing text uses internal word(s) {found}. Rewrite in plain words: say 'this course', "
            "'the picture' (or its plain title), 'lesson', 'step' and 'short test' instead (§5.3)."
        )
    logger.warning("Plain-language guard replaced internal word(s) %s on the final attempt.", found)
    plain_say = [p.model_copy(update={"text": replace_internal_terms(p.text)}) for p in output.say]
    return output.model_copy(update={"say": plain_say})


def validate_tutor_turn(deps: TutorDeps, output: TutorTurn, *, final_attempt: bool = False) -> TutorTurn:
    """Run all server-side TutorTurn checks (widget mounts, reassembly chain, callback weave, pacing, plain words).

    ``final_attempt`` should be True on the model's last allowed retry so a stray internal word or slight
    overrun is logged instead of failing the learner's turn.
    """
    allowed = (
        list(deps.prefetched.allowed_widgets)
        if deps.prefetched is not None and deps.prefetched.allowed_widgets
        else resolve_allowed_widgets_for_beat(deps.beat, deps.recommended_widget)
    )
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

    weave_errors = validate_callback_weave(
        session=deps.session,
        beat=deps.beat,
        user_action=deps.user_action,
        active_remediation=deps.active_remediation,
        callbacks=deps.callbacks,
        declared_ids=deps.declared_callback_ids,
        resurfaced_ids=deps.resurfaced_callback_ids,
        output=output,
    )
    if weave_errors:
        raise ModelRetry(" ".join(weave_errors))

    output = validate_plain_language(output, final_attempt=final_attempt)
    validate_brevity_and_pacing(deps, output, final_attempt=final_attempt)
    return output.model_copy(update={"mount": validated_mounts, "check": deps.active_check})
