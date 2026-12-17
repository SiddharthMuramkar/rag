"""Server-side TutorTurn output validation: widget mounts, mandatory reassembly, and callback weave (§5.1, §5.2)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import TYPE_CHECKING

from pydantic_ai import ModelRetry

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


def validate_tutor_turn(deps: TutorDeps, output: TutorTurn) -> TutorTurn:
    """Run all server-side TutorTurn checks (widget mounts, reassembly chain, and callback weave)."""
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

    return output.model_copy(update={"mount": validated_mounts, "check": deps.active_check})
