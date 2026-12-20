"""TDD tests for Tutor v3 static-prefix caching, 5 strict tools, adaptive brevity, and SSE A2UI visuals (#95)."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from pydantic_ai import ModelRetry
from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

from agent.adapters.event_stream import extract_visual_payload, plain_tool_status
from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.ladder_planner import build_rung_beat
from agent.ports import ModelExecutionError
from agent.prefetch import PrefetchedTurnContext, format_v3_prefetched_excerpts, prefetch_turn_context
from agent.tools import RetrievedExcerpt, RetrieveSourceResult, WidgetStateSummary
from agent.tutor_types import TutorDeps
from agent.tutor_validation import validate_tutor_reply
from agent.visual_tools import ClinicScenarioScene, PatchVisualRequest, tool_patch_visual, tool_show_scene
from core.dag import ConceptGraph
from core.domain import (
    Chunk,
    DataModelEntry,
    Hit,
    LadderRung,
    LearningGoal,
    Lesson,
    Mastery,
    Paragraph,
    PracticeQuestion,
    Query,
    RemediationPath,
    RemediationStep,
    Session,
    SourceRef,
    TutorReply,
)
from core.loader import load_curriculum


class _DummyMasteryStore:
    def get_mastery(self, user_id: str) -> dict[str, Mastery]:
        del user_id
        return {}

    def record_lesson_evidence(self, **kwargs: object) -> Mastery:
        return Mastery(user_id=str(kwargs["user_id"]), concept_id=str(kwargs["concept_id"]), level="working")


class _DummyRetrieval:
    def __init__(self, hits: list[Hit] | None = None) -> None:
        self._hits = hits or []
        self.queries: list[Query] = []

    def search(self, query: Query) -> list[Hit]:
        self.queries.append(query)
        return list(self._hits)


def _fixture_graph_session_lesson() -> tuple[ConceptGraph, Session, Lesson]:
    catalog = load_curriculum()
    session = Session(
        session_id="session.1_02_income_statements",
        module_id="module.1_foundations",
        track_id="track.1_accounting",
        order=3,
        title="Income Statements",
        summary="Measure operating profitability across a period.",
        lesson_id="lesson.1_02_income_statements",
        objective_ids=["obj.1_02_income_statements"],
        callbacks=[],
        has_test=True,
    )
    lesson = Lesson(
        lesson_id="lesson.1_02_income_statements",
        session_id=session.session_id,
        pedagogy_version="v2_ladder",
        beats=[],
        rungs=[
            LadderRung(
                rung=1,
                title="Clinic Month-1 P&L",
                guiding_question="How can the clinic show profit before insurance cash arrives?",
                summary="Intuitive clinic billing vs cash timing.",
                concept_ids=["concept.accrual_vs_cash"],
                starter_macro="clinic_scenario",
            ),
            LadderRung(
                rung=2,
                title="Operating Profit vs EBITDA",
                guiding_question="Why do analysts check both operating profit and EBITDA?",
                summary="Walk through revenue, variable costs, fixed costs, and depreciation.",
                concept_ids=["concept.operating_income_ebit"],
                starter_macro="accrual_vs_cash",
            ),
            LadderRung(
                rung=3,
                title="Coca-Cola FY2019 Income Statement",
                guiding_question="How does the same P&L logic appear in Coca-Cola's filing?",
                summary="Read Coca-Cola's FY2019 income statement lines.",
                concept_ids=["concept.ebitda"],
                starter_macro="three_statements",
            ),
        ],
        learning_goals=[
            LearningGoal(
                goal_id="goal.1_02.accrual",
                objective_id="obj.1_02_income_statements",
                concept_id="concept.accrual_vs_cash",
                statement="Explain why accrual profit differs from cash collected.",
                evidence_hint="Connects earned revenue to accounts receivable vs cash.",
            ),
            LearningGoal(
                goal_id="goal.1_02.ebitda",
                objective_id="obj.1_02_income_statements",
                concept_id="concept.ebitda",
                statement="Distinguish operating profit from EBITDA.",
                evidence_hint="Identifies depreciation as the bridge between EBIT and EBITDA.",
            ),
        ],
        optional_practice=[
            PracticeQuestion(
                practice_id="prac.1_02.1",
                concept_id="concept.accrual_vs_cash",
                prompt="A bakery delivers a $900 cake on credit. How much revenue is recorded today?",
                expected_idea="$900 revenue is recorded when delivered; cash rises later.",
            )
        ],
    )
    return catalog.concept_graph, session, lesson


def _make_deps(
    *,
    pedagogy_version: str = "v2_ladder",
    active_rung: int = 1,
    ladder_phase: str = "rung",
    user_action: str = "start",
    user_message: str = "",
    goal_evidence: dict[str, str] | None = None,
    visual_state: dict[str, object] | None = None,
    prefetched: PrefetchedTurnContext | None = None,
    active_remediation: RemediationPath | None = None,
    needs_reassembly: bool = False,
    use_deep_tutor: bool = False,
    ladder_command: str | None = None,
    mastery: dict[str, Mastery] | None = None,
) -> TutorDeps:
    graph, session, lesson = _fixture_graph_session_lesson()
    store = _DummyMasteryStore()
    beat = build_rung_beat(lesson, active_rung)  # type: ignore[arg-type]
    return TutorDeps(
        user_id="user.local",
        session=session,
        beat=beat,
        lesson=lesson,
        pedagogy_version=pedagogy_version,  # type: ignore[arg-type]
        active_rung=active_rung,  # type: ignore[arg-type]
        ladder_phase=ladder_phase,  # type: ignore[arg-type]
        ladder_command=ladder_command,  # type: ignore[arg-type]
        mastery=mastery or {},
        retrieval=_DummyRetrieval(),
        concept_graph=graph,
        mastery_store=store,
        active_concept_id=beat.concept_id,
        user_action=user_action,
        user_message=user_message,
        goal_evidence=goal_evidence or {"goal.1_02.accrual": "not_yet", "goal.1_02.ebitda": "not_yet"},  # type: ignore[arg-type]
        visual_state=visual_state or {},
        prefetched=prefetched,
        active_remediation=active_remediation,
        needs_reassembly=needs_reassembly,
        use_deep_tutor=use_deep_tutor,
    )


def test_tutor_v3_registers_exact_five_strict_tools_and_no_legacy_tools() -> None:
    from agent.tutor_v3 import PROMPT_V3_VERSION, load_tutor_v3_prompt, tutor_v3_agent

    assert PROMPT_V3_VERSION == "tutor_v3"
    prompt_text = load_tutor_v3_prompt()
    assert "plain language" in prompt_text.lower()
    assert "abstraction ladder" in prompt_text.lower()

    tools = tutor_v3_agent._function_toolset.tools
    assert set(tools.keys()) == {
        "show_scene",
        "compose_visual",
        "patch_visual",
        "compute_finance",
        "retrieve_source",
    }
    for forbidden in ("mount_widget", "read_widget_state", "get_mastery", "record_evidence"):
        assert forbidden not in tools
    for name, tool in tools.items():
        assert tool.strict is True, f"Tool {name!r} must set strict=True"


def test_tutor_v3_static_prefix_is_byte_identical_across_turns_and_volatile_state_in_user_prompt() -> None:
    from agent.tutor_v3 import build_v3_static_instructions, build_v3_user_turn_prompt

    ref = SourceRef(
        chunk_id="chunk.acc_01",
        source_id="src.acc_01",
        source_kind="slide",
        locator="slide 2",
        title="Slide · slide 2",
    )
    pref1 = PrefetchedTurnContext(
        query="accrual accounting",
        retrieve_result=RetrieveSourceResult(
            found=True,
            hits=[
                RetrievedExcerpt(
                    source_ref=ref,
                    concept_ids=["concept.accrual_vs_cash"],
                    difficulty=1,
                    score=0.92,
                    text="UNIQUE_RAG_TURN_1_TOKEN revenue earned before cash arrives.",
                )
            ],
            source_refs=[ref],
            guidance="Cite source.",
        ),
        widget_summary=WidgetStateSummary(),
    )
    pref2 = PrefetchedTurnContext(
        query="operating profit vs ebitda",
        retrieve_result=RetrieveSourceResult(
            found=True,
            hits=[
                RetrievedExcerpt(
                    source_ref=ref,
                    concept_ids=["concept.operating_income_ebit"],
                    difficulty=2,
                    score=0.89,
                    text="UNIQUE_RAG_TURN_2_TOKEN operating profit subtracts depreciation.",
                )
            ],
            source_refs=[ref],
            guidance="Cite source.",
        ),
        widget_summary=WidgetStateSummary(),
    )

    deps_t1 = _make_deps(
        active_rung=1,
        ladder_phase="rung",
        user_action="start",
        visual_state={
            "active_surface": {"title": "Clinic", "data_model": [{"path": "/inputs/cash_sales", "value": 75000}]}
        },
        prefetched=pref1,
    )
    deps_t2 = _make_deps(
        active_rung=2,
        ladder_phase="rung",
        user_action="message",
        user_message="Why did cash fall when I increased equipment to 99999?",
        goal_evidence={"goal.1_02.accrual": "verified", "goal.1_02.ebitda": "not_yet"},
        visual_state={
            "active_surface": {
                "title": "Accrual",
                "data_model": [{"path": "/inputs/upfront_equipment", "value": 99999}],
            }
        },
        prefetched=pref2,
        mastery={
            "concept.accrual_vs_cash": Mastery(
                user_id="user.local", concept_id="concept.accrual_vs_cash", level="working"
            )
        },
    )
    deps_t3 = _make_deps(
        active_rung=3,
        ladder_phase="wrap_up",
        user_action="continue",
        goal_evidence={"goal.1_02.accrual": "verified", "goal.1_02.ebitda": "verified"},
    )

    static1 = build_v3_static_instructions(deps_t1)
    static2 = build_v3_static_instructions(deps_t2)
    static3 = build_v3_static_instructions(deps_t3)
    assert static1 == static2 == static3

    # Static prefix includes syllabus card (all 3 rungs + learning goals) and ZERO volatile turn state
    assert "Clinic Month-1 P&L" in static1
    assert "Coca-Cola FY2019 Income Statement" in static1
    assert "goal.1_02.accrual" in static1
    assert "UNIQUE_RAG_TURN_1_TOKEN" not in static1
    assert "UNIQUE_RAG_TURN_2_TOKEN" not in static1
    assert "99999" not in static1

    # Volatile turn state + RAG + memory envelope sit strictly in the trailing user message
    user_prompt = build_v3_user_turn_prompt(
        deps_t2,
        memory_envelope_block="<volatile_memory_envelope>\nAnchor: Costco\n</volatile_memory_envelope>",
    )
    assert "<volatile_turn_state>" in user_prompt
    assert "Active Rung: 2" in user_prompt
    assert "99999" in user_prompt
    assert "<volatile_rag_excerpts>" in user_prompt
    assert "UNIQUE_RAG_TURN_2_TOKEN" in user_prompt
    assert "<volatile_memory_envelope>" in user_prompt
    assert "Anchor: Costco" in user_prompt
    assert "Why did cash fall when I increased equipment to 99999?" in user_prompt


def test_adaptive_brevity_retires_fixed_word_caps_for_v2_ladder_while_preserving_v1_beats() -> None:
    # 185-word 3-paragraph normal explanation should PASS on v2_ladder (retired 120-word cap)
    long_p = " ".join(["revenue"] * 60) + "."
    reply = TutorReply(say=[Paragraph(text=long_p), Paragraph(text=long_p), Paragraph(text=long_p)])
    v2_deps = _make_deps(pedagogy_version="v2_ladder", user_action="message", user_message="How does accrual work?")
    validated = validate_tutor_reply(v2_deps, reply, final_attempt=False)
    assert len(validated.say) == 3

    # 280-word 4-paragraph explanation on confused / Dig deeper also PASSES on v2_ladder
    deeper = TutorReply(say=[Paragraph(text=long_p) for _ in range(4)])
    v2_deep = _make_deps(
        pedagogy_version="v2_ladder",
        user_action="confused",
        user_message="I still don't get why profit is positive while cash is negative",
        use_deep_tutor=True,
    )
    assert len(validate_tutor_reply(v2_deep, deeper, final_attempt=False).say) == 4

    # Inline plain-language scrubbing still cleans internal words without ModelRetry
    leaky = TutorReply(say=[Paragraph(text="Let me call mount_widget and check chunk_id for your clinic profit.")])
    cleaned = validate_tutor_reply(v2_deps, leaky, final_attempt=False)
    assert "mount_widget" not in cleaned.say[0].text
    assert "chunk_id" not in cleaned.say[0].text

    # Mandatory reassembly still raises ModelRetry when target concept name is omitted
    rem = RemediationPath(
        path_id="rem.1",
        user_id="user.local",
        session_id="session.1_02_income_statements",
        target_concept_id="concept.operating_income_ebit",
        frontier_concept_id="concept.accrual_vs_cash",
        steps=[
            RemediationStep(concept_id="concept.accrual_vs_cash", demonstrated=True),
            RemediationStep(concept_id="concept.operating_income_ebit", demonstrated=False),
        ],
        created_at=datetime.now(UTC),
    )
    v2_reassembly = _make_deps(
        pedagogy_version="v2_ladder",
        active_remediation=rem,
        needs_reassembly=True,
        user_action="answer_check",
    )
    with pytest.raises(ModelRetry, match="Reassembly"):
        validate_tutor_reply(
            v2_reassembly,
            TutorReply(say=[Paragraph(text="Great job on accrual accounting.")]),
            final_attempt=False,
        )

    # Legacy v1_beats STILL enforces the 120-word follow-up cap
    v1_deps = _make_deps(pedagogy_version="v1_beats", user_action="message", user_message="Explain revenue.")
    with pytest.raises(ModelRetry, match="too long"):
        validate_tutor_reply(v1_deps, reply, final_attempt=False)


def test_prefetch_v3_caps_rag_excerpts_at_950_chars_and_excludes_lab_guide() -> None:
    graph, session, lesson = _fixture_graph_session_lesson()
    huge_text = "Damodaran accrual accounting explanation " * 40
    hits = [
        Hit(
            chunk=Chunk(
                chunk_id=f"chunk.acc_{idx}",
                source_id="src.acc_01",
                source_kind="lecture",
                track_id="track.1_accounting",
                module_id="module.1_foundations",
                session_id=session.session_id,
                concept_ids=["concept.accrual_vs_cash"],
                locator=f"slide {idx}",
                difficulty=1,
                text=huge_text,
                text_for_embedding=huge_text,
            ),
            score=0.9 - idx * 0.05,
            stage="rerank",
        )
        for idx in range(1, 4)
    ]
    retrieval = _DummyRetrieval(hits)
    beat = build_rung_beat(lesson, 1)
    pref = prefetch_turn_context(
        retrieval=retrieval,
        session=session,
        beat=beat,
        concept_graph=graph,
        active_concept_id="concept.accrual_vs_cash",
        max_difficulty=1,
        user_action="start",
        user_message="",
        active_remediation=None,
        widget_states={},
        recent_widget_events=[],
        exclude_lab_guide=True,
    )
    assert retrieval.queries[0].source_kinds == ["lecture", "slide", "sheet", "post"]
    assert "lab_guide" not in (retrieval.queries[0].source_kinds or [])

    compact = format_v3_prefetched_excerpts(pref, max_chars=950)
    assert "chunk.acc_1" in compact
    assert "chunk.acc_2" in compact
    assert "chunk.acc_3" in compact
    excerpt_lines = [ln for ln in compact.splitlines() if ln.startswith("- [chunk.acc_")]
    assert len(excerpt_lines) == 3
    for ln in excerpt_lines:
        body = ln.split("] ", 1)[1]
        assert len(body) <= 950


def test_v3_user_turn_prompt_includes_immediate_visual_context_and_review_handoff() -> None:
    from agent.tutor_types import TurnVisualContext
    from agent.tutor_v3 import build_v3_user_turn_prompt

    deps = _make_deps(active_rung=2)
    deps.visual_context = TurnVisualContext.model_validate(
        {
            "surface_id": "surf.accrual_vs_cash",
            "sendDataModel": True,
            "changed_inputs": {"/inputs/collection_lag_quarters": 2, "/inputs/view_mode": "waterfall"},
            "action_name": "slider_change",
        }
    )
    deps.review_handoff = True
    assert deps.visual_context.send_data_model is True

    prompt = build_v3_user_turn_prompt(deps)
    assert "Changed Visual Inputs (surf.accrual_vs_cash):" in prompt
    assert "/inputs/collection_lag_quarters=2" in prompt
    assert "Visual Action Triggered: slider_change" in prompt
    assert "Review with Tutor Focus:" in prompt


def test_tutor_v3_usage_limits_and_a2ui_sse_event_mapping(monkeypatch: pytest.MonkeyPatch) -> None:
    from agent.tutor_v3 import run_tutor_v3_turn

    # 1. Plain-English tool status copy & A2UI visual payload extraction
    for tool_name in ("show_scene", "compose_visual", "patch_visual"):
        status = plain_tool_status(tool_name)
        assert tool_name not in status
        assert len(status) > 5

    scene_res = tool_show_scene(ClinicScenarioScene())
    scene_payload = extract_visual_payload("show_scene", scene_res)
    assert scene_payload is not None
    assert scene_payload["surface_id"] == scene_res.surface_id
    assert len(scene_payload["envelopes"]) >= 2

    patch_res = tool_patch_visual(
        PatchVisualRequest(
            surface_id=scene_res.surface_id,
            entries=[DataModelEntry(path="/annotations/tutor_note", value="Watch cash vs billing.")],
        ),
        active_snapshot=scene_res.snapshot,
    )
    patch_payload = extract_visual_payload("patch_visual", patch_res)
    assert patch_payload is not None
    assert patch_payload["surface_id"] == scene_res.surface_id
    assert patch_payload["envelopes"][0]["kind"] == "updateDataModel"

    # 2. UsageLimits(request_limit=4) halts runaway tool-calling loop in tutor_v3_agent
    call_count = 0

    def _runaway_loop(_messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        nonlocal call_count
        call_count += 1
        return ModelResponse(
            parts=[
                ToolCallPart(
                    tool_name="compute_finance",
                    args={
                        "request": {
                            "operation": "present_value",
                            "future_cash_flow": 110.0,
                            "discount_rate_pct": 10.0,
                            "years": 1.0,
                        }
                    },
                    tool_call_id=f"call_{call_count}",
                )
            ]
        )

    monkeypatch.setattr(
        "agent.adapters.pydantic_ai_adapter._construct_provider_model",
        lambda *_args, **_kwargs: FunctionModel(_runaway_loop),
    )
    adapter = PydanticAIModelAdapter()
    deps = _make_deps()
    with pytest.raises(ModelExecutionError):
        run_tutor_v3_turn(deps=deps, user_prompt="Help", model_port=adapter)
    assert call_count <= 4


def test_configure_v3_deps_and_prompt_pre_populates_active_visual_and_computed_idempotently(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from agent.ladder_persistence import configure_v3_deps_and_prompt
    from agent.memory_envelope import VolatileMemoryEnvelope
    from agent.tutor_types import PlannedTurn
    from agent.tutor_v3 import build_pre_prose_visual_payload, build_v3_static_instructions
    from core.domain import LessonProgress

    graph, session, lesson = _fixture_graph_session_lesson()
    deps = _make_deps(active_rung=1, user_action="start")
    progress = LessonProgress(
        user_id="user.local",
        session_id=session.session_id,
        current_beat_id=deps.beat.beat_id,
        completed_beat_ids=[],
        widget_states={},
        active_rung=1,
        updated_at=datetime.now(UTC),
    )
    plan = PlannedTurn(
        beat=deps.beat,
        progress=progress,
        active_concept_id=deps.active_concept_id,
        active_rung=1,
        ladder_phase="rung",
    )
    envelope = VolatileMemoryEnvelope()

    configured, prompt = configure_v3_deps_and_prompt(deps, lesson=lesson, plan=plan, memory_envelope=envelope)
    assert configured.active_visual_snapshot is not None
    assert configured.pre_prose_visual_payload is not None
    assert "surf.clinic_scenario" in prompt
    assert "Active Visual Computed:" in prompt
    assert "/computed/investing_cash_flow" in prompt
    assert "Active Visual Takeaway:" in prompt
    assert "Active Visual Inputs: None" not in prompt

    # Subsequent build_pre_prose_visual_payload calls must reuse cached payload without re-resolving
    def _fail_recompute(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("resolve_step_opening_visual must not run twice for the same turn")

    monkeypatch.setattr("agent.tutor_v3.resolve_step_opening_visual", _fail_recompute)
    cached = build_pre_prose_visual_payload(configured)
    assert cached is configured.pre_prose_visual_payload

    # Static prefix remains byte-identical across rungs with tool-restraint guidance
    deps_r2 = _make_deps(active_rung=2, user_action="continue")
    static_1 = build_v3_static_instructions(configured)
    static_2 = build_v3_static_instructions(deps_r2)
    assert static_1 == static_2
    assert "0 tool calls" in static_1
    assert graph.get(deps.active_concept_id).concept_id == deps.active_concept_id


def test_v2_prompt_cache_replays_verbatim_prompt_json_and_evicts_lru() -> None:
    import json

    from agent.prompt_cache import (
        _MAX_SESSIONS,
        build_v2_cached_history,
        clear_prompt_cache,
        get_turn_prompts,
        remember_turn_prompt,
    )
    from core.domain import TutorTurn
    from persistence.lessons import LessonTurnEntry

    clear_prompt_cache()
    try:
        sid = "session.1_01_financial_statements_overview"
        exact_t0 = "<volatile_turn_state>\nExact Start Prompt\n</volatile_turn_state>"
        remember_turn_prompt("u1", sid, 0, exact_t0)
        entry = LessonTurnEntry(
            turn_id="turn.1",
            turn_index=0,
            session_id=sid,
            beat_id="beat.1_01_financial_statements_overview.rung_1",
            user_action="start",
            user_message="",
            tutor_turn=TutorTurn(say=[Paragraph(text="Welcome to the clinic.")], advance=False),
            created_at=datetime.now(UTC),
        )
        history = build_v2_cached_history([entry], user_id="u1", session_id=sid, max_turns=6)
        assert len(history) == 2
        assert history[0].parts[0].content == exact_t0
        assistant_payload = json.loads(str(history[1].parts[0].content))
        assert assistant_payload["say"][0]["text"] == "Welcome to the clinic."
        assert assistant_payload["advance_suggestion"] is False

        # Fallback when prompt index is absent (e.g. cold restart)
        history_miss = build_v2_cached_history([entry], user_id="u-missing", session_id=sid, max_turns=6)
        assert "action=start" in str(history_miss[0].parts[0].content)

        # LRU eviction keeps cache bounded at _MAX_SESSIONS
        for idx in range(_MAX_SESSIONS + 5):
            remember_turn_prompt(f"u_lru_{idx}", sid, 0, f"prompt {idx}")
        assert get_turn_prompts("u1", sid) == {}
        assert get_turn_prompts(f"u_lru_{_MAX_SESSIONS + 4}", sid)[0] == f"prompt {_MAX_SESSIONS + 4}"
    finally:
        clear_prompt_cache()


def test_validate_reassembly_skips_self_reassembly_only() -> None:
    from agent.tutor_validation import validate_reassembly

    self_rem = RemediationPath(
        path_id="rem.self",
        user_id="user.local",
        session_id="session.1_04_cashflow_statements",
        target_concept_id="concept.operating_income_ebit",
        frontier_concept_id="concept.operating_income_ebit",
        steps=[RemediationStep(concept_id="concept.operating_income_ebit", demonstrated=True)],
        created_at=datetime.now(UTC),
    )
    self_deps = _make_deps(
        pedagogy_version="v2_ladder", active_remediation=self_rem, needs_reassembly=True, user_action="confused"
    )
    # Must NOT raise even though literal target name is absent
    validate_reassembly(self_deps, TutorReply(say=[Paragraph(text="Let's focus on cash timing.")]))

    distinct_rem = RemediationPath(
        path_id="rem.distinct",
        user_id="user.local",
        session_id="session.1_04_cashflow_statements",
        target_concept_id="concept.operating_income_ebit",
        frontier_concept_id="concept.accrual_vs_cash",
        steps=[
            RemediationStep(concept_id="concept.accrual_vs_cash", demonstrated=True),
            RemediationStep(concept_id="concept.operating_income_ebit", demonstrated=False),
        ],
        created_at=datetime.now(UTC),
    )
    distinct_deps = _make_deps(
        pedagogy_version="v2_ladder", active_remediation=distinct_rem, needs_reassembly=True, user_action="answer_check"
    )
    with pytest.raises(ModelRetry, match="Reassembly"):
        validate_reassembly(distinct_deps, TutorReply(say=[Paragraph(text="Great work on timing.")]))


def test_validate_brevity_and_pacing_v2_ladder_caps() -> None:
    from agent.tutor_validation import validate_brevity_and_pacing

    routine = _make_deps(pedagogy_version="v2_ladder", user_action="message", user_message="Explain book equity.")
    four_paras_short = TutorReply(say=[Paragraph(text=f"Short paragraph {i}.") for i in range(4)])
    with pytest.raises(ModelRetry, match="too dense"):
        validate_brevity_and_pacing(routine, four_paras_short)

    too_many_words = TutorReply(say=[Paragraph(text=" ".join(["cashflow"] * 261))])
    with pytest.raises(ModelRetry, match="too dense"):
        validate_brevity_and_pacing(routine, too_many_words)

    three_paras_ok = TutorReply(say=[Paragraph(text=" ".join(["cash"] * 80)) for _ in range(3)])
    validate_brevity_and_pacing(routine, three_paras_ok)

    confused = _make_deps(pedagogy_version="v2_ladder", user_action="confused", user_message="I am lost.")
    validate_brevity_and_pacing(confused, four_paras_short)
    validate_brevity_and_pacing(confused, too_many_words)


def test_validate_tutor_reply_normalizes_short_4para_and_single_wall_inline() -> None:
    routine = _make_deps(pedagogy_version="v2_ladder", user_action="message", user_message="Explain cash vs profit.")
    short_four = TutorReply(say=[Paragraph(text=f"Paragraph {i} with clear plain English words.") for i in range(4)])
    normalized = validate_tutor_reply(routine, short_four, final_attempt=False)
    assert len(normalized.say) == 3
    assert "Paragraph 2" in normalized.say[2].text and "Paragraph 3" in normalized.say[2].text

    one_wall = TutorReply(
        say=[
            Paragraph(
                text=" ".join(
                    [
                        f"Sentence {i} explains how earned revenue differs from bank cash timing clearly."
                        for i in range(14)
                    ]
                )
            )
        ]
    )
    split_reply = validate_tutor_reply(routine, one_wall, final_attempt=False)
    assert len(split_reply.say) == 2

    big_four = TutorReply(say=[Paragraph(text=" ".join(["cash"] * 60)) for _ in range(4)])
    with pytest.raises(ModelRetry, match="too dense"):
        validate_tutor_reply(routine, big_four, final_attempt=False)
