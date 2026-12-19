"""Deterministic offline Lab model adapter + live StreamingModelPort pass-through (zero provider SDK imports)."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable, Sequence
from datetime import UTC, datetime
from typing import Any, cast
from uuid import uuid4

from pydantic_ai import Agent
from pydantic_ai.messages import ModelMessage

from agent.ports import (
    CallSite,
    DepsT,
    ModelPort,
    ModelRunResult,
    OutputT,
    StreamChunk,
    StreamingModelPort,
)
from core.domain import ModelCallRecord, Paragraph, SessionId
from labs.prompts import LabDefenseReply, LabHintReply, LabPromptDeps


def _metric_summary(deps: LabPromptDeps) -> str:
    metrics = {m.path: m.formatted_value for m in deps.workspace.computed_metrics}
    if deps.lab_id == "lab.1_2":
        return (
            f"Basis B ROIC {metrics.get('/computed/basis_b_roic_after_tax_pct', 'N/A')}, "
            f"All-In Coverage {metrics.get('/computed/all_in_interest_coverage', 'N/A')}, and "
            f"-20% Stressed Coverage {metrics.get('/computed/stressed_all_in_interest_coverage', 'N/A')}"
        )
    return (
        f"OCF / Net Income {metrics.get('/computed/ocf_to_net_income_pct', 'N/A')} and "
        f"Headline Free Cash Flow {metrics.get('/computed/free_cash_flow_m', 'N/A')}"
    )


def _verdict_label(deps: LabPromptDeps) -> str:
    primary = deps.phase1_inputs.primary_call or "your call"
    secondary = deps.phase1_inputs.secondary_call
    return f"{primary} / {secondary}" if secondary else primary


def _offline_hint_reply(deps: LabPromptDeps) -> LabHintReply:
    mismatches = deps.phase1_verification.mismatches
    if mismatches:
        first = mismatches[0]
        p1 = Paragraph(
            text=f"Look closely at {deps.anchor_name} ({deps.anchor_ticker}) on Step {first.step}: {first.expected_hint}"
        )
    else:
        p1 = Paragraph(
            text=(
                f"Your checks for {deps.anchor_name} ({deps.anchor_ticker}) already line up with the filing: "
                f"{_metric_summary(deps)}."
            )
        )
    focus = "lender and owner verdicts" if deps.lab_id == "lab.1_2" else "verdict"
    p2 = Paragraph(
        text=(
            f"Compare that against {deps.peer_name} ({deps.peer_ticker}), then decide which {focus} "
            f"match the filing evidence and write the specific number that would change your mind."
        )
    )
    return LabHintReply(say=[p1, p2])


def _offline_defense_reply(deps: LabPromptDeps) -> LabDefenseReply:
    ev = deps.deterministic_eval
    verdict = _verdict_label(deps)

    if ev is not None and ev.has_concept_errors:
        trap_ids = [t.trap_id for t in ev.triggered_error_traps]
        if ev.triggered_error_traps:
            trap = ev.triggered_error_traps[0]
            lead, detail = trap.concept_error_prompt, trap.deterministic_truth
        else:
            first_m = deps.phase1_verification.mismatches[0]
            lead = f"Hold on — one of your filing checks for {deps.anchor_ticker} does not match the 10-K yet."
            detail = first_m.expected_hint
        return LabDefenseReply(
            say=[
                Paragraph(text=lead),
                Paragraph(
                    text=(
                        f"{detail} Review the linked Class 1 lesson if helpful, then click Revise Brief "
                        f"to update your numbers and re-defend your call."
                    )
                ),
            ],
            concept_error_trap_ids=trap_ids,
            asks_stress_question=False,
            verdict_accepted=False,
        )

    if deps.stress_questions_asked == 0 and deps.active_traps:
        trap = deps.active_traps[0]
        return LabDefenseReply(
            say=[
                Paragraph(
                    text=(
                        f"Your filing math for {deps.anchor_name} ({deps.anchor_ticker}) checks out cleanly "
                        f"({_metric_summary(deps)}). Before we lock in {verdict}, let's test one counterweight."
                    )
                ),
                Paragraph(text=trap.opinion_stress_prompt),
            ],
            concept_error_trap_ids=[],
            asks_stress_question=True,
            verdict_accepted=False,
        )

    return LabDefenseReply(
        say=[
            Paragraph(
                text=(
                    f"Well defended. Your numbers reconcile cleanly to {deps.anchor_name}'s 10-K and your "
                    f"reasoning addresses the key filing counterweight directly."
                )
            ),
            Paragraph(
                text=(
                    f"Your {verdict} Decision Brief for {deps.anchor_ticker} (paired with {deps.peer_ticker}) "
                    f"and your falsifier are now saved — no buy or sell advice needed, just disciplined filing evidence."
                )
            ),
        ],
        concept_error_trap_ids=[],
        asks_stress_question=False,
        verdict_accepted=True,
    )


def _build_offline_record(
    *,
    call_site: CallSite,
    prompt_version: str,
    session_id: SessionId | None,
) -> ModelCallRecord:
    return ModelCallRecord(
        call_id=f"call.lab.{uuid4().hex[:14]}",
        call_site=call_site,
        model_id="offline:lab-deterministic-v1",
        prompt_version=prompt_version,
        provider="offline",
        reasoning_effort="none" if call_site == "tutor" else "low",
        input_tokens=0,
        cached_input_tokens=0,
        output_tokens=0,
        latency_ms=1,
        ttft_ms=1,
        first_attempt_valid=True,
        fallback_used=False,
        error=None,
        session_id=session_id,
        created_at=datetime.now(UTC),
    )


class LabModelPortAdapter:
    """StreamingModelPort routing live sites to the wrapped ModelPort and offline sites deterministically."""

    def __init__(
        self,
        *,
        delegate: ModelPort | None,
        is_offline_site: Callable[[CallSite], bool],
        on_call_record: Callable[[ModelCallRecord], Any] | None = None,
    ) -> None:
        self._delegate = delegate
        self._is_offline_site = is_offline_site
        self._on_call_record = on_call_record

    def _run_offline(
        self,
        *,
        deps: Any,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None,
    ) -> ModelRunResult[Any]:
        if not isinstance(deps, LabPromptDeps):
            raise TypeError(f"Offline Lab adapter expects LabPromptDeps, received {type(deps).__name__}")
        reply: LabHintReply | LabDefenseReply = (
            _offline_hint_reply(deps) if deps.mode == "phase1_hint" else _offline_defense_reply(deps)
        )
        record = _build_offline_record(call_site=call_site, prompt_version=prompt_version, session_id=session_id)
        if self._on_call_record is not None:
            self._on_call_record(record)
        return ModelRunResult(output=reply, call_record=record, retry_count=0)

    def run_structured(
        self,
        *,
        agent: Agent[DepsT, OutputT],
        user_prompt: str,
        deps: DepsT,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None = None,
        message_history: Sequence[ModelMessage] | None = None,
    ) -> ModelRunResult[OutputT]:
        if self._is_offline_site(call_site) or self._delegate is None:
            return cast(
                ModelRunResult[OutputT],
                self._run_offline(
                    deps=deps,
                    call_site=call_site,
                    prompt_version=prompt_version,
                    session_id=session_id,
                ),
            )
        return self._delegate.run_structured(
            agent=agent,
            user_prompt=user_prompt,
            deps=deps,
            call_site=call_site,
            prompt_version=prompt_version,
            session_id=session_id,
            message_history=message_history,
        )

    async def run_structured_stream(
        self,
        *,
        agent: Agent[DepsT, OutputT],
        user_prompt: str,
        deps: DepsT,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None = None,
        message_history: Sequence[ModelMessage] | None = None,
    ) -> AsyncIterator[StreamChunk[OutputT]]:
        if not self._is_offline_site(call_site) and self._delegate is not None:
            if isinstance(self._delegate, StreamingModelPort):
                async for chunk in self._delegate.run_structured_stream(
                    agent=agent,
                    user_prompt=user_prompt,
                    deps=deps,
                    call_site=call_site,
                    prompt_version=prompt_version,
                    session_id=session_id,
                    message_history=message_history,
                ):
                    yield chunk
                return
            result = self._delegate.run_structured(
                agent=agent,
                user_prompt=user_prompt,
                deps=deps,
                call_site=call_site,
                prompt_version=prompt_version,
                session_id=session_id,
                message_history=message_history,
            )
            yield StreamChunk(kind="delta", output=result.output, is_final=False)
            yield StreamChunk(kind="final", output=result.output, is_final=True, result=result)
            return

        result = cast(
            ModelRunResult[OutputT],
            self._run_offline(
                deps=deps,
                call_site=call_site,
                prompt_version=prompt_version,
                session_id=session_id,
            ),
        )
        say = getattr(result.output, "say", [])
        if say:
            first_text = say[0].text
            words = first_text.split()
            if len(words) >= 6:
                half = say[0].model_copy(update={"text": " ".join(words[: max(3, len(words) // 2)])})
                yield StreamChunk(
                    kind="delta",
                    output=result.output.model_copy(update={"say": [half]}),
                    is_final=False,
                )
            yield StreamChunk(
                kind="delta",
                output=result.output.model_copy(update={"say": [say[0]]}),
                is_final=False,
            )
        yield StreamChunk(kind="final", output=result.output, is_final=True, result=result)
