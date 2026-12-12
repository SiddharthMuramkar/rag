"""Lane 2A schema-targeting and deduplication guards: targeted A2UI v1.0 schema prompts stay compact
(<= 3.5 KB across all 16 composable widgets and 8 calculator presets), contain zero legacy SDK contradictions
(<a2ui-json>, @path, dataModel, BLOCK_TAGS, form controls), and semantic checks block experiment_note wrappers
and raw internal/role jargon."""

from __future__ import annotations

import json
import re
import subprocess
import sys

import pytest

from ragbot.a2ui_composer import (
    COMPOSABLE_WIDGET_NAMES,
    PRESET_FORMULAS,
    PRESET_INPUTS,
    _check_concept_breakdown_map,
    _check_no_experiment_text,
    _schema_prompt,
    _surface_messages,
    schema_prompt_for,
    widget_rules_for,
)
from ragbot.a2ui_contract import (
    CALCULATOR_PRESET_NAMES,
    CUSTOM_CATALOG_ID,
    WIDGET_NAMES,
    WIDGETS_SURFACE_ID,
)
from ragbot.ai.deps import BLOCK_TAGS
from ragbot.config import REPO_ROOT

MAX_TARGETED_SCHEMA_BYTES = int(3.5 * 1024)
MAX_UNTARGETED_SCHEMA_BYTES = 22 * 1024

FORBIDDEN_PROMPT_TOKENS = (
    "<a2ui-json>",
    "</a2ui-json>",
    "@path",
    "dataModel",
    "formatString",
    "common_types.json",
    "LessonAssessmentCard",
    "TextField",
    "CheckBox",
    "ChoicePicker",
    "DateTimeInput",
    "AudioPlayer",
    '"const":"Modal"',
    '"const":"Tabs"',
    '"const":"Slider"',
    '"const":"Text"',
    "confusion-breaker",
    "invites one click",
)
RAW_ROLE_BADGE_RE = re.compile(r"\b(?:INPUT|DRIVER|OUTPUT|PITFALL)\b")
BLOCK_TAG_PATTERNS = tuple(re.compile(rf"</?{re.escape(tag)}(?:\s|>)", re.IGNORECASE) for tag in BLOCK_TAGS)
NAMED_PRESETS = tuple(name for name in CALCULATOR_PRESET_NAMES if name != "custom")


def _assert_clean_prompt(prompt: str) -> None:
    for token in FORBIDDEN_PROMPT_TOKENS:
        assert token not in prompt, f"unexpected token {token!r} in schema prompt"
    for pattern in BLOCK_TAG_PATTERNS:
        assert pattern.search(prompt) is None, f"prompt must use plain markdown headings, not {pattern.pattern}"
    assert RAW_ROLE_BADGE_RE.search(prompt) is None, "prompt must not leak raw uppercase role badges"
    assert CUSTOM_CATALOG_ID in prompt
    assert WIDGETS_SURFACE_ID in prompt


def test_composable_widget_names_is_the_16_non_assessment_widgets() -> None:
    assert len(COMPOSABLE_WIDGET_NAMES) == 16
    assert "LessonAssessmentCard" not in COMPOSABLE_WIDGET_NAMES
    assert COMPOSABLE_WIDGET_NAMES == tuple(w for w in WIDGET_NAMES if w != "LessonAssessmentCard")


def test_untargeted_schema_prompt_is_compact_and_contradiction_free() -> None:
    prompt = schema_prompt_for(None, None)
    assert _schema_prompt() == prompt

    size_bytes = len(prompt.encode("utf-8"))
    assert size_bytes < MAX_UNTARGETED_SCHEMA_BYTES, f"untargeted schema prompt grew to {size_bytes} bytes"
    _assert_clean_prompt(prompt)
    assert '"Column"' in prompt
    for widget in COMPOSABLE_WIDGET_NAMES:
        assert f'"{widget}"' in prompt


@pytest.mark.parametrize("widget", COMPOSABLE_WIDGET_NAMES)
def test_targeted_schema_prompt_is_under_3_5_kb_and_single_widget_only(widget: str) -> None:
    prompt = schema_prompt_for(widget)
    rules = widget_rules_for(widget)
    prompt_bytes = len(prompt.encode())
    combined_bytes = len(f"{prompt}\n\n{rules}".encode())

    assert prompt_bytes <= MAX_TARGETED_SCHEMA_BYTES, f"{widget} schema prompt is {prompt_bytes} bytes"
    if widget != "ValuationCalculator":
        assert combined_bytes <= MAX_TARGETED_SCHEMA_BYTES, f"{widget} schema+rules is {combined_bytes} bytes"
    else:
        assert combined_bytes < 5 * 1024, (
            f"ValuationCalculator untargeted preset schema+rules is {combined_bytes} bytes"
        )

    _assert_clean_prompt(prompt)
    for pattern in BLOCK_TAG_PATTERNS:
        assert pattern.search(rules) is None
    assert RAW_ROLE_BADGE_RE.search(rules) is None

    assert f'"const":"{widget}"' in prompt
    assert '"id":{"const":"root"}' in prompt
    for other in COMPOSABLE_WIDGET_NAMES:
        if other != widget:
            assert f'"const":"{other}"' not in prompt


@pytest.mark.parametrize("preset", NAMED_PRESETS)
def test_targeted_calculator_preset_schema_and_rules_narrow_to_single_preset(preset: str) -> None:
    prompt = schema_prompt_for("ValuationCalculator", preset)
    shorthand_prompt = schema_prompt_for(f"ValuationCalculator:{preset}")
    assert prompt == shorthand_prompt

    rules = widget_rules_for("ValuationCalculator", preset)
    assert rules == widget_rules_for(f"ValuationCalculator:{preset}")

    combined_bytes = len(f"{prompt}\n\n{rules}".encode())
    assert len(prompt.encode()) <= MAX_TARGETED_SCHEMA_BYTES
    assert combined_bytes <= MAX_TARGETED_SCHEMA_BYTES, (
        f"ValuationCalculator:{preset} combined is {combined_bytes} bytes"
    )

    _assert_clean_prompt(prompt)
    assert f'"preset":{{"const":"{preset}"}}' in prompt
    for input_key in PRESET_INPUTS[preset]:
        assert f'"{input_key}"' in prompt
    for formula_key in PRESET_FORMULAS[preset]:
        assert f'"{formula_key}"' in prompt

    assert f"- {preset}: inputs " in rules
    for other in NAMED_PRESETS:
        if other != preset:
            assert f"- {other}: inputs " not in rules
            assert f'"const":"{other}"' not in prompt


def test_custom_calculator_preset_and_unknown_widget_fallbacks() -> None:
    custom_prompt = schema_prompt_for("ValuationCalculator", "custom")
    custom_rules = widget_rules_for("ValuationCalculator", "custom")
    assert '"preset":{"const":"custom"}' in custom_prompt
    assert len(f"{custom_prompt}\n\n{custom_rules}".encode()) <= MAX_TARGETED_SCHEMA_BYTES

    # LessonAssessmentCard and unknown widget names fall back to the untargeted schema.
    assert schema_prompt_for("LessonAssessmentCard") == schema_prompt_for(None, None)
    assert schema_prompt_for("UnknownWidgetName") == schema_prompt_for(None, None)


def test_check_no_experiment_text_blocks_experiment_note_overlap_and_click_phrases() -> None:
    experiment = "Raise the debt ratio from 20% to 60% and watch how weighted funding cost behaves."
    base_calc = {
        "id": "root",
        "component": "ValuationCalculator",
        "preset": "wacc",
        "title": "Cost of Capital",
        "subtitle": "See how owner and lender costs blend into one hurdle rate.",
        "formulaLatex": "WACC",
        "inputs": [],
        "outputs": [],
        "assumptionsNote": "Course inputs.",
        "sourceChunkIds": ["c1"],
    }

    # Clean root widget passes.
    _check_no_experiment_text(_surface_messages(WIDGETS_SURFACE_ID, [base_calc]), guided_experiment=experiment)

    # experiment_note component rejected even without "try this experiment" wording.
    with pytest.raises(ValueError, match="experiment_note"):
        _check_no_experiment_text(
            _surface_messages(
                WIDGETS_SURFACE_ID,
                [
                    {"id": "root", "component": "Column", "children": ["experiment_note", "w1"]},
                    {"id": "experiment_note", "component": "Text", "text": "Explore the debt mix."},
                    {**base_calc, "id": "w1"},
                ],
            )
        )

    # Standalone Text alongside custom widget rejected, while Button child Text is allowed.
    with pytest.raises(ValueError, match="standalone Text component"):
        _check_no_experiment_text(
            _surface_messages(
                WIDGETS_SURFACE_ID,
                [
                    {"id": "root", "component": "Column", "children": ["caption", "w1"]},
                    {"id": "caption", "component": "Text", "text": "Adjust the inputs below."},
                    {**base_calc, "id": "w1"},
                ],
            )
        )

    _check_no_experiment_text(
        _surface_messages(
            WIDGETS_SURFACE_ID,
            [
                {"id": "root", "component": "Column", "children": ["w1", "btn"]},
                {**base_calc, "id": "w1"},
                {
                    "id": "btn",
                    "component": "Button",
                    "child": "btn_label",
                    "action": {"event": {"name": "inspect_chunk", "context": {"chunkId": "c1"}}},
                },
                {"id": "btn_label", "component": "Text", "text": "Inspect"},
            ],
        )
    )

    # "Try this experiment" rejected in widget fields.
    with pytest.raises(ValueError, match="Try this experiment"):
        _check_no_experiment_text(
            _surface_messages(
                WIDGETS_SURFACE_ID,
                [{**base_calc, "subtitle": "Try this experiment: move the debt ratio up."}],
            )
        )

    # >= 65% overlap or verbatim containment with guided_experiment rejected in subtitle and plainEnglishAnalogy.
    with pytest.raises(ValueError, match="repeats the guided experiment"):
        _check_no_experiment_text(
            _surface_messages(
                WIDGETS_SURFACE_ID,
                [{**base_calc, "subtitle": "Raise debt ratio from 20% to 60% and watch weighted funding cost."}],
            ),
            guided_experiment=experiment,
        )
    with pytest.raises(ValueError, match="repeats the guided experiment"):
        _check_no_experiment_text(
            _surface_messages(
                WIDGETS_SURFACE_ID,
                [{**base_calc, "subtitle": f"{experiment} Illustrative figures."}],
            ),
            guided_experiment=experiment,
        )

    # Distinct longer subtitle sharing only a few topic nouns with a short prompt is allowed.
    _check_no_experiment_text(
        _surface_messages(
            WIDGETS_SURFACE_ID,
            [
                {
                    **base_calc,
                    "subtitle": (
                        "Annual $30 coupons on a $1,000 bond, plus the $1,000 face value at year 10. "
                        "Illustrative practice figures."
                    ),
                }
            ],
        ),
        guided_experiment="Price a 10-year bond with a 3% coupon.",
    )

    # Click/arrow/slider instruction phrasing rejected in subtitle/analogy/tryThisPrompt.
    for bad_copy in (
        "Click each card and follow its arrows to the result.",
        "Click on any node to inspect the drivers.",
        "Follow the arrows to see how value builds.",
        "Drag the sliders to test higher rates.",
    ):
        with pytest.raises(ValueError, match="click/arrow instruction"):
            _check_no_experiment_text(_surface_messages(WIDGETS_SURFACE_ID, [{**base_calc, "subtitle": bad_copy}]))


@pytest.mark.parametrize(
    "bad_token",
    ["INPUT", "DRIVER", "OUTPUT", "PITFALL", "node", "arrow", "pitfall", "widget", "A2UI", "RAG", "ACC-101"],
)
def test_concept_map_rejects_raw_role_and_internal_jargon(bad_token: str) -> None:
    bad = {
        "component": "ConceptBreakdownMap",
        "title": "How Risk Shapes Value",
        "centralConcept": "Risk-adjusted discounting",
        "plainEnglishAnalogy": f"Think of this {bad_token} when comparing uncertain payoffs.",
        "nodes": [
            {"id": "a", "label": "Future cash flows", "role": "input", "plainExplanation": "Expected payouts."},
            {"id": "b", "label": "Discount rate", "role": "driver", "plainExplanation": "Required return."},
            {"id": "c", "label": "Present value", "role": "output", "plainExplanation": "Value today."},
        ],
        "edges": [
            {"from": "a", "to": "c", "relationship": "discounted into"},
            {"from": "b", "to": "c", "relationship": "scales down"},
        ],
    }
    with pytest.raises(ValueError, match="internal jargon"):
        _check_concept_breakdown_map(bad)


def test_a2ui_composer_imports_without_pydantic_ai_and_drops_legacy_generator() -> None:
    code = (
        "import json, sys\n"
        "import ragbot.a2ui_composer as mod\n"
        "removed = [name for name in ('A2uiGenerator', 'DirectJsonFormatFactory', 'A2uiRendererCapabilities', '_generator') if hasattr(mod, name)]\n"
        "print(json.dumps({'modules': sorted(sys.modules), 'removed': removed}))"
    )
    run = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, cwd=REPO_ROOT, check=True)
    payload = json.loads(run.stdout.strip().splitlines()[-1])
    assert payload["removed"] == []
    offenders = [name for name in payload["modules"] if name.startswith("pydantic_ai")]
    assert offenders == [], f"ragbot.a2ui_composer unexpectedly imported {offenders}"
