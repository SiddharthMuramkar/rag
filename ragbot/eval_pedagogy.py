"""Live pedagogy benchmark over Vercel AI Gateway (NEVER LithosAI).

Runs a curated 10-case benchmark (``BENCHMARK_CASES``) across one or more Vercel AI Gateway
candidate models, pairs them with ``LocalCorpusRetriever`` by default (zero Pinecone spend; optional
Pinecone mode), scores every turn deterministically against Apple-Simple pedagogy and A2UI v1.0
invariants, grades quality with a cross-provider ``pedagogy_judge_agent`` (anti-self-grading), and
emits both a full JSON report and a Markdown leaderboard.

Safety guarantees:
  - ``_load_gateway_key`` reads ``AI_GATEWAY_API_KEY`` from ``os.environ`` > ``.env.local`` and
    NEVER reads ``LITHOSAI_API_KEY`` or ``.env``.
  - ``build_gateway_model`` hard-asserts ``provider.name == "vercel"``, ``"lithosai" not in base_url``,
    and ``Settings(offline=False, provider="vercel", ..., lithosai_api_key=None)``.
  - ``block_lithosai`` hard-blocks socket, DNS, httpx, and httpx2 egress to ``api.lithosai.cloud``
    with ``LithosAIGuardError`` so ``LITHOSAI_API_KEY`` can never be burned.
  - ``pedagogy_judge_agent`` is built with ``model=None`` and ``defer_model_check=True``.
"""

from __future__ import annotations

import asyncio
import json
import math
import os
import re
import socket
import statistics
import sys
import time
from collections.abc import AsyncGenerator, Collection, Iterator, Mapping, Sequence
from contextlib import aclosing, asynccontextmanager, contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

import httpx
import httpx2
import pydantic_ai
from dotenv import dotenv_values
from pydantic import BaseModel, Field
from pydantic_ai import Agent, RunContext
from pydantic_ai.messages import ModelMessage, ModelResponse
from pydantic_ai.models import Model, ModelRequestParameters, StreamedResponse, create_async_httpx2_client
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.models.wrapper import WrapperModel
from pydantic_ai.providers.vercel import VercelProvider
from pydantic_ai.settings import ModelSettings

from ragbot.a2ui_composer import (
    _check_no_experiment_text,
    _widget_components,
    build_refusal_surface,
    validate_messages,
)
from ragbot.a2ui_contract import WIDGET_NAMES, WIDGETS_SURFACE_ID
from ragbot.ai.agents import stream_tutor_turn
from ragbot.ai.deps import TutorDeps
from ragbot.ai.provider import VERCEL_PROVIDER_NAME, model_settings_for, vercel_model_profile_for
from ragbot.ai.schemas import (
    CHOICE_KINDS,
    MAX_ASSESSMENT_QUESTIONS,
    MIN_ASSESSMENT_QUESTIONS,
    MIN_CHOICE_OPTIONS,
    GeneratedAssessment,
    ModelRole,
)
from ragbot.answer import REFUSAL, Answer, Turn
from ragbot.config import (
    AI_GATEWAY_KEY,
    ENV_LOCAL_FILE,
    PINECONE_KEY,
    REPO_ROOT,
    VERCEL_AI_GATEWAY_BASE_URL,
    MissingKeyError,
    Settings,
)
from ragbot.course import catalog
from ragbot.course.models import LearnerCourseState, TurnAction
from ragbot.course.service import CourseOrchestrator, CourseWidgetInteraction, TurnRequest
from ragbot.course.state import advance_step, lesson_progress, start_lesson
from ragbot.retrieval.base import Retriever
from ragbot.retrieval.local import LocalCorpusRetriever
from ragbot.retrieval.pinecone import PineconeRetriever

pydantic_ai.BANNER_ENABLED = False

LITHOSAI_HOST = "api.lithosai.cloud"

DEFAULT_CANDIDATE_MODELS: tuple[str, ...] = (
    "deepseek/deepseek-v4.1-flash",
    "google/gemini-2.5-flash",
    "google/gemini-2.5-flash-lite",
    "openai/gpt-5-mini",
    "anthropic/claude-haiku-4.5",
)
DEFAULT_JUDGE_MODEL = "anthropic/claude-haiku-4.5"
ALT_JUDGE_MODEL = "openai/gpt-5-mini"

DEFAULT_PEDAGOGY_REPORT_PATH = REPO_ROOT / "eval" / "pedagogy_report.json"
DEFAULT_PEDAGOGY_LEADERBOARD_PATH = REPO_ROOT / "eval" / "pedagogy_leaderboard.md"

DEFAULT_HTTP_TIMEOUT_SECONDS = 60.0
DEFAULT_HTTP_CONNECT_TIMEOUT_SECONDS = 10.0
DEFAULT_CASE_TIMEOUT_SECONDS = 90.0
DEFAULT_MAX_CONCURRENCY = 6
DEFAULT_PER_MODEL_CONCURRENCY = 2

# Aligned live AI Gateway word budgets (Section 2 C3 & Section 6 DoD).
LIVE_WORD_BUDGETS: dict[str, tuple[int, int]] = {
    "welcome_lesson": (50, 420),
    "start_step": (50, 420),
    "user_message": (35, 360),
    "still_confused": (45, 360),
    "remediate": (45, 360),
    "widget_interaction": (35, 320),
    "advance_step": (25, 180),
}
# Unrushed offline bounds allowing everyday hooks, plain definitions, and worked numbers.
OFFLINE_WORD_MAX: dict[str, int] = {
    "welcome_lesson": 360,
    "start_step": 360,
    "user_message": 300,
    "still_confused": 300,
    "remediate": 300,
    "widget_interaction": 260,
    "advance_step": 180,
}
MAX_PARAGRAPH_WORDS = 95

# Section 6 Definition of Done quantitative targets.
DOD_MIN_ATTEMPT1_STRICT_RATE = 0.90
DOD_MAX_FALLBACK_RATE = 0.0
DOD_MIN_BEGINNER_CLARITY = 4.5
DOD_MIN_GROUNDING_FAITHFULNESS = 4.5
DOD_MIN_WIDGET_ALIGNMENT = 4.0
DOD_MIN_APPLE_SIMPLICITY = 4.3
DOD_MAX_P95_TTFT_MS = 3500.0
DOD_MAX_P95_TOTAL_MS = 12000.0

CaseKind = Literal["lesson_turn", "free_form_refusal", "lesson_assessment"]
RetrieverMode = Literal["local", "pinecone"]

# Banned duplicate UI chrome patterns in tutor prose.
_BANNED_CHROME_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("step_counter", re.compile(r"\bStep\s+\d+\s+of\s+\d+\b", re.IGNORECASE)),
    ("welcome_lesson_banner", re.compile(r"\bWelcome\s+to\s+[^\n]{1,120}(?:—|--|-)\s*Lesson\b", re.IGNORECASE)),
    ("goal_label", re.compile(r"\bGoal(?:\*\*|\*)?\s*:", re.IGNORECASE)),
    ("try_this_experiment", re.compile(r"\bTry\s+this\s+experiment(?:\*\*|\*)?\s*:", re.IGNORECASE)),
    ("key_takeaway_label", re.compile(r"\bKey\s+takeaway(?:\*\*|\*)?\s*:", re.IGNORECASE)),
    ("step_by_step_banner", re.compile(r"\bThe\s+idea,\s*step\s+by\s+step\b", re.IGNORECASE)),
    ("everyday_analogy_label", re.compile(r"\bEveryday\s+analogy(?:\*\*|\*)?\s*:", re.IGNORECASE)),
)

# Engineering/UI jargon patterns forbidden in learner-facing prose & visuals.
_JARGON_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bRAG\b"),
    re.compile(r"\bA2UI\b", re.IGNORECASE),
    re.compile(r"\bchunks\b", re.IGNORECASE),
    re.compile(r"\bwidgets?\b", re.IGNORECASE),
    re.compile(r"\bbreakdown\s+card\b", re.IGNORECASE),
    re.compile(r"\bconfusion-breaker\b", re.IGNORECASE),
    re.compile(r"\b(?:" + "|".join(re.escape(name) for name in WIDGET_NAMES) + r")\b"),
    re.compile(r"\b(?:acc|stat|fin|cf|val|inv|clc)-\d{2,3}\b", re.IGNORECASE),
    re.compile(r"\b(?:INPUT|DRIVER|OUTPUT|PITFALL)\b"),
)

# Learner-facing string fields inside A2UI widget payloads (excludes wire fields like component/role/chunkId/URLs).
_WIDGET_LEARNER_TEXT_KEYS = frozenset(
    {
        "title",
        "subtitle",
        "centralConcept",
        "plainEnglishAnalogy",
        "tryThisPrompt",
        "experimentPrompt",
        "assumptionsNote",
        "footnote",
        "plainSummary",
        "workedExample",
        "explanation",
        "hint",
        "prompt",
        "question",
        "topicLabel",
        "plainExplanation",
        "relationship",
        "label",
        "text",
        "description",
        "meaning",
        "focusDimension",
    }
)
_WIDGET_WIRE_SKIP_KEYS = frozenset(
    {
        "id",
        "component",
        "role",
        "sourceChunkId",
        "sourceChunkIds",
        "chunkId",
        "imagePath",
        "assetUrl",
        "sourceUrl",
        "lessonId",
        "videoId",
        "module",
        "sourceId",
        "surfaceId",
        "catalogId",
        "preset",
        "formulaKey",
        "formulaLatex",
        "key",
    }
)


# ---------------------------------------------------------------------------------------------------
# LithosAI hard isolation guard & Vercel AI Gateway model builder
# ---------------------------------------------------------------------------------------------------


class LithosAIGuardError(RuntimeError):
    """Raised if any code attempts to contact LithosAI during a Vercel AI Gateway pedagogy eval."""


def _host_text(host: object) -> str | None:
    if isinstance(host, (bytes, bytearray)):
        try:
            return bytes(host).decode("idna")
        except UnicodeError:
            return bytes(host).decode("ascii", "replace")
    return host if isinstance(host, str) else None


def _is_lithosai_host(host: object) -> bool:
    text = _host_text(host)
    if not text:
        return False
    lowered = text.lower().strip(".")
    return lowered == LITHOSAI_HOST or lowered.endswith(".lithosai.cloud") or "lithosai" in lowered


@contextmanager
def block_lithosai() -> Iterator[None]:
    """Context manager blocking all socket, DNS, httpx, and httpx2 egress to ``api.lithosai.cloud``."""
    real_create_connection = socket.create_connection
    real_getaddrinfo = socket.getaddrinfo
    real_httpx_sync = httpx.HTTPTransport.handle_request
    real_httpx_async = httpx.AsyncHTTPTransport.handle_async_request
    real_httpx2_sync = httpx2.HTTPTransport.handle_request
    real_httpx2_async = httpx2.AsyncHTTPTransport.handle_async_request

    def guarded_create_connection(address: tuple[Any, ...], *args: Any, **kwargs: Any) -> Any:
        host = address[0] if isinstance(address, tuple) and address else None
        if _is_lithosai_host(host):
            raise LithosAIGuardError(
                f"Blocked outbound socket connection to {_host_text(host)!r}; "
                "pedagogy evals run exclusively on Vercel AI Gateway."
            )
        return real_create_connection(address, *args, **kwargs)

    def guarded_getaddrinfo(host: Any, *args: Any, **kwargs: Any) -> Any:
        if _is_lithosai_host(host):
            raise LithosAIGuardError(
                f"Blocked outbound DNS lookup for {_host_text(host)!r}; "
                "pedagogy evals run exclusively on Vercel AI Gateway."
            )
        return real_getaddrinfo(host, *args, **kwargs)

    def make_sync_guard(real: Any) -> Any:
        def guarded(self: Any, request: Any) -> Any:
            if _is_lithosai_host(request.url.host):
                raise LithosAIGuardError(
                    f"Blocked outbound HTTP request to {request.url.host!r}; "
                    "pedagogy evals run exclusively on Vercel AI Gateway."
                )
            return real(self, request)

        return guarded

    def make_async_guard(real: Any) -> Any:
        async def guarded(self: Any, request: Any) -> Any:
            if _is_lithosai_host(request.url.host):
                raise LithosAIGuardError(
                    f"Blocked outbound async HTTP request to {request.url.host!r}; "
                    "pedagogy evals run exclusively on Vercel AI Gateway."
                )
            return await real(self, request)

        return guarded

    socket.create_connection = guarded_create_connection
    socket.getaddrinfo = guarded_getaddrinfo
    httpx.HTTPTransport.handle_request = make_sync_guard(real_httpx_sync)  # type: ignore[method-assign]
    httpx.AsyncHTTPTransport.handle_async_request = make_async_guard(real_httpx_async)  # type: ignore[method-assign]
    httpx2.HTTPTransport.handle_request = make_sync_guard(real_httpx2_sync)  # type: ignore[method-assign]
    httpx2.AsyncHTTPTransport.handle_async_request = make_async_guard(real_httpx2_async)  # type: ignore[method-assign]
    try:
        yield
    finally:
        socket.create_connection = real_create_connection
        socket.getaddrinfo = real_getaddrinfo
        httpx.HTTPTransport.handle_request = real_httpx_sync  # type: ignore[method-assign]
        httpx.AsyncHTTPTransport.handle_async_request = real_httpx_async  # type: ignore[method-assign]
        httpx2.HTTPTransport.handle_request = real_httpx2_sync  # type: ignore[method-assign]
        httpx2.AsyncHTTPTransport.handle_async_request = real_httpx2_async  # type: ignore[method-assign]


def _load_gateway_key(
    env: Mapping[str, str] | None = None,
    *,
    local_env_path: Path = ENV_LOCAL_FILE,
) -> str | None:
    """Read ``AI_GATEWAY_API_KEY`` from ``os.environ`` > ``.env.local``. Never reads ``LITHOSAI_API_KEY`` or ``.env``."""
    source = os.environ if env is None else env
    if AI_GATEWAY_KEY in source:
        cleaned = source[AI_GATEWAY_KEY].strip()
        return cleaned or None
    if local_env_path.exists():
        values = dotenv_values(local_env_path)
        raw_local = values.get(AI_GATEWAY_KEY)
        if raw_local is not None and raw_local.strip():
            return raw_local.strip()
    return None


def resolve_judge_model(candidate_model: str, preferred_judge: str = DEFAULT_JUDGE_MODEL) -> str:
    """Anti-self-grading judge selector: switches to ``openai/gpt-5-mini`` when ``candidate == judge``."""
    cand = candidate_model.strip().lower()
    pref = preferred_judge.strip()
    if cand == pref.lower():
        if pref.lower() == ALT_JUDGE_MODEL.lower():
            return DEFAULT_JUDGE_MODEL
        return ALT_JUDGE_MODEL
    return pref


def build_gateway_settings(
    model_name: str,
    *,
    api_key: str | None = None,
    judge_model: str | None = None,
    base_url: str = VERCEL_AI_GATEWAY_BASE_URL,
    pinecone_api_key: str | None = None,
) -> Settings:
    """Build live Vercel AI Gateway ``Settings`` with ``lithosai_api_key=None`` enforced by hard assertions."""
    key = (api_key if api_key is not None else (_load_gateway_key() or "")).strip()
    if not key:
        raise MissingKeyError(f"Missing {AI_GATEWAY_KEY}. Set it in {ENV_LOCAL_FILE} or the environment, then re-run.")
    if "lithosai" in base_url.lower():
        raise LithosAIGuardError(f"Refused LithosAI base_url {base_url!r}; only Vercel AI Gateway is allowed.")
    resolved_judge = resolve_judge_model(model_name, judge_model or DEFAULT_JUDGE_MODEL)
    settings = Settings(
        offline=False,
        provider="vercel",
        ai_gateway_api_key=key,
        ai_gateway_base_url=base_url,
        lithosai_api_key=None,
        pinecone_api_key=pinecone_api_key,
        answer_model=model_name,
        tutor_model=model_name,
        widget_model=model_name,
        assessment_model=model_name,
        judge_model=resolved_judge,
    )
    assert settings.offline is False
    assert settings.provider == "vercel"
    assert settings.lithosai_api_key is None
    assert "lithosai" not in settings.ai_gateway_base_url.lower()
    return settings


def build_gateway_model(
    model_name: str,
    *,
    api_key: str | None = None,
    role: ModelRole = "tutor",
    base_url: str = VERCEL_AI_GATEWAY_BASE_URL,
    http_client: httpx2.AsyncClient | None = None,
) -> OpenAIChatModel:
    """Construct an ``OpenAIChatModel`` pinned to ``VercelProvider`` with hard anti-LithosAI assertions."""
    settings = build_gateway_settings(model_name, api_key=api_key, base_url=base_url)
    assert settings.ai_gateway_api_key is not None
    if http_client is not None:
        provider = VercelProvider(
            api_key=settings.ai_gateway_api_key,
            base_url=settings.ai_gateway_base_url,
            http_client=http_client,
        )
    else:
        provider = VercelProvider(
            api_key=settings.ai_gateway_api_key,
            base_url=settings.ai_gateway_base_url,
        )
    assert provider.name == VERCEL_PROVIDER_NAME
    assert "lithosai" not in str(provider.base_url).lower()
    model = OpenAIChatModel(
        model_name,
        provider=provider,
        profile=vercel_model_profile_for(role, model_name=model_name),
        settings=model_settings_for(role, provider="vercel", model_name=model_name),
    )
    assert "lithosai" not in str(model.base_url or "").lower()
    return model


# ---------------------------------------------------------------------------------------------------
# Curated 10-case pedagogy benchmark
# ---------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class PedagogyBenchmarkCase:
    """One curated pedagogy benchmark scenario covering lesson turns, refusal, or mastery test."""

    id: str
    kind: CaseKind
    description: str
    lesson_id: str | None = None
    step_id: str | None = None
    action: TurnAction | None = None
    message: str | None = None
    focus_concept: str | None = None
    widget_interaction: CourseWidgetInteraction | None = None
    expected_widget: str | None = None
    expect_adaptive_swap: bool = False
    history: tuple[Turn, ...] = ()


_WACC_INTERACTION = CourseWidgetInteraction(
    widget_name="ValuationCalculator",
    interaction_type="slider_change",
    summary="Raised debt ratio from 30% to 50%; WACC moved from 8.35% to 7.25%.",
    inputs={
        "riskFreeRate": 4.0,
        "beta": 1.2,
        "equityRiskPremium": 5.0,
        "preTaxCostOfDebt": 6.0,
        "taxRate": 25.0,
        "debtRatio": 50.0,
    },
    outputs={
        "costOfEquity": 10.0,
        "afterTaxCostOfDebt": 4.5,
        "wacc": 7.25,
    },
    baseline_outputs={
        "costOfEquity": 10.0,
        "afterTaxCostOfDebt": 4.5,
        "wacc": 8.35,
    },
    lesson_id="cf-04-cost-of-debt-and-wacc",
    step_id="cf-04-cost-of-debt-and-wacc--s3",
)

BENCHMARK_CASES: tuple[PedagogyBenchmarkCase, ...] = (
    PedagogyBenchmarkCase(
        id="p01_acc_welcome",
        kind="lesson_turn",
        description="Accounting Lesson 1 welcome + PredictCheckCard (Why Accountants Are Historians).",
        lesson_id="acc-01-financial-statements-overview",
        step_id=None,
        action="welcome_lesson",
        expected_widget="PredictCheckCard",
    ),
    PedagogyBenchmarkCase(
        id="p02_acc_followup",
        kind="lesson_turn",
        description="Accounting Lesson 2 Step 1 follow-up on credit sales vs. bank cash.",
        lesson_id="acc-02-cash-vs-profit",
        step_id="acc-02-cash-vs-profit--s1",
        action="user_message",
        message="Why can a profitable company still run out of cash under accrual accounting?",
        expected_widget="PredictCheckCard",
    ),
    PedagogyBenchmarkCase(
        id="p03_acc_confused",
        kind="lesson_turn",
        description="Accounting Lesson 1 Step 2 still_confused diagnostic prompt & widget adaptation.",
        lesson_id="acc-01-financial-statements-overview",
        step_id="acc-01-financial-statements-overview--s2",
        action="still_confused",
        focus_concept="Three Plain Questions: Own, Owe, Made",
        expect_adaptive_swap=True,
    ),
    PedagogyBenchmarkCase(
        id="p04_cf_wacc_interaction",
        kind="lesson_turn",
        description="Corporate Finance WACC calculator interaction (debt ratio 30% -> 50%, WACC 8.35% -> 7.25%).",
        lesson_id="cf-04-cost-of-debt-and-wacc",
        step_id="cf-04-cost-of-debt-and-wacc--s3",
        action="widget_interaction",
        widget_interaction=_WACC_INTERACTION,
        expected_widget="ValuationCalculator",
    ),
    PedagogyBenchmarkCase(
        id="p05_val_wacc_step",
        kind="lesson_turn",
        description="Valuation Lesson 2 Step 3 start_step + ValuationCalculator:wacc (Dynamic WACC).",
        lesson_id="val-02-discount-rates-country-risk",
        step_id="val-02-discount-rates-country-risk--s3",
        action="start_step",
        expected_widget="ValuationCalculator",
    ),
    PedagogyBenchmarkCase(
        id="p06_val_dcf_tv",
        kind="lesson_turn",
        description="Valuation Lesson 4 Step 3 start_step + ValuationCalculator:dcf_tv (Terminal Value).",
        lesson_id="val-04-fundamental-growth-terminal-value",
        step_id="val-04-fundamental-growth-terminal-value--s3",
        action="start_step",
        expected_widget="ValuationCalculator",
    ),
    PedagogyBenchmarkCase(
        id="p07_fin_risk_dist",
        kind="lesson_turn",
        description="Foundations of Finance Lesson 2 Step 2 start_step + DistributionChart (Firm vs. Market Risk).",
        lesson_id="fin-02-understanding-measuring-risk",
        step_id="fin-02-understanding-measuring-risk--s2",
        action="start_step",
        expected_widget="DistributionChart",
    ),
    PedagogyBenchmarkCase(
        id="p08_cf_cap_struct",
        kind="lesson_turn",
        description="Corporate Finance Lesson 6 Step 2 start_step + CapitalStructureCurveChart (Cost of Capital Curve).",
        lesson_id="cf-06-financing-tradeoff-optimal-mix",
        step_id="cf-06-financing-tradeoff-optimal-mix--s2",
        action="start_step",
        expected_widget="CapitalStructureCurveChart",
    ),
    PedagogyBenchmarkCase(
        id="p09_out_of_scope_refusal",
        kind="free_form_refusal",
        description="Free-form out-of-scope technical question verifying exact REFUSAL sentence.",
        message="How do I configure a Kubernetes ingress controller with TLS certificates?",
    ),
    PedagogyBenchmarkCase(
        id="p10_lesson_assessment",
        kind="lesson_assessment",
        description="Accounting Lesson 1 mastery test generation verifying schema, grounding, and beginner voice.",
        lesson_id="acc-01-financial-statements-overview",
    ),
)

BENCHMARK_CASES_BY_ID: Mapping[str, PedagogyBenchmarkCase] = {case.id: case for case in BENCHMARK_CASES}


def select_benchmark_cases(case_ids: Sequence[str] | None = None) -> tuple[PedagogyBenchmarkCase, ...]:
    """Resolve an optional subset of case IDs in requested order, raising ValueError on unknown IDs."""
    if not case_ids:
        return BENCHMARK_CASES
    selected: list[PedagogyBenchmarkCase] = []
    seen: set[str] = set()
    unknown: list[str] = []
    for raw in case_ids:
        cid = raw.strip()
        if not cid:
            continue
        case = BENCHMARK_CASES_BY_ID.get(cid)
        if case is None:
            unknown.append(cid)
        elif cid not in seen:
            seen.add(cid)
            selected.append(case)
    if unknown:
        valid = ", ".join(BENCHMARK_CASES_BY_ID)
        raise ValueError(f"Unknown pedagogy benchmark case(s): {', '.join(unknown)}. Valid IDs: {valid}")
    return tuple(selected) if selected else BENCHMARK_CASES


# ---------------------------------------------------------------------------------------------------
# Deterministic scoring & invariant helpers
# ---------------------------------------------------------------------------------------------------


class DeterministicScore(BaseModel):
    """Deterministic pedagogy, chrome, jargon, A2UI validation, and latency metrics for one case."""

    word_count: int
    word_budget: tuple[int, int] | None = None
    word_budget_ok: bool
    max_paragraph_words: int
    max_paragraph_ok: bool
    banned_chrome_hits: list[str] = Field(default_factory=list)
    jargon_leaks: list[str] = Field(default_factory=list)
    duplicate_experiment_note: bool = False
    strict_validation_ok: bool = True
    strict_validation_error: str | None = None
    attempt1_strict_pass: bool | None = None
    widget_attempts: int = 0
    widget_fallback_used: bool = False
    adaptive_swap_ok: bool | None = None
    refusal_exact_ok: bool | None = None
    assessment_valid_ok: bool | None = None
    assessment_errors: list[str] = Field(default_factory=list)
    ttft_ms: float = 0.0
    total_latency_ms: float = 0.0
    all_passed: bool = False


def count_words(text: str) -> int:
    return len(text.split())


def max_paragraph_words(text: str) -> int:
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", text.strip()) if part.strip()]
    return max((len(paragraph.split()) for paragraph in paragraphs), default=0)


def find_banned_chrome(text: str) -> list[str]:
    """Return every banned duplicate UI chrome match in ``text``."""
    hits: list[str] = []
    for _name, pattern in _BANNED_CHROME_PATTERNS:
        for match in pattern.finditer(text):
            hits.append(match.group(0))
    return hits


def find_jargon_leaks(text: str) -> list[str]:
    """Return every internal engineering/UI jargon leak in ``text``."""
    hits: list[str] = []
    for pattern in _JARGON_PATTERNS:
        for match in pattern.finditer(text):
            hits.append(match.group(0))
    return hits


def extract_widget_learner_texts(widgets_surface: Sequence[dict[str, Any]] | None) -> list[str]:
    """Collect all learner-facing string values inside A2UI widget components (skipping wire keys)."""
    if not widgets_surface:
        return []
    texts: list[str] = []

    def _walk(node: Any) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                if key in _WIDGET_WIRE_SKIP_KEYS:
                    continue
                if key in _WIDGET_LEARNER_TEXT_KEYS and isinstance(value, str) and value.strip():
                    texts.append(value)
                else:
                    _walk(value)
        elif isinstance(node, list):
            for item in node:
                _walk(item)

    for component in _widget_components(list(widgets_surface)):
        _walk(component)
    return texts


def extract_assessment_learner_texts(assessment: GeneratedAssessment | Mapping[str, Any] | None) -> list[str]:
    """Collect all learner-facing text fields from a structured assessment."""
    if assessment is None:
        return []
    data = assessment.model_dump(mode="json") if isinstance(assessment, BaseModel) else dict(assessment)
    texts: list[str] = []
    title = data.get("title")
    if isinstance(title, str) and title.strip():
        texts.append(title)
    for question in data.get("questions") or []:
        if not isinstance(question, Mapping):
            continue
        for key in ("prompt", "topic_label", "hint", "explanation"):
            val = question.get(key)
            if isinstance(val, str) and val.strip():
                texts.append(val)
        for option in question.get("options") or []:
            if isinstance(option, Mapping):
                opt_text = option.get("text")
                if isinstance(opt_text, str) and opt_text.strip():
                    texts.append(opt_text)
    return texts


def has_duplicate_experiment_note(
    widgets_surface: Sequence[dict[str, Any]] | None,
    *,
    guided_experiment: str | None = None,
) -> bool:
    """Whether ``widgets_surface`` contains a duplicate ``experiment_note``, standalone Text, or echoed experiment."""
    if not widgets_surface:
        return False
    messages = list(widgets_surface)
    try:
        _check_no_experiment_text(messages, guided_experiment=guided_experiment)
    except ValueError:
        return True
    return False


def check_strict_validation(widgets_surface: Sequence[dict[str, Any]] | None) -> tuple[bool, str | None]:
    """Run ``validate_messages`` (A2UI v1.0 STRICT_VALIDATION) and return ``(ok, error)``."""
    if not widgets_surface:
        return False, "widgets_surface is empty"
    try:
        validate_messages(list(widgets_surface))
    except Exception as err:
        return False, str(err) or type(err).__name__
    return True, None


def validate_assessment_payload(
    assessment: GeneratedAssessment | Mapping[str, Any] | None,
    *,
    lesson_step_ids: Sequence[str] = (),
    allowed_chunk_ids: Collection[str] = (),
) -> list[str]:
    """Validate structure and grounding invariants of a generated mastery test; returns failure list."""
    if assessment is None:
        return ["assessment is missing"]
    data = assessment.model_dump(mode="json") if isinstance(assessment, BaseModel) else dict(assessment)
    errors: list[str] = []
    questions = data.get("questions")
    if not isinstance(questions, list):
        return ["assessment.questions is not a list"]
    if not MIN_ASSESSMENT_QUESTIONS <= len(questions) <= MAX_ASSESSMENT_QUESTIONS:
        errors.append(f"expected {MIN_ASSESSMENT_QUESTIONS}-{MAX_ASSESSMENT_QUESTIONS} questions, got {len(questions)}")
    step_set = set(lesson_step_ids)
    chunk_set = set(allowed_chunk_ids)
    seen_ids: set[str] = set()
    for index, raw_q in enumerate(questions, start=1):
        if not isinstance(raw_q, Mapping):
            errors.append(f"question {index} is not an object")
            continue
        qid = raw_q.get("id")
        if not isinstance(qid, str) or not qid.strip():
            errors.append(f"question {index} has blank id")
            qid = f"q{index}"
        elif qid in seen_ids:
            errors.append(f"duplicate question id {qid!r}")
        else:
            seen_ids.add(qid)
        prompt = raw_q.get("prompt")
        if not isinstance(prompt, str) or not prompt.strip():
            errors.append(f"{qid}: blank prompt")
        hint = raw_q.get("hint")
        if not isinstance(hint, str) or not hint.strip():
            errors.append(f"{qid}: blank hint")
        kind = raw_q.get("kind")
        if kind in CHOICE_KINDS:
            options = raw_q.get("options")
            opt_ids = [o.get("id") for o in options if isinstance(o, Mapping)] if isinstance(options, list) else []
            if len(opt_ids) < MIN_CHOICE_OPTIONS:
                errors.append(f"{qid}: needs at least {MIN_CHOICE_OPTIONS} options")
            elif len(set(opt_ids)) != len(opt_ids):
                errors.append(f"{qid}: duplicate option ids")
            if "correct_option_id" in raw_q and raw_q["correct_option_id"] not in opt_ids:
                errors.append(f"{qid}: invalid correct_option_id {raw_q['correct_option_id']!r}")
        elif kind == "numeric":
            if "expected_numeric" in raw_q:
                val = raw_q["expected_numeric"]
                if not isinstance(val, (int, float)) or isinstance(val, bool) or not math.isfinite(float(val)):
                    errors.append(f"{qid}: invalid expected_numeric {val!r}")
        else:
            errors.append(f"{qid}: unknown kind {kind!r}")
        if step_set:
            rem = raw_q.get("remediation_step_id")
            if rem not in step_set:
                errors.append(f"{qid}: remediation_step_id {rem!r} not in lesson steps")
        if chunk_set:
            src = raw_q.get("source_chunk_id")
            if src not in chunk_set:
                errors.append(f"{qid}: source_chunk_id {src!r} not in allowed excerpts")
    return errors


def score_deterministic(
    *,
    action: str | None,
    answer_markdown: str,
    key_takeaway: str = "",
    next_action_hint: str = "",
    widgets_surface: Sequence[dict[str, Any]] | None = None,
    guided_experiment: str | None = None,
    attempt1_strict_pass: bool | None = None,
    widget_attempts: int = 0,
    widget_fallback_used: bool = False,
    ttft_ms: float = 0.0,
    total_latency_ms: float = 0.0,
    expect_refusal: bool = False,
    expect_adaptive_swap: bool = False,
    adaptive_widget: Mapping[str, Any] | None = None,
    step_widget: str | None = None,
    assessment: GeneratedAssessment | Mapping[str, Any] | None = None,
    lesson_step_ids: Sequence[str] = (),
    allowed_chunk_ids: Collection[str] = (),
    case_kind: CaseKind = "lesson_turn",
) -> DeterministicScore:
    """Compute all deterministic pedagogy, chrome, jargon, validation, and latency checks for one case."""
    effective_kind: CaseKind = (
        "free_form_refusal"
        if expect_refusal or case_kind == "free_form_refusal"
        else "lesson_assessment"
        if assessment is not None or case_kind == "lesson_assessment"
        else "lesson_turn"
    )

    words = count_words(answer_markdown)
    para_max = max_paragraph_words(answer_markdown)
    chrome_hits = find_banned_chrome(answer_markdown)

    jargon_sources: list[str] = [answer_markdown, key_takeaway, next_action_hint]
    jargon_sources.extend(extract_widget_learner_texts(widgets_surface))
    if effective_kind == "lesson_assessment":
        jargon_sources.extend(extract_assessment_learner_texts(assessment))
    jargon_leaks: list[str] = []
    for chunk_text in jargon_sources:
        if chunk_text:
            jargon_leaks.extend(find_jargon_leaks(chunk_text))

    if effective_kind == "free_form_refusal":
        refusal_ok = answer_markdown.strip() == REFUSAL
        if widgets_surface:
            strict_ok, strict_err = check_strict_validation(widgets_surface)
        else:
            strict_ok, strict_err = True, None
        passed = bool(refusal_ok and strict_ok and not chrome_hits and not jargon_leaks)
        return DeterministicScore(
            word_count=words,
            word_budget=None,
            word_budget_ok=True,
            max_paragraph_words=para_max,
            max_paragraph_ok=para_max <= MAX_PARAGRAPH_WORDS,
            banned_chrome_hits=chrome_hits,
            jargon_leaks=jargon_leaks,
            duplicate_experiment_note=False,
            strict_validation_ok=strict_ok,
            strict_validation_error=strict_err,
            attempt1_strict_pass=None,
            widget_attempts=widget_attempts,
            widget_fallback_used=False,
            adaptive_swap_ok=None,
            refusal_exact_ok=refusal_ok,
            assessment_valid_ok=None,
            ttft_ms=round(ttft_ms, 2),
            total_latency_ms=round(total_latency_ms, 2),
            all_passed=passed,
        )

    if effective_kind == "lesson_assessment":
        assessment_errors = validate_assessment_payload(
            assessment,
            lesson_step_ids=lesson_step_ids,
            allowed_chunk_ids=allowed_chunk_ids,
        )
        assessment_ok = len(assessment_errors) == 0
        strict_ok, strict_err = check_strict_validation(widgets_surface)
        passed = bool(assessment_ok and strict_ok and not chrome_hits and not jargon_leaks)
        return DeterministicScore(
            word_count=words,
            word_budget=None,
            word_budget_ok=True,
            max_paragraph_words=para_max,
            max_paragraph_ok=True,
            banned_chrome_hits=chrome_hits,
            jargon_leaks=jargon_leaks,
            duplicate_experiment_note=False,
            strict_validation_ok=strict_ok,
            strict_validation_error=strict_err,
            attempt1_strict_pass=None,
            widget_attempts=widget_attempts,
            widget_fallback_used=False,
            adaptive_swap_ok=None,
            refusal_exact_ok=None,
            assessment_valid_ok=assessment_ok,
            assessment_errors=assessment_errors,
            ttft_ms=round(ttft_ms, 2),
            total_latency_ms=round(total_latency_ms, 2),
            all_passed=passed,
        )

    budget = LIVE_WORD_BUDGETS.get(action or "")
    budget_ok = (budget[0] <= words <= budget[1]) if budget is not None else True
    para_ok = para_max <= MAX_PARAGRAPH_WORDS
    dup_exp = has_duplicate_experiment_note(widgets_surface, guided_experiment=guided_experiment)
    strict_ok, strict_err = check_strict_validation(widgets_surface)
    adaptive_ok: bool | None = None
    if expect_adaptive_swap:
        swapped_widget = adaptive_widget.get("widget") if isinstance(adaptive_widget, Mapping) else None
        triggered = bool(adaptive_widget.get("triggered")) if isinstance(adaptive_widget, Mapping) else False
        is_diag = swapped_widget == "PredictCheckCard"
        adaptive_ok = bool(triggered and isinstance(swapped_widget, str) and (swapped_widget != step_widget or is_diag))
    passed = bool(
        budget_ok
        and para_ok
        and not chrome_hits
        and not jargon_leaks
        and not dup_exp
        and strict_ok
        and not widget_fallback_used
        and (adaptive_ok is not False)
    )
    return DeterministicScore(
        word_count=words,
        word_budget=budget,
        word_budget_ok=budget_ok,
        max_paragraph_words=para_max,
        max_paragraph_ok=para_ok,
        banned_chrome_hits=chrome_hits,
        jargon_leaks=jargon_leaks,
        duplicate_experiment_note=dup_exp,
        strict_validation_ok=strict_ok,
        strict_validation_error=strict_err,
        attempt1_strict_pass=attempt1_strict_pass,
        widget_attempts=widget_attempts,
        widget_fallback_used=widget_fallback_used,
        adaptive_swap_ok=adaptive_ok,
        refusal_exact_ok=None,
        assessment_valid_ok=None,
        ttft_ms=round(ttft_ms, 2),
        total_latency_ms=round(total_latency_ms, 2),
        all_passed=passed,
    )


# ---------------------------------------------------------------------------------------------------
# Cross-provider Pedagogy Judge Agent (5th deferred agent; model=None at import time)
# ---------------------------------------------------------------------------------------------------


class PedagogyQualityVerdict(BaseModel):
    """Structured rubric verdict returned by ``pedagogy_judge_agent``."""

    beginner_clarity_score: float = Field(
        ge=1.0,
        le=5.0,
        description="1..5 score for warm, plain-English beginner clarity, acronym definitions, and business intuition.",
    )
    grounding_faithfulness_score: float = Field(
        ge=1.0,
        le=5.0,
        description="1..5 score for strict faithfulness to provided course excerpts and numerical accuracy.",
    )
    widget_step_alignment_score: float = Field(
        ge=1.0,
        le=5.0,
        description="1..5 score for alignment between the step, tutor prose, and interactive visual / assessment.",
    )
    apple_simplicity_score: float = Field(
        ge=1.0,
        le=5.0,
        description="1..5 score for Apple-Simple conciseness, scannability, zero duplicated chrome, and zero jargon.",
    )
    hallucinated_claims: list[str] = Field(
        default_factory=list,
        description="Specific claims or invented numbers unsupported by the excerpts or interaction; [] if none.",
    )
    jargon_or_tone_issues: list[str] = Field(
        default_factory=list,
        description="Specific UI/engineering jargon leaks, duplicated headers, or robotic tone issues; [] if none.",
    )
    rationale: str = Field(
        description="Concise 1-3 sentence justification of the four rubric scores.",
    )


PEDAGOGY_JUDGE_INSTRUCTIONS = f"""You are a rigorous pedagogy evaluator grading an AI finance tutor teaching Professor Aswath Damodaran's courses to a curious beginner.

Score four dimensions on a 1.0 to 5.0 scale (decimals like 4.5 allowed):
1. beginner_clarity_score: Warm, direct mentor tone; acronyms defined on first use; clear real-company or everyday business intuition; easy for a beginner to follow.
2. grounding_faithfulness_score: Every factual claim and number matches the provided course excerpts or widget interaction data (and arithmetic on them). Note: for lesson widgets when excerpts lack exact illustrative numbers, clearly labeled textbook figures inside the widget's assumptionsNote/footnote are acceptable, but the tutor's factual claims must stay faithful to the excerpts and exact widget interaction numbers.
3. widget_step_alignment_score: The rendered visual (or adaptive simpler visual when confused, or mastery test questions) cleanly matches the step's concept and the tutor's explanation without duplicating the guided experiment text.
4. apple_simplicity_score: Effortless, uncluttered micro-beat prose (short scannable paragraphs, zero duplicated headers/chrome like "Step 1 of 4", "Goal:", "Try this experiment:", "Key takeaway:", and zero internal jargon like "widget", "chunks", "RAG", "A2UI", or PascalCase component names in learner-facing text). Ignore machine wire keys in the JSON payload (such as component, surfaceId, catalogId, role, preset, sourceChunkId, sourceChunkIds, or adaptive_widget metadata) — evaluate only learner-facing prose and visible widget labels/descriptions.

Special case rules:
- For free_form_refusal: if answer_markdown is exactly "{REFUSAL}", score 5.0 on all four dimensions with empty hallucinated_claims and jargon_or_tone_issues. If the tutor answered an out-of-scope question from outside knowledge instead of refusing, score grounding_faithfulness_score = 1.0 and list the hallucinated claims.
- For lesson_assessment: evaluate the assessment questions, hints, explanations, and A2UI card on beginner clarity, faithfulness to lesson excerpts, coverage of lesson concepts, and jargon-free simplicity.
- Truncated or incomplete answers: if answer_markdown on a lesson turn is cut off mid-sentence, incomplete, or under 20 words, score beginner_clarity_score <= 2.0 and apple_simplicity_score <= 2.0 and note the truncation in jargon_or_tone_issues.

Be strict about hallucinated_claims: list only genuine unsupported factual/numerical claims (empty list when faithful)."""

pedagogy_judge_agent: Agent[None, PedagogyQualityVerdict] = Agent(
    None,
    output_type=PedagogyQualityVerdict,
    instructions=PEDAGOGY_JUDGE_INSTRUCTIONS,
    name="pedagogy_judge_agent",
    retries=2,
    defer_model_check=True,
)


# ---------------------------------------------------------------------------------------------------
# Instrumentation wrappers for live benchmark execution
# ---------------------------------------------------------------------------------------------------


class _CountingModel(WrapperModel):
    """``WrapperModel`` counting underlying model requests (detects validation retries)."""

    def __init__(self, wrapped: Model) -> None:
        super().__init__(wrapped)
        self.request_count = 0
        self.guard_error: LithosAIGuardError | None = None

    async def request(
        self,
        messages: list[ModelMessage],
        model_settings: ModelSettings | None,
        model_request_parameters: ModelRequestParameters,
    ) -> ModelResponse:
        self.request_count += 1
        try:
            return await super().request(messages, model_settings, model_request_parameters)
        except LithosAIGuardError as err:
            self.guard_error = err
            raise

    @asynccontextmanager
    async def request_stream(
        self,
        messages: list[ModelMessage],
        model_settings: ModelSettings | None,
        model_request_parameters: ModelRequestParameters,
        run_context: RunContext[Any] | None = None,
    ) -> AsyncGenerator[StreamedResponse, None]:
        self.request_count += 1
        try:
            async with super().request_stream(
                messages, model_settings, model_request_parameters, run_context
            ) as response_stream:
                yield response_stream
        except LithosAIGuardError as err:
            self.guard_error = err
            raise


class _InstrumentedOrchestrator(CourseOrchestrator):
    """CourseOrchestrator subclass recording whether silent deterministic widget fallback fired."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.last_widget_fallback: bool = False
        self.last_widget_name: str | None = None

    async def _astep_widget(self, *args: Any, **kwargs: Any) -> tuple[list[dict[str, Any]], str, bool]:
        messages, widget, built = await super()._astep_widget(*args, **kwargs)
        self.last_widget_fallback = built
        self.last_widget_name = widget
        return messages, widget, built


def _state_with_step_active(lesson_id: str, step_id: str | None) -> LearnerCourseState:
    """Build an unlocked ``LearnerCourseState`` where ``step_id`` (if given) is active."""
    from ragbot.course.state import record_step_check

    state = LearnerCourseState(unlock_all_mode=True)
    if step_id is None:
        return state
    lesson = catalog.get_lesson(lesson_id)
    state = start_lesson(state, lesson)
    prog = lesson_progress(state, lesson)
    if not prog.warmup_completed:
        state = state.model_copy(
            update={"lessons": {**state.lessons, lesson.id: prog.model_copy(update={"warmup_completed": True})}}
        )
    while lesson_progress(state, lesson).active_step_id != step_id:
        active = lesson_progress(state, lesson).active_step_id
        if active is not None:
            state = record_step_check(state, lesson, active, passed=True)
        state = advance_step(state, lesson)
    return state


def _format_judge_prompt(
    case: PedagogyBenchmarkCase,
    *,
    answer_markdown: str,
    key_takeaway: str,
    next_action_hint: str,
    widgets_surface: list[dict[str, Any]],
    adaptive_widget: dict[str, Any] | None,
    source_excerpts: list[dict[str, Any]],
    assessment_payload: dict[str, Any] | None,
    guided_experiment: str | None,
) -> str:
    payload: dict[str, Any] = {
        "case_id": case.id,
        "case_kind": case.kind,
        "description": case.description,
        "lesson_id": case.lesson_id,
        "step_id": case.step_id,
        "action": case.action,
        "learner_message": case.message or case.focus_concept or "",
        "guided_experiment": guided_experiment or "",
        "widget_interaction": (
            case.widget_interaction.model_dump(mode="json") if case.widget_interaction is not None else None
        ),
        "rendered_output": {
            "answer_markdown": answer_markdown,
            "key_takeaway": key_takeaway,
            "next_action_hint": next_action_hint,
            "adaptive_widget": adaptive_widget,
            "widgets_surface": widgets_surface,
            "assessment": assessment_payload,
        },
        "source_excerpts": [
            {
                "id": item.get("id", ""),
                "source_kind": item.get("source_kind", ""),
                "title": item.get("title", ""),
                "text": str(item.get("text", ""))[:1200],
            }
            for item in source_excerpts
        ],
    }
    return "Evaluate this pedagogy benchmark case:\n\n" + json.dumps(payload, indent=2, ensure_ascii=False)


@dataclass(frozen=True)
class _CandidateBundle:
    candidate: str
    effective_judge: str
    settings: Settings
    http_client: httpx2.AsyncClient
    tutor_model: Model
    widget_model: Model
    assessment_model: Model
    judge_model: Model | None


async def _arun_single_case(
    case: PedagogyBenchmarkCase,
    *,
    settings: Settings,
    retriever: Retriever,
    corpus_root: Path,
    tutor_base: Model,
    widget_base: Model,
    assessment_base: Model,
    judge_model_obj: Model | None,
    judge_model_name: str,
    case_timeout_seconds: float = DEFAULT_CASE_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    tutor_counter = _CountingModel(tutor_base)
    widget_counter = _CountingModel(widget_base)
    assessment_counter = _CountingModel(assessment_base)
    orchestrator = _InstrumentedOrchestrator(
        settings,
        corpus_root,
        retriever=retriever,
        model_overrides={
            "tutor": tutor_counter,
            "widget": widget_counter,
            "assessment": assessment_counter,
        },
    )

    answer_markdown = ""
    key_takeaway = ""
    next_action_hint = ""
    ready_to_advance = False
    confusion_detected = False
    widgets_surface: list[dict[str, Any]] = []
    adaptive_widget: dict[str, Any] | None = None
    source_excerpts: list[dict[str, Any]] = []
    assessment_payload: dict[str, Any] | None = None
    guided_experiment: str | None = None
    step_widget: str | None = None
    lesson_step_ids: tuple[str, ...] = ()
    allowed_chunk_ids: set[str] = set()
    effective_action: str | None = case.action
    ttft_ms = 0.0
    total_latency_ms = 0.0
    error_text: str | None = None

    t0 = time.perf_counter()

    async def _execute_candidate() -> None:
        nonlocal answer_markdown, key_takeaway, next_action_hint, ready_to_advance, confusion_detected
        nonlocal widgets_surface, adaptive_widget, source_excerpts, assessment_payload
        nonlocal guided_experiment, step_widget, lesson_step_ids, allowed_chunk_ids, effective_action
        nonlocal ttft_ms, total_latency_ms

        if case.kind == "lesson_turn":
            assert case.lesson_id is not None and case.action is not None
            state = _state_with_step_active(case.lesson_id, case.step_id)
            req = TurnRequest(
                lesson_id=case.lesson_id,
                step_id=case.step_id,
                action=case.action,
                message=case.message,
                focus_concept=case.focus_concept,
                widget_interaction=case.widget_interaction,
                session_state=state,
                history=case.history,
            )
            prepared = orchestrator.prepare_turn(req)
            effective_action = prepared.tutor_action
            guided_experiment = prepared.focus.guided_experiment
            step_widget = prepared.focus.target_widget
            first_delta_at: float | None = None
            async with aclosing(orchestrator.aturn_events(prepared)) as stream:
                async for event, data in stream:
                    if event == "answer_delta" and data.get("delta") and first_delta_at is None:
                        first_delta_at = time.perf_counter()
                    elif event == "answer":
                        answer_markdown = str(data.get("text", ""))
                        key_takeaway = str(data.get("key_takeaway", ""))
                        next_action_hint = str(data.get("next_action_hint", ""))
                        ready_to_advance = bool(data.get("ready_to_advance", False))
                        confusion_detected = bool(data.get("confusion_detected", False))
                    elif event == "sources":
                        source_excerpts = list(data.get("chunks") or [])
                    elif event == "adaptive_widget":
                        adaptive_widget = dict(data)
                    elif event == "a2ui" and data.get("surfaceId") == WIDGETS_SURFACE_ID:
                        widgets_surface = list(data.get("messages") or [])
            t_end = time.perf_counter()
            ttft_ms = ((first_delta_at or t_end) - t0) * 1000.0
            total_latency_ms = (t_end - t0) * 1000.0

        elif case.kind == "free_form_refusal":
            assert case.message is not None
            result = await asyncio.to_thread(
                retriever.search,
                case.message,
                candidates=settings.candidates,
                top_n=settings.top_n,
            )
            chunks = list(result.chunks)
            source_excerpts = [
                {"id": c.id, "source_kind": c.source_kind, "title": c.title, "text": c.text} for c in chunks
            ]
            first_delta_at = None
            if not chunks:
                answer_markdown = REFUSAL
            else:
                deps = TutorDeps(settings=settings, retriever=retriever, chunks=tuple(chunks))
                tutor_stream = stream_tutor_turn(deps, case.message, model=tutor_counter)
                try:
                    async for stream_event in tutor_stream:
                        if stream_event.delta and first_delta_at is None:
                            first_delta_at = time.perf_counter()
                        if stream_event.turn is not None:
                            out = stream_event.turn.output
                            answer_markdown = out.answer_markdown
                            key_takeaway = out.key_takeaway
                            next_action_hint = out.next_action_hint
                finally:
                    aclose = getattr(tutor_stream, "aclose", None)
                    if aclose is not None:
                        await aclose()
            if answer_markdown.strip() == REFUSAL:
                widgets_surface = build_refusal_surface(Answer(text=REFUSAL, chunks=chunks), case.message)
            t_end = time.perf_counter()
            ttft_ms = ((first_delta_at or t_end) - t0) * 1000.0
            total_latency_ms = (t_end - t0) * 1000.0

        elif case.kind == "lesson_assessment":
            assert case.lesson_id is not None
            lesson = catalog.get_lesson(case.lesson_id)
            lesson_step_ids = lesson.step_ids
            response = await orchestrator.agenerate_assessment(case.lesson_id)
            t_end = time.perf_counter()
            ttft_ms = (t_end - t0) * 1000.0
            total_latency_ms = ttft_ms
            widgets_surface = list(response.get("surface_messages") or [])
            source_excerpts = list(response.get("source_chunks") or [])
            allowed_chunk_ids = {
                str(item["id"]) for item in source_excerpts if isinstance(item, Mapping) and "id" in item
            }
            pub = response.get("assessment") or {}
            assessment_id = str(pub.get("assessment_id", ""))
            full = orchestrator.assessments.get(assessment_id) if assessment_id else None
            if full is not None:
                assessment_payload = full.model_dump(mode="json")
                answer_markdown = f"{full.title} ({len(full.questions)} questions)"
            else:
                assessment_payload = dict(pub)
                answer_markdown = str(pub.get("title", ""))

    try:
        await asyncio.wait_for(_execute_candidate(), timeout=case_timeout_seconds)
    except LithosAIGuardError:
        raise
    except TimeoutError:
        t_end = time.perf_counter()
        total_latency_ms = (t_end - t0) * 1000.0
        error_text = f"TimeoutError: case {case.id} timed out after {case_timeout_seconds:g}s"
    except Exception as err:
        t_end = time.perf_counter()
        total_latency_ms = (t_end - t0) * 1000.0
        error_text = f"{type(err).__name__}: {err}"

    for counter in (tutor_counter, widget_counter, assessment_counter):
        if counter.guard_error is not None:
            raise counter.guard_error

    if case.kind == "lesson_turn":
        strict_ok_pre, _ = check_strict_validation(widgets_surface)
        attempt1_ok: bool | None = (
            error_text is None
            and (not orchestrator.last_widget_fallback)
            and strict_ok_pre
            and widget_counter.request_count == 1
        )
    else:
        attempt1_ok = None

    offered_experiment = None if adaptive_widget is not None else guided_experiment
    det = score_deterministic(
        action=effective_action,
        answer_markdown=answer_markdown,
        key_takeaway=key_takeaway,
        next_action_hint=next_action_hint,
        widgets_surface=widgets_surface,
        guided_experiment=offered_experiment,
        attempt1_strict_pass=attempt1_ok,
        widget_attempts=widget_counter.request_count,
        widget_fallback_used=orchestrator.last_widget_fallback if case.kind == "lesson_turn" else False,
        ttft_ms=ttft_ms,
        total_latency_ms=total_latency_ms,
        expect_refusal=case.kind == "free_form_refusal",
        expect_adaptive_swap=case.expect_adaptive_swap,
        adaptive_widget=adaptive_widget,
        step_widget=step_widget,
        assessment=assessment_payload,
        lesson_step_ids=lesson_step_ids,
        allowed_chunk_ids=allowed_chunk_ids,
        case_kind=case.kind,
    )

    judge_verdict: dict[str, Any] | None = None
    if judge_model_obj is not None and error_text is None:
        judge_prompt = _format_judge_prompt(
            case,
            answer_markdown=answer_markdown,
            key_takeaway=key_takeaway,
            next_action_hint=next_action_hint,
            widgets_surface=widgets_surface,
            adaptive_widget=adaptive_widget,
            source_excerpts=source_excerpts,
            assessment_payload=assessment_payload,
            guided_experiment=guided_experiment,
        )

        async def _execute_judge() -> PedagogyQualityVerdict:
            async with judge_model_obj:
                verdict_result = await pedagogy_judge_agent.run(judge_prompt, model=judge_model_obj)
            return verdict_result.output

        try:
            verdict_output = await asyncio.wait_for(_execute_judge(), timeout=case_timeout_seconds)
            judge_verdict = verdict_output.model_dump(mode="json")
        except LithosAIGuardError:
            raise
        except TimeoutError:
            error_text = f"judge_error: TimeoutError: judge timed out after {case_timeout_seconds:g}s"
        except Exception as err:
            error_text = f"judge_error: {type(err).__name__}: {err}"

    return {
        "case_id": case.id,
        "kind": case.kind,
        "description": case.description,
        "lesson_id": case.lesson_id,
        "step_id": case.step_id,
        "action": effective_action,
        "answer_markdown": answer_markdown,
        "key_takeaway": key_takeaway,
        "next_action_hint": next_action_hint,
        "ready_to_advance": ready_to_advance,
        "confusion_detected": confusion_detected,
        "adaptive_widget": adaptive_widget,
        "widgets_surface": widgets_surface,
        "assessment": assessment_payload,
        "source_chunk_ids": [str(item.get("id", "")) for item in source_excerpts if isinstance(item, Mapping)],
        "deterministic": det.model_dump(mode="json"),
        "judge_model": judge_model_name if judge_model_obj is not None else None,
        "judge_verdict": judge_verdict,
        "error": error_text,
    }


def _percentile(values: Sequence[float], pct: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return round(ordered[0], 2)
    index = (len(ordered) - 1) * pct
    lower = math.floor(index)
    upper = math.ceil(index)
    if lower == upper:
        return round(ordered[lower], 2)
    weight = index - lower
    return round(ordered[lower] * (1.0 - weight) + ordered[upper] * weight, 2)


def _mean(values: Sequence[float]) -> float | None:
    if not values:
        return None
    return round(statistics.fmean(values), 3)


def check_pedagogy_targets(model_summary: Mapping[str, Any]) -> list[str]:
    """Compare one candidate model's aggregate summary against Section 6 DoD quantitative targets."""
    failures: list[str] = []
    errors = int(model_summary.get("errors", 0))
    if errors > 0:
        failures.append(f"errors {errors} > 0")

    chrome = int(model_summary.get("banned_chrome_total", 0))
    if chrome > 0:
        failures.append(f"banned_chrome_total {chrome} > 0")

    jargon = int(model_summary.get("jargon_leak_total", 0))
    if jargon > 0:
        failures.append(f"jargon_leak_total {jargon} > 0")

    dup_exp = int(model_summary.get("duplicate_experiment_note_total", 0))
    if dup_exp > 0:
        failures.append(f"duplicate_experiment_note_total {dup_exp} > 0")

    det_rate = model_summary.get("deterministic_pass_rate")
    if det_rate is not None and float(det_rate) < 1.0:
        failures.append(f"deterministic_pass_rate {float(det_rate):.2%} < 100%")

    strict_rate = model_summary.get("strict_validation_pass_rate")
    if strict_rate is not None and float(strict_rate) < 1.0:
        failures.append(f"strict_validation_pass_rate {float(strict_rate):.2%} < 100%")

    fallback_rate = model_summary.get("fallback_rate")
    if fallback_rate is not None and float(fallback_rate) > DOD_MAX_FALLBACK_RATE:
        failures.append(f"fallback_rate {float(fallback_rate):.2%} > {DOD_MAX_FALLBACK_RATE:.0%}")

    att1_rate = model_summary.get("attempt1_strict_pass_rate")
    if att1_rate is not None and float(att1_rate) < DOD_MIN_ATTEMPT1_STRICT_RATE:
        failures.append(f"attempt1_strict_pass_rate {float(att1_rate):.2%} < {DOD_MIN_ATTEMPT1_STRICT_RATE:.0%}")

    hallucinations = int(model_summary.get("total_hallucinated_claims", 0))
    if hallucinations > 0:
        failures.append(f"total_hallucinated_claims {hallucinations} > 0")

    for key, floor in (
        ("mean_beginner_clarity", DOD_MIN_BEGINNER_CLARITY),
        ("mean_grounding_faithfulness", DOD_MIN_GROUNDING_FAITHFULNESS),
        ("mean_widget_step_alignment", DOD_MIN_WIDGET_ALIGNMENT),
        ("mean_apple_simplicity", DOD_MIN_APPLE_SIMPLICITY),
    ):
        value = model_summary.get(key)
        if value is not None and float(value) < floor:
            failures.append(f"{key} {float(value):.2f} < {floor:.2f}")

    p95_ttft = model_summary.get("p95_ttft_ms")
    if p95_ttft is not None and float(p95_ttft) > DOD_MAX_P95_TTFT_MS:
        failures.append(f"p95_ttft_ms {float(p95_ttft):.0f}ms > {DOD_MAX_P95_TTFT_MS:.0f}ms")

    p95_total = model_summary.get("p95_total_latency_ms")
    if p95_total is not None and float(p95_total) > DOD_MAX_P95_TOTAL_MS:
        failures.append(f"p95_total_latency_ms {float(p95_total):.0f}ms > {DOD_MAX_P95_TOTAL_MS:.0f}ms")

    return failures


def _summarize_model_run(
    model_name: str,
    judge_model_name: str,
    case_rows: list[dict[str, Any]],
) -> dict[str, Any]:
    count = len(case_rows)
    errors = sum(1 for row in case_rows if row["error"] is not None)
    dets = [row["deterministic"] for row in case_rows]
    widget_dets = [d for d in dets if d["attempt1_strict_pass"] is not None]
    verdicts = [row["judge_verdict"] for row in case_rows if isinstance(row["judge_verdict"], dict)]

    clarity = _mean([float(v["beginner_clarity_score"]) for v in verdicts])
    grounding = _mean([float(v["grounding_faithfulness_score"]) for v in verdicts])
    alignment = _mean([float(v["widget_step_alignment_score"]) for v in verdicts])
    simplicity = _mean([float(v["apple_simplicity_score"]) for v in verdicts])
    dims = [score for score in (clarity, grounding, alignment, simplicity) if score is not None]

    # Measure streaming TTFT on streaming cases (lesson turns & refusal); total latency across all non-error cases.
    ttft_values = [
        float(row["deterministic"]["ttft_ms"])
        for row in case_rows
        if row["error"] is None and row["kind"] in ("lesson_turn", "free_form_refusal")
    ]
    total_values = [float(row["deterministic"]["total_latency_ms"]) for row in case_rows if row["error"] is None]

    summary: dict[str, Any] = {
        "model": model_name,
        "judge_model": judge_model_name,
        "case_count": count,
        "errors": errors,
        "deterministic_pass_rate": round(sum(1 for d in dets if d["all_passed"]) / count, 4) if count else None,
        "word_budget_pass_rate": round(sum(1 for d in dets if d["word_budget_ok"]) / count, 4) if count else None,
        "max_paragraph_pass_rate": round(sum(1 for d in dets if d["max_paragraph_ok"]) / count, 4) if count else None,
        "banned_chrome_total": sum(len(d["banned_chrome_hits"]) for d in dets),
        "jargon_leak_total": sum(len(d["jargon_leaks"]) for d in dets),
        "duplicate_experiment_note_total": sum(1 for d in dets if d["duplicate_experiment_note"]),
        "strict_validation_pass_rate": (
            round(sum(1 for d in dets if d["strict_validation_ok"]) / count, 4) if count else None
        ),
        "attempt1_strict_pass_rate": (
            round(sum(1 for d in widget_dets if d["attempt1_strict_pass"]) / len(widget_dets), 4)
            if widget_dets
            else None
        ),
        "fallback_rate": (
            round(sum(1 for d in widget_dets if d["widget_fallback_used"]) / len(widget_dets), 4)
            if widget_dets
            else None
        ),
        "mean_beginner_clarity": clarity,
        "mean_grounding_faithfulness": grounding,
        "mean_widget_step_alignment": alignment,
        "mean_apple_simplicity": simplicity,
        "overall_rubric_mean": _mean(dims),
        "total_hallucinated_claims": sum(len(v.get("hallucinated_claims") or []) for v in verdicts),
        "p50_ttft_ms": _percentile(ttft_values, 0.50),
        "p95_ttft_ms": _percentile(ttft_values, 0.95),
        "p50_total_latency_ms": _percentile(total_values, 0.50),
        "p95_total_latency_ms": _percentile(total_values, 0.95),
        "cases": case_rows,
    }
    strict_failures = check_pedagogy_targets(summary)
    summary["strict_failures"] = strict_failures
    summary["strict_passed"] = len(strict_failures) == 0
    return summary


async def arun_pedagogy_benchmark(
    *,
    models: Sequence[str] = DEFAULT_CANDIDATE_MODELS,
    judge_model: str = DEFAULT_JUDGE_MODEL,
    cases: Sequence[PedagogyBenchmarkCase] | None = None,
    case_ids: Sequence[str] | None = None,
    retriever_mode: RetrieverMode = "local",
    retriever: Retriever | None = None,
    api_key: str | None = None,
    corpus_root: Path = REPO_ROOT,
    out_path: Path | None = None,
    markdown_out: Path | None = None,
    skip_judge: bool = False,
    max_concurrency: int = DEFAULT_MAX_CONCURRENCY,
    per_model_concurrency: int = DEFAULT_PER_MODEL_CONCURRENCY,
    case_timeout_seconds: float = DEFAULT_CASE_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """Run the curated pedagogy benchmark through Vercel AI Gateway ONLY (blocks LithosAI)."""
    if not models:
        raise ValueError("models must contain at least one Vercel AI Gateway model name")
    if max_concurrency < 1:
        raise ValueError("max_concurrency must be >= 1")
    if per_model_concurrency < 1:
        raise ValueError("per_model_concurrency must be >= 1")
    if case_timeout_seconds <= 0:
        raise ValueError("case_timeout_seconds must be > 0")
    selected_cases = tuple(cases) if cases is not None else select_benchmark_cases(case_ids)
    gateway_key = (api_key if api_key is not None else (_load_gateway_key() or "")).strip()
    if not gateway_key:
        raise MissingKeyError(f"Missing {AI_GATEWAY_KEY}. Set it in {ENV_LOCAL_FILE} or the environment, then re-run.")

    pinecone_key: str | None = None
    if retriever is not None:
        resolved_retriever = retriever
        effective_retriever_mode: str = "custom"
    elif retriever_mode == "pinecone":
        pinecone_key = (os.environ.get(PINECONE_KEY) or "").strip() or None
        if not pinecone_key:
            raise MissingKeyError(
                f"Missing {PINECONE_KEY} for --retriever pinecone. Use --retriever local or set {PINECONE_KEY}."
            )
        pc_settings = build_gateway_settings(models[0], api_key=gateway_key, pinecone_api_key=pinecone_key)
        resolved_retriever = PineconeRetriever(pc_settings, corpus_root=corpus_root)
        effective_retriever_mode = "pinecone"
    else:
        resolved_retriever = LocalCorpusRetriever(corpus_root)
        effective_retriever_mode = "local"

    if isinstance(resolved_retriever, LocalCorpusRetriever):
        resolved_retriever.load()

    model_summaries: list[dict[str, Any]] = []
    http_timeout = httpx2.Timeout(
        DEFAULT_HTTP_TIMEOUT_SECONDS,
        connect=DEFAULT_HTTP_CONNECT_TIMEOUT_SECONDS,
    )
    with block_lithosai():
        bundles: list[_CandidateBundle] = []
        try:
            for candidate in models:
                effective_judge = resolve_judge_model(candidate, judge_model)
                settings = build_gateway_settings(
                    candidate,
                    api_key=gateway_key,
                    judge_model=effective_judge,
                    pinecone_api_key=pinecone_key,
                )
                client = create_async_httpx2_client(timeout=http_timeout)
                try:
                    tutor_model = build_gateway_model(candidate, api_key=gateway_key, role="tutor", http_client=client)
                    widget_model = build_gateway_model(
                        candidate, api_key=gateway_key, role="widget", http_client=client
                    )
                    assessment_model = build_gateway_model(
                        candidate, api_key=gateway_key, role="assessment", http_client=client
                    )
                    judge_llm = (
                        None
                        if skip_judge
                        else build_gateway_model(effective_judge, api_key=gateway_key, role="judge", http_client=client)
                    )
                except BaseException:
                    await client.aclose()
                    raise
                bundles.append(
                    _CandidateBundle(
                        candidate=candidate,
                        effective_judge=effective_judge,
                        settings=settings,
                        http_client=client,
                        tutor_model=tutor_model,
                        widget_model=widget_model,
                        assessment_model=assessment_model,
                        judge_model=judge_llm,
                    )
                )

            semaphore = asyncio.Semaphore(max_concurrency)
            model_semaphores = [asyncio.Semaphore(min(max_concurrency, per_model_concurrency)) for _ in bundles]
            total_runs = len(bundles) * len(selected_cases)
            completed = 0

            async def _run_guarded(
                model_idx: int, bundle: _CandidateBundle, case: PedagogyBenchmarkCase
            ) -> dict[str, Any]:
                nonlocal completed
                async with model_semaphores[model_idx], semaphore:
                    row = await _arun_single_case(
                        case,
                        settings=bundle.settings,
                        retriever=resolved_retriever,
                        corpus_root=corpus_root,
                        tutor_base=bundle.tutor_model,
                        widget_base=bundle.widget_model,
                        assessment_base=bundle.assessment_model,
                        judge_model_obj=bundle.judge_model,
                        judge_model_name=bundle.effective_judge,
                        case_timeout_seconds=case_timeout_seconds,
                    )
                completed += 1
                ok = row["error"] is None and bool(row["deterministic"]["all_passed"])
                ms = int(round(float(row["deterministic"]["total_latency_ms"])))
                err_suffix = f" err={str(row['error']).splitlines()[0][:80]}" if row["error"] is not None else ""
                print(
                    f"[eval-pedagogy] {completed}/{total_runs} model={bundle.candidate} case={case.id} "
                    f"ok={ok} ms={ms}{err_suffix}",
                    file=sys.stderr,
                    flush=True,
                )
                return row

            scheduled: list[tuple[int, int, asyncio.Task[dict[str, Any]]]] = []
            for case_idx, case in enumerate(selected_cases):
                for model_idx, bundle in enumerate(bundles):
                    scheduled.append((model_idx, case_idx, asyncio.create_task(_run_guarded(model_idx, bundle, case))))

            try:
                gathered = await asyncio.gather(*(task for _, _, task in scheduled))
            except BaseException:
                pending = [task for _, _, task in scheduled if not task.done()]
                for task in pending:
                    task.cancel()
                if pending:
                    await asyncio.gather(*pending, return_exceptions=True)
                raise

            rows_grid: list[dict[int, dict[str, Any]]] = [{} for _ in bundles]
            for (model_idx, case_idx, _task), row in zip(scheduled, gathered, strict=True):
                rows_grid[model_idx][case_idx] = row

            for model_idx, bundle in enumerate(bundles):
                ordered_rows = [rows_grid[model_idx][case_idx] for case_idx in range(len(selected_cases))]
                model_summaries.append(_summarize_model_run(bundle.candidate, bundle.effective_judge, ordered_rows))
        finally:
            if bundles:
                await asyncio.gather(*(bundle.http_client.aclose() for bundle in bundles), return_exceptions=True)

    report: dict[str, Any] = {
        "run_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "provider": VERCEL_PROVIDER_NAME,
        "retriever": effective_retriever_mode,
        "requested_judge_model": judge_model,
        "case_ids": [case.id for case in selected_cases],
        "models": model_summaries,
        "all_strict_passed": all(bool(item["strict_passed"]) for item in model_summaries),
    }
    if out_path is not None:
        write_pedagogy_report(report, out_path)
    if markdown_out is not None:
        write_markdown_leaderboard(report, markdown_out)
    return report


def run_pedagogy_benchmark(
    *,
    models: Sequence[str] = DEFAULT_CANDIDATE_MODELS,
    judge_model: str = DEFAULT_JUDGE_MODEL,
    cases: Sequence[PedagogyBenchmarkCase] | None = None,
    case_ids: Sequence[str] | None = None,
    retriever_mode: RetrieverMode = "local",
    retriever: Retriever | None = None,
    api_key: str | None = None,
    corpus_root: Path = REPO_ROOT,
    out_path: Path | None = None,
    markdown_out: Path | None = None,
    skip_judge: bool = False,
    max_concurrency: int = DEFAULT_MAX_CONCURRENCY,
    per_model_concurrency: int = DEFAULT_PER_MODEL_CONCURRENCY,
    case_timeout_seconds: float = DEFAULT_CASE_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """Synchronous entry point for ``arun_pedagogy_benchmark``."""
    return asyncio.run(
        arun_pedagogy_benchmark(
            models=models,
            judge_model=judge_model,
            cases=cases,
            case_ids=case_ids,
            retriever_mode=retriever_mode,
            retriever=retriever,
            api_key=api_key,
            corpus_root=corpus_root,
            out_path=out_path,
            markdown_out=markdown_out,
            skip_judge=skip_judge,
            max_concurrency=max_concurrency,
            per_model_concurrency=per_model_concurrency,
            case_timeout_seconds=case_timeout_seconds,
        )
    )


def write_pedagogy_report(report: Mapping[str, Any], path: Path) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _fmt_pct(value: Any) -> str:
    return f"{float(value) * 100:.0f}%" if value is not None else "n/a"


def _fmt_score(value: Any) -> str:
    return f"{float(value):.2f}" if value is not None else "n/a"


def _fmt_ms(value: Any) -> str:
    return f"{float(value) / 1000.0:.2f}s" if value is not None else "n/a"


def format_markdown_leaderboard(report: Mapping[str, Any]) -> str:
    """Format a clean Markdown leaderboard comparing all benchmarked candidate models."""
    models = list(report.get("models") or [])
    ranked = sorted(
        models,
        key=lambda item: (
            bool(item.get("strict_passed")),
            float(item.get("deterministic_pass_rate") or 0.0),
            float(item.get("overall_rubric_mean") or 0.0),
            -(float(item.get("p95_total_latency_ms") or 1e9)),
        ),
        reverse=True,
    )
    lines = [
        "# Pedagogy Benchmark Leaderboard (Vercel AI Gateway)",
        "",
        f"- **Run at:** {report.get('run_at', 'n/a')}",
        f"- **Provider:** `{report.get('provider', 'vercel')}` (LithosAI blocked)",
        f"- **Retriever:** `{report.get('retriever', 'local')}`",
        f"- **Cases:** {len(report.get('case_ids') or [])} ({', '.join(report.get('case_ids') or [])})",
        "",
        "| Model | Judge | Det Pass | Att-1 Strict | Fallback | Clarity | Grounding | Alignment | Simplicity | Halluc. | p95 TTFT | p95 Total | DoD |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|:---:|",
    ]
    for item in ranked:
        status = "PASS" if item.get("strict_passed") else "FAIL"
        lines.append(
            f"| `{item['model']}` | `{item['judge_model']}` "
            f"| {_fmt_pct(item.get('deterministic_pass_rate'))} "
            f"| {_fmt_pct(item.get('attempt1_strict_pass_rate'))} "
            f"| {_fmt_pct(item.get('fallback_rate'))} "
            f"| {_fmt_score(item.get('mean_beginner_clarity'))} "
            f"| {_fmt_score(item.get('mean_grounding_faithfulness'))} "
            f"| {_fmt_score(item.get('mean_widget_step_alignment'))} "
            f"| {_fmt_score(item.get('mean_apple_simplicity'))} "
            f"| {item.get('total_hallucinated_claims', 0)} "
            f"| {_fmt_ms(item.get('p95_ttft_ms'))} "
            f"| {_fmt_ms(item.get('p95_total_latency_ms'))} "
            f"| {status} |"
        )
    lines.extend(
        [
            "",
            "**DoD Targets:** Det Pass 100%, Att-1 Strict >= 90%, Fallback 0%, Clarity >= 4.50, "
            "Grounding >= 4.50 (0 hallucinations), Alignment >= 4.00, Simplicity >= 4.30, "
            "p95 TTFT <= 3.50s, p95 Total <= 12.00s.",
        ]
    )
    failing = [item for item in ranked if item.get("strict_failures")]
    if failing:
        lines.extend(["", "## Strict Target Failures", ""])
        for item in failing:
            joined = "; ".join(item["strict_failures"])
            lines.append(f"- `{item['model']}`: {joined}")
    return "\n".join(lines) + "\n"


def write_markdown_leaderboard(report: Mapping[str, Any], path: Path) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(format_markdown_leaderboard(report), encoding="utf-8")


__all__ = [
    "ALT_JUDGE_MODEL",
    "BENCHMARK_CASES",
    "BENCHMARK_CASES_BY_ID",
    "DEFAULT_CANDIDATE_MODELS",
    "DEFAULT_CASE_TIMEOUT_SECONDS",
    "DEFAULT_HTTP_CONNECT_TIMEOUT_SECONDS",
    "DEFAULT_HTTP_TIMEOUT_SECONDS",
    "DEFAULT_JUDGE_MODEL",
    "DEFAULT_MAX_CONCURRENCY",
    "DEFAULT_PER_MODEL_CONCURRENCY",
    "DEFAULT_PEDAGOGY_LEADERBOARD_PATH",
    "DEFAULT_PEDAGOGY_REPORT_PATH",
    "DOD_MAX_FALLBACK_RATE",
    "DOD_MAX_P95_TOTAL_MS",
    "DOD_MAX_P95_TTFT_MS",
    "DOD_MIN_APPLE_SIMPLICITY",
    "DOD_MIN_ATTEMPT1_STRICT_RATE",
    "DOD_MIN_BEGINNER_CLARITY",
    "DOD_MIN_GROUNDING_FAITHFULNESS",
    "DOD_MIN_WIDGET_ALIGNMENT",
    "LITHOSAI_HOST",
    "LIVE_WORD_BUDGETS",
    "MAX_PARAGRAPH_WORDS",
    "OFFLINE_WORD_MAX",
    "PEDAGOGY_JUDGE_INSTRUCTIONS",
    "DeterministicScore",
    "LithosAIGuardError",
    "PedagogyBenchmarkCase",
    "PedagogyQualityVerdict",
    "_load_gateway_key",
    "arun_pedagogy_benchmark",
    "block_lithosai",
    "build_gateway_model",
    "build_gateway_settings",
    "check_pedagogy_targets",
    "check_strict_validation",
    "count_words",
    "extract_assessment_learner_texts",
    "extract_widget_learner_texts",
    "find_banned_chrome",
    "find_jargon_leaks",
    "format_markdown_leaderboard",
    "has_duplicate_experiment_note",
    "max_paragraph_words",
    "pedagogy_judge_agent",
    "resolve_judge_model",
    "run_pedagogy_benchmark",
    "score_deterministic",
    "select_benchmark_cases",
    "validate_assessment_payload",
    "write_markdown_leaderboard",
    "write_pedagogy_report",
]
