"""Central widget registry enforcing the three-file rule and runtime mount/event validation (§6.2, §6.4)."""

from __future__ import annotations

import importlib
import logging
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, ValidationError

from core.domain import BeatAnchor, Widget, WidgetMount

logger = logging.getLogger(__name__)


class UnknownWidgetError(KeyError):
    """Raised when a mount or event references a widget name not present in the registry."""

    def __init__(self, widget_name: str) -> None:
        self.widget_name = widget_name
        super().__init__(f"Unknown widget {widget_name!r}. Registered widgets: {sorted(REGISTRY)}")


class WidgetValidationError(ValueError):
    """Raised when widget props or event payloads fail Pydantic schema validation."""

    def __init__(self, widget_name: str, surface: str, errors: list[str]) -> None:
        self.widget_name = widget_name
        self.surface = surface
        self.errors = errors
        joined = "; ".join(errors)
        super().__init__(f"{widget_name} {surface} validation failed: {joined}")


@dataclass(frozen=True)
class WidgetSpec:
    """Single-source-of-truth registry entry pairing a widget's props schema, event schema, and renderer name."""

    name: str
    component_name: str
    module_path: str
    title: str
    teaches: str
    concept_ids: tuple[str, ...]
    props_model: type[BaseModel]
    event_model: type[BaseModel]
    build_fixture: Callable[[], BaseModel]
    level: int = 2
    interaction_hint: str = ""

    def to_catalog_entry(self) -> Widget:
        """Export the domain Widget metadata discovered at runtime by agents and /api/widgets/catalog."""
        return Widget(
            name=self.name,
            title=self.title,
            teaches=self.teaches,
            component_name=self.component_name,
            props_schema=self.props_model.model_json_schema(),
            event_schema=self.event_model.model_json_schema(),
        )


@dataclass(frozen=True)
class ValidatedWidgetMount:
    """A server-validated widget mount with strongly typed props ready for serialization."""

    spec: WidgetSpec
    mount: WidgetMount
    typed_props: BaseModel


def _format_pydantic_errors(exc: ValidationError) -> list[str]:
    formatted: list[str] = []
    for err in exc.errors():
        loc = ".".join(str(part) for part in err.get("loc", ())) or "<root>"
        formatted.append(f"{loc}: {err.get('msg', 'invalid value')}")
    return formatted


def _load_spec(name: str, module_path: str) -> WidgetSpec:
    mod = importlib.import_module(module_path)
    props_model: type[BaseModel] = mod.PROPS_MODEL
    event_model: type[BaseModel] = mod.EVENT_MODEL
    fixture_fn: Callable[[], BaseModel] = mod.build_fixture
    title: str = mod.TITLE
    teaches: str = mod.TEACHES
    concept_ids: tuple[str, ...] = tuple(mod.CONCEPT_IDS)
    level: int = int(getattr(mod, "LEVEL", 2))
    interaction_hint: str = str(getattr(mod, "INTERACTION_HINT", ""))
    # Fail loudly on import if a widget's canonical fixture no longer satisfies its own schema.
    fixture_model = fixture_fn()
    if not isinstance(fixture_model, props_model):
        raise TypeError(
            f"{module_path}.build_fixture() returned {type(fixture_model).__name__}, expected {props_model.__name__}"
        )
    return WidgetSpec(
        name=name,
        component_name=name,
        module_path=module_path,
        title=title,
        teaches=teaches,
        concept_ids=concept_ids,
        props_model=props_model,
        event_model=event_model,
        build_fixture=fixture_fn,
        level=level,
        interaction_hint=interaction_hint,
    )


def _build_registry(*entries: tuple[str, str]) -> dict[str, WidgetSpec]:
    registry: dict[str, WidgetSpec] = {}
    for name, module_path in entries:
        if name in registry:
            raise ValueError(f"Duplicate widget registration for {name!r}")
        registry[name] = _load_spec(name, module_path)
    return registry


# Three-file rule (§6.2): adding a widget adds exactly ONE line below, plus
# widgets/schemas/<name>.py and web/widgets/<Name>.tsx, then runs TS codegen.
REGISTRY: dict[str, WidgetSpec] = _build_registry(
    ("ClinicInvoice", "widgets.schemas.clinic_invoice"),
    ("StatementExplorer", "widgets.schemas.statement_explorer"),
    ("StatementSorter", "widgets.schemas.statement_sorter"),
    ("AccrualVsCash", "widgets.schemas.accrual_vs_cash"),
    ("TimeValueLine", "widgets.schemas.time_value_line"),
    ("BondBuilder", "widgets.schemas.bond_builder"),
    ("RiskFreePicker", "widgets.schemas.risk_free_picker"),
    ("CountryRiskMap", "widgets.schemas.country_risk_map"),
    ("CostOfEquityBuilder", "widgets.schemas.cost_of_equity_builder"),
    ("WaccAssembler", "widgets.schemas.wacc_assembler"),
    ("CashFlowWaterfall", "widgets.schemas.cash_flow_waterfall"),
    ("ValuationModel", "widgets.schemas.valuation_model"),
    ("SensitivityTornado", "widgets.schemas.sensitivity_tornado"),
    ("MultiplesComparator", "widgets.schemas.multiples_comparator"),
    ("RatioDrilldown", "widgets.schemas.ratio_drilldown"),
    ("ConceptMap", "widgets.schemas.concept_map"),
)


def get_widget_spec(name: str) -> WidgetSpec:
    """Return the registered WidgetSpec for name or raise UnknownWidgetError."""
    spec = REGISTRY.get(name)
    if spec is None:
        raise UnknownWidgetError(name)
    return spec


def list_widget_specs() -> list[WidgetSpec]:
    """Return all registered WidgetSpecs in deterministic registration order."""
    return list(REGISTRY.values())


def list_catalog() -> list[Widget]:
    """Return the runtime widget catalog for agents, APIs, and the dev gallery."""
    return [spec.to_catalog_entry() for spec in REGISTRY.values()]


def validate_mount(mount: WidgetMount) -> ValidatedWidgetMount:
    """Validate a WidgetMount server-side against the registry; log and raise on any error (§6.4)."""
    spec = REGISTRY.get(mount.widget)
    if spec is None:
        logger.error("Widget mount rejected: unknown widget %r", mount.widget)
        raise UnknownWidgetError(mount.widget)
    try:
        typed_props = spec.props_model.model_validate(mount.props)
    except ValidationError as exc:
        errors = _format_pydantic_errors(exc)
        logger.error("Widget mount rejected for %s: %s", mount.widget, "; ".join(errors))
        raise WidgetValidationError(mount.widget, "props", errors) from exc

    normalized_mount = mount.model_copy(update={"props": typed_props.model_dump(mode="json")})
    return ValidatedWidgetMount(spec=spec, mount=normalized_mount, typed_props=typed_props)


def validate_event(
    widget_name: str,
    *,
    control: str,
    old_value: Any,
    new_value: Any,
    output_snapshot: dict[str, Any],
) -> BaseModel:
    """Validate a learner interaction payload against the widget's typed event schema (§6.5)."""
    spec = get_widget_spec(widget_name)
    payload = {
        "control": control,
        "old_value": old_value,
        "new_value": new_value,
        "output_snapshot": output_snapshot,
    }
    try:
        return spec.event_model.model_validate(payload)
    except ValidationError as exc:
        errors = _format_pydantic_errors(exc)
        logger.error("Widget event rejected for %s: %s", widget_name, "; ".join(errors))
        raise WidgetValidationError(widget_name, "event", errors) from exc


def build_fixture_mount(
    widget_name: str,
    overrides: dict[str, Any] | None = None,
    *,
    anchor: BeatAnchor = "after_text",
    interactive: bool = True,
    report_events: bool = True,
) -> ValidatedWidgetMount:
    """Build a server-validated WidgetMount from a widget's real-data fixture plus optional overrides."""
    spec = get_widget_spec(widget_name)
    props_dict = spec.build_fixture().model_dump(mode="json")
    if overrides:
        props_dict.update(overrides)
    mount = WidgetMount(
        widget=spec.name,
        props=props_dict,
        anchor=anchor,
        interactive=interactive,
        report_events=report_events,
    )
    return validate_mount(mount)


def get_fixture_mounts() -> list[WidgetMount]:
    """Return validated canonical WidgetMount instances for every registered widget (/dev/widgets)."""
    return [build_fixture_mount(spec.name).mount for spec in REGISTRY.values()]


def describe_catalog_for_agent(allowed_widgets: Sequence[str] | None = None) -> str:
    """Generate a compact runtime prompt summary of registered (or step-allowed) widgets."""
    specs = (
        [REGISTRY[name] for name in allowed_widgets if name in REGISTRY]
        if allowed_widgets is not None
        else list(REGISTRY.values())
    )
    if not specs:
        return "Interactive pictures allowed on this step: none (keep mount empty)."
    lines = ["Interactive pictures allowed on this step:"]
    for spec in specs:
        concepts = ", ".join(spec.concept_ids)
        hint = f" How learner interacts: {spec.interaction_hint}." if spec.interaction_hint else ""
        lines.append(f"- {spec.name} [L{spec.level}] ({spec.title}): {spec.teaches}.{hint} Concepts: {concepts}.")
    return "\n".join(lines)
