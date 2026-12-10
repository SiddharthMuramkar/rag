"""Shared A2UI constants: protocol version, catalog identity, surface IDs, action names, widget and
calculator-preset names, and the asset prefix.

Single definitions. ``web/src/lib/a2ui/schemas.ts`` mirrors these string values by hand.
"""

from __future__ import annotations

from pathlib import Path
from typing import Literal, get_args

from ragbot.config import REPO_ROOT

PROTOCOL_VERSION = "1.0"
BASIC_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
CUSTOM_CATALOG_ID = "https://ragbot.local/a2ui/v1_0/damodaran_catalog.json"
CATALOG_PATH: Path = REPO_ROOT / "catalog" / "damodaran_catalog.json"

SOURCES_SURFACE_ID = "sources-surface"
WIDGETS_SURFACE_ID = "widgets-surface"

# SPEC 5.3: the four free-form chat actions, then the five course-flow actions. The handler
# (ragbot.a2ui_composer.handle_a2ui_action) answers a chat action with exactly three keys and a course-flow
# action with those three plus ``course_action``.
ACTION_NAMES = (
    "ask_scenario_followup",
    "explain_quiz_item",
    "inspect_chunk",
    "apply_module_filter",
    "report_widget_interaction",
    "advance_lesson_step",
    "start_lesson_assessment",
    "submit_lesson_assessment",
    "remediate_concept",
)
COURSE_ACTION_NAMES = ACTION_NAMES[4:]

BFF_ASSET_PREFIX = "/api/rag/api/assets/"

# The 14 custom widgets of the finance course, in the order of WIDGET_NAMES in schemas.ts. The JSON
# catalog holds the first 10 today; CashFlowTimelineChart, CapitalStructureCurveChart,
# FinancialStatementBridge and LessonAssessmentCard join it with the catalog expansion.
WidgetName = Literal[
    "SourceCitationCard",
    "SlideDeckViewer",
    "LectureVideoCard",
    "ExcerptComparisonPanel",
    "ValuationCalculator",
    "SensitivityMatrix",
    "FinancialComparisonTable",
    "ConceptQuizCard",
    "FormulaBreakdownCard",
    "CorporateLifeCycleMap",
    "CashFlowTimelineChart",
    "CapitalStructureCurveChart",
    "FinancialStatementBridge",
    "LessonAssessmentCard",
]
WIDGET_NAMES: tuple[WidgetName, ...] = get_args(WidgetName)

# ValuationCalculator presets: the 8 named presets, then the free-form "custom". The JSON catalog
# holds the first 5 named presets today; tvm_pv_fv, bond_valuation and fcff_reinvestment join it
# with the catalog expansion.
CalculatorPreset = Literal[
    "wacc",
    "capm_beta",
    "dcf_tv",
    "npv_irr",
    "debt_tradeoff",
    "tvm_pv_fv",
    "bond_valuation",
    "fcff_reinvestment",
    "custom",
]
CALCULATOR_PRESET_NAMES: tuple[CalculatorPreset, ...] = get_args(CalculatorPreset)
