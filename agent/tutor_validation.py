"""Server-side TutorTurn output validation: widget mounts, reassembly, callback weave, plain words (§5.1-§5.3)."""

from __future__ import annotations

import logging
from collections.abc import Sequence
from typing import TYPE_CHECKING

from pydantic_ai import ModelRetry

from agent.plain_language import find_internal_terms, replace_internal_terms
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


def validate_widget_mounts(mounts: Sequence[WidgetMount]) -> list[WidgetMount]:
    """Validate explicit widget props or hydrate empty-props canonical mounts from curated fixtures (§6.4)."""
    validated_mounts: list[WidgetMount] = []
    for mount in mounts:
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
            "'the picture on the right', 'lesson', 'step' and 'short test' instead (§5.3)."
        )
    logger.warning("Plain-language guard replaced internal word(s) %s on the final attempt.", found)
    plain_say = [p.model_copy(update={"text": replace_internal_terms(p.text)}) for p in output.say]
    return output.model_copy(update={"say": plain_say})


def validate_tutor_turn(deps: TutorDeps, output: TutorTurn, *, final_attempt: bool = False) -> TutorTurn:
    """Run all server-side TutorTurn checks (widget mounts, reassembly chain, callback weave, plain words).

    ``final_attempt`` should be True on the model's last allowed retry so a stray internal word is replaced
    and logged instead of failing the learner's turn.
    """
    validated_mounts = validate_widget_mounts(output.mount)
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
    return output.model_copy(update={"mount": validated_mounts, "check": deps.active_check})
