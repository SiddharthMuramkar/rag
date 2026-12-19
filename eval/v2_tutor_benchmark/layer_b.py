"""Cross-family Kimi K3.1 Pro Layer B rubric judge (strict schema, zero DeepSeek fallback)."""

from __future__ import annotations

import os
import time
from typing import Protocol, runtime_checkable

from pydantic_ai import Agent, NativeOutput

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.ports import (
    LITHOS_KIMI_PRO_ULTRA,
    ModelExecutionError,
    ModelRoutingConfig,
    ModelSiteConfig,
    parse_prefixed_site,
)
from eval.v2_tutor_benchmark.loader import Tier3TurnBudget, load_judge_rubric, load_persona_suite
from eval.v2_tutor_benchmark.report_schemas import (
    JudgeTranscriptScore,
    LayerBReport,
    PersonaJudgeResult,
)
from eval.v2_tutor_benchmark.schemas import (
    BenchmarkPersona,
    JudgeRubricSpec,
    PersonaRunRecord,
    PersonaSuite,
    RubricDimensionId,
    Tier3RunBundle,
)
from persistence.db import Database

__all__ = [
    "DEFAULT_JUDGE_MAX_TOKENS",
    "DEFAULT_JUDGE_TIMEOUT_S",
    "JudgePort",
    "PydanticAIKimiJudgePort",
    "evaluate_layer_b",
    "render_transcript_for_judge",
    "resolve_judge_site",
]

DEFAULT_JUDGE_MAX_TOKENS = 4096
DEFAULT_JUDGE_TIMEOUT_S = 120.0
_RUBRIC_DIMENSIONS: tuple[RubricDimensionId, ...] = (
    "patience_and_tone",
    "plain_english_clarity",
    "abstraction_ladder_and_visual_grounding",
    "misconception_repair",
    "adaptive_pacing_and_concision",
    "source_grounding_and_honesty",
)


def _reject_deepseek(label: str, raw_or_model: str) -> None:
    if "deepseek" in raw_or_model.lower():
        raise ValueError(
            f"Cross-family Layer B judge {label} must never use or fall back to DeepSeek (got {raw_or_model!r})."
        )


def resolve_judge_site(
    raw_spec: str | None = None,
    *,
    fallback_raw: str | None = None,
    max_tokens: int = DEFAULT_JUDGE_MAX_TOKENS,
    timeout_s: float = DEFAULT_JUDGE_TIMEOUT_S,
) -> ModelSiteConfig:
    """Resolve Kimi K3.1 Pro Layer B judge config (`temperature=None`, `reasoning_effort='low'`, zero DeepSeek)."""
    if max_tokens < 4096:
        raise ValueError(f"Kimi K3.1 Pro Layer B judge requires max_tokens >= 4096 (got {max_tokens}).")
    if timeout_s < 90.0:
        raise ValueError(f"Kimi K3.1 Pro Layer B judge requires timeout_s >= 90.0 (got {timeout_s}).")
    if fallback_raw:
        _reject_deepseek("fallback", fallback_raw)

    spec_str = (raw_spec or os.getenv("TIER3_JUDGE_MODEL") or f"lithos:{LITHOS_KIMI_PRO_ULTRA}").strip()
    _reject_deepseek("primary", spec_str)

    limits = {
        "temperature": None,
        "max_tokens": max_tokens,
        "timeout_s": timeout_s,
        "reasoning_effort": "low",
    }
    site = parse_prefixed_site(spec_str, limits=limits, default_model=LITHOS_KIMI_PRO_ULTRA)
    if site is None:
        raise ValueError(
            f"Invalid judge model spec {spec_str!r}; expected '<provider>:<model_id>' "
            f"(e.g. 'lithos:{LITHOS_KIMI_PRO_ULTRA}' or 'moonshotai:kimi-k3.1-pro')."
        )
    _reject_deepseek("resolved model", site.model_id)
    return site.model_copy(update={"temperature": None, "reasoning_effort": "low"})


def _build_rubric_instructions(rubric: JudgeRubricSpec) -> str:
    lines = [rubric.system_instructions, "", "## Rubric Dimensions (0 / 1 / 2)"]
    for dim in rubric.dimensions:
        lines.extend(
            [
                f"### {dim.dimension_id} ({dim.title})",
                f"- 0 (Fail): {dim.score_0_anchor}",
                f"- 1 (Partial): {dim.score_1_anchor}",
                f"- 2 (Pass): {dim.score_2_anchor}",
            ]
        )
    return "\n".join(lines)


def render_transcript_for_judge(
    persona: PersonaRunRecord,
    *,
    spec: BenchmarkPersona | None = None,
) -> str:
    """Render a persona transcript into clean markdown for Layer B evaluation or blinded owner export."""
    lines = [
        f"# Transcript: {persona.display_name} (`{persona.persona_id}`)",
        f"- Surface: {persona.surface}",
        f"- Session: {persona.session_id or 'Real-World Lab'}",
    ]
    if spec is not None:
        lines.append(f"- Learner starting belief / stress scenario: {spec.wrong_belief}")
        lines.append(f"- Expected tutor pedagogy: {spec.expected_tutor_behavior}")
    lines.append("")

    for idx, turn in enumerate(persona.turns, start=1):
        lines.append(f"## Turn {idx} (`{turn.step_id}` | kind={turn.kind} | action={turn.action})")
        if turn.branch_kind:
            lines.append(f"- Lab branch: `[{turn.branch_kind.upper()}]`")
        if turn.learner_message:
            lines.append(f"**Learner:** {turn.learner_message}")
        elif turn.kind == "visual_state":
            lines.append("**Learner action:** Manipulated Visual control (`POST /visual-state`, no prose reply).")
        if turn.visual_summaries:
            lines.append(f"- Visuals shown: {', '.join(turn.visual_summaries)}")
        if turn.tutor_paragraphs:
            lines.append("**Tutor:**")
            for para in turn.tutor_paragraphs:
                lines.append(f"> {para}")
        if turn.cited_titles:
            lines.append(f"- Citations: {', '.join(turn.cited_titles)}")
        if turn.lab_status_after:
            lines.append(
                f"- Lab status after turn: `{turn.lab_status_after}` (brief_saved={turn.decision_brief_saved})"
            )
        lines.append("")
    return "\n".join(lines).strip()


@runtime_checkable
class JudgePort(Protocol):
    """Mockable cross-family Layer B judge contract."""

    provider: str
    model_id: str

    def score_transcript(
        self,
        *,
        persona: PersonaRunRecord,
        rubric: JudgeRubricSpec,
        prompt_text: str,
    ) -> PersonaJudgeResult: ...


class PydanticAIKimiJudgePort:
    """Live Kimi K3.1 Pro judge routed strictly through PydanticAIModelAdapter (zero DeepSeek fallback)."""

    def __init__(self, site: ModelSiteConfig, *, db: Database | None = None, max_retries: int = 1) -> None:
        _reject_deepseek("primary", site.model_id)
        self.site = site.model_copy(update={"temperature": None, "reasoning_effort": "low"})
        self.provider: str = str(self.site.provider)
        self.model_id: str = self.site.model_id
        self._max_retries = max(0, max_retries)
        routing = ModelRoutingConfig(
            tutor=self.site,
            tutor_deep=self.site,
            check_grading=self.site,
            rubric_grading=self.site,
            item_generation=self.site,
            fallback_model=None,
        )
        self._adapter = PydanticAIModelAdapter(config=routing, db=db)

    def score_transcript(
        self,
        *,
        persona: PersonaRunRecord,
        rubric: JudgeRubricSpec,
        prompt_text: str,
    ) -> PersonaJudgeResult:
        judge_agent: Agent[None, JudgeTranscriptScore] = Agent(
            model=None,
            name="tier3_kimi_layer_b_judge",
            output_type=NativeOutput(JudgeTranscriptScore, strict=True),
            instructions=_build_rubric_instructions(rubric),
            retries=1,
        )
        last_err: Exception | None = None
        for attempt in range(self._max_retries + 1):
            t0 = time.perf_counter()
            try:
                res = self._adapter.run_structured(
                    agent=judge_agent,
                    user_prompt=prompt_text,
                    deps=None,
                    call_site="rubric_grading",
                    prompt_version=rubric.rubric_version,
                    session_id=persona.session_id,
                )
                return PersonaJudgeResult(
                    persona_id=persona.persona_id,
                    judge_model_id=res.call_record.model_id,
                    judge_provider=res.call_record.provider or self.provider,
                    reasoning_effort=res.call_record.reasoning_effort or "low",
                    scores=res.output,
                    latency_ms=res.call_record.latency_ms or int((time.perf_counter() - t0) * 1000),
                    input_tokens=res.call_record.input_tokens,
                    output_tokens=res.call_record.output_tokens,
                )
            except ModelExecutionError as exc:
                last_err = exc
                if attempt >= self._max_retries:
                    raise
        assert last_err is not None
        raise last_err


def evaluate_layer_b(
    bundle: Tier3RunBundle,
    *,
    judge_port: JudgePort,
    rubric: JudgeRubricSpec | None = None,
    suite: PersonaSuite | None = None,
    budget: Tier3TurnBudget | None = None,
    est_usd_per_transcript: float = 0.015,
) -> LayerBReport:
    """Score every persona transcript in a Tier 3 bundle and evaluate the strict Layer B pass bar."""
    loaded_rubric = rubric or load_judge_rubric()
    loaded_suite = suite or load_persona_suite()
    spec_by_id = {p.persona_id: p for p in loaded_suite.personas}

    results: list[PersonaJudgeResult] = []
    for persona in bundle.personas:
        if budget is not None:
            budget.consume(category="judge", count=1, est_usd=est_usd_per_transcript)
        prompt_text = render_transcript_for_judge(persona, spec=spec_by_id.get(persona.persona_id))
        results.append(judge_port.score_transcript(persona=persona, rubric=loaded_rubric, prompt_text=prompt_text))

    dim_totals: dict[RubricDimensionId, list[int]] = {d: [] for d in _RUBRIC_DIMENSIONS}
    zero_count = 0
    for item in results:
        for dim_id, score in item.scores.scores_by_dimension().items():
            dim_totals[dim_id].append(int(score))
            if score == 0:
                zero_count += 1

    dim_means: dict[RubricDimensionId, float] = {
        dim_id: round(sum(vals) / len(vals), 4) if vals else 0.0 for dim_id, vals in dim_totals.items()
    }
    all_scores = [s for vals in dim_totals.values() for s in vals]
    overall_mean = round(sum(all_scores) / len(all_scores), 4) if all_scores else 0.0

    failures: list[str] = []
    if not results:
        failures.append("No persona transcripts were scored by Layer B judge.")
    if zero_count > loaded_rubric.max_zero_ratings:
        failures.append(
            f"Layer B zero-rating violation: {zero_count} score-0 ratings (allowed <= {loaded_rubric.max_zero_ratings})."
        )
    if overall_mean < loaded_rubric.min_overall_mean:
        failures.append(
            f"Layer B overall mean {overall_mean:.3f} fell below minimum {loaded_rubric.min_overall_mean:.2f}."
        )
    for dim_id, mean_val in dim_means.items():
        if mean_val < loaded_rubric.min_dimension_mean:
            failures.append(
                f"Layer B dimension {dim_id!r} mean {mean_val:.3f} fell below minimum "
                f"{loaded_rubric.min_dimension_mean:.2f}."
            )

    return LayerBReport(
        passed=len(failures) == 0,
        run_sha256=bundle.run_sha256,
        judge_model_id=judge_port.model_id,
        judge_provider=judge_port.provider,
        transcripts_scored=len(results),
        zero_rating_count=zero_count,
        overall_mean=overall_mean,
        dimension_means=dim_means,
        failures=failures,
        results=results,
    )
