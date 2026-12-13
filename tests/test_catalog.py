"""The shared A2UI catalog (catalog/damodaran_catalog.json): it loads, and v1.0 messages built from its
seventeen Damodaran components pass STRICT validation. Offline: the SDK validates in-process, no API is called.
"""

import json

import pytest
from a2ui.core.basic_catalog.v1_0 import BasicCatalog
from a2ui.core.exceptions import A2uiError
from a2ui.core.processing import MessageProcessor, MessageProcessorOptions
from a2ui.core.validation import STRICT_VALIDATION
from a2ui.processor.catalog_config import CatalogConfig

from ragbot.a2ui_contract import CATALOG_PATH, CUSTOM_CATALOG_ID, PROTOCOL_VERSION

SURFACE = "catalog-test"
CUSTOM_NAMES = (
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
)


def _catalog_json() -> dict:
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


def _catalog_config() -> CatalogConfig:
    return CatalogConfig.from_path(str(CATALOG_PATH), protocol_version=PROTOCOL_VERSION, catalog_id=CUSTOM_CATALOG_ID)


def _processor() -> MessageProcessor:
    config = _catalog_config()
    options = MessageProcessorOptions(validation_config=STRICT_VALIDATION)
    return MessageProcessor([config.catalog], options=options)


def _custom_components() -> list[dict]:
    """One literal sample of each custom component. Every prop is supplied, as the schema requires."""
    return [
        {
            "id": "citation",
            "component": "SourceCitationCard",
            "chunkId": "slide-1",
            "sourceKind": "slide",
            "module": "02-Statistics-101",
            "moduleLabel": "Statistics",
            "docType": "slides",
            "title": "Session 2A",
            "heading": "Survivor bias",
            "session": "2A",
            "sourceUrl": "https://example.com/session2a.pdf",
            "pageStart": 3,
            "pageEnd": None,
            "videoId": "",
            "duration": "",
            "excerptPreview": "Survivor bias: did you start with all listed companies?",
            "usedByAnswer": True,
        },
        {
            "id": "slide",
            "component": "SlideDeckViewer",
            "chunkId": "assets/03-X/slides/a.png",
            "imagePath": "assets/03-X/slides/a.png",
            "assetUrl": "/api/rag/api/assets/03-X/slides/a.png",
            "page": 10,
            "module": "03-Foundations-of-Finance",
            "moduleLabel": "Foundations of Finance",
            "sourceId": "03-Foundations-of-Finance/slides/session10.pdf",
            "imageDescription": "A table of ratings and spreads.",
            "sourceUrl": "https://example.com/session10.pdf",
            "slides": [
                {
                    "imagePath": "assets/03-X/slides/a.png",
                    "assetUrl": "/api/rag/api/assets/03-X/slides/a.png",
                    "page": 10,
                    "caption": "A table of ratings and spreads.",
                },
                {
                    "imagePath": "assets/03-X/slides/b.png",
                    "assetUrl": "/api/rag/api/assets/03-X/slides/b.png",
                    "page": None,
                    "caption": "",
                },
            ],
        },
        {
            "id": "lecture",
            "component": "LectureVideoCard",
            "chunkId": "transcripts/03_statistics/fEEcFFGxh7k#0008",
            "videoId": "fEEcFFGxh7k",
            "title": "Survivor bias",
            "sourceUrl": "https://www.youtube.com/watch?v=fEEcFFGxh7k",
            "duration": "12:03",
            "channel": "Aswath Damodaran",
            "module": "02_statistics",
            "moduleLabel": "Statistics",
            "chunkNo": 8,
            "chunkCount": 40,
            "courses": ["Statistics"],
        },
        {
            "id": "excerpts",
            "component": "ExcerptComparisonPanel",
            "title": "Two excerpts",
            "items": [
                {
                    "chunkId": "slide-1",
                    "sourceKind": "slide",
                    "label": "Slide 1",
                    "excerpt": "Survivor bias excerpt",
                    "sourceUrl": "https://example.com/s1.pdf",
                    "metaSummary": "Session 2A, page 3",
                }
            ],
            "highlightTerms": ["survivor bias"],
        },
        {
            "id": "valuation",
            "component": "ValuationCalculator",
            "preset": "wacc",
            "title": "WACC",
            "subtitle": "Weighted average cost of capital",
            "formulaLatex": "WACC = (1-D)k_e + D k_d (1-t)",
            "inputs": [
                {
                    "key": "riskFreeRate",
                    "label": "Risk-free rate",
                    "value": 4.0,
                    "min": 0,
                    "max": 10,
                    "step": 0.1,
                    "unit": "%",
                    "description": "Government bond yield",
                }
            ],
            "outputs": [
                {
                    "key": "wacc",
                    "label": "WACC",
                    "formulaKey": "wacc",
                    "unit": "%",
                    "highlight": True,
                }
            ],
            "assumptionsNote": "Course values.",
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "matrix",
            "component": "SensitivityMatrix",
            "title": "Growth vs WACC",
            "subtitle": "Value per share",
            "rowAxisLabel": "Growth",
            "colAxisLabel": "WACC",
            "rowValues": [2, 3],
            "colValues": [7, 8],
            "rowUnit": "%",
            "colUnit": "%",
            "metricLabel": "Value",
            "metricUnit": "$",
            "cells": [[10.5, 9.1], [11.2, 9.8]],
            "baseRowIdx": 0,
            "baseColIdx": 1,
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "table",
            "component": "FinancialComparisonTable",
            "title": "Comparison",
            "subtitle": "Two firms",
            "columns": [{"key": "metric", "label": "Metric", "align": "left", "unit": ""}],
            "rows": [{"metric": "ROIC", "firmA": 12.5, "firmB": "n/a"}],
            "highlightColumn": "firmA",
            "footnote": "Illustrative.",
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "quiz",
            "component": "ConceptQuizCard",
            "question": "What does survivor bias overstate?",
            "topicLabel": "Sampling",
            "difficulty": "applied",
            "options": [
                {"id": "a", "label": "A", "text": "Average returns"},
                {"id": "b", "label": "B", "text": "Volatility"},
            ],
            "correctOptionId": "a",
            "explanation": "Delisted firms are missing from the sample.",
            "sourceChunkId": "slide-1",
            "sourceUrl": "https://example.com/s1.pdf",
        },
        {
            "id": "formula",
            "component": "FormulaBreakdownCard",
            "title": "Cost of equity",
            "latex": "k_e = r_f + \\beta \\cdot ERP",
            "plainSummary": "Risk-free rate plus beta times the premium.",
            "variables": [
                {
                    "symbol": "beta",
                    "name": "Beta",
                    "meaning": "Market risk",
                    "unit": "",
                    "exampleValue": 1.2,
                }
            ],
            "workedExample": "4% + 1.2 x 5% = 10%",
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "lifecycle",
            "component": "CorporateLifeCycleMap",
            "title": "Life cycle",
            "activeStages": ["high_growth"],
            "focusDimension": "financing",
            "stageInsights": [
                {
                    "stage": "high_growth",
                    "headline": "Heavy reinvestment",
                    "detail": "Cash flows are negative.",
                    "keyMetric": "Reinvestment rate",
                }
            ],
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "timeline",
            "component": "CashFlowTimelineChart",
            "title": "Discounted cash flows of a firm",
            "subtitle": "Five years of free cash flow, then a terminal value.",
            "unit": "$M",
            "discountRate": 8,
            "terminalGrowth": 1,
            "initialOutflow": 0,
            "periods": [
                {"year": 1, "label": "Year 1", "cashFlow": 100},
                {"year": 2, "label": "Year 2", "cashFlow": 106},
                {"year": 2, "label": "Terminal value", "cashFlow": 106, "isTerminal": True},
            ],
            "experimentPrompt": "Slide the discount rate from 8% to 12%.",
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "curve",
            "component": "CapitalStructureCurveChart",
            "title": "The optimal debt ratio",
            "subtitle": "The WACC bottoms out where firm value peaks.",
            "firmName": "Illustrative firm",
            "currentDebtRatio": 10,
            "unleveredValue": 1818.2,
            "points": [
                {
                    "debtRatio": 0,
                    "wacc": 8.5,
                    "costOfEquity": 8.5,
                    "afterTaxCostOfDebt": 3.45,
                    "firmValue": 1818.2,
                    "creditRating": "AAA",
                },
                {
                    "debtRatio": 30,
                    "wacc": 8.2,
                    "costOfEquity": 9.95,
                    "afterTaxCostOfDebt": 4.12,
                    "firmValue": 1923.1,
                    "creditRating": "A",
                },
            ],
            "experimentPrompt": "Drag the debt ratio to where the WACC bottoms out.",
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "bridge",
            "component": "FinancialStatementBridge",
            "title": "Revenue to FCFF",
            "subtitle": "Illustrative figures.",
            "unit": "$M",
            "modeLabel": "Revenue to free cash flow to the firm",
            "steps": [
                {"id": "revenue", "label": "Revenue", "amount": 1000, "kind": "start", "explanation": "Sales."},
                {"id": "costs", "label": "Operating costs", "amount": 800, "kind": "subtract", "explanation": "Costs."},
                {"id": "ebit", "label": "EBIT", "amount": 200, "kind": "subtotal", "explanation": "Operating income."},
                {"id": "fcff", "label": "FCFF", "amount": 200, "kind": "total", "explanation": "Free cash flow."},
            ],
            "experimentPrompt": "Click each bar.",
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "assessment",
            "component": "LessonAssessmentCard",
            "assessmentId": "val-online-01-dcf-wacc-0123456789ab",
            "lessonId": "val-online-01-dcf-wacc",
            "title": "DCF Architecture & WACC Mastery Test",
            "passThreshold": 0.75,
            "questions": [
                {
                    "id": "q1",
                    "kind": "mcq",
                    "prompt": "Which cash flow is discounted at the cost of capital?",
                    "topicLabel": "DCF consistency",
                    "difficulty": "foundational",
                    "options": [
                        {"id": "a", "label": "A", "text": "Free cash flow to the firm"},
                        {"id": "b", "label": "B", "text": "Free cash flow to equity"},
                    ],
                    "expectedUnit": "",
                    "hint": "Match the cash flow to the claimholders the rate pays.",
                    "remediationStepId": "val-online-01-dcf-wacc--s1",
                    "sourceChunkId": "slide-1",
                },
                {
                    "id": "q2",
                    "kind": "numeric",
                    "prompt": "Equity 60% at 10%, debt 40% at 5% after tax. What is the WACC?",
                    "topicLabel": "Market-value WACC",
                    "difficulty": "applied",
                    "options": [],
                    "expectedUnit": "%",
                    "hint": "Weight each cost by its share of market value.",
                    "remediationStepId": "val-online-01-dcf-wacc--s4",
                    "sourceChunkId": "slide-1",
                },
            ],
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "concept_map",
            "component": "ConceptBreakdownMap",
            "title": "What drives the cost of capital",
            "centralConcept": "WACC",
            "plainEnglishAnalogy": "A blended interest rate, like mixing two loans into one.",
            "nodes": [
                {
                    "id": "equity",
                    "label": "Cost of equity",
                    "role": "input",
                    "plainExplanation": "What shareholders expect to earn.",
                    "formulaSnippet": "r_f + \\beta \\times ERP",
                },
                {"id": "debt", "label": "Cost of debt", "role": "driver", "plainExplanation": "What lenders charge."},
                {"id": "wacc", "label": "WACC", "role": "output", "plainExplanation": "The blended hurdle rate."},
                {"id": "book", "label": "Book weights", "role": "pitfall", "plainExplanation": "Use market values."},
            ],
            "edges": [
                {"from": "equity", "to": "wacc", "relationship": "weighted by its market value"},
                {"from": "debt", "to": "wacc", "relationship": "weighted after tax"},
            ],
            "tryThisPrompt": "Which input would you raise to make the WACC climb?",
            "sourceChunkId": "slide-1",
        },
        {
            "id": "distribution",
            "component": "DistributionChart",
            "title": "Annual stock returns",
            "subtitle": "Fat tails: big moves happen more often than a bell curve says",
            "preset": "fat_tails",
            "mean": 10,
            "stdDev": 20,
            "skewness": 0.5,
            "unit": "%",
            "highlightLabel": "A -30% year",
            "assumptionsNote": "Illustrative figures.",
            "sourceChunkId": "slide-1",
        },
        {
            "id": "growth",
            "component": "CompoundGrowthVisualizer",
            "title": "How $100 grows",
            "subtitle": "Compounding at 8% a year",
            "mode": "compare_rates",
            "principal": 100,
            "annualRatePct": 8,
            "years": 20,
            "compareRatePct": 5,
            "currency": "$",
            "assumptionsNote": "Illustrative figures.",
            "sourceChunkId": "slide-1",
        },
        {
            "id": "statement_viewer",
            "component": "FinancialStatementViewer",
            "companyName": "Sample Corp",
            "filingBadge": "2019 Annual",
            "unitLabel": "$M",
            "mode": "spot_item",
            "prompt": "Click Total Assets.",
            "statements": [
                {
                    "id": "balance",
                    "label": "Balance Sheet",
                    "periods": ["2019"],
                    "rows": [
                        {"key": "assets", "label": "Total Assets", "values": [100], "role": "total"},
                    ],
                }
            ],
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "classify_sort",
            "component": "ClassifySortActivity",
            "title": "Sort Items",
            "prompt": "Pick Own vs Owe.",
            "buckets": [
                {"id": "own", "label": "Own"},
                {"id": "owe", "label": "Owe"},
            ],
            "items": [
                {"id": "i1", "label": "Cash", "correctBucketId": "own", "explanation": "Owned cash."},
                {"id": "i2", "label": "Loan", "correctBucketId": "owe", "explanation": "Owed debt."},
            ],
            "sourceChunkIds": ["slide-1"],
        },
        {
            "id": "predict_check",
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Quick Guess",
            "prompt": "Does profit equal bank cash?",
            "options": [
                {"id": "a", "label": "A", "text": "No"},
                {"id": "b", "label": "B", "text": "Yes"},
            ],
            "correctOptionId": "a",
            "sourceChunkId": "slide-1",
        },
    ]


def _messages(components: list[dict]) -> list[dict]:
    """A v1.0 message set: createSurface, then Card -> Column -> every custom component and one Button."""
    custom_ids = [component["id"] for component in components]
    layout = [
        {"id": "root", "component": "Card", "child": "column"},
        {"id": "column", "component": "Column", "children": [*custom_ids, "btn"]},
        {
            "id": "btn",
            "component": "Button",
            "child": "btn_label",
            "action": {"event": {"name": "inspect_chunk", "context": {"chunkId": "x"}}},
        },
        {"id": "btn_label", "component": "Text", "text": "Inspect"},
    ]
    return [
        {"version": "1.0", "createSurface": {"surfaceId": SURFACE, "catalogId": CUSTOM_CATALOG_ID}},
        {"version": "1.0", "updateComponents": {"surfaceId": SURFACE, "components": [*layout, *components]}},
    ]


def test_catalog_config_loads_from_disk_with_the_pinned_id_and_version():
    catalog = _catalog_config().catalog
    assert catalog.catalog_id == CUSTOM_CATALOG_ID
    assert catalog.protocol_version == PROTOCOL_VERSION
    assert len(catalog.components) == 18 + len(CUSTOM_NAMES)


def test_v1_0_messages_with_every_custom_component_pass_strict_validation():
    processor = _processor()
    processor.process_messages(_messages(_custom_components()))
    assert processor.model.get_surface(SURFACE) is not None


def test_strict_rejects_an_unknown_component_name():
    components = _custom_components()
    components[0] = {**components[0], "component": "NoSuchWidget"}
    with pytest.raises(A2uiError, match="Unrecognized component type"):
        _processor().process_messages(_messages(components))


def test_strict_rejects_a_wrong_typed_prop():
    components = _custom_components()
    components[0] = {**components[0], "usedByAnswer": "yes"}
    with pytest.raises(A2uiError, match="is not of type 'boolean'"):
        _processor().process_messages(_messages(components))


def test_strict_rejects_an_extra_prop_on_a_custom_component():
    components = _custom_components()
    components[0] = {**components[0], "notAProp": 1}
    with pytest.raises(A2uiError, match="Additional properties"):
        _processor().process_messages(_messages(components))


def test_every_custom_component_is_in_any_component_and_components():
    catalog = _catalog_json()
    one_of_refs = {entry["$ref"] for entry in catalog["$defs"]["anyComponent"]["oneOf"]}
    for name in CUSTOM_NAMES:
        assert f"#/components/{name}" in one_of_refs, name
        assert name in catalog["components"], name


def test_catalog_keeps_all_basic_components_and_pins_the_protocol():
    catalog = _catalog_json()
    basic = BasicCatalog().to_json()
    assert set(basic["components"]) <= set(catalog["components"])
    assert len(basic["components"]) == 18
    assert catalog["catalogId"] == CUSTOM_CATALOG_ID
    assert catalog["$id"] == CUSTOM_CATALOG_ID
    assert catalog["protocolVersion"] == PROTOCOL_VERSION
    assert catalog["a2uiProtocolVersion"] == PROTOCOL_VERSION


def test_custom_components_use_literal_types_only():
    """No wrappers: a prop is a literal JSON type, never a DynamicString or Action reference."""
    catalog = _catalog_json()
    serialized = json.dumps({name: catalog["components"][name] for name in CUSTOM_NAMES})
    assert "common_types.json" not in serialized
    assert "@path" not in serialized
    for name in CUSTOM_NAMES:
        schema = catalog["components"][name]
        assert schema["additionalProperties"] is False
        assert schema["properties"]["component"] == {"const": name}
