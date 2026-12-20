"""Generate strict TypeScript interfaces, unions, Zod validators, and widget registry from Pydantic v2 schemas.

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

from agent.service import LessonState  # noqa: E402
from agent.tutor_types import TurnVisualContext  # noqa: E402
from api.assessment import (  # noqa: E402
    AssessmentCreateRequest,
    AssessmentResponseSaveRequest,
    AssessmentReviewHandoffRequest,
    SessionAttemptsResponse,
)
from api.curriculum import (  # noqa: E402
    ConceptCardResponse,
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
    DevWidgetGalleryItem,
    DevWidgetsFixturesResponse,
)
from api.dev_items import (  # noqa: E402
    DevItemGenerateRequest,
    DevItemGenerateResponse,
    DevItemPatchRequest,
    DevItemPoolListResponse,
    DevItemPoolMetaObjective,
)
from api.dev_traces import (  # noqa: E402
    CallSiteTelemetry,
    DevCallsResponse,
    DevSessionTraceResponse,
    DevTracesSummary,
    SessionTraceEvent,
    TelemetryGateCheck,
)
from api.dev_visuals import (  # noqa: E402
    DevVisualCognitiveCapInfo,
    DevVisualMacroPreview,
    DevVisualMacroPreviewRequest,
    DevVisualMacrosResponse,
    DevVisualPrimitiveInfo,
)
from api.finance import (  # noqa: E402
    FinanceComputeRequest,
    FinanceComputeResponse,
)
from api.labs import (  # noqa: E402
    AnchorSelectRequest,
    DecisionBriefsResponse,
    LabCheckpointRequest,
    LabCommitRequest,
    LabSkipRequest,
    LabTurnStreamRequest,
)
from api.lesson import (  # noqa: E402
    LessonProgressSaveRequest,
    LessonProgressSaveResponse,
    LessonTurnRequest,
)
from api.lesson_visual_state import (  # noqa: E402
    LessonVisualStateResponse,
    LessonVisualStateSaveRequest,
)
from api.widgets import (  # noqa: E402
    WidgetCatalogResponse,
    WidgetEventCreateRequest,
    WidgetEventCreateResponse,
    WidgetEventListResponse,
    WidgetValidateRequest,
    WidgetValidateResponse,
)
from assessment.remediation import ObjectiveOutcome  # noqa: E402
from assessment.views import (  # noqa: E402
    AssessmentAttemptView,
    AssessmentItemView,
    AssessmentResultView,
    AssessmentReviewHandoffResponse,
    DraftAnswerView,
    PostTestMilestoneView,
    ReviewHandoffView,
    SessionAttemptSummary,
)
from core.domain import (  # noqa: E402
    AnchorCompanySelection,
    Assessment,
    AssessmentItem,
    AssessmentItemRole,
    Attempt,
    Beat,
    BeatAnchor,
    CheckQuestion,
    ChoiceOption,
    Chunk,
    ClassificationItem,
    Concept,
    ConceptBreakdown,
    ConceptEdge,
    CriterionScore,
    DecisionBrief,
    Distractor,
    Enrollment,
    EvidenceKind,
    EvidencePill,
    FormGroup,
    GoalEvidenceStatus,
    GoalEvidenceUpdate,
    Hit,
    InterpretationItem,
    ItemGrade,
    ItemProvenance,
    LabClientView,
    LabPhase,
    LabSessionState,
    LabSessionStatus,
    LabVerdict,
    LadderRung,
    LearningGoal,
    Lesson,
    LessonProgress,
    Mastery,
    MasteryEvidence,
    MasteryLevel,
    MisconceptionEntry,
    MisconceptionSourceKind,
    MisconceptionState,
    ModelCallRecord,
    ModelTaskItem,
    Module,
    MultipleChoiceItem,
    NumericItem,
    Objective,
    Paragraph,
    PedagogicalRung,
    PedagogyVersion,
    PracticeQuestion,
    Query,
    ReasoningEffort,
    RemediationPath,
    RemediationStep,
    RemediationTarget,
    Response,
    RetrievalCallRecord,
    RubricCriterion,
    RungNumber,
    Session,
    SourceKind,
    SourceRef,
    Track,
    TrapCardSeverity,
    TrapOutcome,
    TrapOutcomeStatus,
    TutorReply,
    TutorTurn,
    Widget,
    WidgetEvent,
    WidgetMount,
)
from core.domain.labs import ClassNumber  # noqa: E402
from core.domain.visuals import (  # noqa: E402
    AnnotationBinding,
    Callout,
    ChartMode,
    ChartPointSpec,
    ChartSeries,
    ComparisonTable,
    ComputedBinding,
    ConceptSorter,
    ControlGroup,
    ControlKind,
    CreateSurface,
    DataBinding,
    DataModelEntry,
    DecisionPrompt,
    DeleteSurface,
    EquationBar,
    EquationOperator,
    EquationTerm,
    FlowDiagram,
    FlowEdgeSpec,
    FlowLinkSpec,
    FlowNodeSpec,
    InputBinding,
    MetricItem,
    MetricStrip,
    SemanticTone,
    SorterCardSpec,
    TableRowSpec,
    TermSign,
    UpdateComponents,
    UpdateDataModel,
    VisualAction,
    VisualControl,
    VisualMode,
    VisualPrimitiveName,
    VisualStage,
    VisualSurfaceSnapshot,
)
from labs.filing_models import CompanyArchetype  # noqa: E402
from labs.models import (  # noqa: E402
    ClinicTiebackOption,
    CompanyCardView,
    Lab12ClientScreenParams,
    LabBlockerStatus,
    LabCallSiteTag,
    LabCarryoverContext,
    LabCarryoverSource,
    LabCatalogItem,
    LabComputedMetric,
    LabConversationTurn,
    LabFilingLine,
    LabListResponse,
    LabMetricTone,
    LabPhase1Inputs,
    LabPhase1Verification,
    LabRemediationNotice,
    LabStatementKind,
    LabStepCheckItem,
    LabTurnRole,
    LabWorkspaceView,
)
from mastery.views import (  # noqa: E402
    ConceptEdgeInfo,
    ConceptMasteryDetailResponse,
    ConceptMasteryStatus,
    MasteryOverviewResponse,
    MasterySummary,
)
from persistence.legacy_history import LegacyAttempt, LegacyHistory, LegacyLesson  # noqa: E402
from persistence.lessons import LessonTurnEntry  # noqa: E402
from scripts.course_outline_ts import render_course_outline_ts  # noqa: E402
from visuals.calculators import FinanceOperation  # noqa: E402
from widgets.registry import list_widget_specs  # noqa: E402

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
    Concept,
    ConceptEdge,
    Objective,
    Widget,
    WidgetEvent,
    Paragraph,
    CheckQuestion,
    WidgetMount,
    Beat,
    PracticeQuestion,
    LadderRung,
    LearningGoal,
    GoalEvidenceUpdate,
    TutorReply,
    Lesson,
    Session,
    Module,
    Track,
    TutorTurn,
    ChoiceOption,
    Distractor,
    RubricCriterion,
    MultipleChoiceItem,
    NumericItem,
    ClassificationItem,
    InterpretationItem,
    ModelTaskItem,
    AssessmentItem,
    Assessment,
    Response,
    CriterionScore,
    RemediationTarget,
    ItemGrade,
    ConceptBreakdown,
    Attempt,
    MasteryEvidence,
    Mastery,
    MisconceptionEntry,
    Enrollment,
    LessonProgress,
    RemediationStep,
    RemediationPath,
    AnchorCompanySelection,
    LabClientView,
    EvidencePill,
    LabVerdict,
    TrapOutcome,
    DecisionBrief,
    LabSessionState,
)

DOMAIN_UNIONS: tuple[tuple[str, str], ...] = (
    ("SourceKind", _literal_union(SourceKind)),
    ("PedagogicalRung", _literal_union(PedagogicalRung)),
    ("ReasoningEffort", _literal_union(ReasoningEffort)),
    ("PedagogyVersion", _literal_union(PedagogyVersion)),
    ("RungNumber", _literal_union(RungNumber)),
    ("GoalEvidenceStatus", _literal_union(GoalEvidenceStatus)),
    ("BeatAnchor", _literal_union(BeatAnchor)),
    ("ItemProvenance", _literal_union(ItemProvenance)),
    ("FormGroup", _literal_union(FormGroup)),
    ("AssessmentItemRole", _literal_union(AssessmentItemRole)),
    ("MasteryLevel", _literal_union(MasteryLevel)),
    ("EvidenceKind", _literal_union(EvidenceKind)),
    ("MisconceptionState", _literal_union(MisconceptionState)),
    ("MisconceptionSourceKind", _literal_union(MisconceptionSourceKind)),
    ("LabPhase", _literal_union(LabPhase)),
    ("LabSessionStatus", _literal_union(LabSessionStatus)),
    ("TrapCardSeverity", _literal_union(TrapCardSeverity)),
    ("TrapOutcomeStatus", _literal_union(TrapOutcomeStatus)),
    ("ClassNumber", _literal_union(ClassNumber)),
    (
        "Item",
        "MultipleChoiceItem | NumericItem | ClassificationItem | InterpretationItem | ModelTaskItem",
    ),
)

VISUAL_BINDING_MODELS: tuple[type[BaseModel], ...] = (
    DataBinding,
    ComputedBinding,
    InputBinding,
    AnnotationBinding,
    DataModelEntry,
)

VISUAL_SUBSPEC_MODELS: tuple[type[BaseModel], ...] = (
    MetricItem,
    EquationTerm,
    TableRowSpec,
    FlowLinkSpec,
    ChartPointSpec,
    SorterCardSpec,
    VisualControl,
    FlowNodeSpec,
    FlowEdgeSpec,
)

VISUAL_COMPONENT_MODELS: tuple[type[BaseModel], ...] = (
    VisualStage,
    MetricStrip,
    EquationBar,
    ComparisonTable,
    ChartSeries,
    ConceptSorter,
    ControlGroup,
    Callout,
    FlowDiagram,
    DecisionPrompt,
)

VISUAL_ENVELOPE_MODELS: tuple[type[BaseModel], ...] = (
    CreateSurface,
    UpdateComponents,
    UpdateDataModel,
    DeleteSurface,
)

VISUAL_UNIONS: tuple[tuple[str, str], ...] = (
    ("VisualMode", _literal_union(VisualMode)),
    ("SemanticTone", _literal_union(SemanticTone)),
    ("ChartMode", _literal_union(ChartMode)),
    ("ControlKind", _literal_union(ControlKind)),
    ("EquationOperator", _literal_union(EquationOperator)),
    ("TermSign", _literal_union(TermSign)),
    ("VisualPrimitiveName", _literal_union(VisualPrimitiveName)),
    ("VisualScalar", "string | number | boolean | null"),
    ("DataModelValue", "VisualScalar | VisualScalar[]"),
)

API_UNIONS: tuple[tuple[str, str], ...] = (
    ("FinanceOperation", _literal_union(FinanceOperation)),
    ("CompanyArchetype", _literal_union(CompanyArchetype)),
    ("LabStatementKind", _literal_union(LabStatementKind)),
    ("LabMetricTone", _literal_union(LabMetricTone)),
    ("LabTurnRole", _literal_union(LabTurnRole)),
    ("LabCallSiteTag", _literal_union(LabCallSiteTag)),
    ("LabBlockerStatus", _literal_union(LabBlockerStatus)),
    ("LabCarryoverSource", _literal_union(LabCarryoverSource)),
)

API_MODELS: tuple[type[BaseModel], ...] = (
    SessionOverview,
    ModuleOverview,
    LabMilestoneOverview,
    TrackOverview,
    CurriculumOverviewResponse,
    CurriculumPreferencesRequest,
    CurriculumPreferencesResponse,
    ConceptCardResponse,
    DecisionBriefsResponse,
    LessonTurnEntry,
    LessonState,
    TurnVisualContext,
    LessonTurnRequest,
    LessonProgressSaveRequest,
    LessonProgressSaveResponse,
    LessonVisualStateSaveRequest,
    LessonVisualStateResponse,
    ObjectiveOutcome,
    AssessmentItemView,
    DraftAnswerView,
    AssessmentAttemptView,
    ReviewHandoffView,
    PostTestMilestoneView,
    AssessmentReviewHandoffResponse,
    AssessmentResultView,
    SessionAttemptSummary,
    AssessmentCreateRequest,
    AssessmentResponseSaveRequest,
    AssessmentReviewHandoffRequest,
    SessionAttemptsResponse,
    DevItemPoolMetaObjective,
    DevItemPoolListResponse,
    DevItemGenerateRequest,
    DevItemGenerateResponse,
    DevItemPatchRequest,
    DevRetrievalConceptOption,
    DevRetrievalSessionOption,
    DevRetrievalMetaResponse,
    DevRetrievalSearchRequest,
    DevRetrievalSearchResponse,
    DevRetrievalLogsResponse,
    DevWidgetGalleryItem,
    DevWidgetsFixturesResponse,
    DevVisualPrimitiveInfo,
    DevVisualCognitiveCapInfo,
    DevVisualMacroPreview,
    DevVisualMacrosResponse,
    DevVisualMacroPreviewRequest,
    CallSiteTelemetry,
    TelemetryGateCheck,
    DevTracesSummary,
    DevCallsResponse,
    SessionTraceEvent,
    DevSessionTraceResponse,
    MasterySummary,
    ConceptMasteryStatus,
    ConceptEdgeInfo,
    MasteryOverviewResponse,
    ConceptMasteryDetailResponse,
    WidgetCatalogResponse,
    WidgetValidateRequest,
    WidgetValidateResponse,
    WidgetEventCreateRequest,
    WidgetEventCreateResponse,
    WidgetEventListResponse,
    FinanceComputeRequest,
    FinanceComputeResponse,
    CompanyCardView,
    LabFilingLine,
    LabComputedMetric,
    ClinicTiebackOption,
    LabCarryoverContext,
    Lab12ClientScreenParams,
    LabPhase1Inputs,
    LabStepCheckItem,
    LabPhase1Verification,
    LabConversationTurn,
    LabRemediationNotice,
    LabWorkspaceView,
    LabCatalogItem,
    LabListResponse,
    AnchorSelectRequest,
    LabSkipRequest,
    LabCheckpointRequest,
    LabCommitRequest,
    LabTurnStreamRequest,
    LegacyLesson,
    LegacyAttempt,
    LegacyHistory,
)

DOMAIN_SYMBOL_NAMES: frozenset[str] = frozenset(
    [m.__name__ for m in DOMAIN_MODELS] + [name for name, _ in DOMAIN_UNIONS]
)

VISUAL_SYMBOL_NAMES: frozenset[str] = frozenset(
    [
        m.__name__
        for m in (
            *VISUAL_BINDING_MODELS,
            *VISUAL_SUBSPEC_MODELS,
            *VISUAL_COMPONENT_MODELS,
            *VISUAL_ENVELOPE_MODELS,
            VisualAction,
            VisualSurfaceSnapshot,
        )
    ]
    + [name for name, _ in VISUAL_UNIONS]
    + ["VisualComponent", "VisualEnvelope"]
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
            return f"Record<string, {_schema_to_ts(addl, defs, indent, refs_seen)}>"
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


def _schema_to_zod(
    schema: dict[str, Any],
    indent: int = 0,
    *,
    include_pattern: bool = False,
    strict_discriminators: bool = False,
) -> str:
    if "$ref" in schema:
        ref_name = str(schema["$ref"]).rsplit("/", 1)[-1]
        return f"{ref_name}Schema"
    if "const" in schema:
        return f"z.literal({_ts_literal(schema['const'])})"
    if "enum" in schema:
        vals = schema["enum"]
        if vals and all(isinstance(v, str) for v in vals):
            joined = ", ".join(_ts_literal(v) for v in vals)
            return f"z.enum([{joined}])"
        parts = [f"z.literal({_ts_literal(v)})" for v in vals]
        return parts[0] if len(parts) == 1 else f"z.union([{', '.join(parts)}])"
    for key in ("anyOf", "oneOf"):
        if key in schema:
            subs = schema[key]
            disc = schema.get("discriminator")
            if strict_discriminators and isinstance(disc, dict) and isinstance(disc.get("propertyName"), str):
                parts = [
                    _schema_to_zod(
                        sub,
                        indent,
                        include_pattern=include_pattern,
                        strict_discriminators=strict_discriminators,
                    )
                    for sub in subs
                ]
                return f"z.discriminatedUnion({_ts_literal(disc['propertyName'])}, [{', '.join(parts)}])"
            non_null = [s for s in subs if s.get("type") != "null"]
            has_null = len(non_null) < len(subs)
            if has_null and len(non_null) == 1:
                inner = _schema_to_zod(
                    non_null[0],
                    indent,
                    include_pattern=include_pattern,
                    strict_discriminators=strict_discriminators,
                )
                return f"{inner}.nullable()"
            parts = [
                _schema_to_zod(
                    sub,
                    indent,
                    include_pattern=include_pattern,
                    strict_discriminators=strict_discriminators,
                )
                for sub in subs
            ]
            return parts[0] if len(parts) == 1 else f"z.union([{', '.join(parts)}])"

    schema_type = schema.get("type")
    if schema_type == "null":
        return "z.null()"
    if schema_type == "boolean":
        return "z.boolean()"
    if schema_type in ("integer", "number"):
        expr = "z.number().int()" if schema_type == "integer" else "z.number()"
        if "minimum" in schema:
            expr += f".min({schema['minimum']})"
        if "exclusiveMinimum" in schema:
            expr += f".gt({schema['exclusiveMinimum']})"
        if "maximum" in schema:
            expr += f".max({schema['maximum']})"
        if "exclusiveMaximum" in schema:
            expr += f".lt({schema['exclusiveMaximum']})"
        return expr
    if schema_type == "string":
        expr = "z.string()"
        if "minLength" in schema:
            expr += f".min({schema['minLength']})"
        if "maxLength" in schema:
            expr += f".max({schema['maxLength']})"
        if include_pattern and "pattern" in schema:
            expr += f".regex(new RegExp({_ts_literal(schema['pattern'])}))"
        return expr
    if schema_type == "array":
        item_expr = _schema_to_zod(
            schema.get("items", {}),
            indent,
            include_pattern=include_pattern,
            strict_discriminators=strict_discriminators,
        )
        expr = f"z.array({item_expr})"
        if "minItems" in schema:
            expr += f".min({schema['minItems']})"
        if "maxItems" in schema:
            expr += f".max({schema['maxItems']})"
        return expr
    if schema_type == "object":
        props = schema.get("properties")
        if props:
            req = set(schema.get("required", []))
            pad = " " * (indent + 2)
            close_pad = " " * indent
            lines = ["z.object({"]
            for prop_name, prop_schema in props.items():
                field_expr = _schema_to_zod(
                    prop_schema,
                    indent + 2,
                    include_pattern=include_pattern,
                    strict_discriminators=strict_discriminators,
                )
                if prop_name not in req and not (strict_discriminators and "const" in prop_schema):
                    if "default" in prop_schema:
                        field_expr += f".default({_ts_literal(prop_schema['default'])})"
                    elif prop_schema.get("type") == "array":
                        field_expr += ".default([])"
                    elif prop_schema.get("type") == "object":
                        field_expr += ".default({})"
                    else:
                        field_expr += ".optional()"
                lines.append(f"{pad}{_ts_prop_key(prop_name)}: {field_expr},")
            suffix = ".strict()" if schema.get("additionalProperties") is False else ""
            lines.append(f"{close_pad}}}){suffix}")
            return "\n".join(lines)
        addl = schema.get("additionalProperties")
        if isinstance(addl, dict):
            addl_expr = _schema_to_zod(
                addl,
                indent,
                include_pattern=include_pattern,
                strict_discriminators=strict_discriminators,
            )
            return f"z.record(z.string(), {addl_expr})"
        return "z.record(z.string(), z.unknown())"
    return "z.unknown()"


def render_domain_ts() -> str:
    blocks = [HEADER.rstrip()]
    for alias, expr in DOMAIN_UNIONS:
        blocks.append(f"export type {alias} = {expr};")
    for model in DOMAIN_MODELS:
        blocks.append(_emit_interface(model))
    return "\n\n".join(blocks) + "\n"


def render_api_ts() -> str:
    refs_seen: set[str] = set()
    interfaces: list[str] = []
    for model in API_MODELS:
        mode = "validation" if (model.__name__.endswith("Request") or model is TurnVisualContext) else "serialization"
        interfaces.append(_emit_interface(model, mode=mode, refs_seen=refs_seen))

    domain_imports = sorted(refs_seen.intersection(DOMAIN_SYMBOL_NAMES))
    visual_imports = sorted(refs_seen.intersection(VISUAL_SYMBOL_NAMES))
    blocks = [HEADER.rstrip()]
    if domain_imports:
        joined = ", ".join(domain_imports)
        blocks.append(f'import type {{ {joined} }} from "./domain";')
    if visual_imports:
        joined = ", ".join(visual_imports)
        blocks.append(f'import type {{ {joined} }} from "./visuals";')
    for alias, expr in API_UNIONS:
        blocks.append(f"export type {alias} = {expr};")
    blocks.extend(interfaces)
    return "\n\n".join(blocks) + "\n"


def render_widgets_ts() -> str:
    specs = list_widget_specs()
    blocks: list[str] = [HEADER.rstrip(), 'import { z } from "zod";']

    # Collect all nested $defs from props and event schemas (both serialization interfaces & validation Zod).
    ser_defs: dict[str, dict[str, Any]] = {}
    val_defs: dict[str, dict[str, Any]] = {}
    for spec in specs:
        for model in (spec.props_model, spec.event_model):
            s_schema = model.model_json_schema(mode="serialization")
            for k, v in s_schema.get("$defs", {}).items():
                ser_defs.setdefault(k, v)
        p_val = spec.props_model.model_json_schema(mode="validation")
        for k, v in p_val.get("$defs", {}).items():
            val_defs.setdefault(k, v)

    for def_name in _toposort_defs(ser_defs):
        def_schema = ser_defs[def_name]
        blocks.append(
            _emit_object_interface(
                def_name,
                def_schema,
                ser_defs,
                doc=def_schema.get("description"),
            )
        )

    for spec in specs:
        blocks.append(_emit_interface(spec.props_model, mode="serialization"))
        blocks.append(_emit_interface(spec.event_model, mode="serialization"))

    names_union = " | ".join(_ts_literal(spec.name) for spec in specs)
    blocks.append(f"export type RegisteredWidgetName = {names_union};")
    names_array = ", ".join(_ts_literal(spec.name) for spec in specs)
    blocks.append(f"export const REGISTERED_WIDGET_NAMES: readonly RegisteredWidgetName[] = [{names_array}] as const;")

    props_map_lines = ["export interface WidgetPropsMap {"]
    event_map_lines = ["export interface WidgetEventMap {"]
    for spec in specs:
        props_map_lines.append(f"  {spec.name}: {spec.props_model.__name__};")
        event_map_lines.append(f"  {spec.name}: {spec.event_model.__name__};")
    props_map_lines.append("}")
    event_map_lines.append("}")
    blocks.append("\n".join(props_map_lines))
    blocks.append("\n".join(event_map_lines))

    any_event_union = " | ".join(spec.event_model.__name__ for spec in specs)
    blocks.append(f"export type AnyWidgetEvent = {any_event_union};")
    blocks.append(
        "export interface WidgetComponentProps<K extends RegisteredWidgetName> {\n"
        "  props: WidgetPropsMap[K];\n"
        "  interactive: boolean;\n"
        "  reportEvents: boolean;\n"
        "  onWidgetEvent?: (event: WidgetEventMap[K]) => void;\n"
        "}"
    )

    # Emit Zod runtime validators for props (derived directly from Pydantic validation JSON schema).
    for def_name in _toposort_defs(val_defs):
        blocks.append(f"const {def_name}Schema = {_schema_to_zod(val_defs[def_name])};")

    for spec in specs:
        p_val = spec.props_model.model_json_schema(mode="validation")
        blocks.append(f"export const {spec.props_model.__name__}Schema = {_schema_to_zod(p_val)};")

    schema_map_lines = [
        "export const WIDGET_PROPS_SCHEMAS: { [K in RegisteredWidgetName]: z.ZodType<WidgetPropsMap[K], z.ZodTypeDef, unknown> } = {"
    ]
    for spec in specs:
        schema_map_lines.append(f"  {spec.name}: {spec.props_model.__name__}Schema,")
    schema_map_lines.append("};")
    blocks.append("\n".join(schema_map_lines))

    blocks.append(
        "export function isRegisteredWidgetName(name: string): name is RegisteredWidgetName {\n"
        "  return (REGISTERED_WIDGET_NAMES as readonly string[]).includes(name);\n"
        "}"
    )
    blocks.append(
        "export function validateWidgetProps<K extends RegisteredWidgetName>(\n"
        "  widget: K,\n"
        "  rawProps: unknown,\n"
        "): { ok: true; data: WidgetPropsMap[K] } | { ok: false; errors: string[] } {\n"
        "  const result = WIDGET_PROPS_SCHEMAS[widget].safeParse(rawProps);\n"
        "  if (result.success) {\n"
        "    return { ok: true, data: result.data };\n"
        "  }\n"
        "  return {\n"
        "    ok: false,\n"
        "    errors: result.error.issues.map((issue) => {\n"
        '      const path = issue.path.length > 0 ? issue.path.join(".") : "<root>";\n'
        "      return `${path}: ${issue.message}`;\n"
        "    }),\n"
        "  };\n"
        "}"
    )
    return "\n\n".join(blocks) + "\n"


def render_widget_registry_ts() -> str:
    specs = list_widget_specs()
    lines = [
        '"use client";',
        "",
        HEADER.rstrip(),
        'import type { ComponentType } from "react";',
    ]
    for spec in specs:
        lines.append(f'import {spec.component_name} from "@widgets/{spec.component_name}";')
    lines.append('import type { RegisteredWidgetName, WidgetComponentProps } from "./widgets";')
    lines.append("")
    lines.append(
        "export const WIDGET_COMPONENTS: {\n"
        "  [K in RegisteredWidgetName]: ComponentType<WidgetComponentProps<K>>;\n"
        "} = {"
    )
    for spec in specs:
        lines.append(f"  {spec.name}: {spec.component_name},")
    lines.append("};")
    return "\n".join(lines) + "\n"


def render_visuals_ts() -> str:
    blocks: list[str] = [HEADER.rstrip(), 'import { z } from "zod";']
    for alias, expr in VISUAL_UNIONS:
        blocks.append(f"export type {alias} = {expr};")

    primitive_names = ", ".join(_ts_literal(m.__name__) for m in VISUAL_COMPONENT_MODELS)
    blocks.append(
        f"export const VISUAL_PRIMITIVE_NAMES: readonly VisualPrimitiveName[] = [{primitive_names}] as const;"
    )

    for model in (*VISUAL_BINDING_MODELS, *VISUAL_SUBSPEC_MODELS, *VISUAL_COMPONENT_MODELS):
        blocks.append(_emit_interface(model, mode="serialization"))

    comp_union = " | ".join(m.__name__ for m in VISUAL_COMPONENT_MODELS)
    blocks.append(f"export type VisualComponent = {comp_union};")

    for model in (*VISUAL_ENVELOPE_MODELS, VisualAction, VisualSurfaceSnapshot):
        blocks.append(_emit_interface(model, mode="serialization"))

    env_union = " | ".join(m.__name__ for m in VISUAL_ENVELOPE_MODELS)
    blocks.append(f"export type VisualEnvelope = {env_union};")

    for model in (
        *VISUAL_BINDING_MODELS,
        *VISUAL_SUBSPEC_MODELS,
        *VISUAL_COMPONENT_MODELS,
        *VISUAL_ENVELOPE_MODELS,
    ):
        val_schema = model.model_json_schema(mode="validation")
        zod_expr = _schema_to_zod(val_schema, include_pattern=True, strict_discriminators=True)
        blocks.append(f"export const {model.__name__}Schema = {zod_expr};")

    comp_schemas = ", ".join(f"{m.__name__}Schema" for m in VISUAL_COMPONENT_MODELS)
    blocks.append(
        f'export const VisualComponentSchema: z.ZodType<VisualComponent, z.ZodTypeDef, unknown> = z.discriminatedUnion("component", [{comp_schemas}]);'
    )

    env_schemas = ", ".join(f"{m.__name__}Schema" for m in VISUAL_ENVELOPE_MODELS)
    blocks.append(
        f'export const VisualEnvelopeSchema: z.ZodType<VisualEnvelope, z.ZodTypeDef, unknown> = z.discriminatedUnion("kind", [{env_schemas}]);'
    )

    action_zod = _schema_to_zod(
        VisualAction.model_json_schema(mode="validation"),
        include_pattern=True,
        strict_discriminators=True,
    )
    blocks.append(f"export const VisualActionSchema: z.ZodType<VisualAction, z.ZodTypeDef, unknown> = {action_zod};")

    snap_zod = _schema_to_zod(
        VisualSurfaceSnapshot.model_json_schema(mode="validation"),
        include_pattern=True,
        strict_discriminators=True,
    )
    blocks.append(
        f"export const VisualSurfaceSnapshotSchema: z.ZodType<VisualSurfaceSnapshot, z.ZodTypeDef, unknown> = {snap_zod};"
    )

    blocks.append(
        "export function isVisualPrimitiveName(name: string): name is VisualPrimitiveName {\n"
        "  return (VISUAL_PRIMITIVE_NAMES as readonly string[]).includes(name);\n"
        "}"
    )
    blocks.append(
        "function formatZodErrors(error: z.ZodError): string[] {\n"
        "  return error.issues.map((issue) => {\n"
        '    const path = issue.path.length > 0 ? issue.path.join(".") : "<root>";\n'
        "    return `${path}: ${issue.message}`;\n"
        "  });\n"
        "}"
    )
    blocks.append(
        "export function validateVisualEnvelope(\n"
        "  raw: unknown,\n"
        "): { ok: true; data: VisualEnvelope } | { ok: false; errors: string[] } {\n"
        "  const result = VisualEnvelopeSchema.safeParse(raw);\n"
        "  return result.success ? { ok: true, data: result.data } : { ok: false, errors: formatZodErrors(result.error) };\n"
        "}"
    )
    blocks.append(
        "export function validateVisualSurfaceSnapshot(\n"
        "  raw: unknown,\n"
        "): { ok: true; data: VisualSurfaceSnapshot } | { ok: false; errors: string[] } {\n"
        "  const result = VisualSurfaceSnapshotSchema.safeParse(raw);\n"
        "  return result.success ? { ok: true, data: result.data } : { ok: false, errors: formatZodErrors(result.error) };\n"
        "}"
    )
    blocks.append(
        "export function validateVisualAction(\n"
        "  raw: unknown,\n"
        "): { ok: true; data: VisualAction } | { ok: false; errors: string[] } {\n"
        "  const result = VisualActionSchema.safeParse(raw);\n"
        "  return result.success ? { ok: true, data: result.data } : { ok: false, errors: formatZodErrors(result.error) };\n"
        "}"
    )
    return "\n\n".join(blocks) + "\n"


def render_targets() -> dict[Path, str]:
    out_dir = ROOT / "web" / "src" / "generated"
    return {
        out_dir / "domain.ts": render_domain_ts(),
        out_dir / "api.ts": render_api_ts(),
        out_dir / "widgets.ts": render_widgets_ts(),
        out_dir / "widgetRegistry.ts": render_widget_registry_ts(),
        out_dir / "courseOutline.ts": render_course_outline_ts(),
        out_dir / "visuals.ts": render_visuals_ts(),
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
