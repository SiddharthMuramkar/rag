"""Compose A2UI v1.0 messages for one answer: the deterministic sources surface, the widgets surface
(an LLM composition with a grounded fallback, or a refusal card), and the handler for client actions (the four
free-form chat actions and the six course-flow actions, ``handle_a2ui_action``).

Surfaces:
  - ``sources-surface``: built from the Chunks alone, always emitted. No model call.
  - ``widgets-surface``: a refusal card for a refusal (no model call). Otherwise the LLM composes widgets
    from the excerpts, is validated under STRICT_VALIDATION plus semantic checks, and falls back to an
    ExcerptComparisonPanel of the used excerpts on any failure. Never raises. With ``llm=None`` (the live
    and offline default) composition routes through ``a2ui_widget_composer_agent`` (Pydantic AI,
    ``ragbot.ai``) on the model ``build_model`` picks (or ``model_override`` when supplied); an explicit
    legacy OpenAI-compatible client (``llm``) is preserved solely for unit tests.

``used_indices`` are 1-based excerpt numbers: ``answer.chunks[n - 1]`` is excerpt n, as in
``ragbot.answer.split_declared_excerpts``.
"""

from __future__ import annotations

import asyncio
import copy
import functools
import html
import json
import math
import os
import re
from collections.abc import Iterable, Mapping, Sequence
from typing import TYPE_CHECKING, Any, get_args

import logfire
from a2ui.core.basic_catalog import BasicCatalog
from a2ui.core.processing import MessageProcessor, MessageProcessorOptions
from a2ui.core.schema.v1_0.renderer_to_agent import A2uiRendererActionMessage
from a2ui.core.validation import STRICT_VALIDATION
from a2ui.processor.catalog_config import CatalogConfig

from ragbot.a2ui_contract import (
    ACTION_NAMES,
    BFF_ASSET_PREFIX,
    CATALOG_PATH,
    COURSE_ACTION_NAMES,
    CUSTOM_CATALOG_ID,
    PROTOCOL_VERSION,
    SOURCES_SURFACE_ID,
    WIDGET_NAMES,
    WIDGETS_SURFACE_ID,
    WidgetName,
)
from ragbot.answer import REFUSAL, Answer, RetrievedChunk
from ragbot.corpus_index import asset_url, canonical_module, module_label
from ragbot.course.catalog import find_lesson
from ragbot.course.models import (
    ASSESSMENT_ANSWERS_MAX_ITEMS,
    COURSE_ID_MAX_CHARS,
    INTERACTION_KEY_MAX_CHARS,
    INTERACTION_MAX_ENTRIES,
    INTERACTION_TEXT_MAX_CHARS,
    AssessmentAnswer,
    ConceptStepSpec,
    InteractionType,
    LessonSpec,
    WidgetInteractionEvent,
)
from ragbot.dto import split_courses
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP, SOURCE_KINDS
from ragbot.finance.math_engine import verify_widget_numbers
from ragbot.retrieval.slide_linker import SlideImageIndex, is_served_path, slide_image_index

if TYPE_CHECKING:
    from pydantic_ai.models import Model

    from ragbot.config import Settings

EXCERPT_LIMIT = 8
PREVIEW_CHARS = 280
COMPOSE_MAX_TOKENS = 8192
SUGGESTION_LIMIT = 4
QUIZ_MIN_OPTIONS = 2
ASSESSMENT_CHOICE_KINDS = frozenset({"mcq", "case_mcq"})  # LessonAssessmentCard questions graded by option
REASON_CHARS = 160
EMPTY_EVIDENCE_TEXT = "No evidence was retrieved for this question."
SUGGESTION_TEXT = "Try one of these course modules:"
PANEL_TITLE = "Excerpts the answer relied on"

# Contract section 8. The composer's prompt and validation, and the widget's formula keys, must agree.
PRESET_INPUTS: dict[str, frozenset[str]] = {
    "wacc": frozenset({"riskFreeRate", "beta", "equityRiskPremium", "preTaxCostOfDebt", "taxRate", "debtRatio"}),
    "capm_beta": frozenset({"riskFreeRate", "unleveredBeta", "debtToEquity", "taxRate", "equityRiskPremium"}),
    "dcf_tv": frozenset({"finalYearFcf", "terminalGrowth", "wacc", "yearsToTerminal"}),
    "npv_irr": frozenset({"initialInvestment", "annualCashFlow", "projectLife", "discountRate"}),
    "debt_tradeoff": frozenset({"unleveredFirmValue", "debtAmount", "taxRate", "costOfDebt"}),
    "tvm_pv_fv": frozenset({"cashFlow", "discountRate", "years", "growthRate"}),
    "bond_valuation": frozenset({"faceValue", "couponRate", "yieldToMaturity", "yearsToMaturity"}),
    "fcff_reinvestment": frozenset({"ebit", "taxRate", "reinvestmentRate", "returnOnCapital"}),
}
PRESET_FORMULAS: dict[str, frozenset[str]] = {
    "wacc": frozenset({"costOfEquity", "afterTaxCostOfDebt", "wacc"}),
    "capm_beta": frozenset({"leveredBeta", "capmCostOfEquity"}),
    "dcf_tv": frozenset({"terminalValue", "pvTerminalValue"}),
    "npv_irr": frozenset({"npv", "irr"}),
    "debt_tradeoff": frozenset({"annualTaxShield", "leveredFirmValue", "debtToValue"}),
    "tvm_pv_fv": frozenset({"presentValue", "futureValue", "annuityPv", "perpetuityPv"}),
    "bond_valuation": frozenset({"annualCoupon", "bondPrice", "currentYield"}),
    "fcff_reinvestment": frozenset({"nopat", "reinvestment", "fcff", "expectedGrowth"}),
}
# The 19 custom widgets the composer may emit (LessonAssessmentCard comes only from the course test endpoint).
COMPOSABLE_WIDGET_NAMES: tuple[WidgetName, ...] = tuple(name for name in WIDGET_NAMES if name != "LessonAssessmentCard")

# FinancialStatementBridge step kinds: one start, moves (add, subtract), restated running totals, one final total.
BRIDGE_STEP_KINDS = ("start", "add", "subtract", "subtotal", "total")
CHART_MIN_POINTS = 2  # a curve, a time line or a bridge needs at least two entries
# A bridge's subtotal or total may differ from its running total by rounding: at most 1 unit or 1% of the larger.
BRIDGE_TOLERANCE_ABS = 1.0
BRIDGE_TOLERANCE_REL = 0.01

_PRESET_RULE_LINES: dict[str, str] = {
    "wacc": (
        "- wacc: inputs riskFreeRate (%), beta, equityRiskPremium (%), preTaxCostOfDebt (%), taxRate (%), "
        "debtRatio (% of capital, D/(D+E)). formulaKeys: costOfEquity, afterTaxCostOfDebt, wacc."
    ),
    "capm_beta": (
        "- capm_beta: inputs riskFreeRate (%), unleveredBeta, debtToEquity (%), taxRate (%), equityRiskPremium (%). "
        "formulaKeys: leveredBeta, capmCostOfEquity."
    ),
    "dcf_tv": (
        "- dcf_tv: inputs finalYearFcf, terminalGrowth (%), wacc (%), yearsToTerminal (integer). "
        "formulaKeys: terminalValue, pvTerminalValue."
    ),
    "npv_irr": (
        "- npv_irr: inputs initialInvestment, annualCashFlow, projectLife (years, integer), discountRate (%). "
        "formulaKeys: npv, irr (%)."
    ),
    "debt_tradeoff": (
        "- debt_tradeoff: inputs unleveredFirmValue, debtAmount, taxRate (%), costOfDebt (%). "
        "formulaKeys: annualTaxShield, leveredFirmValue, debtToValue (%)."
    ),
    "tvm_pv_fv": (
        "- tvm_pv_fv: inputs cashFlow, discountRate (%), years (integer, at least 1), growthRate (%). "
        "formulaKeys: presentValue, futureValue, annuityPv, perpetuityPv (computed only when discountRate exceeds growthRate)."
    ),
    "bond_valuation": (
        "- bond_valuation: inputs faceValue, couponRate (%), yieldToMaturity (%), yearsToMaturity (integer, at least 1). "
        "formulaKeys: annualCoupon, bondPrice, currentYield (%)."
    ),
    "fcff_reinvestment": (
        "- fcff_reinvestment: inputs ebit, taxRate (%), reinvestmentRate (% of after-tax operating income), "
        "returnOnCapital (%). formulaKeys: nopat, reinvestment, fcff, expectedGrowth (%)."
    ),
}

OUTPUT_RULES = f"""You design the widgets surface for one answer from a finance course.

Output only a JSON array of A2UI v1.0 messages. No prose before or after it and no code fences.

The array has exactly this shape:
1. {{"version": "1.0", "createSurface": {{"surfaceId": "{WIDGETS_SURFACE_ID}", "catalogId": "{CUSTOM_CATALOG_ID}"}}}}
2. {{"version": "1.0", "updateComponents": {{"surfaceId": "{WIDGETS_SURFACE_ID}", "components": [...]}}}} where one component has "id": "root" and every other component is reachable from it through child or children ids.

Use only component names from the schema. Every prop is a literal JSON value. Children are component id strings, never inline objects."""

WIDGET_RULES = (
    """Grounding rules (strict):
- Every number, formula, table cell, quiz question and chunk ID must come from the excerpts, or be arithmetic on numbers in the excerpts. Invent nothing.
- Chunk IDs in sourceChunkIds and sourceChunkId may only be chunk_id values shown in the excerpts.
- At most 3 widgets.
- If the question is definitional and has no numeric, quiz or lifecycle fit, use one FormulaBreakdownCard or one ExcerptComparisonPanel instead of making up numbers.
- Every prop listed as required in the schema must be present. Use "" for an empty string, null for an unknown number, [] for an empty list.

ValuationCalculator presets. Use exactly these input keys and formulaKey names, and no others. Rates are in percent units (4.5 means 4.5%):
"""
    + "\n".join(_PRESET_RULE_LINES.values())
    + """
Every input needs key, label, value (the number the excerpts give, with min <= value <= max), min, max, step (above 0), unit and description. Every output needs key, label, formulaKey, unit and highlight. Use preset "custom" only when no named preset fits.

Chart widgets. Use one only when the excerpts give its numbers:
- CashFlowTimelineChart: periods in increasing year order (year 1 or later). Only the last period may set isTerminal; its cashFlow is the final-year cash flow the terminal value grows from, and then discountRate must exceed terminalGrowth. initialOutflow is the cash spent at year 0 (0 when there is none).
- CapitalStructureCurveChart: at least 2 points in increasing debtRatio order, each debtRatio at least 0 and below 100; currentDebtRatio from 0 to 100.
- FinancialStatementBridge: the first step is the only start step and the last the only total step. An add or subtract amount is the positive size of the move. Every subtotal and the total equal the running total.
- experimentPrompt: one short plain-English reflection prompt.

Beginner visuals (for a learner new to the idea):
- ConceptBreakdownMap: concise title (never starting with "Breaking down"), distinct centralConcept, fresh one-sentence plainEnglishAnalogy (at most 240 chars); 3 to 5 nodes with unique non-blank ids, short labels (at most 5 words, 48 chars), role (input, driver, output or pitfall) and plainExplanation (at most 220 chars); 2 to 6 edges connecting every node (no orphans or duplicates) with short relationship labels (at most 5 words, 36 chars) using distortion/contrast verbs on pitfall edges.
- FinancialComparisonTable: at least 2 columns with unique keys and labels, at least 2 rows matching column keys, valid highlightColumn (or "").
- DistributionChart: preset normal, fat_tails, skewed_right or skewed_left; a finite mean, a stdDev above 0, and a skewness from -2 to 2 when given (above 0 for skewed_right, below 0 for skewed_left).
- CompoundGrowthVisualizer: mode future_value, present_value or compare_rates; principal above 0, annualRatePct from 0 to 40, years from 1 to 40. compare_rates also needs a compareRatePct from 0 to 40 that differs from annualRatePct.
- SlideDeckViewer: use it only for an excerpt that has an image_path attribute (its source_kind is slide or image); copy chunkId from that excerpt's chunk_id and imagePath from its image_path, and leave slides out; the server knows which slides are on disk.
Never use LessonAssessmentCard: mastery tests come only from the course's test endpoint, which grades them."""
)

_CONCEPT_MAP_PROMPT_DESCRIPTION = (
    "One finance concept as 3 to 5 linked cards and an everyday analogy. Cards have id, short label, "
    "role (input|driver|output|pitfall), plainExplanation, and optional formulaSnippet. Edges (2 to 6) "
    "connect every card with short relationship verbs. sourceChunkId cites an excerpt."
)

_COMMON_WIDGET_RULES = """## Widget Rules
- Ground numbers, formulas, tables, quizzes, and chunk IDs in the excerpts (illustrative lesson figures allowed when excerpts lack numbers; note in assumptionsNote/footnote/subtitle if that prop exists).
- sourceChunkId/sourceChunkIds must only use provided chunk_id values.
- Emit ONLY schema props (no extra keys; omit unused optional numbers, never pass null; use "" / [] for empty strings/lists).
- Place the widget directly as "id": "root" (no "experiment_note", no extra Text, never echo guided_experiment).
- Warm plain English only: never mention widgets, chunks, RAG, A2UI, nodes, arrows, pitfalls, click instructions, PascalCase names, or course codes. Never emit LessonAssessmentCard."""

_WIDGET_SPECIFIC_RULES: dict[str, str] = {
    "ConceptBreakdownMap": (
        "- Use a concise descriptive title (never starting with 'Breaking down') that differs from centralConcept.\n"
        "- plainEnglishAnalogy: one fresh everyday sentence (<=240 chars) distinct from the guided experiment; set tryThisPrompt to ''.\n"
        "- 3 to 5 cards with unique non-blank ids, labels <=5 words / <=48 chars, role in input|driver|output|pitfall "
        "(include 1 pitfall card), and plainExplanation <=220 chars.\n"
        "- 2 to 6 unique directed edges connecting every card (zero orphans), relationship <=5 words / <=36 chars. "
        "Every edge from a pitfall card must use a distortion/contrast verb (e.g. distorts, skews, overstates, erodes, "
        "hides value in, misleads), never a positive-production verb (e.g. creates, drives, feeds, produces)."
    ),
    "FinancialComparisonTable": (
        "- Write a fresh conceptual subtitle (<=15 words) that NEVER copies or paraphrases guided_experiment.\n"
        "- At least 2 columns with unique non-blank keys and labels (align: left, center, or right).\n"
        "- At least 2 rows; every row must populate at least one column key with strings or finite numbers.\n"
        "- highlightColumn must match a column key (or '')."
    ),
    "CashFlowTimelineChart": (
        "- At least 2 periods in strictly increasing year order (year >= 1) with finite cashFlow.\n"
        "- Only the last period may set isTerminal: true, and then discountRate must exceed terminalGrowth.\n"
        "- Finite discountRate (> -100), terminalGrowth, and initialOutflow (0 when none)."
    ),
    "CapitalStructureCurveChart": (
        "- At least 2 points in strictly increasing debtRatio order from 0 to 90 (0 <= debtRatio < 100; NEVER include "
        "debtRatio 100), finite rates/values, and non-blank creditRating.\n"
        "- currentDebtRatio in [0, 100], finite unleveredValue, and a fresh conceptual subtitle (<=15 words, never "
        "copying guided_experiment). Emit ONLY schema properties (no assumptionsNote or footnote)."
    ),
    "FinancialStatementBridge": (
        "- First step is the only 'start', last is the only 'total'; unique non-blank step ids.\n"
        "- Positive move sizes for 'add' and 'subtract'; every 'subtotal' and 'total' matches the running total."
    ),
    "DistributionChart": (
        "- preset in normal|fat_tails|skewed_right|skewed_left; finite mean; stdDev > 0.\n"
        "- Optional skewness in [-2, 2] (>0 for skewed_right, <0 for skewed_left); omit skewness or set 0 when "
        "symmetric (never pass null).\n"
        "- Write a fresh conceptual subtitle (<=15 words) that NEVER copies or paraphrases guided_experiment."
    ),
    "CompoundGrowthVisualizer": (
        "- mode in future_value|present_value|compare_rates; principal > 0; annualRatePct in [0, 40]; years in [1, 40].\n"
        "- compare_rates also requires compareRatePct in [0, 40] different from annualRatePct."
    ),
    "ConceptQuizCard": (
        "- At least 2 options with unique ids, correctOptionId matching one option id, non-blank topicLabel, "
        "and grounded sourceChunkId."
    ),
    "SlideDeckViewer": (
        "- Use only for an excerpt with image_path (source_kind slide or image); copy chunkId and imagePath, "
        "set assetUrl starting with /api/rag/api/assets/, and omit slides."
    ),
    "SensitivityMatrix": (
        "- Numeric 2D cells matching len(rowValues) x len(colValues), valid baseRowIdx and baseColIdx, "
        "and grounded sourceChunkIds."
    ),
    "FormulaBreakdownCard": (
        "- Simple single-backslash LaTeX (e.g. 'A = L + E'), concise plainSummary, variables with symbol/name/meaning/"
        "unit/finite numeric exampleValue, and a brief grounded workedExample matching the step's topic."
    ),
    "CorporateLifeCycleMap": (
        "- activeStages and stageInsights use valid life-cycle stages and focusDimension grounded in the excerpts."
    ),
    "ExcerptComparisonPanel": (
        "- Compare grounded excerpts using exact chunkId, sourceKind, label, excerpt, sourceUrl, and metaSummary."
    ),
    "SourceCitationCard": (
        "- Copy exact chunkId, sourceKind, module, moduleLabel, metadata, and excerptPreview from the excerpt."
    ),
    "LectureVideoCard": (
        "- Copy exact chunkId, videoId, title, sourceUrl, duration, channel, module, and courses from a transcript excerpt."
    ),
    "FinancialStatementViewer": (
        "- Multi-period authentic or illustrative statement tables with exact subtotals and totals; set isIllustrative=true "
        "unless showing real company filings; never invent unverified company numbers."
    ),
    "ClassifySortActivity": (
        "- At least 2 distinct buckets and at least 2 items whose correctBucketId matches one of the bucket ids, "
        "each with a plain explanation."
    ),
    "PredictCheckCard": (
        "- mode predict|warmup|diagnostic; predict sets prompt plus options/correctOptionId or expectedNumeric; "
        "warmup supplies recall questions; diagnostic supplies 1-click confusion gap options."
    ),
}

_COLUMN_SCHEMA: dict[str, Any] = {
    "type": "object",
    "description": "Vertical container used only when stacking 2 or 3 custom widgets.",
    "properties": {
        "id": {"type": "string"},
        "component": {"const": "Column"},
        "children": {"type": "array", "items": {"type": "string"}, "minItems": 2, "maxItems": 3},
    },
    "required": ["id", "component", "children"],
    "additionalProperties": False,
}

_STOPWORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "do",
        "does",
        "for",
        "how",
        "in",
        "is",
        "it",
        "of",
        "on",
        "or",
        "the",
        "to",
        "vs",
        "what",
        "which",
        "why",
        "with",
    }
)


# ---------------------------------------------------------------------------------------------------
# SDK objects, built once and reused
# ---------------------------------------------------------------------------------------------------


@functools.cache
def _catalog_configs() -> tuple[CatalogConfig, CatalogConfig]:
    """The basic catalog and the Damodaran catalog, both at protocol 1.0."""
    basic = CatalogConfig(catalog=BasicCatalog(PROTOCOL_VERSION))
    custom = CatalogConfig.from_path(str(CATALOG_PATH), protocol_version=PROTOCOL_VERSION, catalog_id=CUSTOM_CATALOG_ID)
    return basic, custom


@functools.cache
def _catalog_component_schemas() -> dict[str, dict[str, Any]]:
    """Literal JSON schemas for the composable custom widgets, read directly from ``damodaran_catalog.json``."""
    raw = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    components = raw.get("components") or {}
    schemas: dict[str, dict[str, Any]] = {}
    for name in COMPOSABLE_WIDGET_NAMES:
        schema = copy.deepcopy(components[name])
        if name == "ConceptBreakdownMap":
            schema["description"] = _CONCEPT_MAP_PROMPT_DESCRIPTION
        schemas[name] = schema
    return schemas


def _normalize_target(
    target_widget: str | None,
    target_preset: str | None,
) -> tuple[str | None, str | None]:
    """Normalize ``target_widget`` (supporting ``ValuationCalculator:<preset>``) and ``target_preset``."""
    widget = target_widget.strip() if isinstance(target_widget, str) and target_widget.strip() else None
    preset = target_preset.strip() if isinstance(target_preset, str) and target_preset.strip() else None
    if widget and ":" in widget:
        head, _, tail = widget.partition(":")
        widget = head.strip() or None
        if preset is None and tail.strip():
            preset = tail.strip()
    return widget, preset


def _with_id_prop(schema: Mapping[str, Any], *, root_only: bool) -> dict[str, Any]:
    """Return a copy of ``schema`` with an explicit ``id`` property so models always emit component ids."""
    updated = copy.deepcopy(dict(schema))
    id_spec: dict[str, Any] = {"const": "root"} if root_only else {"type": "string"}
    existing_props = dict(updated.get("properties") or {})
    updated["properties"] = {"id": id_spec, **existing_props}
    required = list(updated.get("required") or [])
    if "id" not in required:
        required.insert(0, "id")
    updated["required"] = required
    return updated


def _narrow_calculator_schema(schema: dict[str, Any], preset: str | None) -> dict[str, Any]:
    """Narrow ``ValuationCalculator`` JSON schema to a single preset and its contract keys when known."""
    if preset is None:
        return schema
    if preset in PRESET_INPUTS:
        schema["properties"]["preset"] = {"const": preset}
        input_keys = sorted(PRESET_INPUTS[preset])
        formula_keys = sorted(PRESET_FORMULAS[preset])
        inputs_schema = schema["properties"]["inputs"]
        inputs_schema["minItems"] = len(input_keys)
        inputs_schema["maxItems"] = len(input_keys)
        inputs_schema["items"]["properties"]["key"] = {"type": "string", "enum": input_keys}
        outputs_schema = schema["properties"]["outputs"]
        outputs_schema["items"]["properties"]["formulaKey"] = {"type": "string", "enum": formula_keys}
    elif preset == "custom":
        schema["properties"]["preset"] = {"const": "custom"}
    return schema


@functools.cache
def schema_prompt_for(target_widget: str | None = None, target_preset: str | None = None) -> str:
    """Targeted A2UI v1.0 schema prompt for one composable widget (or all 16 when untargeted).

    Uses plain markdown headings (never ``BLOCK_TAGS``) and literal JSON schemas only: zero ``<a2ui-json>``
    tags, zero ``@path`` bindings, zero ``dataModel`` instructions, and zero unused basic form controls.
    """
    widget, preset = _normalize_target(target_widget, target_preset)
    schemas = _catalog_component_schemas()
    envelope = (
        "## A2UI v1.0 Surface Envelope\n"
        "Return exactly two literal JSON messages (no bindings or wrapper tags):\n"
        f'1. {{"version":"{PROTOCOL_VERSION}","createSurface":{{"surfaceId":"{WIDGETS_SURFACE_ID}",'
        f'"catalogId":"{CUSTOM_CATALOG_ID}"}}}}\n'
        f'2. {{"version":"{PROTOCOL_VERSION}","updateComponents":{{"surfaceId":"{WIDGETS_SURFACE_ID}",'
        '"components":[...]}}'
    )
    if widget in schemas:
        narrowed = _with_id_prop(schemas[widget], root_only=True)
        if widget == "ValuationCalculator":
            narrowed = _narrow_calculator_schema(narrowed, preset)
        label = f"{widget} ({preset})" if widget == "ValuationCalculator" and preset else widget
        compact = json.dumps(narrowed, separators=(",", ":"))
        return (
            f"{envelope}\n\n"
            f"## Component Schema: {label}\n"
            'Emit one component with "id":"root" matching this JSON schema:\n'
            f"```json\n{compact}\n```"
        )

    bundle: dict[str, dict[str, Any]] = {"Column": _COLUMN_SCHEMA}
    for name in COMPOSABLE_WIDGET_NAMES:
        bundle[name] = _with_id_prop(schemas[name], root_only=False)
    compact_all = json.dumps(bundle, separators=(",", ":"))
    return (
        f"{envelope}\n\n"
        "## Composable Component Schemas\n"
        'Emit 1 custom widget as "id":"root", or stack 2-3 custom widgets inside a "Column" root. '
        "Every component must match its schema below:\n"
        f"```json\n{compact_all}\n```"
    )


@functools.cache
def widget_rules_for(target_widget: str | None = None, target_preset: str | None = None) -> str:
    """Concise grounding, layout, and component rules scoped to ``target_widget`` / ``target_preset``."""
    widget, preset = _normalize_target(target_widget, target_preset)
    if widget == "ValuationCalculator":
        if preset in _PRESET_RULE_LINES:
            preset_block = _PRESET_RULE_LINES[preset]
        elif preset == "custom":
            preset_block = "- custom: supply descriptive input keys and formulaKeys matching your formula."
        else:
            preset_block = "\n".join(_PRESET_RULE_LINES.values()) + "\n- custom: use only when no named preset fits."
        calc_rules = (
            "## ValuationCalculator Rules\n"
            "Rates are in percent units (4.5 means 4.5%). Every input needs key, label, value "
            "(min <= value <= max), min, max, step (> 0), unit, and description. Every output needs "
            "key, label, formulaKey, unit, and highlight.\n"
            f"{preset_block}"
        )
        return f"{_COMMON_WIDGET_RULES}\n\n{calc_rules}"

    if widget in _WIDGET_SPECIFIC_RULES:
        return f"{_COMMON_WIDGET_RULES}\n\n## {widget} Rules\n{_WIDGET_SPECIFIC_RULES[widget]}"

    return (
        f"{_COMMON_WIDGET_RULES}\n"
        "- At most 3 custom widgets; if the question is definitional with no numeric, quiz, or lifecycle fit, "
        "use one FormulaBreakdownCard or ExcerptComparisonPanel.\n\n"
        "## ValuationCalculator Presets\n"
        "Rates are in percent units (4.5 means 4.5%); every input has min <= value <= max and step > 0.\n"
        + "\n".join(_PRESET_RULE_LINES.values())
        + "\n\n## Chart & Visual Constraints\n"
        + "\n".join(
            f"- {name}: " + " ".join(rule.replace("\n", " ").split())
            for name, rule in _WIDGET_SPECIFIC_RULES.items()
            if name
            in {
                "ConceptBreakdownMap",
                "FinancialComparisonTable",
                "CashFlowTimelineChart",
                "CapitalStructureCurveChart",
                "FinancialStatementBridge",
                "DistributionChart",
                "CompoundGrowthVisualizer",
                "ConceptQuizCard",
                "SlideDeckViewer",
            }
        )
    )


@functools.cache
def _schema_prompt() -> str:
    """Untargeted A2UI v1.0 schema prompt covering all 16 composable widgets."""
    return schema_prompt_for(None, None)


def validate_messages(messages: list[dict]) -> None:
    """STRICT validation of v1.0 messages against both catalogs. Raises ValueError with the SDK's text."""
    if not isinstance(messages, list):
        raise ValueError("messages must be a list")
    basic, custom = _catalog_configs()
    processor = MessageProcessor(
        catalogs=[basic.catalog, custom.catalog],
        options=MessageProcessorOptions(validation_config=STRICT_VALIDATION),
    )
    try:
        processor.process_messages(messages)
    except Exception as err:  # A2uiError is a ValueError; anything else is a malformed message shape
        raise ValueError(str(err) or type(err).__name__) from err


# ---------------------------------------------------------------------------------------------------
# Shared builders
# ---------------------------------------------------------------------------------------------------


def _surface_messages(surface_id: str, components: list[dict]) -> list[dict]:
    """createSurface first, then one updateComponents carrying every component (one must be "root")."""
    return [
        {"version": PROTOCOL_VERSION, "createSurface": {"surfaceId": surface_id, "catalogId": CUSTOM_CATALOG_ID}},
        {"version": PROTOCOL_VERSION, "updateComponents": {"surfaceId": surface_id, "components": components}},
    ]


def _used_numbers(used_indices: Sequence[int], count: int) -> list[int]:
    """1-based excerpt numbers in the order given, without duplicates or out-of-range values."""
    numbers: list[int] = []
    for number in used_indices:
        if isinstance(number, bool) or not isinstance(number, int):
            continue
        if 1 <= number <= count and number not in numbers:
            numbers.append(number)
    return numbers


def _excerpt_preview(text: str, limit: int = PREVIEW_CHARS) -> str:
    """The first ``limit`` characters with runs of whitespace collapsed to single spaces."""
    return " ".join(text.split())[:limit]


def _module_fields(chunk: RetrievedChunk) -> tuple[str, str]:
    """The canonical module slug and its friendly label for a Chunk."""
    module = canonical_module(chunk.module)
    return module, module_label(module)


# ---------------------------------------------------------------------------------------------------
# Sources surface (deterministic)
# ---------------------------------------------------------------------------------------------------


SLIDE_KINDS = ("slide", "image")  # the source kinds whose Chunks can carry a slide PNG


def slide_png_path(chunk: RetrievedChunk) -> str:
    """The served path of the slide PNG a SlideDeckViewer shows for ``chunk``, or "" when it has none. This is the
    one slide-evidence rule (``offline_models.shows_evidence`` and the sources surface both apply it): a ``slide`` or
    ``image`` Chunk whose ``image_path`` is non-empty and shaped like a path the asset route serves
    (``slide_linker.is_served_path``: ``assets/...png``, no ``..``). The disk is not read here: a retriever fills a
    slide Chunk's ``image_path`` only with a PNG it found on disk (``attach_slide_images``), so without ``assets/``
    no slide Chunk has one and every slide viewer gives way to its stand-in."""
    if chunk.source_kind not in SLIDE_KINDS:
        return ""
    path = chunk.image_path.strip()
    return path if is_served_path(path) else ""


def has_slide_png(chunk: RetrievedChunk) -> bool:
    """Whether ``chunk`` can feed a SlideDeckViewer (``slide_png_path``)."""
    return bool(slide_png_path(chunk))


def slide_pngs_available(modules: Iterable[str] = (), *, corpus_root: str | os.PathLike[str] | None = None) -> bool:
    """Whether slide PNGs are on disk under ``corpus_root`` (None: the default corpus root) for at least one of
    ``modules``: corpus module slugs, raw module names or course slugs, in any mix. No ``modules`` means any module.
    False without ``assets/``: the index of an absent folder is empty."""
    index = _slide_index(corpus_root)
    if not index.assets:
        return False
    wanted = {
        canonical_module(raw)
        for name in modules
        for raw in (COURSE_CORPUS_MODULES.get(name) or MODULE_MAP.get(name) or (name,))
    }
    return not wanted or any(canonical_module(module) in wanted for module in index.by_module)


def _slide_index(corpus_root: str | os.PathLike[str] | None) -> SlideImageIndex:
    """The slide PNGs on disk under ``corpus_root``; None is the default corpus root, the one a retriever built
    without a root links from."""
    return slide_image_index() if corpus_root is None else slide_image_index(corpus_root)


def _slide_frames(chunk: RetrievedChunk, corpus_root: str | os.PathLike[str] | None = None) -> list[dict[str, Any]]:
    """The deck a SlideDeckViewer pages through (``SlideImageIndex.deck_for``, v2 SPEC 8.4): the chunk's slide and
    the slides after it in its document, as BFF asset URLs. Empty without slide PNGs on disk under ``corpus_root``
    (None: the default corpus root), and when that root's deck does not open on the chunk's own slide (the chunk
    was linked under another root): the card then shows its one image."""
    index = _slide_index(corpus_root)
    if not index.assets:
        return []
    deck = [
        {
            "imagePath": slide.served_path,
            "assetUrl": asset_url(slide.served_path),
            "page": slide.page,
            "caption": slide.description,
        }
        for slide in index.deck_for(chunk)
    ]
    own = slide_png_path(chunk)
    return deck if deck and (not own or deck[0]["imagePath"] == own) else []


def _slide_deck(
    number: int, chunk: RetrievedChunk, *, corpus_root: str | os.PathLike[str] | None = None
) -> dict[str, Any]:
    """The slide viewer of a Chunk with a slide PNG (``slide_png_path``): its own image, and the deck after it when
    ``corpus_root`` (None: the default corpus root) holds more of its document's slides. A slide Chunk has no
    ``page`` of its own, so its card takes its PNG's page, else the first page it covers."""
    module, label = _module_fields(chunk)
    path = slide_png_path(chunk) or chunk.image_path
    deck = _slide_frames(chunk, corpus_root)
    lead_page = deck[0]["page"] if deck else None
    card: dict[str, Any] = {
        "id": f"card_{number}",
        "component": "SlideDeckViewer",
        "chunkId": chunk.id,
        "imagePath": path,
        "assetUrl": asset_url(path),
        "page": chunk.page if chunk.page is not None else lead_page if lead_page is not None else chunk.page_start,
        "module": module,
        "moduleLabel": label,
        "sourceId": chunk.source,
        "imageDescription": chunk.text,
        "sourceUrl": chunk.source_url,
    }
    if len(deck) > 1:  # one slide needs no deck: the card's own image is it
        card["slides"] = deck
    return card


def _lecture_card(number: int, chunk: RetrievedChunk) -> dict[str, Any]:
    module, label = _module_fields(chunk)
    return {
        "id": f"card_{number}",
        "component": "LectureVideoCard",
        "chunkId": chunk.id,
        "videoId": chunk.video_id,
        "title": chunk.title,
        "sourceUrl": chunk.source_url,
        "duration": chunk.duration,
        "channel": chunk.channel,
        "module": module,
        "moduleLabel": label,
        "chunkNo": chunk.chunk_no,
        "chunkCount": chunk.chunk_count,
        "courses": split_courses(chunk.courses),
    }


def _citation_card(number: int, chunk: RetrievedChunk, *, used: bool) -> dict[str, Any]:
    module, label = _module_fields(chunk)
    return {
        "id": f"card_{number}",
        "component": "SourceCitationCard",
        "chunkId": chunk.id,
        "sourceKind": chunk.source_kind,
        "module": module,
        "moduleLabel": label,
        "docType": chunk.doc_type,
        "title": chunk.title,
        "heading": chunk.heading,
        "session": chunk.session,
        "sourceUrl": chunk.source_url,
        "pageStart": chunk.page_start,
        "pageEnd": chunk.page_end,
        "videoId": chunk.video_id,
        "duration": chunk.duration,
        "excerptPreview": _excerpt_preview(chunk.text),
        "usedByAnswer": used,
    }


def _source_card(
    number: int,
    chunk: RetrievedChunk,
    *,
    used: bool,
    show_image: bool,
    corpus_root: str | os.PathLike[str] | None = None,
) -> dict[str, Any] | None:
    """One card per Chunk. A Chunk with a slide PNG (``slide_png_path``: a slide or image Chunk) gets the slide
    viewer only when the answer used it (or lists it in ``answer.images``) and the answer is not a refusal;
    otherwise it gets a citation card with no image. A Chunk whose source kind is not a known kind is left out,
    because no card can state it validly."""
    if show_image and has_slide_png(chunk):
        return _slide_deck(number, chunk, corpus_root=corpus_root)
    if chunk.source_kind == "transcript":
        return _lecture_card(number, chunk)
    if chunk.source_kind in SOURCE_KINDS:
        return _citation_card(number, chunk, used=used)
    return None


def build_sources_surface(
    answer: Answer, used_indices: Sequence[int], *, corpus_root: str | os.PathLike[str] | None = None
) -> list[dict]:
    """The sources-surface messages. Used Chunks first (in ``used_indices`` order), then the rest in rank
    order. Always emitted: with no Chunks it shows an empty-state Text. ``corpus_root`` is where the Chunks' slide
    PNGs live (None: the default corpus root): a slide viewer's deck is read from it."""
    chunks = list(answer.chunks)
    used = _used_numbers(used_indices, len(chunks))
    used_set = set(used)
    refusal = answer.text == REFUSAL
    listed_images = set() if refusal else {ref.id for ref in answer.images}
    order = used + [number for number in range(1, len(chunks) + 1) if number not in used_set]

    cards: list[dict[str, Any]] = []
    for number in order:
        chunk = chunks[number - 1]
        show_image = number in used_set or chunk.id in listed_images
        card = _source_card(
            number, chunk, used=number in used_set, show_image=show_image and not refusal, corpus_root=corpus_root
        )
        if card is not None:
            cards.append(card)

    if not chunks:
        components: list[dict[str, Any]] = [
            {"id": "root", "component": "Column", "children": ["empty_note"]},
            {"id": "empty_note", "component": "Text", "text": EMPTY_EVIDENCE_TEXT},
        ]
    else:
        components = [{"id": "root", "component": "Column", "children": [card["id"] for card in cards]}, *cards]
    return _surface_messages(SOURCES_SURFACE_ID, components)


# ---------------------------------------------------------------------------------------------------
# Widgets surface: refusal card and fallback panel (deterministic)
# ---------------------------------------------------------------------------------------------------


def _terms(text: str) -> set[str]:
    """Lowercase words without stopwords, with a trailing "s" dropped from longer words (plurals)."""
    terms: set[str] = set()
    for word in re.findall(r"[a-z0-9]+", text.lower()):
        if word in _STOPWORDS:
            continue
        if len(word) > 3 and word.endswith("s"):
            word = word[:-1]
        terms.add(word)
    return terms


def _suggested_modules(question: str) -> list[str]:
    """Up to SUGGESTION_LIMIT canonical modules: most word overlap with the question first, ties in
    MODULE_MAP order. With no overlap at all, the first modules in MODULE_MAP order."""
    asked = _terms(question)
    ranked = sorted(
        (-len(asked & _terms(f"{slug} {module_label(slug)}")), index, slug) for index, slug in enumerate(MODULE_MAP)
    )
    return [slug for _, _, slug in ranked[:SUGGESTION_LIMIT]]


def build_refusal_surface(answer: Answer, question: str) -> list[dict]:
    """The widgets-surface refusal card: the answer text, and buttons that filter by a course module."""
    slugs = _suggested_modules(question)
    button_ids = [f"btn_{index}" for index in range(len(slugs))]
    components: list[dict[str, Any]] = [
        {"id": "root", "component": "Card", "child": "body"},
        {
            "id": "body",
            "component": "Column",
            "children": ["refusal_text", "suggest_text", *button_ids],
        },
        {"id": "refusal_text", "component": "Text", "text": answer.text},
        {"id": "suggest_text", "component": "Text", "text": SUGGESTION_TEXT},
    ]
    for index, slug in enumerate(slugs):
        components.append(
            {
                "id": f"btn_{index}",
                "component": "Button",
                "child": f"btn_{index}_label",
                "action": {
                    "event": {
                        "name": "apply_module_filter",
                        "context": {"module": slug, "question": question},
                    }
                },
            }
        )
        components.append({"id": f"btn_{index}_label", "component": "Text", "text": module_label(slug)})
    return _surface_messages(WIDGETS_SURFACE_ID, components)


def _meta_summary(chunk: RetrievedChunk, label: str) -> str:
    parts = [label, chunk.source_kind]
    if chunk.page_start is not None:
        page = f"p. {chunk.page_start}"
        if chunk.page_end is not None and chunk.page_end != chunk.page_start:
            page += f"-{chunk.page_end}"
        parts.append(page)
    elif chunk.chunk_no is not None:
        part = f"part {chunk.chunk_no}"
        if chunk.chunk_count:
            part += f" of {chunk.chunk_count}"
        parts.append(part)
    return " · ".join(parts)


def _excerpt_item(chunk: RetrievedChunk) -> dict[str, Any]:
    _, label = _module_fields(chunk)
    return {
        "chunkId": chunk.id,
        "sourceKind": chunk.source_kind,
        "label": chunk.title or chunk.heading or chunk.file or chunk.id,
        "excerpt": _excerpt_preview(chunk.text),
        "sourceUrl": chunk.source_url,
        "metaSummary": _meta_summary(chunk, label),
    }


def _fallback_panel(chunks: Sequence[RetrievedChunk], used: Sequence[int]) -> list[dict]:
    """An ExcerptComparisonPanel of the used Chunks, in used order. [] when none were used."""
    picked = [chunks[number - 1] for number in used if chunks[number - 1].source_kind in SOURCE_KINDS]
    if not picked:
        return []
    components = [
        {
            "id": "root",
            "component": "ExcerptComparisonPanel",
            "title": PANEL_TITLE,
            "items": [_excerpt_item(chunk) for chunk in picked],
            "highlightTerms": [],
        }
    ]
    return _surface_messages(WIDGETS_SURFACE_ID, components)


# ---------------------------------------------------------------------------------------------------
# Widgets surface: LLM composition
# ---------------------------------------------------------------------------------------------------


def _prompt_excerpts(chunks: Sequence[RetrievedChunk], used: Sequence[int]) -> list[RetrievedChunk]:
    """Up to EXCERPT_LIMIT Chunks for the prompt: used ones first, then the rest in rank order."""
    used_set = set(used)
    ordered = [chunks[number - 1] for number in used] + [
        chunk for number, chunk in enumerate(chunks, start=1) if number not in used_set
    ]
    return ordered[:EXCERPT_LIMIT]


def _excerpt_block(excerpts: Sequence[RetrievedChunk]) -> str:
    """The numbered excerpts a composing model reads. An excerpt with a slide PNG (``slide_png_path``) states its
    ``image_path``: the only excerpts a SlideDeckViewer may be built from (WIDGET_RULES)."""
    return "\n\n".join(
        f'<excerpt n="{number}" chunk_id="{html.escape(chunk.id, quote=True)}" '
        f'source_kind="{chunk.source_kind}" {_image_attribute(chunk)}'
        f'module="{html.escape(module_label(canonical_module(chunk.module)), quote=True)}">\n'
        f"{chunk.text}\n</excerpt>"
        for number, chunk in enumerate(excerpts, start=1)
    )


def _image_attribute(chunk: RetrievedChunk) -> str:
    path = slide_png_path(chunk)
    return f'image_path="{html.escape(path, quote=True)}" ' if path else ""


def _compose_messages(
    question: str,
    answer: Answer,
    excerpts: Sequence[RetrievedChunk],
    *,
    target_widget: str | None = None,
    target_preset: str | None = None,
) -> list[dict[str, str]]:
    system = (
        f"{OUTPUT_RULES}\n\n"
        f"{widget_rules_for(target_widget, target_preset)}\n\n"
        f"{schema_prompt_for(target_widget, target_preset)}"
    )
    user = (
        f"Question: {question}\n\n"
        f"Grounded answer (shown to the user):\n{answer.text}\n\n"
        "Course excerpts (the only source of numbers, formulas, quiz items and chunk IDs):\n\n"
        f"{_excerpt_block(excerpts)}"
    )
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def _model_reply(llm: Any, model: str, messages: list[dict[str, str]]) -> str:
    response = llm.chat.completions.create(
        model=model,
        messages=messages,
        max_tokens=COMPOSE_MAX_TOKENS,
        extra_body={"thinking": {"type": "disabled"}},
    )
    choice = response.choices[0]
    if getattr(choice, "finish_reason", None) == "length":
        raise ValueError("model output was cut off at max_tokens")
    content = choice.message.content
    if not isinstance(content, str) or not content.strip():
        raise ValueError("model returned no content")
    return content


_WRAPPER_TAG = re.compile(r"</?a2ui-json\s*>", re.IGNORECASE)
_OPENING_FENCE = re.compile(r"^```[A-Za-z0-9_-]*[ \t]*\n?")
_CLOSING_FENCE = re.compile(r"\n?```\s*$")


def _reject_constant(name: str) -> None:
    """json.loads accepts NaN, Infinity and -Infinity by default. They are not JSON, so a reply with one is
    rejected."""
    raise ValueError(f"reply contains {name}, which is not valid JSON")


def parse_widget_messages(content: str) -> list[dict]:
    """The model's reply as a list of message dicts. Accepts a bare array, or {"messages": [...]}.
    Code fences and <a2ui-json> tags are removed first. Anything else is a ValueError, including NaN and
    Infinity."""
    text = _WRAPPER_TAG.sub("", content).strip()
    if text.startswith("```"):
        text = _CLOSING_FENCE.sub("", _OPENING_FENCE.sub("", text, count=1)).strip()
    value = json.loads(text, parse_constant=_reject_constant)
    if isinstance(value, dict):
        value = value.get("messages")
    if not isinstance(value, list) or not value:
        raise ValueError("reply is not a JSON array of A2UI messages")
    if not all(isinstance(message, dict) for message in value):
        raise ValueError("a reply message is not a JSON object")
    return value


def _force_surface(messages: list[dict]) -> list[dict]:
    """The widgets surface id on every operation that carries one; the composer's catalog id on
    createSurface. Both are the composer's to set, not the model's."""
    for message in messages:
        for operation in message.values():
            if isinstance(operation, dict) and "surfaceId" in operation:
                operation["surfaceId"] = WIDGETS_SURFACE_ID
        create = message.get("createSurface")
        if isinstance(create, dict):
            create["catalogId"] = CUSTOM_CATALOG_ID
    first = messages[0].get("createSurface")
    if not isinstance(first, dict) or first.get("surfaceId") != WIDGETS_SURFACE_ID:
        raise ValueError("first message is not createSurface for the widgets surface")
    return messages


def _check_valuation_presets(messages: list[dict]) -> None:
    """A named preset's inputs must be exactly the contract keys, and its outputs must use its formula
    keys. Otherwise the widget cannot compute, so the surface is not used. ``custom`` is free-form."""
    for message in messages:
        for operation in message.values():
            if not isinstance(operation, dict):
                continue
            for component in operation.get("components") or []:
                if isinstance(component, dict) and component.get("component") == "ValuationCalculator":
                    _check_preset(component)


def _check_calculator_inputs(raw_inputs: Any, preset: str) -> None:
    """Every calculator slider needs finite bounds with min <= value <= max and step > 0."""
    if not isinstance(raw_inputs, list):
        raise ValueError(f"ValuationCalculator {preset} inputs must be a list")
    for item in raw_inputs:
        if not isinstance(item, dict):
            raise ValueError(f"ValuationCalculator {preset} input must be an object")
        key = item.get("key")
        value = _finite_number(item.get("value"))
        minimum = _finite_number(item.get("min"))
        maximum = _finite_number(item.get("max"))
        step = _finite_number(item.get("step"))
        if value is None or minimum is None or maximum is None or step is None:
            raise ValueError(f"ValuationCalculator {preset} input {key!r} needs finite value, min, max and step")
        if step <= 0:
            raise ValueError(f"ValuationCalculator {preset} input {key!r} step must be above 0")
        if not minimum <= value <= maximum:
            raise ValueError(
                f"ValuationCalculator {preset} input {key!r} value {value} must lie within [{minimum}, {maximum}]"
            )


def _check_preset(component: dict[str, Any]) -> None:
    preset = component.get("preset")
    if preset == "custom":
        _check_calculator_inputs(component.get("inputs") or [], "custom")
        return
    if not isinstance(preset, str) or preset not in PRESET_INPUTS:
        raise ValueError(f"ValuationCalculator preset {preset!r} is not one of the contract presets")
    raw_inputs = component.get("inputs") or []
    input_dicts = [item for item in raw_inputs if isinstance(item, dict)]
    inputs = {item.get("key") for item in input_dicts}
    if len(input_dicts) != len(inputs) or inputs != PRESET_INPUTS[preset]:
        raise ValueError(f"ValuationCalculator {preset} inputs do not match the contract keys")
    _check_calculator_inputs(raw_inputs, preset)
    formulas = {item.get("formulaKey") for item in component.get("outputs") or [] if isinstance(item, dict)}
    if not formulas <= PRESET_FORMULAS[preset]:
        raise ValueError(f"ValuationCalculator {preset} outputs use a formula key the preset does not define")


def _widget_components(messages: list[dict]) -> list[dict]:
    """Every component the messages carry, in order."""
    return [
        component
        for message in messages
        for operation in message.values()
        if isinstance(operation, dict)
        for component in operation.get("components") or []
        if isinstance(component, dict)
    ]


def _cited_chunk_ids(node: Any) -> list[Any]:
    """Every value under a sourceChunkId or sourceChunkIds key, at any depth. A sourceChunkIds list gives its
    items."""
    found: list[Any] = []
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "sourceChunkId":
                found.append(value)
            elif key == "sourceChunkIds":
                found.extend(value if isinstance(value, list) else [value])
            else:
                found.extend(_cited_chunk_ids(value))
    elif isinstance(node, list):
        for item in node:
            found.extend(_cited_chunk_ids(item))
    return found


def _check_grounding(messages: list[dict], excerpt_ids: frozenset[str]) -> None:
    """Every chunk a widget cites must be one of the excerpts given to the model for this turn. A made-up ID
    would point the user at a source the course does not contain, so the surface is not used."""
    for cited in _cited_chunk_ids(messages):
        if not isinstance(cited, str) or cited not in excerpt_ids:
            raise ValueError("a widget cites a chunk ID that is not one of the excerpts")


def _check_quiz_cards(messages: list[dict]) -> None:
    """A ConceptQuizCard needs at least QUIZ_MIN_OPTIONS options, a correctOptionId that is one of them, and a
    non-blank topicLabel. Otherwise the quiz cannot be graded or named, so the surface is not used."""
    for component in _widget_components(messages):
        if component.get("component") != "ConceptQuizCard":
            continue
        options = component.get("options")
        option_ids = [item.get("id") for item in options if isinstance(item, dict)] if isinstance(options, list) else []
        if len(option_ids) < QUIZ_MIN_OPTIONS:
            raise ValueError(f"ConceptQuizCard needs at least {QUIZ_MIN_OPTIONS} options")
        correct = component.get("correctOptionId")
        if not isinstance(correct, str) or correct not in option_ids:
            raise ValueError("ConceptQuizCard correctOptionId is not one of its option ids")
        topic = component.get("topicLabel")
        if not isinstance(topic, str) or not topic.strip():
            raise ValueError("ConceptQuizCard topicLabel is blank")


def _check_assessment_cards(messages: list[dict]) -> None:
    """A LessonAssessmentCard needs at least one question, unique non-blank question ids, at least
    QUIZ_MIN_OPTIONS options on every mcq or case_mcq question, and a passThreshold in (0, 1]. Otherwise
    the test cannot be taken or graded, so the surface is not used."""
    for component in _widget_components(messages):
        if component.get("component") != "LessonAssessmentCard":
            continue
        questions = component.get("questions")
        if not isinstance(questions, list) or not questions:
            raise ValueError("LessonAssessmentCard has no questions")
        seen: set[str] = set()
        for question in questions:
            if not isinstance(question, dict):
                raise ValueError("a LessonAssessmentCard question is not an object")
            question_id = question.get("id")
            if not isinstance(question_id, str) or not question_id.strip():
                raise ValueError("a LessonAssessmentCard question id is blank")
            if question_id in seen:
                raise ValueError(f"LessonAssessmentCard question id {question_id!r} repeats")
            seen.add(question_id)
            if question.get("kind") in ASSESSMENT_CHOICE_KINDS:
                options = question.get("options")
                option_ids = (
                    [item.get("id") for item in options if isinstance(item, dict)] if isinstance(options, list) else []
                )
                if len(option_ids) < QUIZ_MIN_OPTIONS:
                    raise ValueError(
                        f"LessonAssessmentCard question {question_id!r} needs at least {QUIZ_MIN_OPTIONS} options"
                    )
        threshold = component.get("passThreshold")
        if isinstance(threshold, bool) or not isinstance(threshold, (int, float)) or not 0 < threshold <= 1:
            raise ValueError("LessonAssessmentCard passThreshold must be a number in (0, 1]")


def _finite_number(value: Any) -> float | None:
    """A JSON number (never a bool) as a finite float, else None."""
    return float(value) if _is_finite(value) else None


def _entries(component: Mapping[str, Any], key: str, widget: str) -> list[Mapping[str, Any]]:
    """The component's list of objects under ``key``, with at least CHART_MIN_POINTS entries."""
    items = component.get(key)
    if not isinstance(items, list) or len(items) < CHART_MIN_POINTS or not all(isinstance(i, dict) for i in items):
        raise ValueError(f"{widget} needs at least {CHART_MIN_POINTS} {key}")
    return items


def _check_cash_flow_timeline(component: Mapping[str, Any]) -> None:
    periods = _entries(component, "periods", "CashFlowTimelineChart")
    years: list[float] = []
    for index, period in enumerate(periods):
        year = _finite_number(period.get("year"))
        if year is None or year < 1 or _finite_number(period.get("cashFlow")) is None:
            raise ValueError("a CashFlowTimelineChart period needs a year of 1 or later and a finite cashFlow")
        if period.get("isTerminal") is True and index != len(periods) - 1:
            raise ValueError("only the last CashFlowTimelineChart period may be the terminal one")
        years.append(year)
    operating = years[:-1] if periods[-1].get("isTerminal") is True else years
    if any(later <= earlier for earlier, later in zip(operating, operating[1:], strict=False)) or years[-1] < max(
        operating, default=years[-1]
    ):
        raise ValueError("CashFlowTimelineChart periods are not in increasing year order")
    rate, growth = _finite_number(component.get("discountRate")), _finite_number(component.get("terminalGrowth"))
    if rate is None or rate <= -100 or growth is None or _finite_number(component.get("initialOutflow")) is None:
        raise ValueError(
            "CashFlowTimelineChart needs a finite discountRate above -100, terminalGrowth and initialOutflow"
        )
    if periods[-1].get("isTerminal") is True and not rate > growth:
        raise ValueError("CashFlowTimelineChart discountRate must exceed terminalGrowth for a terminal value")


def _check_capital_structure_curve(component: Mapping[str, Any]) -> None:
    points = _entries(component, "points", "CapitalStructureCurveChart")
    ratios: list[float] = []
    for point in points:
        ratio = _finite_number(point.get("debtRatio"))
        values = [_finite_number(point.get(key)) for key in ("wacc", "costOfEquity", "afterTaxCostOfDebt", "firmValue")]
        if ratio is None or not 0 <= ratio < 100 or any(value is None for value in values):
            raise ValueError(
                "a CapitalStructureCurveChart point needs a debtRatio in [0, 100) and finite rates and value"
            )
        rating = point.get("creditRating")
        if not isinstance(rating, str) or not rating.strip():
            raise ValueError("a CapitalStructureCurveChart point has a blank creditRating")
        ratios.append(ratio)
    if any(later <= earlier for earlier, later in zip(ratios, ratios[1:], strict=False)):
        raise ValueError("CapitalStructureCurveChart points are not in increasing debtRatio order")
    current = _finite_number(component.get("currentDebtRatio"))
    if current is None or not 0 <= current <= 100 or _finite_number(component.get("unleveredValue")) is None:
        raise ValueError("CapitalStructureCurveChart needs a currentDebtRatio in [0, 100] and a finite unleveredValue")


def _check_statement_bridge(component: Mapping[str, Any]) -> None:
    steps = _entries(component, "steps", "FinancialStatementBridge")
    kinds = [step.get("kind") for step in steps]
    if kinds[0] != "start" or kinds[-1] != "total" or kinds.count("start") != 1 or kinds.count("total") != 1:
        raise ValueError("a FinancialStatementBridge has one start step first and one total step last")
    ids = [step.get("id") for step in steps]
    if not all(isinstance(step_id, str) and step_id.strip() for step_id in ids) or len(set(ids)) != len(ids):
        raise ValueError("FinancialStatementBridge step ids must be unique and non-blank")
    target_step_id = component.get("targetStepId")
    if target_step_id is not None and (not isinstance(target_step_id, str) or target_step_id not in ids):
        raise ValueError(f"FinancialStatementBridge targetStepId {target_step_id!r} must match one of its step ids")
    running = 0.0
    for step in steps:
        amount = _finite_number(step.get("amount"))
        if amount is None:
            raise ValueError("a FinancialStatementBridge step has no finite amount")
        kind = step.get("kind")
        if kind == "start":
            running = amount
        elif kind == "add":
            running += abs(amount)
        elif kind == "subtract":
            running -= abs(amount)
        elif abs(amount - running) > max(BRIDGE_TOLERANCE_ABS, BRIDGE_TOLERANCE_REL * max(abs(amount), abs(running))):
            raise ValueError(f"FinancialStatementBridge {kind} {step.get('id')!r} does not equal the running total")


_TOKEN_RE = re.compile(r"[a-z0-9]+")
_OVERLAP_STOPWORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "for",
        "from",
        "in",
        "is",
        "it",
        "of",
        "on",
        "or",
        "the",
        "to",
    }
)
_EXPERIMENT_OVERLAP_THRESHOLD = 0.65
_CLICK_ARROW_PHRASE_RE = re.compile(
    r"\b(?:"
    r"(?:click|tap)\s+(?:on\s+)?(?:each|any|the|a)\s+(?:card|node|bar|tab|item|box|pitfall|slider)s?|"
    r"(?:click|tap)\s+to\s+(?:inspect|explore|see|compare|view)|"
    r"follow\s+(?:the|its|each)\s+arrows?|"
    r"select\s+(?:a|any|each)\s+(?:node|card|bar)s?|"
    r"drag\s+(?:the|each|any)\s+sliders?"
    r")\b",
    re.IGNORECASE,
)
_CONCEPT_MAP_JARGON_RE = re.compile(
    r"\b(?:"
    r"widgets?|chunks|rag|a2ui|breakdown\s+card|confusion-breaker|try\s+this\s+experiment|"
    r"nodes?|arrows?|pitfalls?|click|"
    r"acc-\d{3}|stat-\d{3}|fin-\d{3}|cf-\d{3}|val-\d{3}|inv-\d{3}|clc-\d{3}"
    r")\b",
    re.IGNORECASE,
)
_PASCAL_WIDGET_RE = re.compile(r"\b(?:" + "|".join(re.escape(name) for name in WIDGET_NAMES) + r")\b")
_RAW_ROLE_RE = re.compile(r"\b(?:INPUT|DRIVER|OUTPUT|PITFALL)\b")
_PITFALL_POSITIVE_VERBS = frozenset(
    {
        "add",
        "adds",
        "anchor",
        "anchors",
        "boost",
        "boosts",
        "build",
        "builds",
        "create",
        "creates",
        "deliver",
        "delivers",
        "determine",
        "determines",
        "drive",
        "drives",
        "earn",
        "earns",
        "enable",
        "enables",
        "execute",
        "executes",
        "expand",
        "expands",
        "feed",
        "feeds",
        "form",
        "forms",
        "generate",
        "generates",
        "ground",
        "grounds",
        "grow",
        "grows",
        "guide",
        "guides",
        "help",
        "helps",
        "improve",
        "improves",
        "increase",
        "increases",
        "lead",
        "leads",
        "lift",
        "lifts",
        "make",
        "makes",
        "power",
        "powers",
        "produce",
        "produces",
        "raise",
        "raises",
        "set",
        "sets",
        "shape",
        "shapes",
        "strengthen",
        "strengthens",
        "support",
        "supports",
        "yield",
        "yields",
    }
)
_EXPERIMENT_TEXT_FIELDS = (
    "text",
    "title",
    "subtitle",
    "plainEnglishAnalogy",
    "tryThisPrompt",
    "experimentPrompt",
    "assumptionsNote",
    "footnote",
    "plainSummary",
)
_OVERLAP_TEXT_FIELDS = ("subtitle", "plainEnglishAnalogy", "tryThisPrompt")
_TABLE_ALIGNS = frozenset({"left", "center", "right"})


def _content_tokens(text: str) -> set[str]:
    return {tok for tok in _TOKEN_RE.findall(text.lower()) if len(tok) > 1 and tok not in _OVERLAP_STOPWORDS}


def _overlaps_guided_experiment(candidate: str, guided_experiment: str | None) -> bool:
    """Whether ``candidate`` duplicates, contains, or shares >= 65% content-token overlap with ``guided_experiment``."""
    if not guided_experiment or not guided_experiment.strip() or not candidate.strip():
        return False
    norm_candidate = " ".join(candidate.lower().split())
    norm_reference = " ".join(guided_experiment.lower().split())
    if norm_candidate == norm_reference:
        return True
    cand_tokens = _content_tokens(candidate)
    ref_tokens = _content_tokens(guided_experiment)
    if len(ref_tokens) >= 4 and norm_reference in norm_candidate:
        return True
    if len(cand_tokens) < 3 or len(ref_tokens) < 3:
        return False
    return len(cand_tokens & ref_tokens) / max(len(cand_tokens), len(ref_tokens)) >= _EXPERIMENT_OVERLAP_THRESHOLD


def _check_no_experiment_text(
    messages: list[dict[str, Any]],
    guided_experiment: str | None = None,
) -> None:
    """Reject duplicate experiment notes, standalone Text wrappers alongside custom widgets, 'try this experiment'
    copy, >=65% overlap with ``guided_experiment`` in subtitle/analogy fields, and click/arrow instruction copy."""
    components = _widget_components(messages)
    has_custom = any(component.get("component") in WIDGET_NAMES for component in components)
    button_child_ids = {
        component.get("child")
        for component in components
        if component.get("component") == "Button" and isinstance(component.get("child"), str)
    }
    for component in components:
        comp_id = component.get("id")
        comp_name = component.get("component")
        if comp_id == "experiment_note":
            raise ValueError("do not include an 'experiment_note' component; place the widget directly as 'root'")
        if has_custom and comp_name == "Text" and comp_id not in button_child_ids:
            raise ValueError(
                "do not add a standalone Text component alongside a custom widget; place the widget directly as 'root'"
            )
        for field in _EXPERIMENT_TEXT_FIELDS:
            value = component.get(field)
            if not isinstance(value, str) or not value.strip():
                continue
            if "try this experiment" in value.lower():
                raise ValueError(
                    f"do not include 'Try this experiment' in {comp_name or 'component'}.{field}; "
                    "the studio rail already shows the experiment prompt"
                )
        for field in _OVERLAP_TEXT_FIELDS:
            value = component.get(field)
            if not isinstance(value, str) or not value.strip():
                continue
            if _overlaps_guided_experiment(value, guided_experiment):
                raise ValueError(
                    f"{comp_name or 'component'}.{field} repeats the guided experiment; write fresh, distinct copy"
                )
            phrase = _CLICK_ARROW_PHRASE_RE.search(value)
            if phrase is not None:
                raise ValueError(
                    f"{comp_name or 'component'}.{field} contains UI click/arrow instruction {phrase.group(0)!r}; "
                    "use plain conceptual language instead"
                )


def _check_concept_map_jargon(text: str, field_name: str) -> None:
    match = _CONCEPT_MAP_JARGON_RE.search(text) or _PASCAL_WIDGET_RE.search(text) or _RAW_ROLE_RE.search(text)
    if match is not None:
        raise ValueError(
            f"ConceptBreakdownMap {field_name} contains internal jargon {match.group(0)!r}; use plain English"
        )


def _check_concept_breakdown_map(
    component: Mapping[str, Any],
    *,
    guided_experiment: str | None = None,
) -> None:
    """Validate structure, conciseness, connectivity, pitfall-verb semantics, and plain-English voice on a
    ``ConceptBreakdownMap``. Optional top-level fields (``title``, ``centralConcept``, ``plainEnglishAnalogy``,
    ``tryThisPrompt``) are checked when present so partial-dict unit tests stay compatible."""
    nodes = component.get("nodes")
    edges = component.get("edges")
    if not isinstance(nodes, list) or not isinstance(edges, list):
        raise ValueError("ConceptBreakdownMap needs nodes and edges")
    ids = [node.get("id") if isinstance(node, dict) else None for node in nodes]
    if not all(isinstance(node_id, str) and node_id.strip() for node_id in ids) or len(set(ids)) != len(ids):
        raise ValueError("ConceptBreakdownMap node ids must be unique and non-blank")

    node_by_id: dict[str, Mapping[str, Any]] = {}
    for node in nodes:
        assert isinstance(node, dict)
        node_id = str(node["id"])
        node_by_id[node_id] = node
        raw_label = node.get("label")
        label = " ".join(raw_label.split()) if isinstance(raw_label, str) else ""
        if not label:
            raise ValueError("a ConceptBreakdownMap node has a blank label")
        if len(label.split()) > 5 or len(label) > 48:
            raise ValueError(f"ConceptBreakdownMap node label {label!r} must be at most 5 words and 48 characters")
        _check_concept_map_jargon(label, f"node {node_id!r} label")
        if "plainExplanation" in node:
            raw_explanation = node.get("plainExplanation")
            explanation = " ".join(raw_explanation.split()) if isinstance(raw_explanation, str) else ""
            if not explanation:
                raise ValueError(f"ConceptBreakdownMap node {node_id!r} has a blank plainExplanation")
            if len(explanation) > 220:
                raise ValueError(f"ConceptBreakdownMap node {node_id!r} plainExplanation exceeds 220 characters")
            _check_concept_map_jargon(explanation, f"node {node_id!r} plainExplanation")

    seen_edges: set[tuple[str, str]] = set()
    connected: set[str] = set()
    for edge in edges:
        start, end = (edge.get("from"), edge.get("to")) if isinstance(edge, dict) else (None, None)
        if (
            not isinstance(start, str)
            or not isinstance(end, str)
            or start not in node_by_id
            or end not in node_by_id
            or start == end
        ):
            raise ValueError("a ConceptBreakdownMap edge must link two different node ids")
        pair = (start, end)
        if pair in seen_edges:
            raise ValueError(f"ConceptBreakdownMap has a duplicate edge from {start!r} to {end!r}")
        seen_edges.add(pair)
        connected.add(start)
        connected.add(end)
        raw_rel = edge.get("relationship")
        rel = " ".join(raw_rel.split()) if isinstance(raw_rel, str) else ""
        if not rel:
            raise ValueError(f"ConceptBreakdownMap edge {start!r} -> {end!r} has a blank relationship")
        if len(rel.split()) > 5 or len(rel) > 36:
            raise ValueError(f"ConceptBreakdownMap edge relationship {rel!r} must be at most 5 words and 36 characters")
        _check_concept_map_jargon(rel, f"edge {start!r} -> {end!r} relationship")
        if node_by_id[start].get("role") == "pitfall":
            first_word = rel.lower().split()[0]
            if first_word in _PITFALL_POSITIVE_VERBS:
                raise ValueError(
                    f"ConceptBreakdownMap pitfall edge {start!r} -> {end!r} uses positive verb {rel!r}; "
                    "use a distortion or contrast verb such as 'distorts', 'skews', 'overstates', or 'erodes'"
                )

    orphans = [node_id for node_id in node_by_id if node_id not in connected]
    if orphans:
        raise ValueError(f"ConceptBreakdownMap has orphan node(s) with no edges: {', '.join(orphans)}")

    title_clean: str | None = None
    if "title" in component:
        raw_title = component.get("title")
        title_clean = " ".join(raw_title.split()) if isinstance(raw_title, str) else ""
        if not title_clean:
            raise ValueError("ConceptBreakdownMap title must not be blank")
        if title_clean.lower().startswith("breaking down"):
            raise ValueError(
                "ConceptBreakdownMap title must not start with 'Breaking down'; use a concise descriptive title"
            )
        _check_concept_map_jargon(title_clean, "title")

    if "centralConcept" in component:
        raw_central = component.get("centralConcept")
        central_clean = " ".join(raw_central.split()) if isinstance(raw_central, str) else ""
        if not central_clean:
            raise ValueError("ConceptBreakdownMap centralConcept must not be blank")
        if title_clean is not None and title_clean.lower() == central_clean.lower():
            raise ValueError("ConceptBreakdownMap title and centralConcept must not be identical")
        _check_concept_map_jargon(central_clean, "centralConcept")

    if "plainEnglishAnalogy" in component:
        raw_analogy = component.get("plainEnglishAnalogy")
        analogy_clean = " ".join(raw_analogy.split()) if isinstance(raw_analogy, str) else ""
        if not analogy_clean:
            raise ValueError("ConceptBreakdownMap plainEnglishAnalogy must not be blank")
        if len(analogy_clean) > 240:
            raise ValueError("ConceptBreakdownMap plainEnglishAnalogy exceeds 240 characters")
        _check_concept_map_jargon(analogy_clean, "plainEnglishAnalogy")
        if _overlaps_guided_experiment(analogy_clean, guided_experiment):
            raise ValueError(
                "ConceptBreakdownMap plainEnglishAnalogy repeats the guided experiment; write a fresh everyday analogy"
            )

    if "tryThisPrompt" in component:
        raw_prompt = component.get("tryThisPrompt")
        if isinstance(raw_prompt, str) and raw_prompt.strip():
            _check_concept_map_jargon(" ".join(raw_prompt.split()), "tryThisPrompt")


def _check_comparison_table(component: Mapping[str, Any]) -> None:
    """Validate structure and key consistency of a ``FinancialComparisonTable``."""
    columns = component.get("columns")
    if not isinstance(columns, list) or len(columns) < 2 or not all(isinstance(col, dict) for col in columns):
        raise ValueError("FinancialComparisonTable needs at least 2 columns")
    col_keys: list[str] = []
    col_labels: list[str] = []
    for col in columns:
        key = col.get("key")
        if not isinstance(key, str) or not key.strip():
            raise ValueError("FinancialComparisonTable column key must be non-blank")
        label = col.get("label")
        if not isinstance(label, str) or not label.strip():
            raise ValueError("FinancialComparisonTable column label must be non-blank")
        if "align" in col and col.get("align") not in _TABLE_ALIGNS:
            raise ValueError(f"FinancialComparisonTable column {key!r} has invalid align {col.get('align')!r}")
        col_keys.append(key.strip())
        col_labels.append(" ".join(label.split()).lower())
    if len(set(col_keys)) != len(col_keys):
        raise ValueError("FinancialComparisonTable column keys must be unique")
    if len(set(col_labels)) != len(col_labels):
        raise ValueError("FinancialComparisonTable column labels must be unique")

    col_key_set = set(col_keys)
    if "highlightColumn" in component:
        highlight = component.get("highlightColumn")
        if not isinstance(highlight, str):
            raise ValueError("FinancialComparisonTable highlightColumn must be a string")
        if highlight != "" and highlight not in col_key_set:
            raise ValueError(f"FinancialComparisonTable highlightColumn {highlight!r} does not match any column key")

    rows = component.get("rows")
    if not isinstance(rows, list) or len(rows) < 2 or not all(isinstance(row, dict) for row in rows):
        raise ValueError("FinancialComparisonTable needs at least 2 rows")
    for index, row in enumerate(rows):
        matched_keys = set(row) & col_key_set
        if not matched_keys:
            raise ValueError(f"FinancialComparisonTable row {index} does not match any column key")
        for key in matched_keys:
            cell = row[key]
            if isinstance(cell, bool) or (isinstance(cell, (int, float)) and not _is_finite(cell)):
                raise ValueError(f"FinancialComparisonTable row {index} column {key!r} has an invalid numeric value")


def _check_distribution_chart(component: Mapping[str, Any]) -> None:
    mean, spread = _finite_number(component.get("mean")), _finite_number(component.get("stdDev"))
    skew = component.get("skewness", 0)
    if mean is None or spread is None or spread <= 0 or (skewness := _finite_number(skew)) is None:
        raise ValueError("DistributionChart needs a finite mean, a stdDev above 0 and a finite skewness")
    if not -2 <= skewness <= 2:
        raise ValueError("DistributionChart skewness must be between -2 and 2")


def _check_compound_growth(component: Mapping[str, Any]) -> None:
    principal, rate = _finite_number(component.get("principal")), _finite_number(component.get("annualRatePct"))
    years = _finite_number(component.get("years"))
    if principal is None or principal <= 0 or rate is None or not 0 <= rate <= 40 or years is None:
        raise ValueError("CompoundGrowthVisualizer needs a principal above 0 and an annualRatePct from 0 to 40")
    if not 1 <= years <= 40:
        raise ValueError("CompoundGrowthVisualizer years must be from 1 to 40")
    if component.get("mode") == "compare_rates":
        other = _finite_number(component.get("compareRatePct"))
        if other is None or not 0 <= other <= 40 or other == rate:
            raise ValueError("a compare_rates CompoundGrowthVisualizer needs a different compareRatePct from 0 to 40")


def _check_statement_viewer(component: Mapping[str, Any]) -> None:
    statements = component.get("statements")
    if not isinstance(statements, list) or not statements:
        raise ValueError("FinancialStatementViewer needs at least 1 statement tab")
    for stmt in statements:
        if not isinstance(stmt, dict):
            raise ValueError("FinancialStatementViewer statement entry must be an object")
        periods = stmt.get("periods")
        rows = stmt.get("rows")
        if not isinstance(periods, list) or not periods or not isinstance(rows, list) or not rows:
            raise ValueError("FinancialStatementViewer statement needs non-empty periods and rows")
        n_cols = len(periods)
        for row in rows:
            if not isinstance(row, dict) or not isinstance(row.get("values"), list) or len(row["values"]) != n_cols:
                raise ValueError("FinancialStatementViewer row values length must match periods count")


def _check_classify_sort(component: Mapping[str, Any]) -> None:
    buckets = _entries(component, "buckets", "ClassifySortActivity")
    bucket_ids = {str(b.get("id", "")) for b in buckets}
    items = _entries(component, "items", "ClassifySortActivity")
    for item in items:
        if str(item.get("correctBucketId", "")) not in bucket_ids:
            raise ValueError("ClassifySortActivity item correctBucketId must match one of its bucket ids")


def _check_predict_check_card(component: Mapping[str, Any]) -> None:
    mode = component.get("mode", "predict")
    if mode not in ("predict", "warmup", "diagnostic"):
        raise ValueError(f"PredictCheckCard invalid mode {mode!r}")
    if mode == "warmup":
        questions = component.get("questions")
        if not isinstance(questions, list) or not questions:
            raise ValueError("PredictCheckCard mode='warmup' requires at least 1 recall question")
    elif mode == "diagnostic":
        options = component.get("options")
        if not isinstance(options, list) or len(options) < 2:
            raise ValueError("PredictCheckCard mode='diagnostic' requires at least 2 diagnostic options")


_CHART_CHECKS = {
    "CashFlowTimelineChart": _check_cash_flow_timeline,
    "CapitalStructureCurveChart": _check_capital_structure_curve,
    "FinancialStatementBridge": _check_statement_bridge,
    "FinancialComparisonTable": _check_comparison_table,
    "DistributionChart": _check_distribution_chart,
    "CompoundGrowthVisualizer": _check_compound_growth,
    "FinancialStatementViewer": _check_statement_viewer,
    "ClassifySortActivity": _check_classify_sort,
    "PredictCheckCard": _check_predict_check_card,
}


def _check_course_widgets(
    messages: list[dict[str, Any]],
    *,
    guided_experiment: str | None = None,
) -> None:
    """The chart, table, and concept-map widgets' data must be drawable, consistent, and add up, and a composed
    surface never carries a LessonAssessmentCard: only the course's test endpoint issues one, because only it can
    grade it. Otherwise the surface is not used."""
    for component in _widget_components(messages):
        name = component.get("component")
        if name == "LessonAssessmentCard":
            raise ValueError("LessonAssessmentCard comes only from the course test endpoint; use ConceptQuizCard")
        if name == "ConceptBreakdownMap":
            _check_concept_breakdown_map(component, guided_experiment=guided_experiment)
            continue
        check = _CHART_CHECKS.get(name) if isinstance(name, str) else None
        if check is not None:
            check(component)


def _check_slide_urls(messages: list[dict]) -> None:
    """A SlideDeckViewer's assetUrl, when present, and each of its deck's slides' assetUrl must be a BFF asset URL:
    it starts with the BFF asset prefix, so the image is served by this app and never from another origin."""
    for component in _widget_components(messages):
        if component.get("component") != "SlideDeckViewer":
            continue
        slides = component.get("slides", [])
        urls = [component["assetUrl"]] if "assetUrl" in component else []
        urls += [slide.get("assetUrl") if isinstance(slide, dict) else None for slide in (slides or [])]
        if not all(isinstance(url, str) and url.startswith(BFF_ASSET_PREFIX) for url in urls):
            raise ValueError("SlideDeckViewer assetUrl is not a BFF asset URL")


def _model_widget_messages(
    llm: Any,
    model: str,
    question: str,
    answer: Answer,
    excerpts: Sequence[RetrievedChunk],
    *,
    target_widget: str | None = None,
    guided_experiment: str | None = None,
) -> list[dict[str, Any]]:
    """Call, parse, force the surface, validate. Raises ValueError (or the client's error) on any failure."""
    messages = _compose_messages(question, answer, excerpts, target_widget=target_widget)
    reply = _model_reply(llm, model, messages)
    widgets = _force_surface(parse_widget_messages(reply))
    validate_messages(widgets)
    _check_no_experiment_text(widgets, guided_experiment=guided_experiment)
    _check_valuation_presets(widgets)
    _check_grounding(widgets, frozenset(chunk.id for chunk in excerpts))
    _check_quiz_cards(widgets)
    _check_assessment_cards(widgets)
    _check_course_widgets(widgets, guided_experiment=guided_experiment)
    verify_widget_numbers(widgets)
    _check_slide_urls(widgets)
    return widgets


def _agent_widget_messages(
    settings: Settings | None,
    question: str,
    answer: Answer,
    excerpts: Sequence[RetrievedChunk],
    target_widget: str | None,
    guided_experiment: str | None,
    *,
    model_override: Model | None = None,
) -> list[dict[str, Any]]:
    """The widget agent's surface; its output validator has run every check above. Raises on any failure.
    ``settings=None`` reads ``os.environ``."""
    # Imported here: ragbot.ai imports this module, so a module-level import would be circular.
    from ragbot.ai.agents import run_widget_composition
    from ragbot.ai.deps import WidgetDeps
    from ragbot.config import Settings

    deps = WidgetDeps(
        settings=settings if settings is not None else Settings.from_env(os.environ),
        question=question,
        answer_text=answer.text,
        excerpts=tuple(excerpts),
        target_widget=target_widget,
        guided_experiment=guided_experiment,
    )
    return run_widget_composition(deps, model=model_override).messages


async def _async_agent_widget_messages(
    settings: Settings | None,
    question: str,
    answer: Answer,
    excerpts: Sequence[RetrievedChunk],
    target_widget: str | None,
    guided_experiment: str | None,
    *,
    model_override: Model | None = None,
) -> list[dict[str, Any]]:
    """Async counterpart to ``_agent_widget_messages`` awaiting ``arun_widget_composition`` directly on the loop."""
    from ragbot.ai.agents import arun_widget_composition
    from ragbot.ai.deps import WidgetDeps
    from ragbot.config import Settings

    deps = WidgetDeps(
        settings=settings if settings is not None else Settings.from_env(os.environ),
        question=question,
        answer_text=answer.text,
        excerpts=tuple(excerpts),
        target_widget=target_widget,
        guided_experiment=guided_experiment,
    )
    return (await arun_widget_composition(deps, model=model_override)).messages


def _failure_reason(err: BaseException) -> str:
    """A short reason for the log. Exception text is kept only for ValueError (our own messages and the
    SDK's); any other error is named by its type, so no client message reaches the log."""
    if isinstance(err, ValueError):
        return (str(err).strip()[:REASON_CHARS]) or type(err).__name__
    return type(err).__name__


def _fallback_after_error(
    chunks: Sequence[RetrievedChunk],
    used: Sequence[int],
    err: BaseException,
) -> tuple[list[dict[str, Any]], str]:
    logfire.warn("Widget composition failed; using the excerpt panel: {reason}", reason=_failure_reason(err))
    fallback = _fallback_panel(chunks, used)
    if not fallback:
        return [], "empty"
    try:
        validate_messages(fallback)
    except ValueError as err_fallback:  # a bug in the fallback, not the model: never show it
        logfire.warn("Fallback panel did not validate: {reason}", reason=_failure_reason(err_fallback))
        return [], "empty"
    return fallback, "fallback"


def _span_model_name(model: str, settings: Settings | None, model_override: Model | None) -> str:
    if model:
        return model
    if model_override is not None:
        return model_override.model_name
    if settings is not None:
        return settings.model_for_role("widget")
    return ""


def _compose(
    *,
    llm: Any,
    model: str,
    question: str,
    answer: Answer,
    used_indices: Sequence[int],
    settings: Settings | None = None,
    target_widget: str | None = None,
    guided_experiment: str | None = None,
    model_override: Model | None = None,
) -> tuple[list[dict[str, Any]], str]:
    """The widgets surface and its outcome: refusal, composed, fallback or empty. Never raises. ``llm=None``
    composes with ``a2ui_widget_composer_agent``; an explicit ``llm`` client is preserved for legacy unit tests."""
    if answer.text == REFUSAL:
        return build_refusal_surface(answer, question), "refusal"
    chunks = list(answer.chunks)
    if not chunks:
        return [], "empty"
    used = _used_numbers(used_indices, len(chunks))
    try:
        if llm is None:
            widgets = _agent_widget_messages(
                settings,
                question,
                answer,
                _prompt_excerpts(chunks, used),
                target_widget,
                guided_experiment,
                model_override=model_override,
            )
        else:
            widgets = _model_widget_messages(
                llm,
                model,
                question,
                answer,
                _prompt_excerpts(chunks, used),
                target_widget=target_widget,
                guided_experiment=guided_experiment,
            )
    except Exception as err:
        return _fallback_after_error(chunks, used, err)
    return widgets, "composed"


async def _acompose(
    *,
    llm: Any,
    model: str,
    question: str,
    answer: Answer,
    used_indices: Sequence[int],
    settings: Settings | None = None,
    target_widget: str | None = None,
    guided_experiment: str | None = None,
    model_override: Model | None = None,
) -> tuple[list[dict[str, Any]], str]:
    """Async counterpart to ``_compose``: awaits ``a2ui_widget_composer_agent`` directly on the event loop."""
    if answer.text == REFUSAL:
        return build_refusal_surface(answer, question), "refusal"
    chunks = list(answer.chunks)
    if not chunks:
        return [], "empty"
    used = _used_numbers(used_indices, len(chunks))
    try:
        if llm is None:
            widgets = await _async_agent_widget_messages(
                settings,
                question,
                answer,
                _prompt_excerpts(chunks, used),
                target_widget,
                guided_experiment,
                model_override=model_override,
            )
        else:
            widgets = await asyncio.to_thread(
                _model_widget_messages,
                llm,
                model,
                question,
                answer,
                _prompt_excerpts(chunks, used),
                target_widget=target_widget,
                guided_experiment=guided_experiment,
            )
    except Exception as err:
        return _fallback_after_error(chunks, used, err)
    return widgets, "composed"


def compose_widgets_surface(
    *,
    llm: Any = None,
    model: str = "",
    question: str,
    answer: Answer,
    used_indices: Sequence[int],
    settings: Settings | None = None,
    target_widget: str | None = None,
    guided_experiment: str | None = None,
    model_override: Model | None = None,
) -> list[dict[str, Any]]:
    """The widgets-surface messages, composed by the model from the excerpts. On any failure (a client
    error, a parse error, a validation error, an unknown preset key) it returns the fallback panel of the
    used excerpts, or [] when none were used. Never raises.

    ``llm=None`` (the production default) routes through ``a2ui_widget_composer_agent`` on ``model_override``
    or ``build_model(settings, role="widget")`` (``settings=None`` reads ``os.environ``). An explicit legacy
    OpenAI-compatible ``llm`` client is preserved for unit tests.
    """
    span_model = _span_model_name(model, settings, model_override)
    with logfire.span("compose_widgets", chunk_count=len(answer.chunks), model=span_model) as span:
        messages, outcome = _compose(
            llm=llm,
            model=model,
            question=question,
            answer=answer,
            used_indices=used_indices,
            settings=settings,
            target_widget=target_widget,
            guided_experiment=guided_experiment,
            model_override=model_override,
        )
        span.set_attribute("outcome", outcome)
        return messages


async def acompose_widgets_surface(
    *,
    llm: Any = None,
    model: str = "",
    question: str,
    answer: Answer,
    used_indices: Sequence[int],
    settings: Settings | None = None,
    target_widget: str | None = None,
    guided_experiment: str | None = None,
    model_override: Model | None = None,
) -> list[dict[str, Any]]:
    """Async counterpart to ``compose_widgets_surface`` awaiting ``arun_widget_composition`` on the event loop."""
    span_model = _span_model_name(model, settings, model_override)
    with logfire.span("compose_widgets", chunk_count=len(answer.chunks), model=span_model) as span:
        messages, outcome = await _acompose(
            llm=llm,
            model=model,
            question=question,
            answer=answer,
            used_indices=used_indices,
            settings=settings,
            target_widget=target_widget,
            guided_experiment=guided_experiment,
            model_override=model_override,
        )
        span.set_attribute("outcome", outcome)
        return messages


def widgets_surface_messages(
    *,
    llm: Any = None,
    model: str = "",
    question: str,
    answer: Answer,
    used_indices: Sequence[int],
    settings: Settings | None = None,
    target_widget: str | None = None,
    guided_experiment: str | None = None,
    model_override: Model | None = None,
) -> list[dict[str, Any]]:
    """A refusal gets the refusal card and no model call. Any other answer goes to compose_widgets_surface."""
    return compose_widgets_surface(
        llm=llm,
        model=model,
        question=question,
        answer=answer,
        used_indices=used_indices,
        settings=settings,
        target_widget=target_widget,
        guided_experiment=guided_experiment,
        model_override=model_override,
    )


# ---------------------------------------------------------------------------------------------------
# Client actions
# ---------------------------------------------------------------------------------------------------


# The course-flow actions (SPEC 5.3). Their context is camelCase, like the chat actions'. The ``course_action``
# they return is the course API request they stand for, in the snake_case keys of the HTTP bodies:
#   report_widget_interaction {lessonId, stepId, widget, interactionType, summary, inputs, outputs, baselineOutputs?}
#     -> {type, lesson_id, step_id, widget_interaction: WidgetInteractionEvent}  POST /api/course/turn/stream with
#                                                                              action "widget_interaction"
#   advance_lesson_step {lessonId, stepId} -> {type, lesson_id, step_id}      turn action "advance_step" (stepId is
#                                                                              the active step it completes)
#   start_lesson_assessment {lessonId} -> {type, lesson_id}                   POST /api/course/assessment/generate
#   submit_lesson_assessment {lessonId, assessmentId, answers: [{questionId, selectedOptionId | numericValue}]}
#     -> {type, lesson_id, assessment_id, answers: [{question_id, selected_option_id, numeric_value}]}
#                                                                              POST /api/course/assessment/grade
#   remediate_concept {lessonId, stepId} -> {type, lesson_id, step_id}        turn action "remediate"
#   request_simpler_widget {lessonId, stepId, focusConcept?}                   turn action "still_confused" (the
#     -> {type: "still_confused", lesson_id, step_id, focus_concept}           "I don't understand" button, v2
#                                                                              SPEC 7.3); focus_concept is the
#                                                                              given one, else the step's title
# Each entry: the required context keys, then the optional ones. A course-flow action rejects any other key.
_COURSE_CONTEXT_KEYS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "report_widget_interaction": (
        ("lessonId", "stepId", "widget", "interactionType", "summary", "inputs", "outputs"),
        ("baselineOutputs",),
    ),
    "advance_lesson_step": (("lessonId", "stepId"), ()),
    "start_lesson_assessment": (("lessonId",), ()),
    "submit_lesson_assessment": (("lessonId", "assessmentId", "answers"), ()),
    "remediate_concept": (("lessonId", "stepId"), ()),
    "request_simpler_widget": (("lessonId", "stepId"), ("focusConcept",)),
}
# A course_action's type is its action's name, except the one that is a turn action itself.
_COURSE_ACTION_TYPES: dict[str, str] = {"request_simpler_widget": "still_confused"}
_ANSWER_KEYS = ("questionId", "selectedOptionId", "numericValue")
_INTERACTION_TYPES: tuple[InteractionType, ...] = get_args(InteractionType)
SUMMARY_MAX_CHARS = 500  # a reported widget interaction's summary; the follow-up question quotes it
FOCUS_CONCEPT_MAX_CHARS = 200  # the concept a request_simpler_widget asks to see simpler
_CAMEL_HUMP = re.compile(r"(?<=[a-z])(?=[A-Z])")


def _action_parts(envelope: Mapping[str, Any]) -> tuple[str, str, Any]:
    """Name, surface id and raw context of an action envelope (a dict whenever the envelope validates).
    Validated with A2uiRendererActionMessage when it fits, else read by hand. Raises ValueError for a bad
    version, an unknown name or a missing surface id."""
    if not isinstance(envelope, Mapping):
        raise ValueError("the action envelope must be a JSON object")
    version = envelope.get("version")
    if version != PROTOCOL_VERSION:
        raise ValueError(f"unsupported A2UI version {version!r}; expected {PROTOCOL_VERSION!r}")
    raw = envelope.get("action")
    if not isinstance(raw, Mapping):
        raise ValueError("the envelope has no action object")
    try:
        parsed = A2uiRendererActionMessage.model_validate(dict(envelope))
    except ValueError:
        name, surface_id, context = raw.get("name"), raw.get("surfaceId"), raw.get("context")
    else:
        name, surface_id, context = parsed.action.name, parsed.action.surface_id, parsed.action.context
    if not isinstance(name, str) or name not in ACTION_NAMES:
        raise ValueError(f"unknown action name {name!r}")
    if not isinstance(surface_id, str) or not surface_id.strip():
        raise ValueError("the action has no surfaceId")
    return name, surface_id, context


def _required_text(context: Mapping[str, Any], key: str) -> str:
    value = context.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"the action context needs a non-empty {key!r}")
    return value.strip()


def _optional_text(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def _pairs_text(value: Any) -> str:
    if not isinstance(value, Mapping):
        return ""
    return ", ".join(f"{key} = {round(item, 6) if isinstance(item, float) else item}" for key, item in value.items())


def _scenario_question(context: Mapping[str, Any]) -> str:
    preset = _optional_text(context.get("preset"))
    title = _optional_text(context.get("title"))
    head = f"{title} ({preset})" if title and preset else (title or preset or "valuation")
    inputs = _pairs_text(context.get("inputs")) or "none"
    outputs = _pairs_text(context.get("outputs")) or "none"
    return (
        f"Explain the {head} scenario from the course material. "
        f"Inputs: {inputs}. Outputs: {outputs}. Answer only from the course material."
    )


def _quoted(keys: Iterable[object]) -> str:
    return ", ".join(repr(key) for key in keys)


def _course_context(name: str, raw: Any) -> Mapping[str, Any]:
    """A course-flow action's context: a JSON object with every required key (a null counts as missing) and no
    key the action does not take."""
    if not isinstance(raw, Mapping):
        raise ValueError(f"{name}: the action context must be a JSON object")
    required, optional = _COURSE_CONTEXT_KEYS[name]
    unknown = [key for key in raw if key not in required and key not in optional]
    if unknown:
        raise ValueError(
            f"{name}: the context does not take {_quoted(unknown)}; it takes {_quoted(required + optional)}"
        )
    missing = [key for key in required if raw.get(key) is None]
    if missing:
        raise ValueError(f"{name}: the action context needs {_quoted(missing)}")
    return raw


def _context_text(name: str, value: Any, label: str) -> str:
    """A non-blank string of valid Unicode (``_unicode``), stripped."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{name}: {label} must be a non-empty string")
    return _unicode(name, value, label).strip()


def _unicode(name: str, value: str, label: str) -> str:
    """``value``, which must encode as UTF-8: Python's JSON parser reads a lone surrogate ("\\ud800") into a str,
    and the response could not encode it."""
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        raise ValueError(f"{name}: {label} must be valid Unicode text (it has a lone surrogate)") from None
    return value


def _is_finite(value: object) -> bool:
    """True for an int or float (never a bool) with a finite float value; an int too large for a float is not."""
    if isinstance(value, bool) or not isinstance(value, int | float):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _course_lesson(name: str, context: Mapping[str, Any]) -> LessonSpec:
    lesson_id = _context_text(name, context["lessonId"], "'lessonId'")
    lesson = find_lesson(lesson_id)
    if lesson is None:
        raise ValueError(f"{name}: unknown lesson {lesson_id!r}")
    return lesson


def _concept_step(name: str, context: Mapping[str, Any], lesson: LessonSpec) -> ConceptStepSpec:
    """The concept step of the lesson that ``stepId`` names. The lesson's mastery test is not a concept step."""
    step_id = _context_text(name, context["stepId"], "'stepId'")
    if step_id == lesson.assessment.step_id:
        raise ValueError(f"{name}: {step_id!r} is the mastery test of lesson {lesson.id}, not a concept step")
    if step_id not in lesson.step_ids:
        raise ValueError(
            f"{name}: {step_id!r} is not a concept step of lesson {lesson.id}; its steps are {', '.join(lesson.step_ids)}"
        )
    return lesson.step(step_id)


def _scalar_map(name: str, value: Any, key: str, *, inputs: bool) -> dict[str, Any]:
    """A widget's ``inputs`` (finite numbers, strings or booleans) or ``outputs`` (finite numbers, strings or
    nulls), typed and bounded as WidgetInteractionEvent types and bounds them, so the course_action is a turn body
    the course API accepts. A non-finite number (Python's JSON parser reads NaN, Infinity and 1e999) is refused:
    JSON has no such number, so the response would silently turn it into null."""
    if not isinstance(value, Mapping):
        raise ValueError(f"{name}: {key!r} must be a JSON object")
    if len(value) > INTERACTION_MAX_ENTRIES:
        raise ValueError(f"{name}: {key!r} has {len(value)} entries; at most {INTERACTION_MAX_ENTRIES} are accepted")
    for item_key, item in value.items():
        if not isinstance(item_key, str) or not 1 <= len(item_key) <= INTERACTION_KEY_MAX_CHARS:
            raise ValueError(f"{name}: every key of {key!r} must be 1 to {INTERACTION_KEY_MAX_CHARS} characters")
        _unicode(name, item_key, f"a key of {key!r}")
        if not (isinstance(item, str) or _is_finite(item) or (isinstance(item, bool) if inputs else item is None)):
            allowed = "a boolean" if inputs else "null"
            raise ValueError(f"{name}: {key}[{item_key!r}] must be a finite number, a string or {allowed}")
        if isinstance(item, str):
            if len(item) > INTERACTION_TEXT_MAX_CHARS:
                raise ValueError(
                    f"{name}: {key}[{item_key!r}] must be at most {INTERACTION_TEXT_MAX_CHARS} characters, got {len(item)}"
                )
            _unicode(name, item, f"{key}[{item_key!r}]")
    return dict(value)


def _interaction_event(name: str, context: Mapping[str, Any]) -> WidgetInteractionEvent:
    widget = context["widget"]
    if widget not in WIDGET_NAMES:
        raise ValueError(
            f"{name}: 'widget' must be a catalog widget name such as 'ValuationCalculator', got {widget!r}"
        )
    interaction = context["interactionType"]
    if interaction not in _INTERACTION_TYPES:
        raise ValueError(
            f"{name}: 'interactionType' must be one of {', '.join(_INTERACTION_TYPES)}, got {interaction!r}"
        )
    summary = _context_text(name, context["summary"], "'summary'")
    if len(summary) > SUMMARY_MAX_CHARS:
        raise ValueError(f"{name}: 'summary' must be at most {SUMMARY_MAX_CHARS} characters, got {len(summary)}")
    inputs = _scalar_map(name, context["inputs"], "inputs", inputs=True)
    outputs = _scalar_map(name, context["outputs"], "outputs", inputs=False)
    baseline = context.get("baselineOutputs")
    baseline_outputs = {} if baseline is None else _scalar_map(name, baseline, "baselineOutputs", inputs=False)
    return WidgetInteractionEvent.model_validate(
        {
            "widget_name": widget,
            "interaction_type": interaction,
            "summary": summary,
            "inputs": inputs,
            "outputs": outputs,
            "baseline_outputs": baseline_outputs,
        },
        strict=True,  # the checks above hold already; strict keeps an int a float and never reads a bool as 1.0
    )


def _assessment_answers(name: str, value: Any) -> list[AssessmentAnswer]:
    """A non-empty list of at most ASSESSMENT_ANSWERS_MAX_ITEMS ``{questionId, selectedOptionId | numericValue}``
    (the grade endpoint's bounds): exactly one of the two per answer (a null counts as absent), a finite number for
    numericValue, and each question answered once."""
    if not isinstance(value, list | tuple) or not value:
        raise ValueError(f"{name}: 'answers' must be a non-empty list")
    if len(value) > ASSESSMENT_ANSWERS_MAX_ITEMS:
        raise ValueError(
            f"{name}: 'answers' has {len(value)} items; at most {ASSESSMENT_ANSWERS_MAX_ITEMS} are accepted"
        )
    answers: list[AssessmentAnswer] = []
    seen: set[str] = set()
    for index, item in enumerate(value):
        where = f"answers[{index}]"
        if not isinstance(item, Mapping):
            raise ValueError(f"{name}: {where} must be a JSON object")
        unknown = [key for key in item if key not in _ANSWER_KEYS]
        if unknown:
            raise ValueError(
                f"{name}: {where} does not take {_quoted(unknown)}; an answer takes {_quoted(_ANSWER_KEYS)}"
            )
        question_id = _context_text(name, item.get("questionId"), f"{where}.questionId")
        option, number = item.get("selectedOptionId"), item.get("numericValue")
        if (option is None) == (number is None):
            raise ValueError(f"{name}: {where} needs exactly one of 'selectedOptionId' and 'numericValue'")
        if question_id in seen:
            raise ValueError(f"{name}: question {question_id!r} is answered more than once")
        seen.add(question_id)
        if number is not None and not _is_finite(number):
            raise ValueError(f"{name}: {where}.numericValue must be a finite number")
        answers.append(
            AssessmentAnswer(
                question_id=question_id,
                selected_option_id=None if option is None else _context_text(name, option, f"{where}.selectedOptionId"),
                numeric_value=None if number is None else float(number),
            )
        )
    return answers


def _focus_concept(name: str, context: Mapping[str, Any], step: ConceptStepSpec) -> str:
    """The concept a request_simpler_widget asks to see simpler: its ``focusConcept`` (whitespace collapsed, at most
    FOCUS_CONCEPT_MAX_CHARS), else the step's title."""
    raw = context.get("focusConcept")
    if raw is None:
        return step.title
    focus = " ".join(_context_text(name, raw, "'focusConcept'").split())
    if len(focus) > FOCUS_CONCEPT_MAX_CHARS:
        raise ValueError(
            f"{name}: 'focusConcept' must be at most {FOCUS_CONCEPT_MAX_CHARS} characters, got {len(focus)}"
        )
    return focus


def _interaction_question(step: ConceptStepSpec, event: WidgetInteractionEvent) -> str:
    """The learner's question to the tutor about a widget interaction, in their voice: the follow-up a client
    without the course turn sends to the free-form chat. It quotes the summary (whitespace collapsed, at most
    SUMMARY_MAX_CHARS), so it stays far below the chat's question limit."""
    summary = " ".join(event.summary.split())
    if summary[-1] not in ".!?":
        summary += "."
    widget = _CAMEL_HUMP.sub(" ", event.widget_name).lower()  # "ValuationCalculator" -> "valuation calculator"
    return (
        f'I just tried the {widget} in "{step.title}": {summary} '
        "What does this result show, and why? Answer only from the course material."
    )


def _course_action_result(name: str, raw_context: Any) -> dict[str, Any]:
    """Validate a course-flow action's context and build its response (the table above _COURSE_CONTEXT_KEYS)."""
    context = _course_context(name, raw_context)
    lesson = _course_lesson(name, context)
    course_action: dict[str, Any] = {"type": _COURSE_ACTION_TYPES.get(name, name), "lesson_id": lesson.id}
    follow_up: str | None = None
    if name == "submit_lesson_assessment":
        assessment_id = _context_text(name, context["assessmentId"], "'assessmentId'")
        if len(assessment_id) > COURSE_ID_MAX_CHARS:
            raise ValueError(f"{name}: 'assessmentId' must be at most {COURSE_ID_MAX_CHARS} characters")
        course_action["assessment_id"] = assessment_id
        answers = _assessment_answers(name, context["answers"])
        course_action["answers"] = [answer.model_dump(mode="json") for answer in answers]
    elif name != "start_lesson_assessment":  # the other four act on one concept step of the lesson
        step = _concept_step(name, context, lesson)
        course_action["step_id"] = step.id
        if name == "report_widget_interaction":
            event = _interaction_event(name, context)
            course_action["widget_interaction"] = event.model_dump(mode="json")
            follow_up = _interaction_question(step, event)
        elif name == "request_simpler_widget":
            course_action["focus_concept"] = _focus_concept(name, context, step)
    return {
        "messages": [],
        "follow_up_question": follow_up,
        "filter": {"module": lesson.course_slug},
        "course_action": course_action,
    }


def handle_a2ui_action(envelope: Mapping[str, Any]) -> dict[str, Any]:
    """Handle one client action envelope ``{"version": "1.0", "action": {...}}``.

    A chat action (the first four ACTION_NAMES) returns exactly ``{"messages": [], "follow_up_question": str |
    None, "filter": {"module": slug} | None}``, and reads its context as it always has (keys it does not use are
    ignored).

    A course-flow action (COURSE_ACTION_NAMES) validates its context strictly: every required key, each of the
    right type, no other key, a known lesson, and a concept step of that lesson where it names a step. It returns
    those three keys plus ``course_action``, the course API request it stands for (the table above
    _COURSE_CONTEXT_KEYS). ``filter`` is the lesson's course; ``follow_up_question`` is the learner's question
    about a reported widget interaction, else None.

    Raises ValueError for a bad version, an unknown action name, a missing surface id, a missing or invalid
    context field, or an unknown module, lesson or step (the server maps it to 422).
    """
    name, _surface_id, raw_context = _action_parts(envelope)
    if name in COURSE_ACTION_NAMES:
        return _course_action_result(name, raw_context)
    context: dict[str, Any] = dict(raw_context) if isinstance(raw_context, Mapping) else {}
    follow_up: str | None = None
    action_filter: dict[str, str] | None = None
    if name == "ask_scenario_followup":
        follow_up = _scenario_question(context)
    elif name == "explain_quiz_item":
        question = _required_text(context, "question")
        topic = _required_text(context, "topicLabel")
        follow_up = f"Explain further: {question} (topic: {topic}). Answer only from the course material."
    elif name == "inspect_chunk":
        _required_text(context, "chunkId")
    elif name == "apply_module_filter":
        slug = canonical_module(_required_text(context, "module"))
        if slug not in MODULE_MAP and slug not in COURSE_CORPUS_MODULES:  # a corpus module or one of the 7 courses
            raise ValueError(f"unknown module {slug!r}")
        action_filter = {"module": slug}
        raw_question = context.get("question")
        follow_up = raw_question if isinstance(raw_question, str) and raw_question.strip() else None
    return {"messages": [], "follow_up_question": follow_up, "filter": action_filter}


__all__ = [
    "COMPOSABLE_WIDGET_NAMES",
    "FOCUS_CONCEPT_MAX_CHARS",
    "PRESET_FORMULAS",
    "PRESET_INPUTS",
    "SUMMARY_MAX_CHARS",
    "acompose_widgets_surface",
    "build_refusal_surface",
    "build_sources_surface",
    "compose_widgets_surface",
    "handle_a2ui_action",
    "has_slide_png",
    "parse_widget_messages",
    "schema_prompt_for",
    "slide_png_path",
    "slide_pngs_available",
    "validate_messages",
    "widget_rules_for",
    "widgets_surface_messages",
]
