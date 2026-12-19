"""TDD unit tests for the 5 strict v2_ladder Tutor tools (#95)."""

from __future__ import annotations

import pytest
from pydantic import TypeAdapter, ValidationError
from pydantic_ai.profiles.openai import OpenAIJsonSchemaTransformer

from core.domain import Chunk, Hit, Query
from core.domain.visuals import (
    Callout,
    ComputedBinding,
    DataModelEntry,
    DecisionPrompt,
    InputBinding,
    MetricItem,
    MetricStrip,
    VisualStage,
)
from visuals import VisualValidationError, validate_snapshot


class _RecordingRetrieval:
    """In-memory RetrievalPort double capturing exact Query arguments."""

    def __init__(self, hits: list[Hit]) -> None:
        self._hits = hits
        self.queries: list[Query] = []

    def search(self, query: Query) -> list[Hit]:
        self.queries.append(query)
        return list(self._hits)


def _sample_hit(
    *,
    chunk_id: str = "chunk.wacc_intro",
    source_kind: str = "lecture",
    text: str = "WACC blends the cost of debt and cost of equity by market value weights.",
) -> Hit:
    return Hit(
        chunk=Chunk(
            chunk_id=chunk_id,
            source_id="src.corp_fin_01",
            source_kind=source_kind,  # type: ignore[arg-type]
            track_id="track.corporate_finance",
            module_id="module.cost_of_capital",
            session_id="session.3_02_cost_of_capital",
            concept_ids=["concept.wacc"],
            locator="slide 4",
            difficulty=3,
            text=text,
            text_for_embedding=text,
        ),
        score=0.91,
        stage="rerank",
    )


def test_show_scene_builds_all_six_lesson_macros_and_rejects_lab_workspace() -> None:
    from agent.visual_tools import (
        AccountingCleanupScene,
        AccrualVsCashScene,
        ClinicScenarioScene,
        RatioStressScene,
        ShowSceneRequest,
        StatementSorterScene,
        ThreeStatementsScene,
        tool_show_scene,
    )

    requests: list[ShowSceneRequest] = [
        ClinicScenarioScene(cash_sales=25000.0, annotation="Compare cash vs profit."),
        ThreeStatementsScene(company="KO", revenue_delta_pct=10.0),
        AccrualVsCashScene(view_mode="waterfall", upfront_equipment=12000.0),
        StatementSorterScene(preset="KO"),
        AccountingCleanupScene(company="AMGN", amort_life=5),
        RatioStressScene(company="KO", revenue_shock_pct=-10.0),
    ]
    for req in requests:
        res = tool_show_scene(req)
        assert res.macro == req.macro
        assert res.snapshot.mode == "lesson"
        validate_snapshot(res.snapshot)
        envelope_kinds = [env.kind for env in res.envelopes]
        assert envelope_kinds[0] == "createSurface"
        assert envelope_kinds[1] == "updateComponents"
        assert "updateDataModel" in envelope_kinds

    clinic_res = tool_show_scene(ClinicScenarioScene(annotation="Focus on accounts receivable."))
    paths = {entry.path: entry.value for entry in clinic_res.snapshot.data_model}
    assert paths["/annotations/tutor_note"] == "Focus on accounts receivable."

    # Lab-only macro must NEVER be accepted by Lesson show_scene
    adapter: TypeAdapter[ShowSceneRequest] = TypeAdapter(ShowSceneRequest)
    with pytest.raises(ValidationError):
        adapter.validate_python({"macro": "lab_workspace", "company": "COST"})


def test_resolve_step_opening_visual_uses_class1_registry_and_starter_macro_fallback() -> None:
    from agent.visual_tools import resolve_step_opening_visual

    # Registered Class 1 step opener (1_02 Rung 1 -> clinic_scenario with month-1 P&L numbers)
    r1 = resolve_step_opening_visual("session.1_02_income_statements", 1, starter_macro="clinic_scenario")
    assert r1 is not None
    assert r1.macro == "clinic_scenario"
    validate_snapshot(r1.snapshot)
    data = {entry.path: entry.value for entry in r1.snapshot.data_model}
    assert data.get("/inputs/cash_sales") == 75000.0

    # Unregistered fixture session falls back cleanly to starter_macro
    fallback = resolve_step_opening_visual("session.custom_test_lesson", 1, starter_macro="accrual_vs_cash")
    assert fallback is not None
    assert fallback.macro == "accrual_vs_cash"
    validate_snapshot(fallback.snapshot)

    # No registry entry and no starter_macro -> None
    assert resolve_step_opening_visual("session.custom_test_lesson", 2, starter_macro=None) is None


def test_compose_visual_enforces_lesson_cognitive_caps_and_pointer_bindings() -> None:
    from agent.visual_tools import ComposeVisualRequest, tool_compose_visual

    valid_req = ComposeVisualRequest(
        surface_id="surf.custom_margin_bridge",
        title="Clinic Gross Margin",
        components=[
            VisualStage(id="stage", title="Clinic Gross Margin", children=["kpis", "note"]),
            MetricStrip(
                id="kpis",
                items=[
                    MetricItem(label="Revenue", value=ComputedBinding(path="/computed/revenue"), unit="$"),
                    MetricItem(label="Gross Margin", value=ComputedBinding(path="/computed/margin_pct"), unit="%"),
                ],
            ),
            Callout(id="note", title="Key link", body="Variable supplies rise with visits."),
        ],
        data_model=[
            DataModelEntry(path="/computed/revenue", value=120000.0),
            DataModelEntry(path="/computed/margin_pct", value=70.0),
        ],
    )
    res = tool_compose_visual(valid_req)
    assert res.surface_id == "surf.custom_margin_bridge"
    validate_snapshot(res.snapshot)

    # Reject DecisionPrompt inside Lesson mode
    with pytest.raises(VisualValidationError):
        tool_compose_visual(
            ComposeVisualRequest(
                surface_id="surf.illegal_lab_prompt",
                title="Illegal Decision",
                components=[
                    VisualStage(id="stage", title="Bad", children=["dec"]),
                    DecisionPrompt(
                        id="dec",
                        prompt="Pick verdict",
                        verdict_options=["Pass", "Watch"],
                        verdict_binding=InputBinding(path="/inputs/verdict"),
                        evidence_paths=[
                            ComputedBinding(path="/computed/revenue"),
                            ComputedBinding(path="/computed/margin_pct"),
                        ],
                        falsifier_binding=InputBinding(path="/inputs/falsifier"),
                    ),
                ],
                data_model=[
                    DataModelEntry(path="/computed/revenue", value=100.0),
                    DataModelEntry(path="/computed/margin_pct", value=50.0),
                    DataModelEntry(path="/inputs/verdict", value="Pass"),
                    DataModelEntry(path="/inputs/falsifier", value="Drop"),
                ],
            )
        )

    # Reject > 4 blocks in Lesson mode
    with pytest.raises(VisualValidationError):
        tool_compose_visual(
            ComposeVisualRequest(
                surface_id="surf.too_many_blocks",
                title="Overloaded",
                components=[
                    VisualStage(id="stage", title="Too many", children=["c1", "c2", "c3", "c4", "c5"]),
                    Callout(id="c1", title="One", body="A"),
                    Callout(id="c2", title="Two", body="B"),
                    Callout(id="c3", title="Three", body="C"),
                    Callout(id="c4", title="Four", body="D"),
                    Callout(id="c5", title="Five", body="E"),
                ],
                data_model=[],
            )
        )


def test_patch_visual_updates_active_surface_and_rejects_invalid_pointers() -> None:
    from agent.visual_tools import ClinicScenarioScene, PatchVisualRequest, tool_patch_visual, tool_show_scene

    base = tool_show_scene(ClinicScenarioScene())
    patched = tool_patch_visual(
        PatchVisualRequest(
            surface_id=base.surface_id,
            entries=[
                DataModelEntry(path="/annotations/tutor_note", value="Notice cash lagged billing by $20,000."),
            ],
        ),
        active_snapshot=base.snapshot,
    )
    assert patched.surface_id == base.surface_id
    assert patched.envelopes[0].kind == "updateDataModel"
    assert patched.snapshot is not None
    validate_snapshot(patched.snapshot)
    data = {e.path: e.value for e in patched.snapshot.data_model}
    assert data["/annotations/tutor_note"] == "Notice cash lagged billing by $20,000."

    with pytest.raises((ValidationError, VisualValidationError)):
        tool_patch_visual(
            PatchVisualRequest(surface_id=base.surface_id, entries=[]),
            active_snapshot=base.snapshot,
        )


def test_compute_finance_discriminated_union_and_openai_strict_schema_compatibility() -> None:
    from agent.finance_tool import ComputeFinanceRequest, tool_compute_finance_strict
    from agent.visual_tools import (
        ComposeVisualRequest,
        PatchVisualRequest,
        RetrieveSourceRequest,
        ShowSceneRequest,
    )

    adapter: TypeAdapter[ComputeFinanceRequest] = TypeAdapter(ComputeFinanceRequest)
    pnl_req = adapter.validate_python(
        {"operation": "simple_pnl", "revenue": 120000.0, "variable_costs": 36000.0, "fixed_costs": 44000.0}
    )
    pnl_res = tool_compute_finance_strict(pnl_req)
    assert pnl_res.operation == "simple_pnl"
    assert pnl_res.result["operating_profit"] == pytest.approx(40000.0)
    assert any(entry.path == "/computed/operating_profit" for entry in pnl_res.computed_entries)

    rd_req = adapter.validate_python(
        {
            "operation": "rd_capitalization",
            "current_rd": 4000.0,
            "past_rd_by_year": [3500.0, 3200.0, 3000.0, 2800.0, 2500.0],
            "amort_life": 5,
            "stated_ebit": 10000.0,
            "stated_book_equity": 12000.0,
        }
    )
    rd_res = tool_compute_finance_strict(rd_req)
    assert rd_res.operation == "rd_capitalization"
    assert rd_res.result["adjusted_ebit"] > 10000.0

    pv_req = adapter.validate_python(
        {"operation": "present_value", "future_cash_flow": 110.0, "discount_rate_pct": 10.0, "years": 1.0}
    )
    assert tool_compute_finance_strict(pv_req).result["present_value"] == pytest.approx(100.0)

    # Verify ALL 5 strict tool input models pass OpenAI strict=True JSON Schema transformation
    for name, tp in [
        ("show_scene", ShowSceneRequest),
        ("compose_visual", ComposeVisualRequest),
        ("patch_visual", PatchVisualRequest),
        ("compute_finance", ComputeFinanceRequest),
        ("retrieve_source", RetrieveSourceRequest),
    ]:
        schema = TypeAdapter(tp).json_schema()
        transformer = OpenAIJsonSchemaTransformer(schema, strict=True)
        transformer.walk()
        assert transformer.is_strict_compatible, f"Tool schema {name!r} is NOT OpenAI strict=True compatible!"


def test_retrieve_source_preview_only_handles_out_of_class_tangents_and_excludes_lab_guide() -> None:
    from agent.tools import tool_retrieve_source

    retrieval = _RecordingRetrieval([_sample_hit()])
    res = tool_retrieve_source(
        retrieval,
        text="Wait, what is WACC?",
        preview_only=True,
        return_point="Income Statements · Rung 1",
    )
    assert res.found is True
    assert res.preview_only is True
    assert res.return_point == "Income Statements · Rung 1"
    assert "Income Statements · Rung 1" in res.guidance
    assert len(retrieval.queries) == 1
    q = retrieval.queries[0]
    assert q.preview_only is True
    # Aligned with retrieval/cascade.py: preview_only=True allows lab_guide (source_kinds=None)
    assert q.source_kinds is None

    # Routine Lesson retrieval with exclude_lab_guide=True strips lab_guide
    tool_retrieve_source(
        retrieval,
        text="Explain accrual profit",
        session_ids=["session.1_02_income_statements"],
        exclude_lab_guide=True,
        preview_only=False,
    )
    q_routine = retrieval.queries[1]
    assert q_routine.source_kinds == ["lecture", "slide", "sheet", "post"]
    assert "lab_guide" not in q_routine.source_kinds

    # Without preview_only, omitting all filters must still raise ValueError
    with pytest.raises(ValueError, match="requires at least one"):
        tool_retrieve_source(retrieval, text="What is WACC?", preview_only=False)
