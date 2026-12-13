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

# SPEC 5.3: the four free-form chat actions, then the six course-flow actions: the five of v1 and the "I don't
# understand" button's request_simpler_widget (v2 SPEC 7.3). The handler (ragbot.a2ui_composer.handle_a2ui_action)
# answers a chat action with exactly three keys and a course-flow action with those three plus ``course_action``.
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
    "request_simpler_widget",
)
COURSE_ACTION_NAMES = ACTION_NAMES[4:]

BFF_ASSET_PREFIX = "/api/rag/api/assets/"

# The 20 custom widgets of the finance course: the catalog's custom components, in the order of the JSON
# catalog and of WIDGET_NAMES in schemas.ts (tests/test_contract_sync.py keeps the three in step).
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
    "ConceptBreakdownMap",
    "DistributionChart",
    "CompoundGrowthVisualizer",
    "FinancialStatementViewer",
    "ClassifySortActivity",
    "PredictCheckCard",
]
WIDGET_NAMES: tuple[WidgetName, ...] = get_args(WidgetName)

# The enums of the three beginner-first widgets' props, as the catalog and schemas.ts spell them: a
# ConceptBreakdownMap card's role, a DistributionChart's starting shape and a CompoundGrowthVisualizer's mode.
ConceptNodeRole = Literal["input", "driver", "output", "pitfall"]
CONCEPT_NODE_ROLES: tuple[ConceptNodeRole, ...] = get_args(ConceptNodeRole)
DistributionPreset = Literal["normal", "fat_tails", "skewed_right", "skewed_left"]
DISTRIBUTION_PRESETS: tuple[DistributionPreset, ...] = get_args(DistributionPreset)
GrowthMode = Literal["future_value", "present_value", "compare_rates"]
GROWTH_MODES: tuple[GrowthMode, ...] = get_args(GrowthMode)

# ValuationCalculator presets: the 8 named presets, then the free-form "custom", in the order of the
# catalog's preset enum and of CALCULATOR_PRESET_NAMES in schemas.ts. The named presets' input and formula
# keys are ragbot.a2ui_composer.PRESET_INPUTS and PRESET_FORMULAS (CALCULATOR_PRESETS in schemas.ts).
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
