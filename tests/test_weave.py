"""Phase 5 tests for cross-track callback weave enforcement and decayed-concept resurfacing in lessons (§3, §5.2, §9.3)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

import agent.adapters.pydantic_ai_adapter as adapter_mod
import agent.weave as weave_mod
from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.ports import ModelRoutingConfig
from agent.tutor import TutorDeps, run_tutor_turn
from agent.weave import resolve_lesson_weave
from api.app import create_app
from core.domain import (
    Chunk,
    Paragraph,
    SourceRef,
    TutorTurn,
)
from core.loader import load_curriculum
from persistence.db import Database
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from persistence.seed import seed_baseline_rows
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.ports import VectorRecord
from retrieval.service import RetrievalService


def _seed_weave_retrieval(app: Any) -> RetrievalService:
    store = InMemoryVectorStore()
    embeddings = LocalHashEmbeddings()
    reranker = LexicalHybridReranker()
    chunks = [
        Chunk(
            chunk_id="chunk.t1_bs_weave",
            source_id="src.accounting_101",
            source_kind="slide",
            track_id="track.1_accounting",
            module_id="module.1_1_three_statements",
            concept_ids=["concept.balance_sheet", "concept.debt_vs_equity", "concept.accounting_ratios"],
            locator="Accounting 101 · Slide 14",
            difficulty=1,
            text="A balance sheet contrasts debt claims (contractual interest and principal) with equity residual claims and drives key ratios.",
            text_for_embedding="balance sheet debt vs equity accounting ratios claims",
        ),
        Chunk(
            chunk_id="chunk.t1_tax_weave",
            source_id="src.accounting_101",
            source_kind="slide",
            track_id="track.1_accounting",
            module_id="module.1_2_claims_and_taxes",
            concept_ids=["concept.effective_vs_marginal_tax"],
            locator="Accounting 101 · Slide 28",
            difficulty=2,
            text="The marginal tax rate applies to the next dollar of interest deduction, whereas the effective tax rate is taxes paid divided by pre-tax income.",
            text_for_embedding="effective vs marginal tax rate interest deduction",
        ),
        Chunk(
            chunk_id="chunk.t3_bond_weave",
            source_id="src.valuation_rf",
            source_kind="slide",
            track_id="track.3_foundations",
            module_id="module.3_1_tvm_and_rates",
            concept_ids=["concept.bond_basics", "concept.risk_free_rate", "concept.discounting_compounding"],
            locator="Risk-Free Rate Deck · Slide 9",
            difficulty=2,
            text="A bond prices fixed contractual debt cash flows by discounting coupons and face value at the market yield.",
            text_for_embedding="bond basics discounting compounding risk-free rate yield",
        ),
        Chunk(
            chunk_id="chunk.t3_wacc_weave",
            source_id="src.valuation_wacc",
            source_kind="slide",
            track_id="track.3_foundations",
            module_id="module.3_2_hurdle_rates",
            concept_ids=["concept.wacc", "concept.cost_of_equity", "concept.risk_and_diversification"],
            locator="Cost of Capital Deck · Slide 18",
            difficulty=3,
            text="Cost of equity rewards systematic market risk; WACC blends equity and after-tax debt using the marginal tax shield.",
            text_for_embedding="wacc cost of equity risk and diversification marginal tax",
        ),
        Chunk(
            chunk_id="chunk.t5_closing_weave",
            source_id="src.valuation_closing",
            source_kind="slide",
            track_id="track.5_valuation",
            module_id="module.5_4_options_and_synthesis",
            concept_ids=[
                "concept.narrative_and_numbers",
                "concept.valuation_biases_and_anchors",
                "concept.balance_sheet",
                "concept.cost_of_equity",
            ],
            locator="Valuation Session 25 · Slide 8",
            difficulty=3,
            text="Closing valuation ties story and numbers together: every story must anchor in balance sheet reinvestment and cost of equity.",
            text_for_embedding="narrative and numbers valuation biases balance sheet cost of equity closing thoughts",
        ),
        Chunk(
            chunk_id="chunk.t1_inc_weave",
            source_id="src.accounting_101",
            source_kind="slide",
            track_id="track.1_accounting",
            module_id="module.1_1_statements_and_ratios",
            concept_ids=["concept.income_statement", "concept.accrual_vs_cash"],
            locator="Accounting 101 · Slide 6",
            difficulty=1,
            text="The income statement measures revenues earned and expenses incurred over a fiscal period.",
            text_for_embedding="income statement accrual revenue expenses",
        ),
    ]
    vectors = embeddings.embed_texts([c.text_for_embedding for c in chunks])
    store.upsert([VectorRecord(chunk=c, vector=v) for c, v in zip(chunks, vectors, strict=True)])
    svc = RetrievalService(embeddings=embeddings, store=store, reranker=reranker, db=app.state.db)
    app.state.retrieval = svc
    app.state.lesson_service._retrieval = svc
    return svc


def _unlock_session_prereqs(
    repo: MasteryRepository,
    user_id: str,
    session_id: str,
    *,
    recorded_at: datetime | None = None,
) -> None:
    """Set every prerequisite concept for session_id to working so the session unlocks cleanly."""
    catalog = load_curriculum()
    objectives = catalog.get_objectives(session_id)
    session_concepts = {cid for obj in objectives for cid in obj.concept_ids}
    prereqs: set[str] = set()
    for cid in session_concepts:
        for anc in catalog.concept_graph.prerequisites_of(cid, recursive=True):
            if anc not in session_concepts:
                prereqs.add(anc)
    for pid in sorted(prereqs):
        repo.record_lesson_evidence(
            user_id=user_id,
            concept_id=pid,
            target_level="working",
            kind="beat_check",
            source_id="session.1_1_three_statements",
            summary=f"Unlocked prerequisite {pid} for weave test.",
            recorded_at=recorded_at,
        )


def test_cross_track_session_weaves_declared_callbacks_out_loud(monkeypatch: pytest.MonkeyPatch) -> None:
    """Starting Track 5 session.5_25_closing_thoughts visibly connects back to Track 1 balance_sheet and Track 3 cost_of_equity (§3, §14)."""
    monkeypatch.setenv("DATABASE_URL", "sqlite:///:memory:")
    app = create_app()
    with TestClient(app) as client:
        _seed_weave_retrieval(app)
        user_id = "learner_cross_track"
        assert (
            client.put(
                "/api/curriculum/preferences", json={"unlock_all": True}, headers={"x-learner-id": user_id}
            ).status_code
            == 200
        )

        res = client.post(
            "/api/lesson/session.5_25_closing_thoughts/start",
            json={},
            headers={"x-learner-id": user_id},
        )
        assert res.status_code == 200, res.text
        body = res.json()

        # Declared Track 1 & Track 3 callbacks are present on state.callbacks
        callback_ids = [cb["concept_id"] for cb in body["callbacks"]]
        assert "concept.balance_sheet" in callback_ids
        assert "concept.cost_of_equity" in callback_ids

        # Opening tutor turn visibly connects back to Balance Sheet & Cost of Equity in prose AND clickable terms
        opening_turn = body["turns"][0]["tutor_turn"]
        combined_text = " ".join(p["text"].lower() for p in opening_turn["say"])
        all_terms = {cid for p in opening_turn["say"] for cid in p["terms"]}
        assert "balance sheet" in combined_text
        assert "concept.balance_sheet" in all_terms
        assert "across courses" in combined_text


def test_decayed_earlier_concept_resurfaces_inside_later_track_lesson(monkeypatch: pytest.MonkeyPatch) -> None:
    """An overdue Track 1 concept automatically resurfaces in LessonState and tutor opening prose (§9.3)."""
    monkeypatch.setenv("DATABASE_URL", "sqlite:///:memory:")
    app = create_app()
    with TestClient(app) as client:
        _seed_weave_retrieval(app)
        user_id = "learner_resurface"
        t_old = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
        t_now = t_old + timedelta(days=30)

        assert (
            client.put(
                "/api/curriculum/preferences", json={"unlock_all": True}, headers={"x-learner-id": user_id}
            ).status_code
            == 200
        )

        repo = MasteryRepository(app.state.db)
        # Mark concept.income_statement 30 days overdue so it resurfaces into Track 5 closing session!
        repo.record_lesson_evidence(
            user_id=user_id,
            concept_id="concept.income_statement",
            target_level="working",
            kind="beat_check",
            source_id="session.1_02_income_statements",
            summary="Learned income statement 30 days ago.",
            recorded_at=t_old,
        )
        app.state.lesson_service._clock = lambda: t_now

        res = client.post(
            "/api/lesson/session.5_25_closing_thoughts/start",
            json={},
            headers={"x-learner-id": user_id},
        )
        assert res.status_code == 200, res.text
        body = res.json()

        resurfaced_ids = [c["concept_id"] for c in body["resurfaced_callbacks"]]
        assert len(resurfaced_ids) <= 1
        assert "concept.income_statement" in resurfaced_ids

        opening_turn = body["turns"][0]["tutor_turn"]
        combined_text = " ".join(p["text"].lower() for p in opening_turn["say"])
        all_terms = {cid for p in opening_turn["say"] for cid in p["terms"]}
        assert "income statement" in combined_text
        assert "concept.income_statement" in all_terms


def test_beat1_callback_name_drop_validator_is_retired_without_retry(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Rigid Beat-1 callback name-drop validation is retired; organic opening turns pass on attempt 1 (#93)."""
    assert not hasattr(weave_mod, "validate_callback_weave")

    catalog = load_curriculum()
    session = catalog.get_session("session.5_25_closing_thoughts")
    lesson = catalog.get_lesson(session.session_id)
    opening_beat = lesson.beats[0]

    _, declared_callbacks, resurfaced_callbacks = resolve_lesson_weave(
        catalog,
        session,
        {},
        now=datetime(2026, 12, 16, 12, 0, tzinfo=UTC),
    )
    all_callbacks = [*declared_callbacks, *resurfaced_callbacks]
    declared_ids = [c.concept_id for c in declared_callbacks]
    resurfaced_ids = [c.concept_id for c in resurfaced_callbacks]
    assert "concept.balance_sheet" in declared_ids
    assert "concept.cost_of_equity" in declared_ids
    assert len(resurfaced_ids) <= 1

    organic_turn = TutorTurn(
        say=[
            Paragraph(
                text="Good valuation connects a clear business story to disciplined cash-flow numbers.",
                terms=["concept.narrative_and_numbers"],
            )
        ],
        mount=[],
        check=None,
        advance=False,
        cited=[
            SourceRef(
                chunk_id="chunk.t5_closing_weave",
                source_id="src.valuation_closing",
                source_kind="slide",
                locator="Valuation Session 25 · Slide 8",
                title="Slide · Valuation Session 25 · Slide 8",
            )
        ],
    )

    calls = {"count": 0}

    def organic_opening_model(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        _ = messages
        calls["count"] += 1
        tool_name = info.output_tools[0].name if info.output_tools else "final_result"
        if not info.output_tools:
            return ModelResponse(parts=[TextPart(content=organic_turn.model_dump_json())])
        return ModelResponse(parts=[ToolCallPart(tool_name=tool_name, args=organic_turn.model_dump(mode="json"))])

    monkeypatch.setattr(
        adapter_mod,
        "_construct_provider_model",
        lambda site, *, call_site, deps: FunctionModel(organic_opening_model),
    )

    store = InMemoryVectorStore()
    retrieval = RetrievalService(
        embeddings=LocalHashEmbeddings(),
        store=store,
        reranker=LexicalHybridReranker(),
    )
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        deps = TutorDeps(
            user_id="learner_organic_opening",
            session=session,
            beat=opening_beat,
            concept_graph=catalog.concept_graph,
            mastery={},
            mastery_store=MasteryRepository(db),
            retrieval=retrieval,
            callbacks=all_callbacks,
            declared_callback_ids=declared_ids,
            resurfaced_callback_ids=resurfaced_ids,
            active_concept_id=opening_beat.concept_id,
            user_action="start",
        )
        model_port = PydanticAIModelAdapter(config=ModelRoutingConfig.offline_defaults())
        execution = run_tutor_turn(deps=deps, user_prompt="Begin session", model_port=model_port)
    finally:
        db.close()

    assert calls["count"] == 1
    assert execution.retry_count == 0
    assert execution.call_record.first_attempt_valid is True


def test_classes_2_to_7_v1_beats_lessons_start_cleanly_without_beat1_validator(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Classes 2-7 v1_beats Lessons start cleanly with declared callbacks and <= 1 resurfaced overdue cue."""
    monkeypatch.setenv("DATABASE_URL", "sqlite:///:memory:")
    app = create_app()
    sample_sessions = (
        "session.2_01_statistics_101",
        "session.3_02_structure_of_business",
        "session.4_01_what_is_corporate_finance",
        "session.5_02_intrinsic_value_foundations",
        "session.6_02_understanding_risk_defining",
        "session.7_01_search_unifying_theory",
    )
    with TestClient(app) as client:
        _seed_weave_retrieval(app)
        user_id = "learner_v1_beats_regression"
        t_old = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
        t_now = t_old + timedelta(days=40)
        assert (
            client.put(
                "/api/curriculum/preferences", json={"unlock_all": True}, headers={"x-learner-id": user_id}
            ).status_code
            == 200
        )
        repo = MasteryRepository(app.state.db)
        for cid in ("concept.income_statement", "concept.balance_sheet", "concept.cash_flow_statement"):
            repo.record_lesson_evidence(
                user_id=user_id,
                concept_id=cid,
                target_level="working",
                kind="beat_check",
                source_id="session.1_02_income_statements",
                summary=f"Earlier Class 1 check on {cid}.",
                recorded_at=t_old,
            )
        app.state.lesson_service._clock = lambda: t_now

        for session_id in sample_sessions:
            res = client.post(
                f"/api/lesson/{session_id}/start",
                json={},
                headers={"x-learner-id": user_id},
            )
            assert res.status_code == 200, f"{session_id} failed: {res.text}"
            body = res.json()
            assert body["callbacks"], f"Expected declared callbacks on {session_id}"
            assert len(body["resurfaced_callbacks"]) <= 1, f"Expected <= 1 resurfaced cue on {session_id}"
            assert body["turns"] and body["turns"][0]["tutor_turn"]["say"]
