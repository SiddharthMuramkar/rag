"""Compose A2UI v1.0 messages for one answer: the deterministic sources surface, the widgets surface
(an LLM composition with a grounded fallback, or a refusal card), and the handler for client actions (the four
free-form chat actions and the five course-flow actions, ``handle_a2ui_action``).

Surfaces:
  - ``sources-surface``: built from the Chunks alone, always emitted. No model call.
  - ``widgets-surface``: a refusal card for a refusal (no model call). Otherwise the LLM composes widgets
    from the excerpts, is validated under STRICT_VALIDATION, and falls back to an ExcerptComparisonPanel of
    the used excerpts on any failure. Never raises. With a legacy OpenAI-compatible client (``llm``) the
    composition is one chat call; with ``llm=None`` it is the ``a2ui_widget_composer_agent`` (Pydantic AI,
    ``ragbot.ai``) on the model ``build_model`` picks: the deterministic offline model when
    ``RAGBOT_OFFLINE=1``, else LithosAI. Its output validator runs the same checks.

Thinking is off for the composition call: the output is structured JSON with a fixed budget
(``max_tokens``), and reasoning would spend that budget before the JSON starts. The reply is read from
``content`` only. A truncated reply (finish_reason "length") is a failure and falls back.

``used_indices`` are 1-based excerpt numbers: ``answer.chunks[n - 1]`` is excerpt n, as in
``ragbot.answer.split_declared_excerpts``.
"""

from __future__ import annotations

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
from a2ui.core.schema.v1_0.renderer_capabilities import A2uiRendererCapabilities
from a2ui.core.schema.v1_0.renderer_to_agent import A2uiRendererActionMessage
from a2ui.core.validation import STRICT_VALIDATION
from a2ui.inference_formats.direct_json import DirectJsonFormatFactory
from a2ui.processor.catalog_config import CatalogConfig
from a2ui.processor.generator import A2uiGenerator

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
from ragbot.retrieval.slide_linker import SlideImageIndex, is_served_path, slide_image_index

if TYPE_CHECKING:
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
# FinancialStatementBridge step kinds: one start, moves (add, subtract), restated running totals, one final total.
BRIDGE_STEP_KINDS = ("start", "add", "subtract", "subtotal", "total")
CHART_MIN_POINTS = 2  # a curve, a time line or a bridge needs at least two entries
# A bridge's subtotal or total may differ from its running total by rounding: at most 1 unit or 1% of the larger.
BRIDGE_TOLERANCE_ABS = 1.0
BRIDGE_TOLERANCE_REL = 0.01

OUTPUT_RULES = f"""You design the widgets surface for one answer from a finance course.

Output only a JSON array of A2UI v1.0 messages. No prose before or after it, no code fences, and no <a2ui-json> tags, even though the schema below mentions them.

The array has exactly this shape:
1. {{"version": "1.0", "createSurface": {{"surfaceId": "{WIDGETS_SURFACE_ID}", "catalogId": "{CUSTOM_CATALOG_ID}"}}}}
2. {{"version": "1.0", "updateComponents": {{"surfaceId": "{WIDGETS_SURFACE_ID}", "components": [...]}}}} where one component has "id": "root" and every other component is reachable from it through child or children ids.

Use only component names from the schema. Props are literal values, never {{"@path": ...}} bindings. Children are ids, never inline objects."""

WIDGET_RULES = """Grounding rules (strict):
- Every number, formula, table cell, quiz question and chunk ID must come from the excerpts, or be arithmetic on numbers in the excerpts. Invent nothing.
- Chunk IDs in sourceChunkIds and sourceChunkId may only be chunk_id values shown in the excerpts.
- At most 3 widgets.
- If the question is definitional and has no numeric, quiz or lifecycle fit, use one FormulaBreakdownCard or one ExcerptComparisonPanel instead of making up numbers.
- Every prop listed as required in the schema must be present. Use "" for an empty string, null for an unknown number, [] for an empty list.

ValuationCalculator presets. Use exactly these input keys and formulaKey names, and no others. Rates are in percent units (4.5 means 4.5%):
- wacc: inputs riskFreeRate (%), beta, equityRiskPremium (%), preTaxCostOfDebt (%), taxRate (%), debtRatio (% of capital, D/(D+E)). formulaKeys: costOfEquity, afterTaxCostOfDebt, wacc.
- capm_beta: inputs riskFreeRate (%), unleveredBeta, debtToEquity (%), taxRate (%), equityRiskPremium (%). formulaKeys: leveredBeta, capmCostOfEquity.
- dcf_tv: inputs finalYearFcf, terminalGrowth (%), wacc (%), yearsToTerminal (integer). formulaKeys: terminalValue, pvTerminalValue.
- npv_irr: inputs initialInvestment, annualCashFlow, projectLife (years, integer), discountRate (%). formulaKeys: npv, irr (%).
- debt_tradeoff: inputs unleveredFirmValue, debtAmount, taxRate (%), costOfDebt (%). formulaKeys: annualTaxShield, leveredFirmValue, debtToValue (%).
- tvm_pv_fv: inputs cashFlow, discountRate (%), years (integer, at least 1), growthRate (%). formulaKeys: presentValue, futureValue, annuityPv, perpetuityPv (computed only when discountRate exceeds growthRate).
- bond_valuation: inputs faceValue, couponRate (%), yieldToMaturity (%), yearsToMaturity (integer, at least 1). formulaKeys: annualCoupon, bondPrice, currentYield (%).
- fcff_reinvestment: inputs ebit, taxRate (%), reinvestmentRate (% of after-tax operating income), returnOnCapital (%). formulaKeys: nopat, reinvestment, fcff, expectedGrowth (%).
Every input needs key, label, value (the number the excerpts give), min, max, step, unit and description. Every output needs key, label, formulaKey, unit and highlight. Use preset "custom" only when no named preset fits.

Chart widgets. Use one only when the excerpts give its numbers:
- CashFlowTimelineChart: periods in increasing year order (year 1 or later). Only the last period may set isTerminal; its cashFlow is the final-year cash flow the terminal value grows from, and then discountRate must exceed terminalGrowth. initialOutflow is the cash spent at year 0 (0 when there is none).
- CapitalStructureCurveChart: at least 2 points in increasing debtRatio order, each debtRatio at least 0 and below 100; currentDebtRatio from 0 to 100.
- FinancialStatementBridge: the first step is the only start step and the last the only total step. An add or subtract amount is the positive size of the move. Every subtotal and the total equal the running total.
- experimentPrompt: one short sentence telling the learner what to drag or click on the widget.

Beginner visuals (for a learner new to the idea):
- ConceptBreakdownMap: 3 to 5 nodes with unique, non-blank ids and labels, each with a role (input, driver, output or pitfall) and a one-sentence plainExplanation; 2 to 6 edges, each linking two different node ids with a short relationship. plainEnglishAnalogy is an everyday comparison a beginner already knows.
- DistributionChart: preset normal, fat_tails, skewed_right or skewed_left; a finite mean, a stdDev above 0, and a skewness from -2 to 2 when given (above 0 for skewed_right, below 0 for skewed_left).
- CompoundGrowthVisualizer: mode future_value, present_value or compare_rates; principal above 0, annualRatePct from 0 to 40, years from 1 to 40. compare_rates also needs a compareRatePct from 0 to 40 that differs from annualRatePct.
- SlideDeckViewer: use it only for an excerpt that has an image_path attribute (its source_kind is slide or image); copy chunkId from that excerpt's chunk_id and imagePath from its image_path, and leave slides out; the server knows which slides are on disk.
Never use LessonAssessmentCard: mastery tests come only from the course's test endpoint, which grades them."""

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
def _generator() -> A2uiGenerator:
    """Both catalogs, with raw JSON messages as the inference format (the default is the Express DSL)."""
    basic, custom = _catalog_configs()
    return A2uiGenerator([basic, custom], inference_format_factory=DirectJsonFormatFactory())


@functools.cache
def _schema_prompt() -> str:
    """The SDK's schema text for the custom catalog: what the model sees as the message format."""
    capabilities = A2uiRendererCapabilities.model_validate(
        {PROTOCOL_VERSION: {"supportedCatalogIds": [CUSTOM_CATALOG_ID]}}
    )
    return _generator().create_processor(capabilities).prompt_snippet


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


def _compose_messages(question: str, answer: Answer, excerpts: Sequence[RetrievedChunk]) -> list[dict[str, str]]:
    system = f"{OUTPUT_RULES}\n\n{WIDGET_RULES}\n\n{_schema_prompt()}"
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


def _check_preset(component: dict) -> None:
    preset = component.get("preset")
    if preset == "custom":
        return
    if not isinstance(preset, str) or preset not in PRESET_INPUTS:
        raise ValueError(f"ValuationCalculator preset {preset!r} is not one of the contract presets")
    inputs = {item.get("key") for item in component.get("inputs") or [] if isinstance(item, dict)}
    if inputs != PRESET_INPUTS[preset]:
        raise ValueError(f"ValuationCalculator {preset} inputs do not match the contract keys")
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


def _check_concept_breakdown_map(component: Mapping[str, Any]) -> None:
    nodes = component.get("nodes")
    edges = component.get("edges")
    if not isinstance(nodes, list) or not isinstance(edges, list):
        raise ValueError("ConceptBreakdownMap needs nodes and edges")
    ids = [node.get("id") if isinstance(node, dict) else None for node in nodes]
    if not all(isinstance(node_id, str) and node_id.strip() for node_id in ids) or len(set(ids)) != len(ids):
        raise ValueError("ConceptBreakdownMap node ids must be unique and non-blank")
    if not all(isinstance(node, dict) and str(node.get("label", "")).strip() for node in nodes):
        raise ValueError("a ConceptBreakdownMap node has a blank label")
    for edge in edges:
        start, end = (edge.get("from"), edge.get("to")) if isinstance(edge, dict) else (None, None)
        if start not in ids or end not in ids or start == end:
            raise ValueError("a ConceptBreakdownMap edge must link two different node ids")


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


_CHART_CHECKS = {
    "CashFlowTimelineChart": _check_cash_flow_timeline,
    "CapitalStructureCurveChart": _check_capital_structure_curve,
    "FinancialStatementBridge": _check_statement_bridge,
    "ConceptBreakdownMap": _check_concept_breakdown_map,
    "DistributionChart": _check_distribution_chart,
    "CompoundGrowthVisualizer": _check_compound_growth,
}


def _check_course_widgets(messages: list[dict]) -> None:
    """The chart widgets' data must be drawable and add up (CashFlowTimelineChart periods in year order with a
    computable terminal value, CapitalStructureCurveChart points in debt-ratio order, a FinancialStatementBridge
    whose subtotals and total equal its running total, a ConceptBreakdownMap whose arrows link its own cards, a
    DistributionChart with a positive spread, a CompoundGrowthVisualizer in range, with a second rate to compare
    against in compare_rates mode), and a composed surface never carries a
    LessonAssessmentCard: only the course's test endpoint issues one, because only it can grade it. Otherwise the
    surface is not used."""
    for component in _widget_components(messages):
        name = component.get("component")
        if name == "LessonAssessmentCard":
            raise ValueError("LessonAssessmentCard comes only from the course test endpoint; use ConceptQuizCard")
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
    llm: Any, model: str, question: str, answer: Answer, excerpts: Sequence[RetrievedChunk]
) -> list[dict]:
    """Call, parse, force the surface, validate. Raises ValueError (or the client's error) on any failure."""
    messages = _compose_messages(question, answer, excerpts)
    reply = _model_reply(llm, model, messages)
    widgets = _force_surface(parse_widget_messages(reply))
    validate_messages(widgets)
    _check_valuation_presets(widgets)
    _check_grounding(widgets, frozenset(chunk.id for chunk in excerpts))
    _check_quiz_cards(widgets)
    _check_assessment_cards(widgets)
    _check_course_widgets(widgets)
    _check_slide_urls(widgets)
    return widgets


def _agent_widget_messages(
    settings: Settings | None,
    question: str,
    answer: Answer,
    excerpts: Sequence[RetrievedChunk],
    target_widget: str | None,
    guided_experiment: str | None,
) -> list[dict]:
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
    return run_widget_composition(deps).messages


def _failure_reason(err: BaseException) -> str:
    """A short reason for the log. Exception text is kept only for ValueError (our own messages and the
    SDK's); any other error is named by its type, so no client message reaches the log."""
    if isinstance(err, ValueError):
        return (str(err).strip()[:REASON_CHARS]) or type(err).__name__
    return type(err).__name__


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
) -> tuple[list[dict], str]:
    """The widgets surface and its outcome: refusal, composed, fallback or empty. Never raises. ``llm=None``
    composes with the widget agent; ``target_widget`` and ``guided_experiment`` reach only the agent."""
    if answer.text == REFUSAL:
        return build_refusal_surface(answer, question), "refusal"
    chunks = list(answer.chunks)
    if not chunks:
        return [], "empty"
    used = _used_numbers(used_indices, len(chunks))
    try:
        if llm is None:
            widgets = _agent_widget_messages(
                settings, question, answer, _prompt_excerpts(chunks, used), target_widget, guided_experiment
            )
        else:
            widgets = _model_widget_messages(llm, model, question, answer, _prompt_excerpts(chunks, used))
    except Exception as err:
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
    return widgets, "composed"


def compose_widgets_surface(
    *,
    llm: Any,
    model: str,
    question: str,
    answer: Answer,
    used_indices: Sequence[int],
    settings: Settings | None = None,
    target_widget: str | None = None,
    guided_experiment: str | None = None,
) -> list[dict]:
    """The widgets-surface messages, composed by the model from the excerpts. On any failure (a client
    error, a parse error, a validation error, an unknown preset key) it returns the fallback panel of the
    used excerpts, or [] when none were used. Never raises.

    ``llm`` is a legacy OpenAI-compatible client; ``llm=None`` composes with the widget agent on
    ``build_model(settings, role="widget")`` (``settings=None`` reads ``os.environ``). Only the agent reads
    ``target_widget`` (a widget name, optionally "ValuationCalculator:<preset>") and ``guided_experiment``.
    """
    with logfire.span("compose_widgets", chunk_count=len(answer.chunks), model=model) as span:
        messages, outcome = _compose(
            llm=llm,
            model=model,
            question=question,
            answer=answer,
            used_indices=used_indices,
            settings=settings,
            target_widget=target_widget,
            guided_experiment=guided_experiment,
        )
        span.set_attribute("outcome", outcome)
        return messages


def widgets_surface_messages(
    *,
    llm: Any,
    model: str,
    question: str,
    answer: Answer,
    used_indices: Sequence[int],
    settings: Settings | None = None,
    target_widget: str | None = None,
    guided_experiment: str | None = None,
) -> list[dict]:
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
    "FOCUS_CONCEPT_MAX_CHARS",
    "PRESET_FORMULAS",
    "PRESET_INPUTS",
    "SUMMARY_MAX_CHARS",
    "build_refusal_surface",
    "build_sources_surface",
    "compose_widgets_surface",
    "handle_a2ui_action",
    "has_slide_png",
    "parse_widget_messages",
    "slide_png_path",
    "slide_pngs_available",
    "validate_messages",
    "widgets_surface_messages",
]
