"""Phase 5 tests for cross-track callback weave enforcement and decayed-concept resurfacing in lessons (§3, §5.2, §9.3)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

import agent.adapters.pydantic_ai_adapter as adapter_mod
from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.ports import ModelRoutingConfig
from agent.tutor import TutorDeps, run_tutor_turn
from agent.weave import resolve_lesson_weave, validate_callback_weave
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
        assert "across classes" in combined_text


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
        assert "concept.income_statement" in resurfaced_ids

        opening_turn = body["turns"][0]["tutor_turn"]
        combined_text = " ".join(p["text"].lower() for p in opening_turn["say"])
        all_terms = {cid for p in opening_turn["say"] for cid in p["terms"]}
        assert "income statement" in combined_text
        assert "concept.income_statement" in all_terms


def test_tutor_output_validator_retries_when_model_omits_cross_track_callbacks(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """_validate_tutor_turn triggers ModelRetry if an opening turn skips required cross-track callbacks (§3, §5.4)."""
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

    # Direct unit verification of validate_callback_weave
    missing_turn = TutorTurn(
        say=[Paragraph(text="Let us wrap up valuation directly.", terms=["concept.narrative_and_numbers"])],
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
    errors = validate_callback_weave(
        session=session,
        beat=opening_beat,
        user_action="start",
        active_remediation=None,
        callbacks=all_callbacks,
        declared_ids=declared_ids,
        resurfaced_ids=resurfaced_ids,
        output=missing_turn,
    )
    assert errors, "Expected weave validation error when opening turn omits cross-track callbacks"

    # End-to-end Pydantic AI FunctionModel proving ModelRetry fires on attempt 1 and succeeds on attempt 2
    calls = {"count": 0}

    def flaky_weave_model(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        calls["count"] += 1
        tool_name = info.output_tools[0].name if info.output_tools else "final_result"
        if calls["count"] == 1:
            payload = missing_turn.model_dump(mode="json")
            return ModelResponse(parts=[ToolCallPart(tool_name=tool_name, args=payload)])
        # Attempt 2 satisfies the retry feedback by weaving Track 1 & Track 3 callbacks explicitly in prose & terms
        woven_turn = TutorTurn(
            say=[
                Paragraph(
                    text=(
                        "Before closing valuation, tie back across tracks: the Balance Sheet anchors capital invested, "
                        "and Cost of Equity sets the equity hurdle rate for narrative and numbers."
                    ),
                    terms=[
                        "concept.balance_sheet",
                        "concept.cost_of_equity",
                        "concept.narrative_and_numbers",
                    ],
                )
            ],
            mount=[],
            check=opening_beat.check,
            advance=False,
            cited=missing_turn.cited,
        )
        if not info.output_tools:
            return ModelResponse(parts=[TextPart(content=woven_turn.model_dump_json())])
        return ModelResponse(parts=[ToolCallPart(tool_name=tool_name, args=woven_turn.model_dump(mode="json"))])

    monkeypatch.setattr(
        adapter_mod,
        "_construct_provider_model",
        lambda site, *, call_site, deps: FunctionModel(flaky_weave_model),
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
            user_id="learner_retry_weave",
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

    assert calls["count"] == 2
    assert execution.retry_count >= 1
    assert execution.call_record.first_attempt_valid is False
    assert "concept.balance_sheet" in execution.turn.say[0].terms
    assert "concept.cost_of_equity" in execution.turn.say[0].terms
