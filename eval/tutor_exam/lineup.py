"""Who plays the tutor and who judges. The judge must come from another family, so that no model marks its own."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from agent.adapters.provider_factory import build_fallback_sites
from agent.routing import CallSite, ModelRoutingConfig, ModelSiteConfig, parse_prefixed_site
from eval.tutor_exam.money import Models
from eval.tutor_exam.start import CantStart

DEFAULT_JUDGE = "lithos:zai-org/GLM-5.3"
_JUDGE_LIMITS: dict[str, Any] = {"max_tokens": 6000, "timeout_s": 120.0, "reasoning_effort": "low"}
# Words in a model's name, and the family they give away.
_FAMILIES = {
    "deepseek": "DeepSeek",
    "kimi": "Kimi",
    "moonshot": "Kimi",
    "glm": "GLM",
    "gpt": "OpenAI",
    "openai": "OpenAI",
    "claude": "Claude",
    "gemini": "Google",
    "gemma": "Google",
    "llama": "Llama",
    "qwen": "Qwen",
    "mistral": "Mistral",
    "grok": "Grok",
    "minimax": "MiniMax",
}


def family_of(model: str) -> str:
    """The family a model belongs to, or its own name when it's one we don't know."""
    name = model.lower()
    return next((family for word, family in _FAMILIES.items() if word in name), name.split("/")[0])


@dataclass(frozen=True)
class Lineup:
    """The tutor exactly as the website would set it up, and the judge."""

    tutor: ModelRoutingConfig
    judge: ModelSiteConfig

    @property
    def names(self) -> Models:
        return Models(quick=self.tutor.tutor.model_id, deep=self.tutor.tutor_deep.model_id, judge=self.judge.model_id)

    @property
    def tutor_models(self) -> list[str]:
        """Every model that may write a reply, the ones that step in when another fails included."""
        sites: tuple[CallSite, ...] = ("tutor", "tutor_deep")
        spare = self.tutor.fallback_model
        chains = [build_fallback_sites(self.tutor.for_site(s), fallback_model=spare, call_site=s) for s in sites]
        return list(dict.fromkeys(site.model_id for chain in chains for site in chain))

    @property
    def keys_needed(self) -> dict[str, str]:
        """The name of each key the exam needs, and what it's for."""
        jobs = [("the tutor", self.tutor.tutor), ("the tutor", self.tutor.tutor_deep), ("the judge", self.judge)]
        if self.tutor.fallback_model:
            jobs.append(("the tutor's backup", self.tutor.fallback_model))
        needed: dict[str, list[str]] = {}
        for job, site in jobs:
            if site.api_key_env and job not in needed.setdefault(site.api_key_env, []):
                needed[site.api_key_env].append(job)
        return {name: " and ".join(who) for name, who in needed.items()}

    def judge_config(self, effort: str) -> ModelRoutingConfig:
        """The judge's own setup for the project's model adapter: one model for every job, and no stand-in."""
        site = self.judge.model_copy(update={"reasoning_effort": effort})
        return ModelRoutingConfig(
            tutor=site, tutor_deep=site, check_grading=site, rubric_grading=site, item_generation=site
        )


def choose_lineup(judge: str | None = None) -> Lineup:
    """Read who plays the tutor from the same settings the website reads, and put a judge next to them."""
    try:
        tutor = ModelRoutingConfig.from_env()
    except (ValueError, RuntimeError) as error:
        raise CantStart(f"The tutor's model settings can't be used: {error}") from error
    wanted = judge or DEFAULT_JUDGE
    site = parse_prefixed_site(wanted, limits=_JUDGE_LIMITS, default_model=DEFAULT_JUDGE.partition(":")[2])
    if site is None or site.provider == "offline":
        raise CantStart(f"--judge {wanted} can't be used. Write it as provider:model, such as {DEFAULT_JUDGE}.")
    lineup = Lineup(tutor, site)
    if any(one.provider == "offline" for one in (tutor.tutor, tutor.tutor_deep)):
        raise CantStart(
            "The tutor is set to its offline stand-in. Set TUTOR_MODEL and TUTOR_DEEP_MODEL to live models."
        )
    for model in lineup.tutor_models:
        if family_of(model) == family_of(site.model_id):
            raise CantStart(
                f"The judge {site.model_id} is from the same family as the tutor's {model}. "
                "Pick a judge from another family with --judge."
            )
    return lineup
