"""Contract sync gates (SPEC M5): the JSON catalog, the Python contract (ragbot/a2ui_contract.py), the composer
(ragbot/a2ui_composer.py), the offline models and the web schemas (web/src/lib/a2ui/schemas.ts) must agree
exactly, so none of them can drift from the others.

schemas.ts is read as text, without node: the tests parse its ``as const`` lists, its number and string
constants, its zod ``z.object({...})`` literals and its CALCULATOR_PRESETS table.
web/src/lib/curriculum/curriculum.ts (the studio's static syllabus) is read the same way, and must list the
tracks, courses, lessons and concept steps of ragbot/course/catalog.py 1:1, in order (SPEC M7).

Two fixtures carry Python's own output to the web tests, and tests here keep them current:
- web/src/test/fixtures/preset-results.json: every named preset's formulas, as offline_models.PRESETS computes
  them; web/src/test/calculators.test.ts checks calculators.ts gives the same numbers.
- web/src/test/fixtures/course-api-responses.json: one response of each course endpoint, captured from the
  offline server; web/src/test/course-dtos.contract.test.ts parses it with the course DTO schemas.
After an intended change, regenerate both from the repo root:
``uv run python -c "from tests.test_contract_sync import write_web_fixtures; write_web_fixtures()"``.
"""

import copy
import functools
import json
import re
import sys
import threading
from typing import Any, get_args

import pytest
from a2ui.core.basic_catalog.v1_0 import BasicCatalog
from fastapi.testclient import TestClient

from ragbot import a2ui_composer, a2ui_contract
from ragbot.a2ui_composer import BRIDGE_STEP_KINDS, PRESET_FORMULAS, PRESET_INPUTS, validate_messages
from ragbot.a2ui_contract import CALCULATOR_PRESET_NAMES, WIDGET_NAMES
from ragbot.ai import offline_models
from ragbot.ai.offline_models import PRESETS, WidgetRequest, build_widget_surface
from ragbot.ai.schemas import Difficulty, QuestionKind, SimplificationAngle
from ragbot.answer import RetrievedChunk
from ragbot.config import REPO_ROOT, Settings
from ragbot.course import catalog as course_catalog
from ragbot.course import models as course_models
from ragbot.course.service import INTERACTION_SUMMARY_MAX_CHARS
from ragbot.filters import SourceKind
from ragbot.observability import BackendMode
from ragbot.server import QUESTION_MAX_CHARS, create_app

SCHEMAS_TS = REPO_ROOT / "web" / "src" / "lib" / "a2ui" / "schemas.ts"
CALCULATORS_TS = REPO_ROOT / "web" / "src" / "lib" / "finance" / "calculators.ts"
CURRICULUM_TS = REPO_ROOT / "web" / "src" / "lib" / "curriculum" / "curriculum.ts"
FIXTURES = REPO_ROOT / "web" / "src" / "test" / "fixtures"
PRESET_FIXTURE = FIXTURES / "preset-results.json"
COURSE_FIXTURE = FIXTURES / "course-api-responses.json"
NAMED_PRESETS = CALCULATOR_PRESET_NAMES[:-1]  # "custom" is last and has no fixed formulas


# --- reading schemas.ts --------------------------------------------------------------------------------------

_OPEN = {"(": ")", "[": "]", "{": "}"}
_QUOTES = "\"'`"


def _strip_comments(source: str) -> str:
    """The source without // and /* */ comments; text inside string and template literals is kept."""
    out: list[str] = []
    index, quote = 0, ""
    while index < len(source):
        char = source[index]
        if quote:
            out.append(char)
            if char == "\\":
                out.append(source[index + 1])
                index += 1
            elif char == quote:
                quote = ""
        elif char in _QUOTES:
            quote = char
            out.append(char)
        elif source.startswith("//", index):
            index = source.find("\n", index)
            if index < 0:
                break
            continue
        elif source.startswith("/*", index):
            index = source.index("*/", index) + 2
            continue
        else:
            out.append(char)
        index += 1
    return "".join(out)


def _balanced(text: str, start: int) -> str:
    """The text from the bracket at ``start`` to its matching close, brackets inside literals ignored."""
    stack: list[str] = []
    quote = ""
    index = start
    while index < len(text):
        char = text[index]
        if quote:
            if char == "\\":
                index += 1
            elif char == quote:
                quote = ""
        elif char in _QUOTES:
            quote = char
        elif char in _OPEN:
            stack.append(_OPEN[char])
        elif stack and char == stack[-1]:
            stack.pop()
            if not stack:
                return text[start : index + 1]
        index += 1
    raise AssertionError(f"unbalanced bracket at {start}")


def _split_top(body: str) -> list[str]:
    """``body`` split at the commas outside any bracket or literal; blank parts dropped."""
    parts: list[str] = []
    depth, quote, current = 0, "", []
    index = 0
    while index < len(body):
        char = body[index]
        current.append(char)
        if quote:
            if char == "\\":
                current.append(body[index + 1])
                index += 1
            elif char == quote:
                quote = ""
        elif char in _QUOTES:
            quote = char
        elif char in _OPEN:
            depth += 1
        elif char in _OPEN.values():
            depth -= 1
        elif char == "," and depth == 0:
            current.pop()
            parts.append("".join(current))
            current = []
        index += 1
    parts.append("".join(current))
    return [" ".join(part.split()) for part in parts if part.strip()]


@functools.cache
def ts_code() -> str:
    return _strip_comments(SCHEMAS_TS.read_text(encoding="utf-8"))


def ts_list(name: str) -> list[str]:
    """An exported ``[...] as const`` list of strings."""
    match = re.search(rf"export const {name} = (\[.*?\]) as const", ts_code(), re.S)
    assert match, f"schemas.ts has no `export const {name} = [...] as const`"
    return re.findall(r'"([^"]*)"', match.group(1))


def ts_number(name: str) -> float:
    match = re.search(rf"export const {name} = ([0-9_.]+);", ts_code())
    assert match, f"schemas.ts has no number constant {name}"
    return float(match.group(1).replace("_", ""))


def ts_string(name: str) -> str:
    match = re.search(rf'export const {name} =\s*"([^"]*)" as const;', ts_code())
    assert match, f"schemas.ts has no string constant {name}"
    return match.group(1)


def ts_definition(name: str) -> str:
    """The expression a ``const`` (exported or not) is defined as."""
    match = re.search(rf"(?:export )?const {name}(?::[^=]+)? =\s*", ts_code())
    assert match, f"schemas.ts does not define {name}"
    start = match.end()
    end = start
    while ts_code()[end] != ";":
        end = end + len(_balanced(ts_code(), end)) if ts_code()[end] in _OPEN else end + 1
    return " ".join(ts_code()[start:end].split())


def ts_object_fields(name: str) -> dict[str, str]:
    """The fields of ``const name = z.object({...})``: field name -> zod expression."""
    definition = ts_definition(name)
    assert definition.startswith("z.object("), f"{name} is not a plain z.object: {definition[:60]}"
    body = _balanced(definition, definition.index("{"))[1:-1]
    fields: dict[str, str] = {}
    for entry in _split_top(body):
        assert not entry.startswith("..."), f"{name} spreads fields: compare it field by field"
        key, _, expression = entry.partition(":")
        fields[key.strip()] = expression.strip()
    return fields


def _peel(expression: str) -> tuple[str, bool, bool]:
    """The expression without its trailing .optional()/.default(...)/.nullable(): (core, optional, nullable)."""
    optional = nullable = False
    while True:
        if expression.endswith(".optional()"):
            expression, optional = expression.removesuffix(".optional()"), True
        elif expression.endswith(".nullable()"):
            expression, nullable = expression.removesuffix(".nullable()"), True
        elif expression.endswith(")") and (match := re.search(r"\.default\((.*)\)$", expression)):
            expression, optional = expression[: match.start()], True
        else:
            return expression, optional, nullable


def _call_args(expression: str, prefix: str) -> list[str]:
    return _split_top(_balanced(expression, len(prefix) - 1)[1:-1])


def zod_shape(expression: str) -> Any:
    """A zod expression as a comparable shape (the JSON side is ``json_shape``)."""
    core, _optional, nullable = _peel(expression.strip())
    shape: Any
    if core.startswith("z.union("):
        members = _split_top(_call_args(core, "z.union(")[0][1:-1])
        shape = "|".join(sorted({zod_shape(member) for member in members}))
    elif core.startswith("z.array("):
        shape = ("array", zod_shape(_call_args(core, "z.array(")[0]))
    elif core.startswith("z.record("):
        shape = ("record", zod_shape(_call_args(core, "z.record(")[1]))
    elif core.startswith("z.enum("):
        shape = ("enum", tuple(ts_list(_call_args(core, "z.enum(")[0])))
    elif core.startswith("z.string("):
        shape = "string"
    elif core.startswith("z.number("):
        shape = "integer" if ".int()" in core else "number"
    elif core.startswith("z.boolean("):
        shape = "boolean"
    elif re.fullmatch(r"[A-Z][A-Za-z]*Schema", core):
        definition = ts_definition(core)
        if definition.startswith("z.object("):
            shape = ("object", ts_object_shape(core))
        else:
            shape = zod_shape(definition)
    else:
        raise AssertionError(f"no shape for zod expression {expression!r}")
    if nullable:
        assert isinstance(shape, str), f"a nullable {shape!r}"
        shape = "|".join(sorted({*shape.split("|"), "null"}))
    return shape


def ts_object_shape(name: str) -> dict[str, tuple[Any, bool]]:
    """Each field of the zod object: (shape, required)."""
    return {
        key: (zod_shape(expression), not _peel(expression)[1]) for key, expression in ts_object_fields(name).items()
    }


def json_shape(schema: dict[str, Any]) -> Any:
    """A JSON-schema property as a comparable shape."""
    if "enum" in schema:
        return ("enum", tuple(schema["enum"]))
    kind = schema["type"]
    if isinstance(kind, list):
        return "|".join(sorted(kind))
    if kind == "array":
        return ("array", json_shape(schema["items"]))
    if kind == "object" and "properties" in schema:
        return ("object", json_object_shape(schema))
    if kind == "object":
        return ("record", json_shape(schema["additionalProperties"]))
    return kind


def json_object_shape(schema: dict[str, Any]) -> dict[str, tuple[Any, bool]]:
    required = set(schema.get("required", ()))
    return {
        key: (json_shape(prop), key in required)
        for key, prop in schema["properties"].items()
        if key != "component"  # the catalog's discriminator, not a prop
    }


def ts_calculator_presets() -> dict[str, tuple[list[str], list[str]]]:
    """CALCULATOR_PRESETS: preset -> (inputKeys, formulaKeys)."""
    definition = ts_definition("CALCULATOR_PRESETS")
    table: dict[str, tuple[list[str], list[str]]] = {}
    for entry in _split_top(definition[1:-1]):
        preset, _, spec = entry.partition(":")
        fields = dict(part.partition(":")[::2] for part in _split_top(spec.strip()[1:-1]))
        table[preset.strip()] = (
            re.findall(r'"([^"]*)"', fields["inputKeys"]),
            re.findall(r'"([^"]*)"', fields["formulaKeys"]),
        )
    return table


# --- the catalog ----------------------------------------------------------------------------------------------


@functools.cache
def catalog() -> dict[str, Any]:
    return json.loads(a2ui_contract.CATALOG_PATH.read_text(encoding="utf-8"))


def custom_components() -> list[str]:
    basic = set(BasicCatalog().to_json()["components"])
    return [name for name in catalog()["components"] if name not in basic]


def preset_enum() -> list[str]:
    return catalog()["components"]["ValuationCalculator"]["properties"]["preset"]["enum"]


# --- names, presets, actions, ids ------------------------------------------------------------------------------


def test_the_20_widget_names_agree_in_order_across_catalog_python_and_web():
    assert len(WIDGET_NAMES) == 20
    assert WIDGET_NAMES[-6:] == (
        "ConceptBreakdownMap",
        "DistributionChart",
        "CompoundGrowthVisualizer",
        "FinancialStatementViewer",
        "ClassifySortActivity",
        "PredictCheckCard",
    )
    assert custom_components() == list(WIDGET_NAMES)
    assert ts_list("WIDGET_NAMES") == list(WIDGET_NAMES)
    one_of = [ref["$ref"].removeprefix("#/components/") for ref in catalog()["$defs"]["anyComponent"]["oneOf"]]
    assert [name for name in one_of if name in WIDGET_NAMES] == list(WIDGET_NAMES)
    registered = ts_definition("ALL_WIDGET_SCHEMAS")
    assert re.findall(r"(\w+): \w+Schema", registered) == list(WIDGET_NAMES)
    assert "twenty Damodaran components" in catalog()["$comment"]


def test_the_9_preset_names_agree_in_order_across_catalog_python_and_web():
    assert len(CALCULATOR_PRESET_NAMES) == 9 and CALCULATOR_PRESET_NAMES[-1] == "custom"
    assert preset_enum() == list(CALCULATOR_PRESET_NAMES)
    assert ts_list("CALCULATOR_PRESET_NAMES") == list(CALCULATOR_PRESET_NAMES)
    assert list(PRESETS) == list(CALCULATOR_PRESET_NAMES)  # the offline models know every preset
    assert set(offline_models.catalog_presets()) == set(CALCULATOR_PRESET_NAMES)


@pytest.mark.parametrize("preset", NAMED_PRESETS)
def test_each_named_presets_input_and_formula_keys_agree(preset):
    ts_inputs, ts_formulas = ts_calculator_presets()[preset]
    assert set(ts_inputs) == PRESET_INPUTS[preset] and len(ts_inputs) == len(PRESET_INPUTS[preset])
    assert set(ts_formulas) == PRESET_FORMULAS[preset] and len(ts_formulas) == len(PRESET_FORMULAS[preset])
    spec = PRESETS[preset]
    assert [item.key for item in spec.inputs] == ts_inputs  # the offline calculator shows them in this order
    assert [item.key for item in spec.outputs] == ts_formulas
    assert set(spec.results()) == PRESET_FORMULAS[preset]


def test_the_composer_and_the_web_name_the_same_presets():
    assert set(PRESET_INPUTS) == set(PRESET_FORMULAS) == set(NAMED_PRESETS)
    assert list(ts_calculator_presets()) == list(CALCULATOR_PRESET_NAMES)
    assert ts_calculator_presets()["custom"] == ([], [])
    for preset in NAMED_PRESETS:  # the widget agent's rules teach every preset's keys
        assert f"- {preset}: inputs " in a2ui_composer.WIDGET_RULES, preset


def test_the_10_action_names_agree():
    assert ts_list("ACTION_NAMES") == list(a2ui_contract.ACTION_NAMES)
    assert ts_list("COURSE_ACTION_NAMES") == list(a2ui_contract.COURSE_ACTION_NAMES)
    assert len(a2ui_contract.ACTION_NAMES) == 10 and len(a2ui_contract.COURSE_ACTION_NAMES) == 6
    assert a2ui_contract.ACTION_NAMES[-1] == "request_simpler_widget"  # v2 SPEC 7.3


def test_protocol_catalog_and_surface_ids_agree():
    for name in (
        "PROTOCOL_VERSION",
        "BASIC_CATALOG_ID",
        "CUSTOM_CATALOG_ID",
        "SOURCES_SURFACE_ID",
        "WIDGETS_SURFACE_ID",
        "BFF_ASSET_PREFIX",
    ):
        assert ts_string(name) == getattr(a2ui_contract, name), name
    assert catalog()["catalogId"] == catalog()["$id"] == a2ui_contract.CUSTOM_CATALOG_ID
    assert catalog()["protocolVersion"] == catalog()["a2uiProtocolVersion"] == a2ui_contract.PROTOCOL_VERSION


@pytest.mark.parametrize(
    ("ts_name", "python_values"),
    [
        ("SOURCE_KINDS", get_args(SourceKind)),
        ("DIFFICULTIES", get_args(Difficulty)),
        ("QUESTION_KINDS", get_args(QuestionKind)),
        ("BRIDGE_STEP_KINDS", BRIDGE_STEP_KINDS),
        ("LIFECYCLE_STAGES", offline_models.LIFECYCLE_STAGES),
        ("INTERACTION_TYPES", get_args(course_models.InteractionType)),
        ("TRACK_IDS", get_args(course_models.TrackId)),
        ("LESSON_LEVELS", get_args(course_models.LessonLevel)),
        ("STEP_STATUSES", get_args(course_models.StepStatus)),
        ("LESSON_STATUSES", get_args(course_models.LessonStatus)),
        ("TURN_ACTIONS", get_args(course_models.TurnAction)),
        ("SIMPLIFICATION_ANGLES", get_args(SimplificationAngle)),
        ("BACKEND_MODES", get_args(BackendMode)),
        ("CONCEPT_NODE_ROLES", a2ui_contract.CONCEPT_NODE_ROLES),
        ("DISTRIBUTION_PRESETS", a2ui_contract.DISTRIBUTION_PRESETS),
        ("GROWTH_MODES", a2ui_contract.GROWTH_MODES),
    ],
)
def test_shared_enums_agree(ts_name, python_values):
    assert ts_list(ts_name) == list(python_values)


@pytest.mark.parametrize(
    ("ts_name", "python_value"),
    [
        ("INTERACTION_MAX_ENTRIES", course_models.INTERACTION_MAX_ENTRIES),
        ("INTERACTION_KEY_MAX_CHARS", course_models.INTERACTION_KEY_MAX_CHARS),
        ("INTERACTION_TEXT_MAX_CHARS", course_models.INTERACTION_TEXT_MAX_CHARS),
        ("COURSE_ID_MAX_CHARS", course_models.COURSE_ID_MAX_CHARS),
        ("ASSESSMENT_ANSWERS_MAX_ITEMS", course_models.ASSESSMENT_ANSWERS_MAX_ITEMS),
        ("TURN_MESSAGE_MAX_CHARS", QUESTION_MAX_CHARS),
        ("INTERACTION_SUMMARY_MAX_CHARS", INTERACTION_SUMMARY_MAX_CHARS),
        ("REPORT_SUMMARY_MAX_CHARS", a2ui_composer.SUMMARY_MAX_CHARS),
        ("FOCUS_CONCEPT_MAX_CHARS", a2ui_composer.FOCUS_CONCEPT_MAX_CHARS),
    ],
)
def test_request_bounds_agree(ts_name, python_value):
    assert ts_number(ts_name) == python_value


def test_the_bridge_tolerance_agrees_with_the_web_helper():
    source = CALCULATORS_TS.read_text(encoding="utf-8")
    for name in ("BRIDGE_TOLERANCE_ABS", "BRIDGE_TOLERANCE_REL"):
        match = re.search(rf"export const {name} = ([0-9.]+);", source)
        assert match and float(match.group(1)) == getattr(a2ui_composer, name), name


# --- widget props ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize("widget", WIDGET_NAMES)
def test_each_widgets_props_match_between_the_catalog_and_its_zod_schema(widget):
    """Same props, same types (enums by value, nested objects field by field), same required set."""
    assert ts_object_shape(f"{widget}Schema") == json_object_shape(catalog()["components"][widget])


def test_the_shape_reader_tells_props_apart():
    # A guard on the parser itself: a missing prop, an optional one and a wrong type all change the shape.
    shape = ts_object_shape("TimelinePeriodSchema")
    assert shape == {
        "year": ("number", True),
        "label": ("string", True),
        "cashFlow": ("number", True),
        "isTerminal": ("boolean", False),
    }
    assert zod_shape("z.number().int()") == "integer"
    assert zod_shape("z.union([z.string(), z.number()]).nullable()") == "null|number|string"
    assert zod_shape("z.array(z.array(z.number()))") == ("array", ("array", "number"))
    assert zod_shape("z.record(z.string(), z.number().int()).default({})") == ("record", "integer")
    assert zod_shape("BridgeStepKindSchema") == ("enum", BRIDGE_STEP_KINDS)
    with pytest.raises(AssertionError, match="no shape"):
        zod_shape("z.bigint()")


# --- STRICT samples for every widget and preset --------------------------------------------------------------

# One excerpt of each source kind, so every evidence widget has something to show.
SAMPLE_EXCERPTS = (
    RetrievedChunk(
        id="05-Valuation-Online/slides/session4.md#0001",
        text="The cost of capital is the weighted average of the cost of equity and the after-tax cost of debt. "
        "The weights are market values, not book values.",
        source_kind="slide",
        module="05-Valuation-Online",
        source="05-Valuation-Online/slides/session4.md",
        doc_type="slides",
        session="Session 4",
        file="session4.md",
        source_url="https://example.test/session4.pdf",
        page_start=3,
        page_end=4,
        heading="The cost of capital",
    ),
    RetrievedChunk(
        id="transcripts/06_valuation_online/abc123#0004",
        text="In this lecture we estimate the cost of capital, weighting the cost of equity and the after-tax "
        "cost of debt by their market values.",
        source_kind="transcript",
        module="06_valuation_online",
        source="abc123",
        title="Session 4: The cost of capital",
        video_id="abc123",
        channel="Aswath Damodaran",
        duration="00:20:10",
        source_url="https://www.youtube.com/watch?v=abc123",
        chunk_no=4,
        chunk_count=20,
        courses="Valuation (Online)",
    ),
    RetrievedChunk(
        id="assets/05-Valuation-Online/slides/session4_assets/session4.pdf-0003-01.png",
        text="Slide image: the cost of capital against the debt ratio, falling and then rising.",
        source_kind="image",
        module="05-Valuation-Online",
        image_path="assets/05-Valuation-Online/slides/session4_assets/session4.pdf-0003-01.png",
        source="session4.md",
        page=3,
    ),
)


def surface_components(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [item for message in messages for item in message.get("updateComponents", {}).get("components", [])]


def sample_surface(widget: str, preset: str | None = None) -> tuple[list[dict[str, Any]], list[str]]:
    return build_widget_surface(
        WidgetRequest(
            question="How is the cost of capital computed?",
            answer="",
            excerpts=SAMPLE_EXCERPTS,
            target_widget=widget,
            target_preset=preset,
            guided_experiment=None,
        )
    )


@pytest.mark.parametrize("widget", [name for name in WIDGET_NAMES if name != "LessonAssessmentCard"])
def test_every_widget_has_a_strict_valid_python_sample(widget):
    messages, names = sample_surface(widget)

    assert names == [widget]  # the widget itself, never a stand-in
    validate_messages(messages)
    assert surface_components(messages)[0]["component"] == widget


def test_the_mastery_test_card_has_a_strict_valid_python_sample(course_responses):
    # Only the course test endpoint issues one (ragbot.course.service.assessment_surface).
    generated = course_responses["assessment_generate"]
    messages = generated["surface_messages"]

    validate_messages(messages)
    card = surface_components(messages)[0]
    assert card["component"] == "LessonAssessmentCard"
    assert [question["id"] for question in card["questions"]] == [
        question["id"] for question in generated["assessment"]["questions"]
    ]


@pytest.mark.parametrize("preset", CALCULATOR_PRESET_NAMES)
def test_every_preset_has_a_strict_valid_calculator_sample(preset):
    messages, names = sample_surface("ValuationCalculator", preset)

    assert names == ["ValuationCalculator"]
    validate_messages(messages)
    assert surface_components(messages)[0]["preset"] == preset


# --- web fixtures --------------------------------------------------------------------------------------------

# Each named preset at its defaults, and the edge cases its formulas branch on.
PRESET_EDGE_CASES: dict[str, tuple[dict[str, float], ...]] = {
    "wacc": ({"debtRatio": 0}, {"debtRatio": 60, "taxRate": 0}),
    "capm_beta": ({"debtToEquity": 0}, {"debtToEquity": 150}),
    "dcf_tv": ({"terminalGrowth": 9, "wacc": 8}, {"terminalGrowth": 0}),
    "npv_irr": ({"discountRate": 0}, {"annualCashFlow": 0}),
    "debt_tradeoff": ({"debtAmount": 0}, {"taxRate": 0}),
    "tvm_pv_fv": ({"discountRate": 0}, {"growthRate": 9, "discountRate": 8}, {"years": 30}),
    "bond_valuation": ({"couponRate": 0}, {"couponRate": 6, "yieldToMaturity": 6}, {"yieldToMaturity": 12}),
    "fcff_reinvestment": ({"reinvestmentRate": 100}, {"taxRate": 0}, {"ebit": 0}),
}


def preset_fixture() -> dict[str, Any]:
    cases = []
    for preset in NAMED_PRESETS:
        spec = PRESETS[preset]
        for overrides in ({}, *PRESET_EDGE_CASES[preset]):
            inputs = {**spec.defaults, **overrides}
            cases.append({"preset": preset, "inputs": inputs, "results": spec.results(overrides)})
    return {"cases": cases}


def _describe(value: Any) -> dict[str, Any]:
    """A JSON value's shape: an object's fields, a list's merged items, a scalar's type. A null is a wildcard:
    a field may be null in one response and set in another."""
    if isinstance(value, dict):
        return {"kind": "object", "fields": {key: _describe(item) for key, item in value.items()}}
    if isinstance(value, list):
        item: dict[str, Any] | None = None
        for element in value:
            item = _merge(item, _describe(element))
        return {"kind": "list", "item": item}
    if value is None:
        return {"kind": "null"}
    kind = "bool" if isinstance(value, bool) else "number" if isinstance(value, int | float) else "string"
    return {"kind": "scalar", "types": {kind}}


def _merge(left: dict[str, Any] | None, right: dict[str, Any]) -> dict[str, Any]:
    if left is None or left["kind"] == "null":
        return right
    if right["kind"] == "null" or left["kind"] != right["kind"]:
        return left if right["kind"] == "null" else {"kind": "mixed"}
    if left["kind"] == "object":
        keys = left["fields"].keys() | right["fields"].keys()
        return {
            "kind": "object",
            "fields": {
                key: _merge(left["fields"].get(key), right["fields"].get(key, {"kind": "null"})) for key in keys
            },
        }
    if left["kind"] == "list":
        if right["item"] is None:
            return left
        return {"kind": "list", "item": _merge(left["item"], right["item"])}
    return {"kind": "scalar", "types": left["types"] | right["types"]}


def shape_mismatches(fixture: dict[str, Any] | None, live: dict[str, Any] | None, path: str = "$") -> list[str]:
    """Where a captured shape differs from the live one: a field added, dropped or renamed, or a value of
    another type. An empty list or a null on either side matches anything (a trim or an unset field)."""
    if fixture is None or live is None or "null" in (fixture["kind"], live["kind"]):
        return []
    if fixture["kind"] != live["kind"]:
        return [f"{path}: {fixture['kind']} in the fixture, {live['kind']} live"]
    if fixture["kind"] == "object":
        problems = [f"{path}.{key}: missing live" for key in fixture["fields"].keys() - live["fields"].keys()]
        problems += [
            f"{path}.{key}: missing from the fixture" for key in live["fields"].keys() - fixture["fields"].keys()
        ]
        for key in fixture["fields"].keys() & live["fields"].keys():
            problems += shape_mismatches(fixture["fields"][key], live["fields"][key], f"{path}.{key}")
        return problems
    if fixture["kind"] == "list":
        return shape_mismatches(fixture["item"], live["item"], f"{path}[]")
    if fixture["kind"] == "scalar" and fixture["types"] != live["types"]:
        return [f"{path}: {sorted(fixture['types'])} in the fixture, {sorted(live['types'])} live"]
    return []


def _sse_frames(text: str) -> dict[str, Any]:
    frames: dict[str, Any] = {}
    for block in text.split("\n\n"):
        event = data = None
        for line in block.splitlines():
            if line.startswith("event:"):
                event = line.removeprefix("event:").strip()
            elif line.startswith("data:"):
                data = line.removeprefix("data:").strip()
        if event and data and event not in frames:
            frames[event] = json.loads(data)
    return frames


# The lesson web/src/test/course-flow.test.tsx drives: Course 3, Lesson 5, opened by a CashFlowTimelineChart.
LESSON_ID = "fin-05-equity-and-option-basics"


def capture_course_responses() -> dict[str, Any]:
    """One response of each course endpoint (and the course frames of a turn: those of a still_confused turn for
    adaptive_widget), from the offline server."""
    with TestClient(create_app(Settings.from_env({"RAGBOT_OFFLINE": "1"}), REPO_ROOT)) as client:
        for thread in threading.enumerate():
            if thread.name == "ragbot-index-warmup":
                thread.join(timeout=60)
        catalog_response = client.get("/api/course/catalog").json()
        detail = client.get(f"/api/course/lessons/{LESSON_ID}").json()
        turn = client.post(
            "/api/course/turn/stream",
            json={"lesson_id": LESSON_ID, "step_id": f"{LESSON_ID}--s1", "action": "start_step"},
        )
        frames = _sse_frames(turn.text)
        confused = client.post(
            f"/api/course/lessons/{LESSON_ID}/turn",
            json={
                "step_id": f"{LESSON_ID}--s1",
                "action": "still_confused",
                "session_state": frames["lesson_state"]["state"],
            },
        )
        adaptive = _sse_frames(confused.text)["adaptive_widget"]
        generated = client.post("/api/course/assessment/generate", json={"lesson_id": LESSON_ID}).json()
        questions = generated["assessment"]["questions"]
        answers = [
            {
                "question_id": question["id"],
                "selected_option_id": question["options"][0]["id"] if question["options"] else None,
                "numeric_value": None if question["options"] else 1.0,
            }
            for question in questions
        ]
        graded = client.post(
            "/api/course/assessment/grade",
            json={
                "lesson_id": LESSON_ID,
                "assessment_id": generated["assessment"]["assessment_id"],
                "answers": answers,
            },
        ).json()
        progress = client.get("/api/course/progress", params={"learner_id": "fixture"}).json()
        saved = client.post("/api/course/progress", json={"learner_id": "fixture", "state": graded["updated_state"]})
        journey = client.get("/api/course/journey", params={"learner_id": "fixture"}).json()
        preferences = client.post("/api/course/preferences", json={"unlock_all_mode": True}).json()
    return {
        "catalog": catalog_response,
        "lesson_detail": detail,
        "answer_delta": frames["answer_delta"],
        "lesson_state": frames["lesson_state"],
        "answer": frames["answer"],
        "adaptive_widget": adaptive,
        "assessment_generate": generated,
        "assessment_grade": graded,
        "progress_get": progress,
        "progress_post": saved.json(),
        "journey_get": journey,
        "preferences_post": preferences,
    }


def course_fixture(responses: dict[str, Any]) -> dict[str, Any]:
    """The captured responses, trimmed to stay small: one track and one course of the catalog with two of its
    lessons, one source chunk with a short text. A trim drops list items only, never a field or a map key."""
    fixture = copy.deepcopy(responses)
    catalog_response = fixture["catalog"]
    catalog_response["courses"] = [catalog_response["courses"][0]]
    catalog_response["courses"][0]["lessons"] = catalog_response["courses"][0]["lessons"][:2]
    catalog_response["tracks"] = catalog_response["tracks"][:1]
    generated = fixture["assessment_generate"]
    generated["source_chunks"] = generated["source_chunks"][:1]
    for chunk in generated["source_chunks"]:
        chunk["text"] = chunk["text"][:120]
    for name in (
        "lesson_state",
        "assessment_grade",
        "progress_get",
        "progress_post",
        "journey_get",
        "preferences_post",
    ):
        journey = fixture[name]["journey"]  # every course of the journey: two courses of two lessons are kept
        journey["courses"] = journey["courses"][:2]
        for course in journey["courses"]:
            course["lessons"] = course["lessons"][:2]
    return fixture


def write_web_fixtures() -> None:
    """Regenerate both web fixtures from the Python side (see the module docstring)."""
    PRESET_FIXTURE.write_text(json.dumps(preset_fixture(), indent=2) + "\n", encoding="utf-8")
    COURSE_FIXTURE.write_text(
        json.dumps(course_fixture(capture_course_responses()), indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def test_the_preset_results_fixture_is_what_the_offline_formulas_compute():
    assert json.loads(PRESET_FIXTURE.read_text(encoding="utf-8")) == preset_fixture()


def test_the_preset_results_fixture_covers_every_named_preset_and_its_null_branches():
    cases = preset_fixture()["cases"]
    assert {case["preset"] for case in cases} == set(NAMED_PRESETS)
    nulls = {(case["preset"], key) for case in cases for key, value in case["results"].items() if value is None}
    assert {("dcf_tv", "terminalValue"), ("tvm_pv_fv", "perpetuityPv"), ("npv_irr", "irr")} <= nulls


@pytest.fixture(scope="module")
def course_responses() -> dict[str, Any]:
    return capture_course_responses()


def test_the_course_fixture_has_the_shape_of_the_live_offline_responses(course_responses):
    fixture = json.loads(COURSE_FIXTURE.read_text(encoding="utf-8"))
    assert set(fixture) == set(course_responses)
    for name, response in course_responses.items():
        assert shape_mismatches(_describe(fixture[name]), _describe(response), name) == []


def test_the_course_fixture_holds_no_answer_key(course_responses):
    generated = json.dumps(course_responses["assessment_generate"])
    for key in ("correct_option_id", "expected_numeric", "explanation", "correctOptionId"):
        assert f'"{key}"' not in generated
    validate_messages(course_responses["assessment_generate"]["surface_messages"])


def test_the_shape_comparison_notices_a_renamed_or_retyped_field():
    live = _describe({"items": [{"id": "a", "score": 0.5}, {"id": "b", "score": None}], "next": None})

    assert shape_mismatches(_describe({"items": [{"id": "c", "score": None}], "next": "x"}), live) == []
    assert shape_mismatches(_describe({"items": [], "next": None}), live) == []  # a trimmed list
    assert shape_mismatches(_describe({"items": [{"key": "a", "score": 1}], "next": None}), live) == [
        "$.items[].key: missing live",
        "$.items[].id: missing from the fixture",
    ]
    assert shape_mismatches(_describe({"items": [{"id": "a", "score": "1"}]}), live) == [
        "$.next: missing from the fixture",
        "$.items[].score: ['string'] in the fixture, ['number'] live",
    ]


def test_the_fixture_files_exist_where_the_web_tests_read_them():
    for path in (PRESET_FIXTURE, COURSE_FIXTURE):
        assert path.is_file(), f"{path.relative_to(REPO_ROOT)} is missing: run write_web_fixtures()"
        assert path.read_text(encoding="utf-8").endswith("\n")


# ---------------------------------------------------------------------------
# The studio's syllabus (curriculum.ts) against the course catalog (SPEC M7)
# ---------------------------------------------------------------------------

_TS_STRING = r'"((?:[^"\\]|\\.)*)"'


def _ts_text(literal: str) -> str:
    return str(json.loads(f'"{literal}"'))


def ts_curriculum() -> tuple[list[str], list[dict[str, Any]]]:
    """COURSE_TRACKS ids and COURSE_MODULES of curriculum.ts: every course with its lessons and steps, in order.

    The file is generated with one field per line (a long string may wrap onto the next line) and one step per
    line, so a line scan reads it; a field it cannot place fails the parse rather than being skipped.
    """
    source = _strip_comments(CURRICULUM_TS.read_text(encoding="utf-8"))
    source = re.sub(r":\n\s+\"", ': "', source)  # unwrap `key:\n    "long value"`
    tracks_body = source[source.index("export const COURSE_TRACKS") : source.index("export const COURSE_MODULES")]
    track_ids = re.findall(rf"^ {{4}}id: {_TS_STRING},$", tracks_body, flags=re.M)
    body = source[source.index("export const COURSE_MODULES") : source.index("export const LEGACY_UNIT_IDS")]
    courses: list[dict[str, Any]] = []
    for line in body.splitlines():
        if match := re.fullmatch(rf" {{4}}(slug|code|title|trackId|level|estimatedHours): {_TS_STRING},", line):
            key, value = match.group(1), _ts_text(match.group(2))
            if key == "slug":
                courses.append({"slug": value, "lessons": []})
            else:
                courses[-1][key] = value
        elif match := re.fullmatch(r" {4}order: (\d+),", line):
            courses[-1]["order"] = int(match.group(1))
        elif match := re.fullmatch(rf" {{4}}prerequisiteSlug: (?:null|{_TS_STRING}),", line):
            courses[-1]["prerequisiteSlug"] = None if match.group(1) is None else _ts_text(match.group(1))
        elif match := re.fullmatch(r" {4}corpusModules: \[(.*)\],", line):
            courses[-1]["corpusModules"] = [_ts_text(module) for module in re.findall(_TS_STRING, match.group(1))]
        elif match := re.fullmatch(rf" {{8}}(id|title|level|duration|examStepId): {_TS_STRING},", line):
            key, value = match.group(1), _ts_text(match.group(2))
            if key == "id":
                courses[-1]["lessons"].append({"id": value, "steps": []})
            else:
                courses[-1]["lessons"][-1][key] = value
        elif match := re.fullmatch(r" {8}order: (\d+),", line):
            courses[-1]["lessons"][-1]["order"] = int(match.group(1))
        elif match := re.fullmatch(r" {8}postclassSessions: \[(.*)\],", line):
            sessions = re.findall(_TS_STRING, match.group(1))
            courses[-1]["lessons"][-1]["postclassSessions"] = [_ts_text(session) for session in sessions]
        elif match := re.fullmatch(
            rf" {{10}}\{{ id: {_TS_STRING}, order: (\d+), title: {_TS_STRING}, widget: {_TS_STRING} \}},", line
        ):
            courses[-1]["lessons"][-1]["steps"].append(
                {
                    "id": _ts_text(match.group(1)),
                    "order": int(match.group(2)),
                    "title": _ts_text(match.group(3)),
                    "widget": _ts_text(match.group(4)),
                }
            )
        elif re.fullmatch(r" {10}\{.*", line):
            raise AssertionError(f"curriculum.ts: unreadable step line {line.strip()!r}")
    return [_ts_text(track_id) for track_id in track_ids], courses


def python_curriculum() -> tuple[list[str], list[dict[str, Any]]]:
    """The same view of ragbot/course/catalog.py."""
    courses = [
        {
            "slug": course.slug,
            "code": course.code,
            "order": course.order,
            "prerequisiteSlug": course.prerequisite_course_slug,
            "corpusModules": list(course.corpus_modules),
            "title": course.title,
            "trackId": course.track_id,
            "level": course.level,
            "estimatedHours": course.estimated_hours,
            "lessons": [
                {
                    "id": lesson.id,
                    "order": lesson.order,
                    "title": lesson.title,
                    "level": lesson.level,
                    "duration": f"{lesson.estimated_minutes} min",
                    "examStepId": course_models.exam_step_id_for(lesson.id),
                    "postclassSessions": list(lesson.assessment.postclass_sessions),
                    "steps": [
                        {"id": step.id, "order": step.order, "title": step.title, "widget": step.target_widget}
                        for step in lesson.steps
                    ],
                }
                for lesson in course.lessons
            ],
        }
        for course in course_catalog.COURSES
    ]
    return [track.id for track in course_catalog.TRACKS], courses


def test_the_web_syllabus_lists_the_catalog_tracks_courses_lessons_and_steps_1_to_1():
    ts_tracks, ts_courses = ts_curriculum()
    py_tracks, py_courses = python_curriculum()

    assert ts_tracks == py_tracks
    assert [course["slug"] for course in ts_courses] == [course["slug"] for course in py_courses]
    assert [lesson["id"] for course in ts_courses for lesson in course["lessons"]] == list(
        course_catalog.ordered_lesson_ids()
    )
    for ts_course, py_course in zip(ts_courses, py_courses, strict=True):
        assert ts_course == py_course, f"curriculum.ts course {ts_course['slug']} differs from catalog.py"


def test_the_web_syllabus_covers_7_courses_47_lessons_and_every_step():
    _, courses = ts_curriculum()
    lessons = [lesson for course in courses for lesson in course["lessons"]]
    steps = [step for lesson in lessons for step in lesson["steps"]]
    assert (len(courses), len(lessons), len(steps)) == (7, 47, course_catalog.total_steps())
    assert [course["order"] for course in courses] == list(range(1, 8))
    assert [course["prerequisiteSlug"] for course in courses] == [None, *(course["slug"] for course in courses[:-1])]
    assert len({step["id"] for step in steps}) == len(steps)
    for lesson in lessons:
        assert [step["id"] for step in lesson["steps"]] == [
            f"{lesson['id']}--s{n}" for n in range(1, len(lesson["steps"]) + 1)
        ]


def test_the_syllabus_parse_notices_a_drifted_step(tmp_path, monkeypatch):
    original = CURRICULUM_TS.read_text(encoding="utf-8")
    drifted = tmp_path / "curriculum.ts"
    drifted.write_text(
        original.replace(
            '"val-01-intrinsic-value-narrative-numbers--s2"', '"val-01-intrinsic-value-narrative-numbers--s9"', 1
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(sys.modules[__name__], "CURRICULUM_TS", drifted)
    _, courses = ts_curriculum()
    valuation = next(course for course in courses if course["slug"] == "valuation")
    assert valuation["lessons"][0]["steps"][1]["id"] == "val-01-intrinsic-value-narrative-numbers--s9"
    assert courses != python_curriculum()[1]
