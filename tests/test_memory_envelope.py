"""Tests for Anchor Company / Decision Brief persistence and volatile cross-Class memory envelope (#93)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from core.domain import (
    AnchorCompanySelection,
    DecisionBrief,
    EvidencePill,
    LabSessionState,
    LabVerdict,
    Mastery,
    MisconceptionEntry,
    Paragraph,
    SourceRef,
    TrapOutcome,
    TutorTurn,
)
from core.loader import load_curriculum
from labs.ports import LabRepositoryPort
from persistence.db import Connection, Database
from persistence.migrator import apply_migrations
from persistence.seed import seed_baseline_rows


def _sample_brief(
    *,
    brief_id: str,
    user_id: str,
    lab_id: str,
    class_number: int,
    ticker: str = "COST",
    peer_ticker: str = "WMT",
    primary_call: str = "Membership fees generate durable operating cash margin",
    falsifier: str = "If renewal rates fall below 90% or fee revenue declines YoY",
    is_baseline_snapshot: bool = False,
    created_at: datetime | None = None,
) -> DecisionBrief:
    ts = created_at or datetime(2026, 11, 1, 10, 0, tzinfo=UTC)
    return DecisionBrief(
        brief_id=brief_id,
        user_id=user_id,
        lab_id=lab_id,
        class_number=class_number,
        ticker=ticker,
        peer_ticker=peer_ticker,
        verdict=LabVerdict(
            primary_call=primary_call,
            secondary_call="Inventory turns offset thin merchandise gross margins",
            is_baseline_snapshot=is_baseline_snapshot,
        ),
        evidence_pills=[
            EvidencePill(label="Operating margin", computed_path="/computed/operating_margin", formatted_value="3.7%"),
            EvidencePill(label="Cash conversion", computed_path="/computed/cash_conversion", formatted_value="112%"),
        ],
        falsifier=falsifier,
        trap_outcomes=[
            TrapOutcome(
                trap_id="trap.1_1_cost_margin",
                concept_id="concept.income_statement",
                severity="opinion_stress",
                status="clear",
                note="Distinguished membership fee profit pool from merchandise gross margin.",
            )
        ],
        revision_count=0,
        created_at=ts,
        updated_at=ts,
    )


def test_lab_repository_roundtrip_protocol_and_postgres_dialect() -> None:
    """LabRepository implements LabRepositoryPort across Anchor Company, Lab sessions, Briefs, and Postgres SQL."""
    from persistence.lab_repo import LabRepository

    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        repo = LabRepository(db)
        assert isinstance(repo, LabRepositoryPort)

        user_id = "learner_lab_repo"
        t0 = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
        t1 = t0 + timedelta(days=5)

        assert repo.get_anchor_company(user_id) is None
        first_anchor = repo.save_anchor_company(user_id=user_id, ticker="COST", now=t0)
        assert first_anchor.ticker == "COST"
        assert first_anchor.selected_at == t0
        assert first_anchor.updated_at == t0

        switched = repo.save_anchor_company(user_id=user_id, ticker="MSFT", now=t1)
        assert switched.ticker == "MSFT"
        assert switched.selected_at == t0
        assert switched.updated_at == t1
        loaded_anchor = repo.get_anchor_company(user_id)
        assert loaded_anchor == switched

        brief_1 = _sample_brief(
            brief_id="brief.cost_1_1",
            user_id=user_id,
            lab_id="lab.1_1_statement_detective",
            class_number=1,
            ticker="COST",
            created_at=t0,
        )
        brief_2 = _sample_brief(
            brief_id="brief.msft_1_2",
            user_id=user_id,
            lab_id="lab.1_2_cash_reality",
            class_number=1,
            ticker="MSFT",
            peer_ticker="ORCL",
            primary_call="Cloud backlog and free cash flow outpace GAAP depreciation drag",
            created_at=t1,
        )
        repo.save_decision_brief(brief_1)
        repo.save_decision_brief(brief_2)

        all_briefs = repo.list_decision_briefs(user_id=user_id)
        assert [b.brief_id for b in all_briefs] == ["brief.cost_1_1", "brief.msft_1_2"]
        msft_briefs = repo.list_decision_briefs(user_id=user_id, ticker="MSFT")
        assert [b.brief_id for b in msft_briefs] == ["brief.msft_1_2"]
        assert msft_briefs[0].evidence_pills[0].formatted_value == "3.7%"

        state = LabSessionState(
            user_id=user_id,
            lab_id="lab.1_2_cash_reality",
            anchor_ticker="MSFT",
            peer_ticker="ORCL",
            phase="defend",
            status="in_progress",
            visual_state={"selected_lines": ["revenue", "cfo"]},
            draft_brief=brief_2,
            updated_at=t1,
        )
        repo.save_lab_session(state)
        loaded_state = repo.get_lab_session(user_id=user_id, lab_id="lab.1_2_cash_reality")
        assert loaded_state == state

        repo.record_lab_completion(
            user_id=user_id,
            lab_id="lab.1_2_cash_reality",
            brief_id=brief_2.brief_id,
            completed_at=t1,
        )
        assert repo.list_completed_lab_ids(user_id=user_id) == {"lab.1_2_cash_reality"}

        # Postgres dialect placeholder adaptation check (? -> %s)
        recorded_sql: list[tuple[str, tuple[object, ...]]] = []

        class _FakePgCursor:
            description: tuple[tuple[str], ...] = ()
            rowcount = 1

            def execute(self, sql: str, params: tuple[object, ...]) -> None:
                recorded_sql.append((sql, params))

            def fetchone(self) -> None:
                return None

            def fetchall(self) -> list[object]:
                return []

        class _FakePgRaw:
            def cursor(self) -> _FakePgCursor:
                return _FakePgCursor()

        pg_conn = Connection(_FakePgRaw(), "postgres")
        repo.save_anchor_company(user_id="u_pg", ticker="COST", now=t0, connection=pg_conn)
        repo.save_decision_brief(brief_1.model_copy(update={"user_id": "u_pg"}), connection=pg_conn)
        repo.list_decision_briefs(user_id="u_pg", ticker="COST", connection=pg_conn)
        repo.record_lab_completion(
            user_id="u_pg",
            lab_id="lab.1_1_statement_detective",
            brief_id=brief_1.brief_id,
            completed_at=t0,
            connection=pg_conn,
        )
        assert recorded_sql
        for sql, params in recorded_sql:
            assert "?" not in sql, f"Unadapted SQLite placeholder in Postgres SQL: {sql}"
            assert sql.count("%s") == len(params), f"Placeholder/param mismatch: {sql} vs {params}"
    finally:
        db.close()


def test_volatile_memory_envelope_caps_overdue_misconceptions_and_anchor_brief_echo() -> None:
    """Volatile envelope caps overdue <= 1 (active-Class prereqs), active misconceptions <= 3 (in-scope), and Anchor carryover."""
    from agent.memory_envelope import assemble_memory_envelope, format_volatile_memory_envelope

    catalog = load_curriculum()
    graph = catalog.concept_graph
    now = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
    old = now - timedelta(days=45)

    session = catalog.get_session("session.4_13_hurdle_rates_weights_and_wacc")
    objectives = catalog.get_objectives(session.session_id)
    lesson = catalog.get_lesson(session.session_id)
    lesson_concepts = {cid for obj in objectives for cid in obj.concept_ids} | {b.concept_id for b in lesson.beats}
    in_scope = set(lesson_concepts)
    for cid in list(lesson_concepts):
        in_scope.update(graph.prerequisites_of(cid, recursive=True))

    class4_concepts = {c.concept_id for c in graph.all_concepts() if c.track_id == "track.4_corporate_finance"}
    class4_prereqs: set[str] = set()
    for cid in class4_concepts:
        class4_prereqs.update(graph.prerequisites_of(cid, recursive=True))

    track_numbers = {t.track_id: t.number for t in catalog.tracks}
    non_class4_prereq = next(
        c.concept_id
        for c in graph.all_concepts()
        if track_numbers[c.track_id] <= 3 and c.concept_id not in class4_prereqs
    )
    out_of_scope_concept = next(
        c.concept_id for c in graph.all_concepts() if track_numbers[c.track_id] >= 6 and c.concept_id not in in_scope
    )

    raw_mastery = {
        non_class4_prereq: Mastery(
            user_id="u_env",
            concept_id=non_class4_prereq,
            level="working",
            confidence=0.35,
            evidence_count=1,
            last_seen=now - timedelta(days=90),
            decay_due_at=now - timedelta(days=80),
        ),
        "concept.regression_and_beta": Mastery(
            user_id="u_env",
            concept_id="concept.regression_and_beta",
            level="solid",
            confidence=0.95,
            evidence_count=2,
            last_seen=old,
            decay_due_at=old + timedelta(days=21),
        ),
        "concept.balance_sheet": Mastery(
            user_id="u_env",
            concept_id="concept.balance_sheet",
            level="solid",
            confidence=0.95,
            evidence_count=2,
            last_seen=old,
            decay_due_at=old + timedelta(days=21),
        ),
    }

    scoped_list = sorted(in_scope)
    assert len(scoped_list) >= 5
    misconceptions = [
        MisconceptionEntry(
            misconception_id=f"misc.active_{idx}",
            user_id="u_env",
            concept_id=cid,
            source_kind="assessment_item",
            source_id=f"item.{idx}",
            summary=f"Mixed up concept detail #{idx} on {cid}.",
            state="active",
            created_at=now - timedelta(hours=10 - idx),
            updated_at=now - timedelta(hours=10 - idx),
        )
        for idx, cid in enumerate(scoped_list[:4])
    ]
    misconceptions.extend(
        [
            MisconceptionEntry(
                misconception_id="misc.out_of_scope",
                user_id="u_env",
                concept_id=out_of_scope_concept,
                source_kind="assessment_item",
                source_id="item.out",
                summary="Out of scope Class 6/7 misconception that must not appear.",
                state="active",
                created_at=now,
                updated_at=now,
            ),
            MisconceptionEntry(
                misconception_id="misc.reviewed_ignored",
                user_id="u_env",
                concept_id=scoped_list[4],
                source_kind="assessment_item",
                source_id="item.rev",
                summary="Already reviewed misconception must not inject.",
                state="reviewed",
                created_at=now,
                updated_at=now,
            ),
            MisconceptionEntry(
                misconception_id="misc.resolved_ignored",
                user_id="u_env",
                concept_id=scoped_list[0],
                source_kind="assessment_item",
                source_id="item.res",
                summary="Already resolved misconception must not inject.",
                state="resolved",
                created_at=now,
                updated_at=now,
                resolved_at=now,
            ),
        ]
    )

    anchor = AnchorCompanySelection(user_id="u_env", ticker="COST", selected_at=old, updated_at=old)
    brief_c1 = _sample_brief(
        brief_id="brief.cost_c1",
        user_id="u_env",
        lab_id="lab.1_2_cash_reality",
        class_number=1,
        ticker="COST",
        peer_ticker="WMT",
        primary_call="Membership fees | $4.8B | sustain cash flow",
        falsifier="Renewal rate drops below 90% | table row |",
        created_at=old,
    )
    brief_c3 = _sample_brief(
        brief_id="brief.cost_c3",
        user_id="u_env",
        lab_id="lab.3_1_debt_cost",
        class_number=3,
        ticker="COST",
        peer_ticker="WMT",
        primary_call="Low leverage keeps cost of debt close to Treasury yields",
        falsifier="Interest coverage falls below 10x after debt-funded buybacks",
        created_at=old + timedelta(days=10),
    )
    brief_other_ticker = _sample_brief(
        brief_id="brief.msft_c1",
        user_id="u_env",
        lab_id="lab.1_1_statement_detective",
        class_number=1,
        ticker="MSFT",
        peer_ticker="ORCL",
        created_at=old + timedelta(days=5),
    )

    lesson_env = assemble_memory_envelope(
        catalog=catalog,
        session=session,
        raw_mastery=raw_mastery,
        misconceptions=misconceptions,
        anchor_company=anchor,
        decision_briefs=[brief_c1, brief_c3, brief_other_ticker],
        now=now,
        mode="lesson",
        active_concept_id=lesson.beats[0].concept_id,
    )

    assert len(lesson_env.overdue_callbacks) == 1
    assert lesson_env.overdue_callbacks[0].concept_id in class4_prereqs
    assert lesson_env.overdue_callbacks[0].concept_id != non_class4_prereq

    assert len(lesson_env.misconception_cues) == 3
    assert all(cue.concept_id in in_scope for cue in lesson_env.misconception_cues)
    assert all(cue.misconception_id != "misc.out_of_scope" for cue in lesson_env.misconception_cues)
    assert all(cue.misconception_id != "misc.reviewed_ignored" for cue in lesson_env.misconception_cues)
    assert all(cue.misconception_id != "misc.resolved_ignored" for cue in lesson_env.misconception_cues)

    assert lesson_env.anchor_brief_echo is not None
    assert "\n" not in lesson_env.anchor_brief_echo
    assert "\r" not in lesson_env.anchor_brief_echo
    assert "|" not in lesson_env.anchor_brief_echo
    assert len(lesson_env.anchor_brief_echo) <= 340
    assert "COST" in lesson_env.anchor_brief_echo
    assert "MSFT" not in lesson_env.anchor_brief_echo
    assert lesson_env.lab_brief_digests == []

    formatted_lesson = format_volatile_memory_envelope(lesson_env)
    assert "<volatile_memory_envelope>" in formatted_lesson
    assert "Anchor Brief Echo:" in formatted_lesson
    assert "Out of scope Class 6/7 misconception" not in formatted_lesson

    # Class 1 Lessons never inject a cross-Class Anchor Brief Echo
    c1_session = catalog.get_session("session.1_02_income_statements")
    c1_env = assemble_memory_envelope(
        catalog=catalog,
        session=c1_session,
        raw_mastery=raw_mastery,
        misconceptions=misconceptions,
        anchor_company=anchor,
        decision_briefs=[brief_c1, brief_c3],
        now=now,
        mode="lesson",
    )
    assert c1_env.anchor_brief_echo is None

    # Lab mode carries compact prior Decision Brief digests for active Anchor Company only (no single-line echo)
    lab_env = assemble_memory_envelope(
        catalog=catalog,
        session=session,
        raw_mastery=raw_mastery,
        misconceptions=misconceptions,
        anchor_company=anchor,
        decision_briefs=[brief_c1, brief_c3, brief_other_ticker],
        now=now,
        mode="lab",
    )
    assert lab_env.anchor_brief_echo is None
    assert [d.brief_id for d in lab_env.lab_brief_digests] == ["brief.cost_c1", "brief.cost_c3"]
    assert all("|" not in d.primary_call and "|" not in d.falsifier for d in lab_env.lab_brief_digests)
    formatted_lab = format_volatile_memory_envelope(lab_env)
    assert "Prior Anchor Decision Briefs" in formatted_lab
    assert "brief.cost_c1" not in formatted_lab or "COST" in formatted_lab
    assert "MSFT" not in formatted_lab


def test_volatile_envelope_keeps_system_prompt_static_and_injects_into_trailing_user_prompt(
    monkeypatch: object,
) -> None:
    """System prompt instructions stay byte-identical across memory states; volatile cues live only in trailing user prompt."""
    import pytest
    from pydantic_ai.messages import ModelMessage, ModelRequest, ModelResponse, ToolCallPart, UserPromptPart
    from pydantic_ai.models.function import AgentInfo, FunctionModel

    import agent.adapters.pydantic_ai_adapter as adapter_mod
    from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
    from agent.history import finalize_turn_persistence, prepare_planned_turn_deps
    from agent.ports import ModelRoutingConfig
    from agent.tutor import run_tutor_turn
    from agent.tutor_types import PlannedTurn
    from core.domain import LessonProgress
    from persistence.lab_repo import LabRepository
    from persistence.lessons import list_lesson_turns
    from persistence.mastery_repo import MasteryRepository
    from persistence.misconception_repo import MisconceptionRepository
    from retrieval.adapters.local_embeddings import LocalHashEmbeddings
    from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
    from retrieval.service import RetrievalService

    assert isinstance(monkeypatch, pytest.MonkeyPatch)
    catalog = load_curriculum()
    session = catalog.get_session("session.4_13_hurdle_rates_weights_and_wacc")
    lesson = catalog.get_lesson(session.session_id)
    beat = lesson.beats[0]
    now = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
    old = now - timedelta(days=40)

    captured: list[tuple[str | None, str]] = []

    def _capture_model(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        trailing_prompt = ""
        for msg in reversed(messages):
            if isinstance(msg, ModelRequest):
                for part in msg.parts:
                    if isinstance(part, UserPromptPart) and isinstance(part.content, str):
                        trailing_prompt = part.content
                        break
                if trailing_prompt:
                    break
        captured.append((info.instructions, trailing_prompt))
        tool_name = info.output_tools[0].name if info.output_tools else "final_result"
        turn = TutorTurn(
            say=[
                Paragraph(
                    text="Market weights blend the cost of equity and after-tax debt into one hurdle rate.",
                    terms=[beat.concept_id],
                )
            ],
            mount=[],
            check=None,
            advance=False,
            cited=[
                SourceRef(
                    chunk_id="chunk.static_test",
                    source_id="src.corp_fin",
                    source_kind="slide",
                    locator="Corporate Finance · Slide 1",
                    title="Slide · Corporate Finance · Slide 1",
                )
            ],
        )
        return ModelResponse(parts=[ToolCallPart(tool_name=tool_name, args=turn.model_dump(mode="json"))])

    monkeypatch.setattr(
        adapter_mod,
        "_construct_provider_model",
        lambda site, *, call_site, deps: FunctionModel(_capture_model),
    )

    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        mastery_repo = MasteryRepository(db)
        misc_repo = MisconceptionRepository(db)
        lab_repo = LabRepository(db)
        retrieval = RetrievalService(
            embeddings=LocalHashEmbeddings(),
            store=InMemoryVectorStore(),
            reranker=LexicalHybridReranker(),
            db=db,
        )
        model_port = PydanticAIModelAdapter(config=ModelRoutingConfig.offline_defaults(), db=db)

        def _plan_for(user_id: str, *, check_passed: bool | None = None) -> PlannedTurn:
            return PlannedTurn(
                beat=beat,
                progress=LessonProgress(
                    user_id=user_id,
                    session_id=session.session_id,
                    current_beat_id=beat.beat_id,
                    completed_beat_ids=[],
                    widget_states={},
                    updated_at=now,
                ),
                active_concept_id=beat.concept_id,
                user_message="How do weights work in WACC?",
                check_passed=check_passed,
            )

        # Learner A: clean slate (no mastery, no misconceptions, no Anchor Company)
        deps_a, prompt_a, hist_a = prepare_planned_turn_deps(
            db,
            catalog=catalog,
            retrieval=retrieval,
            mastery_repo=mastery_repo,
            now=now,
            user_id="learner_clean",
            session=session,
            action="message",
            plan=_plan_for("learner_clean"),
            total_beats=len(lesson.beats),
        )
        run_tutor_turn(deps=deps_a, user_prompt=prompt_a, model_port=model_port, message_history=hist_a)

        # Learner B: rich cross-Class memory (overdue prereq, active misconceptions, Anchor Company COST Class 1 brief)
        user_b = "learner_rich_memory"
        mastery_repo.record_lesson_evidence(
            user_id=user_b,
            concept_id="concept.regression_and_beta",
            target_level="working",
            kind="beat_check",
            source_id="session.2_01_stats",
            summary="Demonstrated beta regression check earlier.",
            recorded_at=old,
        )
        misc_entry = misc_repo.record_misconception(
            user_id=user_b,
            concept_id=beat.concept_id,
            source_kind="assessment_item",
            source_id="item.wacc_weights",
            summary="Used book equity value instead of market capitalization for WACC weights.",
            recorded_at=now - timedelta(hours=2),
        )
        lab_repo.save_anchor_company(user_id=user_b, ticker="COST", now=old)
        lab_repo.save_decision_brief(
            _sample_brief(
                brief_id="brief.cost_c1_live",
                user_id=user_b,
                lab_id="lab.1_2_cash_reality",
                class_number=1,
                ticker="COST",
                peer_ticker="WMT",
                created_at=old,
            )
        )

        plan_b = _plan_for(user_b, check_passed=True)
        deps_b, prompt_b, hist_b = prepare_planned_turn_deps(
            db,
            catalog=catalog,
            retrieval=retrieval,
            mastery_repo=mastery_repo,
            now=now,
            user_id=user_b,
            session=session,
            action="answer_check",
            plan=_plan_for(user_b),
            total_beats=len(lesson.beats),
        )
        # Re-run with action="message" to compare byte-identical static instructions against Learner A
        deps_b_msg, prompt_b_msg, hist_b_msg = prepare_planned_turn_deps(
            db,
            catalog=catalog,
            retrieval=retrieval,
            mastery_repo=mastery_repo,
            now=now,
            user_id=user_b,
            session=session,
            action="message",
            plan=_plan_for(user_b),
            total_beats=len(lesson.beats),
        )
        exec_b = run_tutor_turn(
            deps=deps_b_msg, user_prompt=prompt_b_msg, model_port=model_port, message_history=hist_b_msg
        )

        assert len(captured) == 2
        instructions_a, trailing_a = captured[0]
        instructions_b, trailing_b = captured[1]
        assert instructions_a == instructions_b, "Static system prompt must not change across volatile memory states!"
        assert "<volatile_memory_envelope>" not in (instructions_b or "")
        assert "COST" not in (instructions_b or "")
        assert "book equity value" not in (instructions_b or "")

        assert "<volatile_memory_envelope>" not in trailing_a
        assert "<volatile_memory_envelope>" in trailing_b
        assert "concept.regression_and_beta" in trailing_b
        assert "book equity value instead of market capitalization" in trailing_b
        assert "Anchor Brief Echo:" in trailing_b
        assert "COST" in trailing_b

        # Finalizing a turn with a verified in-Lesson check persists clean user_message (no envelope)
        # AND advances active misconception on the checked concept to 'reviewed' (never 'resolved').
        finalize_turn_persistence(
            db,
            catalog=catalog,
            mastery_repo=mastery_repo,
            now=now,
            user_id=user_b,
            session=session,
            lesson=lesson,
            action="answer_check",
            plan=plan_b,
            execution=exec_b,
        )
        turns = list_lesson_turns(db, user_id=user_b, session_id=session.session_id)
        assert len(turns) == 1
        assert turns[0].user_message == "How do weights work in WACC?"
        assert "<volatile_memory_envelope>" not in turns[0].user_message

        updated_misc = misc_repo.get_misconception(misc_entry.misconception_id)
        assert updated_misc is not None
        assert updated_misc.state == "reviewed"
        assert updated_misc.resolved_at is None
        _ = (deps_b, prompt_b, hist_b)
    finally:
        db.close()
