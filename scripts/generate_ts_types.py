"""Generate the web app's types from the Pydantic models.

Also emits ``courseOutline.ts`` (course classes, lessons and totals) from ``core.loader.load_curriculum``;
see ``scripts/course_outline_ts.py``.

Usage:
    uv run python scripts/generate_ts_types.py          # write generated files
    uv run python scripts/generate_ts_types.py --check  # exit 1 if any file is out of date
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, get_args

from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api.assessment import (  # noqa: E402
    AssessmentCreateRequest,
    AssessmentResponseSaveRequest,
)
from api.curriculum import (  # noqa: E402
    CurriculumOverviewResponse,
    CurriculumPreferencesRequest,
    CurriculumPreferencesResponse,
    LabMilestoneOverview,
    ModuleOverview,
    SessionOverview,
    TrackOverview,
)
from api.dev import (  # noqa: E402
    DevRetrievalConceptOption,
    DevRetrievalLogsResponse,
    DevRetrievalMetaResponse,
    DevRetrievalSearchRequest,
    DevRetrievalSearchResponse,
    DevRetrievalSessionOption,
)
from api.dev_traces import (  # noqa: E402
    BreakdownTelemetry,
    CallSiteTelemetry,
    DevCallsResponse,
    DevSessionTraceResponse,
    DevTracesSummary,
    SessionTraceEvent,
    TelemetryGateCheck,
)
from api.labs import DecisionBriefsResponse  # noqa: E402
from assessment.views import (  # noqa: E402
    AssessmentAttemptView,
    AssessmentItemView,
    AssessmentResultView,
    DraftAnswerView,
    PostTestMilestoneView,
    QuestionResultView,
)
from classroom.models import (  # noqa: E402
    AckFrame,
    AskKind,
    AskRequest,
    ClassroomTurn,
    ClassroomView,
    DeltaFrame,
    ErrorFrame,
    FinalFrame,
    FinishFirst,
    LessonLocked,
    PictureMove,
    PictureRef,
    ProgressUpdate,
    StatusFrame,
    StepAnswer,
    StepKey,
    TutorAnswer,
)
from core.domain import (  # noqa: E402
    ChoiceOption,
    Chunk,
    DecisionBrief,
    EvidencePill,
    Hit,
    LabVerdict,
    ModelCallRecord,
    Module,
    Query,
    RetrievalCallRecord,
    Session,
    SourceKind,
    SourceRef,
    Track,
    TrapCardSeverity,
    TrapOutcome,
    TrapOutcomeStatus,
)
from core.domain.formulas import (  # noqa: E402
    FormulaDisplayFmt,
    FormulaPinRequest,
    FormulaRecallAttempt,
    FormulaRecallPrompt,
    FormulaRecallResult,
    FormulaRecallStage,
    FormulaRecallState,
    FormulaRecallSubmitRequest,
    FormulaVaultItem,
    FormulaVaultResponse,
)
from core.domain.labs import ClassNumber  # noqa: E402
from core.domain.saved_widgets import (  # noqa: E402
    CopySavedWidgetRequest,
    DeleteSavedWidgetResponse,
    SavedWidget,
    SavedWidgetListResponse,
    SavedWidgetMetric,
    SavedWidgetOutputs,
    SavedWidgetSourceKind,
    SavedWidgetSummary,
    SaveWidgetRequest,
    SaveWidgetResponse,
    UpdateSavedWidgetRequest,
)
from core.domain.scene_cards import SceneView  # noqa: E402
from core.domain.scene_controls import SceneControl, Tone, ToneRule  # noqa: E402
from core.domain.steps import StepLesson, StepNumber  # noqa: E402
from labs.models import (  # noqa: E402
    DecisionUpdate,
    LabAskRequest,
    LabTalk,
    LabView,
    SavedDecision,
)
from labs.practice import Practice  # noqa: E402
from mastery.refresh import IdeaToRefresh, MasteryOverviewResponse  # noqa: E402
from persistence.legacy_history import LegacyAttempt, LegacyHistory, LegacyLesson  # noqa: E402
from scripts.course_outline_ts import render_course_outline_ts  # noqa: E402

HEADER = (
    "// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.\n"
    "// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.\n\n"
)

_TS_IDENT_RE = re.compile(r"^[A-Za-z_$][A-Za-z0-9_$]*$")


def _ts_literal(value: Any) -> str:
    return json.dumps(value)


def _ts_prop_key(name: str) -> str:
    return name if _TS_IDENT_RE.match(name) else json.dumps(name)


def _literal_union(tp: Any) -> str:
    return " | ".join(_ts_literal(v) for v in get_args(tp))


DOMAIN_MODELS: tuple[type[BaseModel], ...] = (
    SourceRef,
    Chunk,
    Query,
    Hit,
    ModelCallRecord,
    RetrievalCallRecord,
    Session,
    Module,
    Track,
    ChoiceOption,
    EvidencePill,
    LabVerdict,
    TrapOutcome,
    DecisionBrief,
)

DOMAIN_UNIONS: tuple[tuple[str, str], ...] = (
    ("SourceKind", _literal_union(SourceKind)),
    ("TrapCardSeverity", _literal_union(TrapCardSeverity)),
    ("TrapOutcomeStatus", _literal_union(TrapOutcomeStatus)),
    ("ClassNumber", _literal_union(ClassNumber)),
)

API_MODELS: tuple[type[BaseModel], ...] = (
    SessionOverview,
    ModuleOverview,
    LabMilestoneOverview,
    TrackOverview,
    CurriculumOverviewResponse,
    CurriculumPreferencesRequest,
    CurriculumPreferencesResponse,
    DecisionBriefsResponse,
    AssessmentItemView,
    DraftAnswerView,
    AssessmentAttemptView,
    PostTestMilestoneView,
    QuestionResultView,
    AssessmentResultView,
    AssessmentCreateRequest,
    AssessmentResponseSaveRequest,
    DevRetrievalConceptOption,
    DevRetrievalSessionOption,
    DevRetrievalMetaResponse,
    DevRetrievalSearchRequest,
    DevRetrievalSearchResponse,
    DevRetrievalLogsResponse,
    CallSiteTelemetry,
    TelemetryGateCheck,
    BreakdownTelemetry,
    DevTracesSummary,
    DevCallsResponse,
    SessionTraceEvent,
    DevSessionTraceResponse,
    IdeaToRefresh,
    MasteryOverviewResponse,
    LegacyLesson,
    LegacyAttempt,
    LegacyHistory,
    FormulaRecallState,
    FormulaRecallAttempt,
    FormulaVaultItem,
    FormulaVaultResponse,
    FormulaPinRequest,
    FormulaRecallPrompt,
    FormulaRecallSubmitRequest,
    FormulaRecallResult,
)

API_UNIONS: tuple[tuple[str, str], ...] = (("FormulaRecallStage", _literal_union(FormulaRecallStage)),)

SAVED_WIDGETS_MODELS: tuple[type[BaseModel], ...] = (
    SavedWidgetMetric,
    SavedWidgetOutputs,
    SavedWidget,
    SavedWidgetSummary,
    SaveWidgetRequest,
    UpdateSavedWidgetRequest,
    CopySavedWidgetRequest,
    SaveWidgetResponse,
    SavedWidgetListResponse,
    DeleteSavedWidgetResponse,
)

SAVED_WIDGETS_REQUESTS: tuple[type[BaseModel], ...] = (
    SaveWidgetRequest,
    UpdateSavedWidgetRequest,
    CopySavedWidgetRequest,
)

SAVED_WIDGETS_UNIONS: tuple[tuple[str, str], ...] = (
    ("SavedWidgetSourceKind", _literal_union(SavedWidgetSourceKind)),
    ("ControlPositionValue", "boolean | number | string"),
)


def _member_names(annotated_union: Any) -> str:
    """List the models inside a discriminated union, e.g. `BarsView | BridgeView | ...`."""
    union = get_args(annotated_union)[0]
    return " | ".join(member.__name__ for member in get_args(union))


# ToneRule comes before Tone because Tone's members are a prefix of it.
LESSON_STEP_UNIONS: tuple[tuple[str, str], ...] = (
    ("StepNumber", _literal_union(StepNumber)),
    ("ToneRule", _literal_union(ToneRule)),
    ("Tone", _literal_union(Tone)),
    ("FormulaDisplayFmt", _literal_union(FormulaDisplayFmt)),
    ("SceneControl", _member_names(SceneControl)),
    ("SceneView", _member_names(SceneView)),
)

CLASSROOM_MODELS: tuple[type[BaseModel], ...] = (
    PictureRef,
    PictureMove,
    TutorAnswer,
    ClassroomTurn,
    StepAnswer,
    ClassroomView,
    ProgressUpdate,
    AskRequest,
    FinishFirst,
    LessonLocked,
    AckFrame,
    StatusFrame,
    DeltaFrame,
    FinalFrame,
    ErrorFrame,
)

CLASSROOM_REQUESTS: tuple[type[BaseModel], ...] = (ProgressUpdate, AskRequest)

CLASSROOM_UNIONS: tuple[tuple[str, str], ...] = (
    ("AskKind", _literal_union(AskKind)),
    ("StepKey", _literal_union(StepKey)),
)

CLASSROOM_FRAMES: tuple[tuple[str, type[BaseModel]], ...] = (
    ("ack", AckFrame),
    ("status", StatusFrame),
    ("delta", DeltaFrame),
    ("final", FinalFrame),
    ("error", ErrorFrame),
)

LABS_MODELS: tuple[type[BaseModel], ...] = (SavedDecision, LabTalk, LabView, DecisionUpdate, LabAskRequest)

LABS_REQUESTS: tuple[type[BaseModel], ...] = (DecisionUpdate, LabAskRequest)

DOMAIN_SYMBOL_NAMES: frozenset[str] = frozenset(
    [m.__name__ for m in DOMAIN_MODELS] + [name for name, _ in DOMAIN_UNIONS]
)


def _schema_to_ts(
    schema: dict[str, Any],
    defs: dict[str, Any],
    indent: int = 0,
    refs_seen: set[str] | None = None,
) -> str:
    if "$ref" in schema:
        ref_name = str(schema["$ref"]).rsplit("/", 1)[-1]
        if refs_seen is not None:
            refs_seen.add(ref_name)
        return ref_name
    if "const" in schema:
        return _ts_literal(schema["const"])
    if "enum" in schema:
        return " | ".join(_ts_literal(v) for v in schema["enum"])
    for key in ("anyOf", "oneOf"):
        if key in schema:
            parts = [_schema_to_ts(sub, defs, indent, refs_seen) for sub in schema[key]]
            deduped = list(dict.fromkeys(parts))
            return " | ".join(deduped)
    if "allOf" in schema:
        parts = [_schema_to_ts(sub, defs, indent, refs_seen) for sub in schema["allOf"]]
        return " & ".join(parts)

    schema_type = schema.get("type")
    if isinstance(schema_type, list):
        return " | ".join(_schema_to_ts({"type": t}, defs, indent, refs_seen) for t in schema_type)
    if schema_type == "null":
        return "null"
    if schema_type == "boolean":
        return "boolean"
    if schema_type in ("integer", "number"):
        return "number"
    if schema_type == "string":
        return "string"
    if schema_type == "array":
        items = schema.get("items", {})
        item_ts = _schema_to_ts(items, defs, indent, refs_seen)
        if " | " in item_ts or " & " in item_ts:
            return f"Array<{item_ts}>"
        return f"{item_ts}[]"
    if schema_type == "object":
        props = schema.get("properties")
        if props:
            req = set(schema.get("required", []))
            pad = " " * (indent + 2)
            close_pad = " " * indent
            lines = ["{"]
            for prop_name, prop_schema in props.items():
                opt = "" if prop_name in req else "?"
                prop_ts = _schema_to_ts(prop_schema, defs, indent + 2, refs_seen)
                lines.append(f"{pad}{_ts_prop_key(prop_name)}{opt}: {prop_ts};")
            lines.append(f"{close_pad}}}")
            return "\n".join(lines)
        addl = schema.get("additionalProperties")
        if isinstance(addl, dict):
            value_ts = _schema_to_ts(addl, defs, indent, refs_seen)
            keys = schema.get("propertyNames", {}).get("enum")
            if keys:
                return f"Partial<Record<{' | '.join(_ts_literal(k) for k in keys)}, {value_ts}>>"
            return f"Record<string, {value_ts}>"
        pat = schema.get("patternProperties")
        if isinstance(pat, dict) and pat:
            val_types = list(dict.fromkeys(_schema_to_ts(v, defs, indent, refs_seen) for v in pat.values()))
            return f"Record<string, {' | '.join(val_types)}>"
        return "Record<string, unknown>"
    return "unknown"


def _emit_object_interface(
    name: str,
    schema: dict[str, Any],
    defs: dict[str, Any],
    *,
    optional_unrequired: bool = False,
    doc: str | None = None,
    refs_seen: set[str] | None = None,
) -> str:
    props = schema.get("properties", {})
    req = set(schema.get("required", []))
    lines: list[str] = []
    if doc:
        lines.append(f"/** {' '.join(doc.strip().split())} */")
    lines.append(f"export interface {name} {{")
    for prop_name, prop_schema in props.items():
        opt = "?" if (optional_unrequired and prop_name not in req) else ""
        prop_ts = _schema_to_ts(prop_schema, defs, indent=2, refs_seen=refs_seen)
        lines.append(f"  {_ts_prop_key(prop_name)}{opt}: {prop_ts};")
    lines.append("}")
    return "\n".join(lines)


def _emit_interface(
    model: type[BaseModel],
    *,
    mode: str = "serialization",
    refs_seen: set[str] | None = None,
) -> str:
    schema = model.model_json_schema(mode=mode)  # type: ignore[arg-type]
    defs = schema.get("$defs", {})
    return _emit_object_interface(
        model.__name__,
        schema,
        defs,
        optional_unrequired=(mode == "validation"),
        doc=model.__doc__,
        refs_seen=refs_seen,
    )


def _collect_refs(node: Any, out: list[str]) -> None:
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str):
            name = ref.rsplit("/", 1)[-1]
            if name not in out:
                out.append(name)
        for val in node.values():
            _collect_refs(val, out)
    elif isinstance(node, list):
        for item in node:
            _collect_refs(item, out)


def _toposort_defs(all_defs: dict[str, dict[str, Any]]) -> list[str]:
    ordered: list[str] = []
    visiting: set[str] = set()
    visited: set[str] = set()

    def visit(name: str) -> None:
        if name in visited or name in visiting:
            return
        visiting.add(name)
        refs: list[str] = []
        _collect_refs(all_defs[name], refs)
        for ref in refs:
            if ref in all_defs:
                visit(ref)
        visiting.remove(name)
        visited.add(name)
        ordered.append(name)

    for def_name in all_defs:
        visit(def_name)
    return ordered


def render_domain_ts() -> str:
    blocks = [HEADER.rstrip()]
    for alias, expr in DOMAIN_UNIONS:
        blocks.append(f"export type {alias} = {expr};")
    for model in DOMAIN_MODELS:
        blocks.append(_emit_interface(model))
    return "\n\n".join(blocks) + "\n"


def _emit_schema_def(
    name: str,
    schema: dict[str, Any],
    defs: dict[str, Any],
    *,
    optional_unrequired: bool = False,
    doc: str | None = None,
    refs_seen: set[str] | None = None,
) -> str:
    if "enum" in schema and "properties" not in schema:
        expr = " | ".join(_ts_literal(v) for v in schema["enum"])
        lines: list[str] = []
        if doc:
            lines.append(f"/** {' '.join(doc.strip().split())} */")
        lines.append(f"export type {name} = {expr};")
        return "\n".join(lines)
    return _emit_object_interface(
        name,
        schema,
        defs,
        optional_unrequired=optional_unrequired,
        doc=doc,
        refs_seen=refs_seen,
    )


def _lesson_step_symbol_names() -> frozenset[str]:
    step_defs = StepLesson.model_json_schema(mode="serialization").get("$defs", {})
    names = (set(step_defs) - set(DOMAIN_SYMBOL_NAMES)) | {StepLesson.__name__, "SceneKind"}
    names.update(alias for alias, _ in LESSON_STEP_UNIONS)
    return frozenset(names)


def render_api_ts() -> str:
    lesson_step_symbols = _lesson_step_symbol_names()
    api_model_names = frozenset(m.__name__ for m in API_MODELS)
    external_symbols = DOMAIN_SYMBOL_NAMES | lesson_step_symbols

    schemas: list[tuple[type[BaseModel], str, dict[str, Any]]] = []
    available_defs: dict[str, dict[str, Any]] = {}
    for model in API_MODELS:
        mode = "validation" if model.__name__.endswith("Request") else "serialization"
        schema = model.model_json_schema(mode=mode)  # type: ignore[arg-type]
        for def_name, def_schema in schema.get("$defs", {}).items():
            available_defs.setdefault(def_name, def_schema)
        schemas.append((model, mode, schema))

    # Collect nested $defs reachable from API_MODELS, stopping at symbols already exported by domain/lesson-steps.
    nested_defs: dict[str, dict[str, Any]] = {}
    queue: list[str] = []
    for _, _, schema in schemas:
        _collect_refs({k: v for k, v in schema.items() if k != "$defs"}, queue)
    while queue:
        name = queue.pop(0)
        if name in external_symbols or name in api_model_names or name in nested_defs:
            continue
        if name not in available_defs:
            continue
        nested_defs[name] = available_defs[name]
        _collect_refs(available_defs[name], queue)

    refs_seen: set[str] = set()
    emitted_defs: list[str] = []
    for def_name in _toposort_defs(nested_defs):
        def_schema = nested_defs[def_name]
        emitted = _emit_schema_def(
            def_name,
            def_schema,
            available_defs,
            doc=def_schema.get("description"),
            refs_seen=refs_seen,
        )
        emitted_defs.append(_use_union_names(emitted, API_UNIONS))

    interfaces: list[str] = []
    for model, mode, schema in schemas:
        emitted = _emit_object_interface(
            model.__name__,
            schema,
            schema.get("$defs", {}),
            optional_unrequired=(mode == "validation"),
            doc=model.__doc__,
            refs_seen=refs_seen,
        )
        interfaces.append(_use_union_names(emitted, API_UNIONS))

    domain_imports = sorted(refs_seen.intersection(DOMAIN_SYMBOL_NAMES))
    lesson_step_imports = sorted(refs_seen.intersection(lesson_step_symbols))
    blocks = [HEADER.rstrip()]
    import_lines: list[str] = []
    if domain_imports:
        import_lines.append(f'import type {{ {", ".join(domain_imports)} }} from "./domain";')
    if lesson_step_imports:
        import_lines.append(f'import type {{ {", ".join(lesson_step_imports)} }} from "./lesson-steps";')
    if import_lines:
        blocks.append("\n".join(import_lines))
    blocks.extend(f"export type {alias} = {expr};" for alias, expr in API_UNIONS)
    blocks.extend(emitted_defs)
    blocks.extend(interfaces)
    return "\n\n".join(blocks) + "\n"


def _use_union_names(interface: str, unions: tuple[tuple[str, str], ...]) -> str:
    """Write `SceneView` instead of spelling out every member each time."""
    for alias, expr in unions:
        interface = interface.replace(f"Array<{expr}>", f"{alias}[]").replace(expr, alias)
    return interface


def render_lesson_steps_ts() -> str:
    """The authored lesson contract: every step, question and picture kind."""
    schema = StepLesson.model_json_schema(mode="serialization")
    defs: dict[str, dict[str, Any]] = {**schema.pop("$defs"), StepLesson.__name__: schema}
    shared = sorted(DOMAIN_SYMBOL_NAMES.intersection(defs))
    blocks = [
        HEADER.rstrip(),
        "// These describe the published lesson files, where every default is already filled in. A field that may be\n"
        "// null can also be left out of a file, so test those for truth rather than comparing with null.",
        f'import type {{ {", ".join(shared)} }} from "./domain";',
        *(f"export type {alias} = {expr};" for alias, expr in LESSON_STEP_UNIONS),
        'export type SceneKind = SceneView["kind"];',
    ]
    for name in _toposort_defs(defs):
        if name not in shared:
            interface = _emit_schema_def(name, defs[name], defs, doc=defs[name].get("description"))
            blocks.append(_use_union_names(interface, LESSON_STEP_UNIONS))
    return "\n\n".join(blocks) + "\n"


def render_saved_widgets_ts() -> str:
    """Learner-saved Widget snapshots, notes, and Saved Widgets API contracts."""
    unions = (*SAVED_WIDGETS_UNIONS, ("StepNumber", _literal_union(StepNumber)))
    interfaces = [
        _use_union_names(
            _emit_interface(model, mode="validation" if model in SAVED_WIDGETS_REQUESTS else "serialization"),
            unions,
        )
        for model in SAVED_WIDGETS_MODELS
    ]
    blocks = [
        HEADER.rstrip(),
        'import type { Scene, StepNumber } from "./lesson-steps";',
        *(f"export type {alias} = {expr};" for alias, expr in SAVED_WIDGETS_UNIONS),
        *interfaces,
    ]
    return "\n\n".join(blocks) + "\n"


def render_classroom_ts() -> str:
    """The lesson page's four calls and the five kinds of streamed frame."""
    interfaces = [
        _use_union_names(
            _emit_interface(model, mode="validation" if model in CLASSROOM_REQUESTS else "serialization"),
            (*CLASSROOM_UNIONS, ("StepNumber", _literal_union(StepNumber))),
        )
        for model in CLASSROOM_MODELS
    ]
    frames = "\n".join(f"  {event}: {model.__name__};" for event, model in CLASSROOM_FRAMES)
    blocks = [
        HEADER.rstrip(),
        'import type { SourceRef } from "./domain";\nimport type { Scene, StepNumber } from "./lesson-steps";',
        *(f"export type {alias} = {expr};" for alias, expr in CLASSROOM_UNIONS),
        *interfaces,
        f"/** What each server-sent event of `POST .../ask` carries, by event name. */\n"
        f"export interface ClassroomFrames {{\n{frames}\n}}",
    ]
    return "\n\n".join(blocks) + "\n"


def render_labs_ts() -> str:
    """The published practice labs, and what their page and the backend say to each other."""
    schema = Practice.model_json_schema(mode="serialization")
    defs: dict[str, dict[str, Any]] = {**schema.pop("$defs"), Practice.__name__: schema}
    shared = set(StepLesson.model_json_schema(mode="serialization")["$defs"])
    practice = [
        _emit_object_interface(name, defs[name], defs, doc=defs[name].get("description"))
        for name in _toposort_defs(defs)
        if name not in shared
    ]
    calls = [
        _use_union_names(
            _emit_interface(model, mode="validation" if model in LABS_REQUESTS else "serialization"),
            (*CLASSROOM_UNIONS, ("StepNumber", _literal_union(StepNumber))),
        )
        for model in LABS_MODELS
    ]
    blocks = [
        HEADER.rstrip(),
        'import type { AskKind, ClassroomTurn, StepKey } from "./classroom";\n'
        'import type { LessonStep, Scene, StepNumber } from "./lesson-steps";',
        *practice,
        *calls,
    ]
    return "\n\n".join(blocks) + "\n"


def render_targets() -> dict[Path, str]:
    out_dir = ROOT / "web" / "src" / "generated"
    return {
        out_dir / "domain.ts": render_domain_ts(),
        out_dir / "api.ts": render_api_ts(),
        out_dir / "courseOutline.ts": render_course_outline_ts(),
        out_dir / "lesson-steps.ts": render_lesson_steps_ts(),
        out_dir / "classroom.ts": render_classroom_ts(),
        out_dir / "labs.ts": render_labs_ts(),
        out_dir / "saved-widgets.ts": render_saved_widgets_ts(),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate TypeScript types from Pydantic schemas.")
    parser.add_argument("--check", action="store_true", help="Fail if generated files differ from disk.")
    args = parser.parse_args()

    targets = render_targets()
    drifted: list[Path] = []
    for path, content in targets.items():
        if args.check:
            current = path.read_text(encoding="utf-8") if path.exists() else None
            if current != content:
                drifted.append(path)
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
            print(f"wrote {path.relative_to(ROOT)}")

    if args.check:
        if drifted:
            for path in drifted:
                print(f"OUT OF DATE: {path.relative_to(ROOT)}", file=sys.stderr)
            print("Run: uv run python scripts/generate_ts_types.py", file=sys.stderr)
            return 1
        print(f"OK: {len(targets)} generated TypeScript file(s) match Pydantic schemas.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
