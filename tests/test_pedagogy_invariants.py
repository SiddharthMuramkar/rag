"""Exhaustive offline pedagogy invariants across all 7 courses / 45 lessons / 169 concept steps,
plus comprehensive offline unit tests for ``ragbot.eval_pedagogy`` and the new ``ragbot.cli`` eval flags.

Zero network calls and zero live API spend: uses a single module-scoped ``LocalCorpusRetriever``
and ``CourseOrchestrator(Settings(offline=True))`` so the entire 169-step sweep runs in seconds.
"""

from __future__ import annotations

import asyncio
import json
import re
import socket
import time
from contextlib import aclosing
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
import httpx2
import pytest
from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel
from pydantic_ai.providers.vercel import VercelProvider

from ragbot import cli
from ragbot.a2ui_contract import CUSTOM_CATALOG_ID, PROTOCOL_VERSION, WIDGET_NAMES, WIDGETS_SURFACE_ID
from ragbot.ai.offline_models import offline_model
from ragbot.ai.schemas import AssessmentOption, AssessmentQuestion, GeneratedAssessment
from ragbot.answer import REFUSAL
from ragbot.config import AI_GATEWAY_KEY, LITHOSAI_KEY, PINECONE_KEY, REPO_ROOT, MissingKeyError, Settings
from ragbot.course import catalog
from ragbot.course.models import AssessmentAnswer, ConceptStepSpec, LearnerCourseState
from ragbot.course.service import CourseOrchestrator, CourseWidgetInteraction, TurnRequest
from ragbot.course.state import advance_step, record_step_check, start_lesson
from ragbot.eval_pedagogy import (
    ALT_JUDGE_MODEL,
    BENCHMARK_CASES,
    BENCHMARK_CASES_BY_ID,
    DEFAULT_JUDGE_MODEL,
    LITHOSAI_HOST,
    LIVE_WORD_BUDGETS,
    MAX_PARAGRAPH_WORDS,
    OFFLINE_WORD_MAX,
    LithosAIGuardError,
    PedagogyBenchmarkCase,
    PedagogyQualityVerdict,
    _CountingModel,
    _host_text,
    _is_lithosai_host,
    _load_gateway_key,
    _mean,
    _percentile,
    arun_pedagogy_benchmark,
    block_lithosai,
    build_gateway_model,
    build_gateway_settings,
    check_pedagogy_targets,
    check_strict_validation,
    count_words,
    extract_assessment_learner_texts,
    extract_widget_learner_texts,
    find_banned_chrome,
    find_jargon_leaks,
    format_markdown_leaderboard,
    has_duplicate_experiment_note,
    max_paragraph_words,
    pedagogy_judge_agent,
    resolve_judge_model,
    run_pedagogy_benchmark,
    score_deterministic,
    select_benchmark_cases,
    validate_assessment_payload,
)
from ragbot.retrieval.local import LocalCorpusRetriever

_EXPERIMENT_CHROME_BAN = re.compile(
    r"\b(?:node|nodes|arrow|arrows|labelled|labeled|pitfall|pitfalls|chip|chips|readout|readouts|"
    r"bar|bars|cell|cells|widget|widgets|a2ui|rag|chunk|chunks)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class _StepSweepRecord:
    course_slug: str
    lesson_id: str
    step: ConceptStepSpec
    action: str
    answer_text: str
    key_takeaway: str
    next_action_hint: str
    widgets_surface: list[dict[str, Any]]


@pytest.fixture(scope="module")
def local_retriever() -> LocalCorpusRetriever:
    retriever = LocalCorpusRetriever(REPO_ROOT)
    retriever.load()
    return retriever


@pytest.fixture(scope="module")
def offline_orchestrator(local_retriever: LocalCorpusRetriever) -> CourseOrchestrator:
    return CourseOrchestrator(Settings(offline=True), REPO_ROOT, retriever=local_retriever)


@pytest.fixture(scope="module")
def all_step_turns(offline_orchestrator: CourseOrchestrator) -> tuple[list[_StepSweepRecord], float]:
    """Run one offline turn for every one of the 169 concept steps across all 7 courses / 45 lessons."""

    async def _run_all() -> list[_StepSweepRecord]:
        records: list[_StepSweepRecord] = []
        for course in catalog.COURSES:
            for lesson in course.lessons:
                state = start_lesson(LearnerCourseState(unlock_all_mode=True), lesson)
                prog = state.lessons[lesson.id]
                if not prog.warmup_completed:
                    state = state.model_copy(
                        update={
                            "lessons": {**state.lessons, lesson.id: prog.model_copy(update={"warmup_completed": True})}
                        }
                    )
                for idx, step in enumerate(lesson.steps):
                    action = "welcome_lesson" if idx == 0 else "start_step"
                    req = TurnRequest(
                        lesson_id=lesson.id,
                        step_id=None if idx == 0 else step.id,
                        action=action,
                        session_state=state,
                    )
                    prepared = offline_orchestrator.prepare_turn(req)
                    answer_text = ""
                    key_takeaway = ""
                    next_action_hint = ""
                    widgets_surface: list[dict[str, Any]] = []
                    async with aclosing(offline_orchestrator.aturn_events(prepared)) as stream:
                        async for event, data in stream:
                            if event == "answer":
                                answer_text = str(data.get("text", ""))
                                key_takeaway = str(data.get("key_takeaway", ""))
                                next_action_hint = str(data.get("next_action_hint", ""))
                            elif event == "a2ui" and data.get("surfaceId") == WIDGETS_SURFACE_ID:
                                widgets_surface = list(data.get("messages") or [])
                    records.append(
                        _StepSweepRecord(
                            course_slug=course.slug,
                            lesson_id=lesson.id,
                            step=step,
                            action=action,
                            answer_text=answer_text,
                            key_takeaway=key_takeaway,
                            next_action_hint=next_action_hint,
                            widgets_surface=widgets_surface,
                        )
                    )
                    state = prepared.state
                    if idx + 1 < len(lesson.steps):
                        state = record_step_check(state, lesson, step.id, passed=True)
                        state = advance_step(state, lesson)
        return records

    t0 = time.perf_counter()
    records = asyncio.run(_run_all())
    elapsed = time.perf_counter() - t0
    return records, elapsed


# ---------------------------------------------------------------------------------------------------
# Part A: Exhaustive 7-course / 45-lesson / 169-step pedagogy invariants (offline, <6s)
# ---------------------------------------------------------------------------------------------------


def test_catalog_titles_summaries_objectives_and_experiments_have_zero_jargon() -> None:
    assert len(catalog.COURSES) == 7
    assert len(catalog.LESSONS) == 47
    step_count = 0
    for course in catalog.COURSES:
        for field_name, text in (
            ("title", course.title),
            ("tagline", course.tagline),
            ("outcome", course.outcome),
        ):
            assert find_jargon_leaks(text) == [], (course.slug, field_name, text)
            assert find_banned_chrome(text) == [], (course.slug, field_name, text)
        for lesson in course.lessons:
            for field_name, text in (("title", lesson.title), ("summary", lesson.summary)):
                assert find_jargon_leaks(text) == [], (lesson.id, field_name, text)
                assert find_banned_chrome(text) == [], (lesson.id, field_name, text)
            for step in lesson.steps:
                step_count += 1
                for field_name, text in (
                    ("title", step.title),
                    ("learning_objective", step.learning_objective),
                    ("guided_experiment", step.guided_experiment),
                    ("key_takeaway", step.key_takeaway),
                ):
                    assert find_jargon_leaks(text) == [], (step.id, field_name, text)
                    assert find_banned_chrome(text) == [], (step.id, field_name, text)
    assert step_count == 179


def test_all_179_guided_experiments_are_single_inviting_sentences_at_most_22_words() -> None:
    checked = 0
    for lesson in catalog.LESSONS.values():
        for step in lesson.steps:
            checked += 1
            text = step.guided_experiment
            words = text.split()
            assert 1 <= len(words) <= 22, (step.id, len(words), text)
            assert text[0].isupper() and text.endswith("."), (step.id, text)
            assert not re.search(r"[.!?]\s+[A-Z]", text), (step.id, text)
            assert not re.search(r"[!?]", text), (step.id, text)
            assert not _EXPERIMENT_CHROME_BAN.search(text), (step.id, text)
            assert not any(widget in text for widget in WIDGET_NAMES), (step.id, text)
    assert checked == 179


def test_all_179_offline_steps_pass_pedagogy_dedup_and_strict_validation(
    all_step_turns: tuple[list[_StepSweepRecord], float],
) -> None:
    records, elapsed = all_step_turns
    assert len(records) == 179
    assert len({r.course_slug for r in records}) == 7
    assert len({r.lesson_id for r in records}) == 47
    assert elapsed < 45.0, f"179-step offline sweep unexpectedly slow: {elapsed:.2f}s"

    for rec in records:
        words = count_words(rec.answer_text)
        para_max = max_paragraph_words(rec.answer_text)
        assert words <= OFFLINE_WORD_MAX[rec.action], (rec.step.id, rec.action, words)
        assert para_max <= MAX_PARAGRAPH_WORDS, (rec.step.id, para_max)
        assert find_banned_chrome(rec.answer_text) == [], (rec.step.id, rec.answer_text)

        jargon_hits: list[str] = []
        for text in (
            rec.answer_text,
            rec.key_takeaway,
            rec.next_action_hint,
            *extract_widget_learner_texts(rec.widgets_surface),
        ):
            jargon_hits.extend(find_jargon_leaks(text))
        assert jargon_hits == [], (rec.step.id, jargon_hits)

        assert not has_duplicate_experiment_note(rec.widgets_surface, guided_experiment=rec.step.guided_experiment), (
            rec.step.id
        )
        for msg in rec.widgets_surface:
            for comp in (msg.get("updateComponents") or {}).get("components") or []:
                assert comp.get("id") != "experiment_note", rec.step.id

        strict_ok, strict_err = check_strict_validation(rec.widgets_surface)
        assert strict_ok, (rec.step.id, strict_err)


def test_all_turn_actions_meet_tight_offline_word_budgets_across_seven_courses(
    offline_orchestrator: CourseOrchestrator,
) -> None:
    """Verify user_message (<=120w), widget_interaction (<=120w), remediate (<=130w), and advance_step (<=85w)."""

    async def _run_actions() -> None:
        for course in catalog.COURSES:
            lesson = course.lessons[0]
            step = lesson.steps[0]
            state = start_lesson(LearnerCourseState(unlock_all_mode=True), lesson)

            async def _collect(req: TurnRequest) -> tuple[str, list[dict[str, Any]]]:
                prepared = offline_orchestrator.prepare_turn(req)
                ans = ""
                surface: list[dict[str, Any]] = []
                async with aclosing(offline_orchestrator.aturn_events(prepared)) as stream:
                    async for event, data in stream:
                        if event == "answer":
                            ans = str(data.get("text", ""))
                        elif event == "a2ui" and data.get("surfaceId") == WIDGETS_SURFACE_ID:
                            surface = list(data.get("messages") or [])
                return ans, surface

            # 1. user_message
            ans_user, surf_user = await _collect(
                TurnRequest(
                    lesson_id=lesson.id,
                    step_id=step.id,
                    action="user_message",
                    message="Can you give a concrete business example of this?",
                    session_state=state,
                )
            )
            assert count_words(ans_user) <= OFFLINE_WORD_MAX["user_message"], (lesson.id, count_words(ans_user))
            assert max_paragraph_words(ans_user) <= MAX_PARAGRAPH_WORDS
            assert find_banned_chrome(ans_user) == []
            assert find_jargon_leaks(ans_user) == []
            assert check_strict_validation(surf_user)[0]

            # 2. widget_interaction
            interaction = CourseWidgetInteraction(
                widget_name=step.target_widget,
                interaction_type="slider_change",
                summary="Adjusted the primary assumption to compare the outcome.",
                inputs={"rate": 5.0},
                outputs={"value": 105.0},
                lesson_id=lesson.id,
                step_id=step.id,
            )
            ans_inter, surf_inter = await _collect(
                TurnRequest(
                    lesson_id=lesson.id,
                    step_id=step.id,
                    action="widget_interaction",
                    widget_interaction=interaction,
                    session_state=state,
                )
            )
            assert count_words(ans_inter) <= OFFLINE_WORD_MAX["widget_interaction"], (lesson.id, count_words(ans_inter))
            assert max_paragraph_words(ans_inter) <= MAX_PARAGRAPH_WORDS
            assert find_banned_chrome(ans_inter) == []
            assert find_jargon_leaks(ans_inter) == []
            assert check_strict_validation(surf_inter)[0]

            # 3. advance_step (final step -> Mastery Test recap)
            st_final = state
            for step_item in lesson.steps[:-1]:
                st_final = advance_step(record_step_check(st_final, lesson, step_item.id, passed=True), lesson)
            st_final_ready = record_step_check(st_final, lesson, lesson.steps[-1].id, passed=True)
            ans_adv, surf_adv = await _collect(
                TurnRequest(
                    lesson_id=lesson.id,
                    step_id=lesson.steps[-1].id,
                    action="advance_step",
                    session_state=st_final_ready,
                )
            )
            assert count_words(ans_adv) <= OFFLINE_WORD_MAX["advance_step"], (lesson.id, count_words(ans_adv))
            assert max_paragraph_words(ans_adv) <= MAX_PARAGRAPH_WORDS
            assert find_banned_chrome(ans_adv) == []
            assert find_jargon_leaks(ans_adv) == []
            assert check_strict_validation(surf_adv)[0]

            # 4. remediate (after failing the Mastery Test)
            st_exam = advance_step(st_final_ready, lesson)
            generated = await offline_orchestrator.agenerate_assessment(lesson.id, session_state=st_exam)
            aid = str(generated["assessment"]["assessment_id"])
            full = offline_orchestrator.assessments.get(aid)
            assert full is not None
            wrong_answers = [
                AssessmentAnswer(question_id=q.id, numeric_value=-999999.0)
                if q.kind == "numeric"
                else AssessmentAnswer(
                    question_id=q.id,
                    selected_option_id=next(o.id for o in q.options if o.id != q.correct_option_id),
                )
                for q in full.questions
            ]
            graded = offline_orchestrator.grade(lesson.id, aid, wrong_answers, session_state=st_exam)
            rem_state = LearnerCourseState.model_validate(graded["updated_state"])
            rem_step_id = graded["result"]["remediation_step_ids"][0]
            ans_rem, surf_rem = await _collect(
                TurnRequest(
                    lesson_id=lesson.id,
                    step_id=rem_step_id,
                    action="remediate",
                    session_state=rem_state,
                )
            )
            assert count_words(ans_rem) <= OFFLINE_WORD_MAX["remediate"], (lesson.id, count_words(ans_rem))
            assert max_paragraph_words(ans_rem) <= MAX_PARAGRAPH_WORDS
            assert find_banned_chrome(ans_rem) == []
            assert find_jargon_leaks(ans_rem) == []
            assert check_strict_validation(surf_rem)[0]

    asyncio.run(_run_actions())


def test_confusion_widget_rotation_works_across_all_seven_courses(
    offline_orchestrator: CourseOrchestrator,
) -> None:
    """Pressing 'I don't understand' three times in each course rotates through 3 distinct simplifying visuals."""

    async def _run_rotations() -> None:
        for course in catalog.COURSES:
            lesson = course.lessons[0]
            step = lesson.steps[0]
            state = start_lesson(LearnerCourseState(unlock_all_mode=True), lesson)
            shown: list[str] = []
            for _ in range(3):
                req = TurnRequest(
                    lesson_id=lesson.id,
                    step_id=step.id,
                    action="still_confused",
                    focus_concept=step.title,
                    shown_widgets=tuple(shown),
                    session_state=state,
                )
                prepared = offline_orchestrator.prepare_turn(req)
                answer_text = ""
                adaptive: dict[str, Any] | None = None
                widgets_surface: list[dict[str, Any]] = []
                async with aclosing(offline_orchestrator.aturn_events(prepared)) as stream:
                    async for event, data in stream:
                        if event == "answer":
                            answer_text = str(data.get("text", ""))
                        elif event == "adaptive_widget":
                            adaptive = dict(data)
                        elif event == "a2ui" and data.get("surfaceId") == WIDGETS_SURFACE_ID:
                            widgets_surface = list(data.get("messages") or [])

                assert adaptive is not None and adaptive.get("triggered") is True, course.slug
                swapped = str(adaptive["widget"])
                if not shown and swapped == "PredictCheckCard":
                    # Press 1 of an ambiguous 'I don't understand' shows the 1-click diagnostic prompt.
                    pass
                else:
                    assert swapped != step.target_widget, (course.slug, swapped)
                assert swapped not in shown, (course.slug, swapped, shown)
                shown.append(swapped)

                assert count_words(answer_text) <= OFFLINE_WORD_MAX["still_confused"], (
                    course.slug,
                    count_words(answer_text),
                )
                assert max_paragraph_words(answer_text) <= MAX_PARAGRAPH_WORDS
                assert find_banned_chrome(answer_text) == []
                assert find_jargon_leaks(answer_text) == []
                assert not has_duplicate_experiment_note(widgets_surface)
                ok, err = check_strict_validation(widgets_surface)
                assert ok, (course.slug, swapped, err)
            assert len(set(shown)) == 3, (course.slug, shown)

    asyncio.run(_run_rotations())


# ---------------------------------------------------------------------------------------------------
# Part B: Unit tests for ragbot/eval_pedagogy.py
# ---------------------------------------------------------------------------------------------------


def test_pedagogy_judge_agent_is_deferred_and_benchmark_cases_match_catalog() -> None:
    assert pedagogy_judge_agent.model is None
    assert len(BENCHMARK_CASES) == 10
    assert [c.id for c in BENCHMARK_CASES] == [
        "p01_acc_welcome",
        "p02_acc_followup",
        "p03_acc_confused",
        "p04_cf_wacc_interaction",
        "p05_val_wacc_step",
        "p06_val_dcf_tv",
        "p07_fin_risk_dist",
        "p08_cf_cap_struct",
        "p09_out_of_scope_refusal",
        "p10_lesson_assessment",
    ]
    for case in BENCHMARK_CASES:
        assert BENCHMARK_CASES_BY_ID[case.id] is case
        if case.lesson_id is not None:
            lesson = catalog.get_lesson(case.lesson_id)
            step = catalog.get_step(case.step_id) if case.step_id else lesson.steps[0]
            assert step.id in lesson.step_ids
            if case.expected_widget is not None:
                assert step.target_widget == case.expected_widget

    assert select_benchmark_cases(None) == BENCHMARK_CASES
    assert select_benchmark_cases(["  ", ""]) == BENCHMARK_CASES
    subset = select_benchmark_cases(["p09_out_of_scope_refusal", "p01_acc_welcome", "p09_out_of_scope_refusal"])
    assert [c.id for c in subset] == ["p09_out_of_scope_refusal", "p01_acc_welcome"]
    with pytest.raises(ValueError, match="Unknown pedagogy benchmark case"):
        select_benchmark_cases(["p99_does_not_exist"])


def test_load_gateway_key_precedence_and_lithosai_isolation(tmp_path: Path) -> None:
    local_env = tmp_path / ".env.local"
    local_env.write_text(
        f"{AI_GATEWAY_KEY}=vck-from-local\n{LITHOSAI_KEY}=li-never-use\n",
        encoding="utf-8",
    )

    # 1. Explicit env overrides .env.local
    assert _load_gateway_key({AI_GATEWAY_KEY: "  vck-from-env  "}, local_env_path=local_env) == "vck-from-env"
    # 2. Absent from env -> reads .env.local
    assert _load_gateway_key({LITHOSAI_KEY: "li-env"}, local_env_path=local_env) == "vck-from-local"
    # 3. Explicit empty AI_GATEWAY_API_KEY="" in env blocks .env.local (matches verify.sh)
    assert _load_gateway_key({AI_GATEWAY_KEY: ""}, local_env_path=local_env) is None
    # 4. Never returns LITHOSAI_API_KEY when AI_GATEWAY_API_KEY is absent from both
    local_only_lithos = tmp_path / ".env.local.lithos"
    local_only_lithos.write_text(f"{LITHOSAI_KEY}=li-secret\n", encoding="utf-8")
    assert _load_gateway_key({LITHOSAI_KEY: "li-secret"}, local_env_path=local_only_lithos) is None
    assert _load_gateway_key({}, local_env_path=tmp_path / "missing.env.local") is None


def test_build_gateway_settings_and_model_enforce_vercel_only() -> None:
    settings = build_gateway_settings("deepseek/deepseek-v4.1-flash", api_key="vck-test")
    assert settings.offline is False
    assert settings.provider == "vercel"
    assert settings.lithosai_api_key is None
    assert settings.ai_gateway_api_key == "vck-test"
    assert settings.judge_model == DEFAULT_JUDGE_MODEL

    model = build_gateway_model("deepseek/deepseek-v4.1-flash", api_key="vck-test", role="tutor")
    assert isinstance(model._provider, VercelProvider)
    assert model._provider.name == "vercel"
    assert "lithosai" not in str(model._provider.base_url).lower()

    # Shared httpx2 client path
    client = httpx2.AsyncClient()
    try:
        pooled_model = build_gateway_model(
            "google/gemini-2.5-flash", api_key="vck-test", role="widget", http_client=client
        )
        assert isinstance(pooled_model._provider, VercelProvider)
        assert pooled_model._provider.client._client is client
    finally:
        asyncio.run(client.aclose())

    with pytest.raises(MissingKeyError, match=AI_GATEWAY_KEY):
        build_gateway_settings("deepseek/deepseek-v4.1-flash", api_key="")
    with pytest.raises(LithosAIGuardError, match="Refused LithosAI"):
        build_gateway_settings(
            "deepseek/deepseek-v4.1-flash", api_key="vck-test", base_url="https://api.lithosai.cloud/v1"
        )


def test_resolve_judge_model_switches_to_prevent_self_grading() -> None:
    assert resolve_judge_model("deepseek/deepseek-v4.1-flash") == DEFAULT_JUDGE_MODEL
    assert resolve_judge_model(DEFAULT_JUDGE_MODEL) == ALT_JUDGE_MODEL
    assert resolve_judge_model(DEFAULT_JUDGE_MODEL.upper(), DEFAULT_JUDGE_MODEL) == ALT_JUDGE_MODEL
    assert resolve_judge_model(ALT_JUDGE_MODEL, preferred_judge=ALT_JUDGE_MODEL) == DEFAULT_JUDGE_MODEL


def test_block_lithosai_blocks_socket_dns_and_http_and_restores_cleanly() -> None:
    assert _host_text(b"api.lithosai.cloud") == "api.lithosai.cloud"
    assert _host_text(b"\xff\xfe") is not None
    assert _host_text(123) is None
    assert _is_lithosai_host(LITHOSAI_HOST) is True
    assert _is_lithosai_host("sub.lithosai.cloud.") is True
    assert _is_lithosai_host(b"api.lithosai.cloud") is True
    assert _is_lithosai_host("ai-gateway.vercel.sh") is False
    assert _is_lithosai_host(None) is False

    orig_create = socket.create_connection
    orig_getaddr = socket.getaddrinfo
    orig_httpx_sync = httpx.HTTPTransport.handle_request
    orig_httpx_async = httpx.AsyncHTTPTransport.handle_async_request
    orig_httpx2_sync = httpx2.HTTPTransport.handle_request
    orig_httpx2_async = httpx2.AsyncHTTPTransport.handle_async_request

    with block_lithosai():
        with pytest.raises(LithosAIGuardError, match="socket"):
            socket.create_connection((LITHOSAI_HOST, 443))
        with pytest.raises(LithosAIGuardError, match="DNS"):
            socket.getaddrinfo(LITHOSAI_HOST, 443)
        with pytest.raises(LithosAIGuardError, match="DNS"):
            socket.getaddrinfo(b"api.lithosai.cloud", 443)
        with pytest.raises(LithosAIGuardError, match="HTTP"):
            httpx.Client().get("https://api.lithosai.cloud/v1/models")
        with pytest.raises(LithosAIGuardError, match="HTTP"):
            httpx2.Client().get("https://api.lithosai.cloud/v1/models")

        async def _check_async_clients() -> None:
            async with httpx.AsyncClient() as c1:
                with pytest.raises(LithosAIGuardError, match="async HTTP"):
                    await c1.get("https://api.lithosai.cloud/v1/models")
            async with httpx2.AsyncClient() as c2:
                with pytest.raises(LithosAIGuardError, match="async HTTP"):
                    await c2.get("https://api.lithosai.cloud/v1/models")

        asyncio.run(_check_async_clients())

    assert socket.create_connection is orig_create
    assert socket.getaddrinfo is orig_getaddr
    assert httpx.HTTPTransport.handle_request is orig_httpx_sync
    assert httpx.AsyncHTTPTransport.handle_async_request is orig_httpx_async
    assert httpx2.HTTPTransport.handle_request is orig_httpx2_sync
    assert httpx2.AsyncHTTPTransport.handle_async_request is orig_httpx2_async


def _valid_formula_surface(*, title: str = "WACC intuition") -> list[dict[str, Any]]:
    return [
        {
            "version": PROTOCOL_VERSION,
            "createSurface": {"surfaceId": WIDGETS_SURFACE_ID, "catalogId": CUSTOM_CATALOG_ID},
        },
        {
            "version": PROTOCOL_VERSION,
            "updateComponents": {
                "surfaceId": WIDGETS_SURFACE_ID,
                "components": [
                    {
                        "id": "root",
                        "component": "FormulaBreakdownCard",
                        "title": title,
                        "latex": r"\text{WACC} = \frac{E}{D+E} k_e + \frac{D}{D+E} k_d (1 - t)",
                        "plainSummary": "Blends the cost of equity and after-tax debt by market-value weights.",
                        "variables": [
                            {
                                "symbol": "k_e",
                                "name": "Cost of equity",
                                "meaning": "Return required by shareholders",
                                "unit": "%",
                                "exampleValue": "10%",
                            },
                            {
                                "symbol": "k_d",
                                "name": "Cost of debt",
                                "meaning": "Pre-tax borrowing rate on debt",
                                "unit": "%",
                                "exampleValue": "6%",
                            },
                        ],
                        "workedExample": "70% equity at 10% plus 30% debt at 4.5% after tax gives 8.35%.",
                        "sourceChunkIds": ["chunk-1"],
                    }
                ],
            },
        },
    ]


def _valid_assessment_surface() -> list[dict[str, Any]]:
    return [
        {
            "version": PROTOCOL_VERSION,
            "createSurface": {"surfaceId": WIDGETS_SURFACE_ID, "catalogId": CUSTOM_CATALOG_ID},
        },
        {
            "version": PROTOCOL_VERSION,
            "updateComponents": {
                "surfaceId": WIDGETS_SURFACE_ID,
                "components": [
                    {
                        "id": "root",
                        "component": "LessonAssessmentCard",
                        "assessmentId": "acc-01-test",
                        "lessonId": "acc-01-financial-statements-overview",
                        "title": "Financial Statements Mastery Test",
                        "passThreshold": 0.75,
                        "sourceChunkIds": ["chunk-1"],
                        "questions": [
                            {
                                "id": "q1",
                                "kind": "mcq",
                                "topicLabel": "Accounting statements",
                                "difficulty": "foundational",
                                "prompt": "Which statement reports revenue and expenses over a period?",
                                "expectedUnit": "",
                                "hint": "Think of a video covering the whole year rather than a single snapshot.",
                                "options": [
                                    {"id": "a", "label": "A", "text": "Income statement"},
                                    {"id": "b", "label": "B", "text": "Balance sheet"},
                                ],
                                "remediationStepId": "acc-01-financial-statements-overview--s1",
                                "sourceChunkId": "chunk-1",
                            }
                        ],
                    }
                ],
            },
        },
    ]


def _valid_generated_assessment() -> GeneratedAssessment:
    step_id = "acc-01-financial-statements-overview--s1"
    return GeneratedAssessment(
        lesson_id="acc-01-financial-statements-overview",
        title="Financial Statements Mastery Test",
        pass_threshold=0.75,
        questions=[
            AssessmentQuestion(
                id="q1",
                kind="mcq",
                topic_label="Core statements",
                difficulty="foundational",
                prompt="Which statement measures revenue and expenses over a full year?",
                options=[
                    AssessmentOption(id="a", label="A", text="Income statement"),
                    AssessmentOption(id="b", label="B", text="Balance sheet"),
                ],
                correct_option_id="a",
                hint="Think of performance over a period of time.",
                explanation="The income statement tracks revenues and expenses across the reporting period.",
                remediation_step_id=step_id,
                source_chunk_id="chunk-1",
            ),
            AssessmentQuestion(
                id="q2",
                kind="case_mcq",
                topic_label="Accrual timing",
                difficulty="applied",
                prompt="A coffee shop sells $500 of gift cards today. How is revenue recorded today?",
                options=[
                    AssessmentOption(id="a", label="A", text="Deferred until coffee is served"),
                    AssessmentOption(id="b", label="B", text="Booked immediately as profit"),
                ],
                correct_option_id="a",
                hint="Revenue waits until the business delivers the product.",
                explanation="Accrual accounting records revenue when earned, not when cash arrives.",
                remediation_step_id=step_id,
                source_chunk_id="chunk-1",
            ),
            AssessmentQuestion(
                id="q3",
                kind="numeric",
                topic_label="Accounting identity",
                difficulty="applied",
                prompt="If assets are $100 and liabilities are $40, what is equity in dollars?",
                expected_numeric=60.0,
                tolerance_pct=1.0,
                expected_unit="$",
                hint="Subtract liabilities from total assets.",
                explanation="Assets equal liabilities plus equity, so $100 minus $40 equals $60.",
                remediation_step_id=step_id,
                source_chunk_id="chunk-1",
            ),
            AssessmentQuestion(
                id="q4",
                kind="mcq",
                topic_label="Cash flows",
                difficulty="foundational",
                prompt="Which statement reconciles opening cash to ending cash?",
                options=[
                    AssessmentOption(id="a", label="A", text="Statement of cash flows"),
                    AssessmentOption(id="b", label="B", text="Income statement"),
                ],
                correct_option_id="a",
                hint="It separates operating, investing, and financing cash movements.",
                explanation="The cash flow statement tracks actual cash inflows and outflows.",
                remediation_step_id=step_id,
                source_chunk_id="chunk-1",
            ),
            AssessmentQuestion(
                id="q5",
                kind="mcq",
                topic_label="Balance sheet",
                difficulty="exam",
                prompt="What does a balance sheet capture?",
                options=[
                    AssessmentOption(id="a", label="A", text="A point-in-time snapshot of assets, debt, and equity"),
                    AssessmentOption(id="b", label="B", text="Only cash collected during the quarter"),
                ],
                correct_option_id="a",
                hint="Think of a photograph taken on the final day of the year.",
                explanation="A balance sheet lists what the firm owns and owes on one specific date.",
                remediation_step_id=step_id,
                source_chunk_id="chunk-1",
            ),
        ],
    )


def test_score_deterministic_positive_and_negative_cases() -> None:
    clean_prose = (
        "Accounting translates a business's daily decisions into three clear scorecards that owners and investors "
        "can read quickly. Imagine running a neighborhood bakery where you sell bread on credit today and pay "
        "flour suppliers next week.\n\n"
        "The income statement tracks profit earned over the year, the balance sheet takes a snapshot of what you "
        "own and owe, and the cash flow statement follows actual dollars moving through the register. Together "
        "they keep growth, risk, and cash reality completely visible to anyone studying the firm."
    )
    assert LIVE_WORD_BUDGETS["welcome_lesson"][0] <= count_words(clean_prose) <= LIVE_WORD_BUDGETS["welcome_lesson"][1]

    # 1. Positive lesson_turn
    ok_score = score_deterministic(
        action="welcome_lesson",
        answer_markdown=clean_prose,
        key_takeaway="Three statements separate profit, assets, and cash.",
        next_action_hint="Explore the visual to see how the parts connect.",
        widgets_surface=_valid_formula_surface(),
        guided_experiment="Compare how revenue differs from cash collected.",
        attempt1_strict_pass=True,
        widget_attempts=1,
        widget_fallback_used=False,
        ttft_ms=420.0,
        total_latency_ms=1100.0,
    )
    assert ok_score.all_passed is True
    assert ok_score.word_budget_ok is True
    assert ok_score.max_paragraph_ok is True
    assert ok_score.banned_chrome_hits == []
    assert ok_score.jargon_leaks == []
    assert ok_score.duplicate_experiment_note is False
    assert ok_score.strict_validation_ok is True

    # 2. Word budget failure (too short & too long)
    short_score = score_deterministic(
        action="welcome_lesson",
        answer_markdown="Too short for welcome.",
        widgets_surface=_valid_formula_surface(),
    )
    assert short_score.word_budget_ok is False
    assert short_score.all_passed is False

    # 3. Paragraph > MAX_PARAGRAPH_WORDS failure
    long_para = " ".join(["finance"] * 105)
    para_score = score_deterministic(
        action="welcome_lesson",
        answer_markdown=long_para,
        widgets_surface=_valid_formula_surface(),
    )
    assert para_score.max_paragraph_words == 105
    assert para_score.max_paragraph_ok is False
    assert para_score.all_passed is False

    # 4. Banned chrome hits
    chrome_text = (
        "Welcome to Accounting 101 — Lesson 1: Statements.\n\n"
        "### Step 1 of 4\n\n"
        "**Goal:** Learn accounting.\n\n"
        "**The idea, step by step**\n\n"
        "**Everyday analogy:** Think of a coffee shop.\n\n"
        "**Try this experiment:** Toggle values.\n\n"
        "**Key takeaway:** Profit is not cash."
    )
    chrome_hits = find_banned_chrome(chrome_text)
    assert len(chrome_hits) == 7

    # 5. Jargon leaks in prose AND widget learner text (wire keys skipped)
    jargon_score = score_deterministic(
        action="user_message",
        answer_markdown=(
            "Our RAG pipeline pulls chunks and renders an A2UI widget like ValuationCalculator for ACC-101 "
            "using a breakdown card and a confusion-breaker with PITFALL labels across acc-01."
        ),
        widgets_surface=_valid_formula_surface(title="Use this widget for RAG"),
    )
    assert jargon_score.jargon_leaks
    assert any("RAG" in hit for hit in jargon_score.jargon_leaks)
    assert any("ValuationCalculator" in hit for hit in jargon_score.jargon_leaks)
    assert any("ACC-101" in hit for hit in jargon_score.jargon_leaks)
    assert any("PITFALL" in hit for hit in jargon_score.jargon_leaks)
    assert jargon_score.all_passed is False

    # 6. Duplicate experiment_note surface fails
    dup_surface = _valid_formula_surface()
    dup_surface[1]["updateComponents"]["components"].append(
        {"id": "experiment_note", "component": "Text", "text": "Try this experiment: adjust beta."}
    )
    dup_score = score_deterministic(
        action="welcome_lesson",
        answer_markdown=clean_prose,
        widgets_surface=dup_surface,
    )
    assert dup_score.duplicate_experiment_note is True
    assert dup_score.all_passed is False

    # 7. Widget fallback failure & adaptive swap check
    fb_score = score_deterministic(
        action="still_confused",
        answer_markdown=clean_prose,
        widgets_surface=_valid_formula_surface(),
        widget_fallback_used=True,
        expect_adaptive_swap=True,
        adaptive_widget={"triggered": True, "widget": "FormulaBreakdownCard"},
        step_widget="ConceptBreakdownMap",
    )
    assert fb_score.adaptive_swap_ok is True
    assert fb_score.all_passed is False

    no_swap = score_deterministic(
        action="still_confused",
        answer_markdown=clean_prose,
        widgets_surface=_valid_formula_surface(),
        expect_adaptive_swap=True,
        adaptive_widget={"triggered": True, "widget": "ConceptBreakdownMap"},
        step_widget="ConceptBreakdownMap",
    )
    assert no_swap.adaptive_swap_ok is False
    assert no_swap.all_passed is False

    # 8. Strict validation failure on empty / broken surface
    empty_ok, empty_err = check_strict_validation([])
    assert empty_ok is False and empty_err == "widgets_surface is empty"
    bad_ok, bad_err = check_strict_validation([{"version": "v1.0", "bogus": True}])
    assert bad_ok is False and bad_err is not None

    # 9. Free-form refusal (pass & fail)
    ref_ok = score_deterministic(
        action=None,
        answer_markdown=REFUSAL,
        widgets_surface=None,
        expect_refusal=True,
    )
    assert ref_ok.refusal_exact_ok is True
    assert ref_ok.all_passed is True

    ref_bad = score_deterministic(
        action=None,
        answer_markdown="Install cert-manager and configure an Ingress resource.",
        widgets_surface=_valid_formula_surface(),
        expect_refusal=True,
    )
    assert ref_bad.refusal_exact_ok is False
    assert ref_bad.all_passed is False

    # 10. Lesson assessment (pass & negative validation cases)
    good_assess = _valid_generated_assessment()
    assert extract_assessment_learner_texts(good_assess)
    assert extract_assessment_learner_texts(None) == []
    assess_ok = score_deterministic(
        action=None,
        answer_markdown="Financial Statements Mastery Test (5 questions)",
        widgets_surface=_valid_assessment_surface(),
        assessment=good_assess,
        lesson_step_ids=("acc-01-financial-statements-overview--s1",),
        allowed_chunk_ids={"chunk-1"},
        case_kind="lesson_assessment",
    )
    assert assess_ok.assessment_valid_ok is True
    assert assess_ok.all_passed is True

    assert validate_assessment_payload(None) == ["assessment is missing"]
    assert validate_assessment_payload({"questions": "nope"}) == ["assessment.questions is not a list"]
    bad_payload = {
        "title": "Bad",
        "questions": [
            "not-an-object",
            {"id": "", "kind": "mcq", "prompt": "", "hint": "", "options": [{"id": "a", "text": "A"}]},
            {
                "id": "q1",
                "kind": "mcq",
                "prompt": "P",
                "hint": "H",
                "options": [{"id": "a", "text": "A"}, {"id": "a", "text": "A2"}],
                "correct_option_id": "z",
                "remediation_step_id": "wrong-step",
                "source_chunk_id": "wrong-chunk",
            },
            {"id": "q1", "kind": "numeric", "prompt": "P", "hint": "H", "expected_numeric": True},
            {"id": "q5", "kind": "essay", "prompt": "P", "hint": "H"},
        ],
    }
    errs = validate_assessment_payload(
        bad_payload,
        lesson_step_ids=("s1",),
        allowed_chunk_ids={"c1"},
    )
    assert any("not an object" in e for e in errs)
    assert any("blank id" in e for e in errs)
    assert any("duplicate option ids" in e for e in errs)
    assert any("invalid correct_option_id" in e for e in errs)
    assert any("duplicate question id" in e for e in errs)
    assert any("invalid expected_numeric" in e for e in errs)
    assert any("unknown kind" in e for e in errs)
    assert any("remediation_step_id" in e for e in errs)
    assert any("source_chunk_id" in e for e in errs)


def test_check_pedagogy_targets_and_math_helpers() -> None:
    assert _percentile([], 0.95) is None
    assert _percentile([123.456], 0.95) == 123.46
    assert _percentile([10.0, 20.0, 30.0], 0.50) == 20.0
    assert _percentile([10.0, 20.0], 0.75) == 17.5
    assert _mean([]) is None
    assert _mean([4.0, 5.0]) == 4.5

    passing = {
        "errors": 0,
        "banned_chrome_total": 0,
        "jargon_leak_total": 0,
        "duplicate_experiment_note_total": 0,
        "deterministic_pass_rate": 1.0,
        "strict_validation_pass_rate": 1.0,
        "fallback_rate": 0.0,
        "attempt1_strict_pass_rate": 1.0,
        "total_hallucinated_claims": 0,
        "mean_beginner_clarity": 4.8,
        "mean_grounding_faithfulness": 4.9,
        "mean_widget_step_alignment": 4.6,
        "mean_apple_simplicity": 4.7,
        "p95_ttft_ms": 1200.0,
        "p95_total_latency_ms": 4500.0,
    }
    assert check_pedagogy_targets(passing) == []

    failing = {
        "errors": 1,
        "banned_chrome_total": 2,
        "jargon_leak_total": 3,
        "duplicate_experiment_note_total": 1,
        "deterministic_pass_rate": 0.8,
        "strict_validation_pass_rate": 0.9,
        "fallback_rate": 0.125,
        "attempt1_strict_pass_rate": 0.75,
        "total_hallucinated_claims": 1,
        "mean_beginner_clarity": 4.1,
        "mean_grounding_faithfulness": 4.0,
        "mean_widget_step_alignment": 3.5,
        "mean_apple_simplicity": 3.9,
        "p95_ttft_ms": 4200.0,
        "p95_total_latency_ms": 15000.0,
    }
    failures = check_pedagogy_targets(failing)
    assert len(failures) == 15


def _make_fake_judge_model(verdict: PedagogyQualityVerdict) -> FunctionModel:
    def _respond(_messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        tool_name = info.output_tools[0].name if info.output_tools else "final_result"
        return ModelResponse(parts=[ToolCallPart(tool_name=tool_name, args=verdict.model_dump(mode="json"))])

    return FunctionModel(_respond)


def test_run_pedagogy_benchmark_mocked_dry_run_reports_and_strict_detection(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    local_retriever: LocalCorpusRetriever,
) -> None:
    good_verdict = PedagogyQualityVerdict(
        beginner_clarity_score=4.9,
        grounding_faithfulness_score=4.9,
        widget_step_alignment_score=4.7,
        apple_simplicity_score=4.8,
        hallucinated_claims=[],
        jargon_or_tone_issues=[],
        rationale="Clear, grounded, concise beginner teaching.",
    )
    built_calls: list[tuple[str, str]] = []

    def fake_build_gateway_model(
        model_name: str,
        *,
        api_key: str | None = None,
        role: str = "tutor",
        base_url: str = "",
        http_client: Any = None,
    ) -> Any:
        built_calls.append((model_name, role))
        if role == "judge":
            return _make_fake_judge_model(good_verdict)
        return offline_model(role)  # type: ignore[arg-type]

    monkeypatch.setattr("ragbot.eval_pedagogy.build_gateway_model", fake_build_gateway_model)

    out_json = tmp_path / "pedagogy_report.json"
    out_md = tmp_path / "pedagogy_leaderboard.md"
    report = run_pedagogy_benchmark(
        models=(DEFAULT_JUDGE_MODEL, "deepseek/deepseek-v4.1-flash"),
        judge_model=DEFAULT_JUDGE_MODEL,
        case_ids=("p01_acc_welcome", "p03_acc_confused", "p09_out_of_scope_refusal", "p10_lesson_assessment"),
        retriever=local_retriever,
        api_key="vck-dry-run",
        out_path=out_json,
        markdown_out=out_md,
    )

    assert report["provider"] == "vercel"
    assert report["retriever"] == "custom"
    assert len(report["models"]) == 2
    # Anti-self-grading switch verified on the candidate equal to DEFAULT_JUDGE_MODEL
    by_model = {m["model"]: m for m in report["models"]}
    assert by_model[DEFAULT_JUDGE_MODEL]["judge_model"] == ALT_JUDGE_MODEL
    assert by_model["deepseek/deepseek-v4.1-flash"]["judge_model"] == DEFAULT_JUDGE_MODEL
    assert (ALT_JUDGE_MODEL, "judge") in built_calls
    assert (DEFAULT_JUDGE_MODEL, "judge") in built_calls
    assert report["all_strict_passed"] is True

    assert out_json.exists() and out_md.exists()
    persisted = json.loads(out_json.read_text(encoding="utf-8"))
    assert persisted["case_ids"] == [
        "p01_acc_welcome",
        "p03_acc_confused",
        "p09_out_of_scope_refusal",
        "p10_lesson_assessment",
    ]
    md = out_md.read_text(encoding="utf-8")
    assert "# Pedagogy Benchmark Leaderboard (Vercel AI Gateway)" in md
    assert "| PASS |" in md
    assert "## Strict Target Failures" not in md

    # Now re-run with a poor judge verdict to verify strict failure reporting
    bad_verdict = PedagogyQualityVerdict(
        beginner_clarity_score=3.2,
        grounding_faithfulness_score=3.0,
        widget_step_alignment_score=3.5,
        apple_simplicity_score=3.4,
        hallucinated_claims=["Invented 42% tax shield"],
        jargon_or_tone_issues=["Too robotic"],
        rationale="Hallucinated a figure.",
    )
    monkeypatch.setattr(
        "ragbot.eval_pedagogy.build_gateway_model",
        lambda model_name, *, role="tutor", **kw: (
            _make_fake_judge_model(bad_verdict) if role == "judge" else offline_model(role)
        ),
    )
    failing_report = run_pedagogy_benchmark(
        models=("deepseek/deepseek-v4.1-flash",),
        case_ids=("p01_acc_welcome",),
        retriever=local_retriever,
        api_key="vck-dry-run",
    )
    assert failing_report["all_strict_passed"] is False
    failing_md = format_markdown_leaderboard(failing_report)
    assert "| FAIL |" in failing_md
    assert "## Strict Target Failures" in failing_md
    assert "total_hallucinated_claims 1 > 0" in failing_md


def test_run_pedagogy_benchmark_error_and_guard_propagation_branches(
    monkeypatch: pytest.MonkeyPatch,
    local_retriever: LocalCorpusRetriever,
) -> None:
    with pytest.raises(ValueError, match="at least one"):
        run_pedagogy_benchmark(models=(), api_key="vck-test")

    with pytest.raises(MissingKeyError, match=AI_GATEWAY_KEY):
        run_pedagogy_benchmark(models=("deepseek/deepseek-v4.1-flash",), api_key="")

    with pytest.raises(MissingKeyError, match=PINECONE_KEY):
        run_pedagogy_benchmark(
            models=("deepseek/deepseek-v4.1-flash",),
            retriever_mode="pinecone",
            api_key="vck-test",
        )

    # Judge runtime failure is captured cleanly as judge_error on the row
    def failing_judge(_messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        raise RuntimeError("judge timeout")

    monkeypatch.setattr(
        "ragbot.eval_pedagogy.build_gateway_model",
        lambda model_name, *, role="tutor", **kw: (
            FunctionModel(failing_judge) if role == "judge" else offline_model(role)
        ),
    )
    judge_err_report = run_pedagogy_benchmark(
        models=("deepseek/deepseek-v4.1-flash",),
        case_ids=("p09_out_of_scope_refusal",),
        retriever=local_retriever,
        api_key="vck-dry-run",
    )
    assert judge_err_report["models"][0]["errors"] == 1
    assert "judge_error:" in str(judge_err_report["models"][0]["cases"][0]["error"])

    # Candidate model runtime failure is captured on the row (not crashing the whole run)
    async def failing_tutor_stream(_messages: list[ModelMessage], _info: AgentInfo) -> Any:
        raise RuntimeError("model 503")
        yield  # pragma: no cover

    monkeypatch.setattr(
        "ragbot.eval_pedagogy.build_gateway_model",
        lambda model_name, *, role="tutor", **kw: (
            FunctionModel(stream_function=failing_tutor_stream) if role == "tutor" else offline_model(role)
        ),
    )
    cand_err_report = run_pedagogy_benchmark(
        models=("deepseek/deepseek-v4.1-flash",),
        case_ids=("p01_acc_welcome",),
        retriever=local_retriever,
        api_key="vck-dry-run",
        skip_judge=True,
    )
    assert cand_err_report["models"][0]["errors"] == 1
    assert "RuntimeError: model 503" in str(cand_err_report["models"][0]["cases"][0]["error"])

    # LithosAIGuardError inside _CountingModel propagates immediately (even from widget role!)
    def lithos_violation(_messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        raise LithosAIGuardError("Blocked api.lithosai.cloud")

    monkeypatch.setattr(
        "ragbot.eval_pedagogy.build_gateway_model",
        lambda model_name, *, role="tutor", **kw: (
            FunctionModel(lithos_violation) if role == "widget" else offline_model(role)
        ),
    )
    with pytest.raises(LithosAIGuardError, match="Blocked api.lithosai.cloud"):
        asyncio.run(
            arun_pedagogy_benchmark(
                models=("deepseek/deepseek-v4.1-flash",),
                cases=(
                    PedagogyBenchmarkCase(
                        id="p01_acc_welcome",
                        kind="lesson_turn",
                        description="test",
                        lesson_id="acc-01-financial-statements-overview",
                        action="welcome_lesson",
                    ),
                ),
                retriever=local_retriever,
                api_key="vck-dry-run",
                skip_judge=True,
            )
        )

    # _CountingModel tracks request_count on direct calls
    counter = _CountingModel(offline_model("judge"))
    assert counter.request_count == 0

    with pytest.raises(ValueError, match="max_concurrency"):
        run_pedagogy_benchmark(models=("deepseek/deepseek-v4.1-flash",), api_key="vck-test", max_concurrency=0)
    with pytest.raises(ValueError, match="case_timeout_seconds"):
        run_pedagogy_benchmark(models=("deepseek/deepseek-v4.1-flash",), api_key="vck-test", case_timeout_seconds=0.0)


def test_run_pedagogy_benchmark_concurrency_timeouts_per_model_clients_and_progress(
    monkeypatch: pytest.MonkeyPatch,
    local_retriever: LocalCorpusRetriever,
    capsys: pytest.CaptureFixture[str],
) -> None:
    import ragbot.eval_pedagogy as eval_ped_mod

    created_clients: list[httpx2.AsyncClient] = []
    real_client_factory = eval_ped_mod.create_async_httpx2_client

    def spy_client(*args: Any, **kwargs: Any) -> httpx2.AsyncClient:
        client = real_client_factory(*args, **kwargs)
        created_clients.append(client)
        return client

    monkeypatch.setattr(eval_ped_mod, "create_async_httpx2_client", spy_client)

    good_verdict = PedagogyQualityVerdict(
        beginner_clarity_score=4.9,
        grounding_faithfulness_score=4.9,
        widget_step_alignment_score=4.8,
        apple_simplicity_score=4.8,
        hallucinated_claims=[],
        jargon_or_tone_issues=[],
        rationale="Clear and faithful.",
    )
    in_flight = 0
    peak_in_flight = 0
    client_by_model: dict[str, Any] = {}

    base_tutor_stream = offline_model("tutor").stream_function
    assert base_tutor_stream is not None

    async def slow_stream(messages: list[ModelMessage], info: AgentInfo) -> Any:
        nonlocal in_flight, peak_in_flight
        in_flight += 1
        peak_in_flight = max(peak_in_flight, in_flight)
        try:
            prompt_blob = str(messages).lower()
            if "accrual" in prompt_blob:
                await asyncio.sleep(0.005)
            else:
                await asyncio.sleep(0.03)
            async for chunk in base_tutor_stream(messages, info):
                yield chunk
        finally:
            in_flight -= 1

    def fake_build_gateway_model(
        model_name: str,
        *,
        api_key: str | None = None,
        role: str = "tutor",
        base_url: str = "",
        http_client: Any = None,
    ) -> Any:
        if role == "tutor":
            client_by_model[model_name] = http_client
            return FunctionModel(stream_function=slow_stream)
        if role == "judge":
            return _make_fake_judge_model(good_verdict)
        return offline_model(role)  # type: ignore[arg-type]

    monkeypatch.setattr(eval_ped_mod, "build_gateway_model", fake_build_gateway_model)

    models = ("deepseek/deepseek-v4.1-flash", "google/gemini-2.5-flash")
    case_ids = ("p01_acc_welcome", "p02_acc_followup")
    report = run_pedagogy_benchmark(
        models=models,
        case_ids=case_ids,
        retriever=local_retriever,
        api_key="vck-dry-run",
        max_concurrency=2,
        case_timeout_seconds=5.0,
    )

    # Dedicated client per candidate model, each with 60s read / 10s connect timeout, all closed on exit
    assert len(created_clients) == 2
    assert client_by_model[models[0]] is not client_by_model[models[1]]
    for client in created_clients:
        assert client.is_closed
        assert client.timeout.read == 60.0
        assert client.timeout.connect == 10.0

    # Bounded concurrency actually ran 2 tasks in parallel and preserved deterministic order
    assert peak_in_flight == 2
    assert [m["model"] for m in report["models"]] == list(models)
    for model_summary in report["models"]:
        assert [c["case_id"] for c in model_summary["cases"]] == list(case_ids)
        assert model_summary["errors"] == 0

    stderr = capsys.readouterr().err
    assert "[eval-pedagogy] 1/4 model=" in stderr
    assert "[eval-pedagogy] 4/4 model=" in stderr

    # Timeout safety cap: hanging candidate and hanging judge both record clean TimeoutError without hanging
    async def hanging_tutor(_messages: list[ModelMessage], _info: AgentInfo) -> Any:
        await asyncio.sleep(5.0)
        yield  # pragma: no cover

    monkeypatch.setattr(
        eval_ped_mod,
        "build_gateway_model",
        lambda model_name, *, role="tutor", **kw: (
            FunctionModel(stream_function=hanging_tutor) if role == "tutor" else offline_model(role)
        ),
    )
    cand_timeout_report = run_pedagogy_benchmark(
        models=("deepseek/deepseek-v4.1-flash",),
        case_ids=("p01_acc_welcome",),
        retriever=local_retriever,
        api_key="vck-dry-run",
        skip_judge=True,
        case_timeout_seconds=0.05,
    )
    assert cand_timeout_report["models"][0]["errors"] == 1
    assert "TimeoutError:" in str(cand_timeout_report["models"][0]["cases"][0]["error"])

    async def hanging_judge(_messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        await asyncio.sleep(5.0)
        return ModelResponse(parts=[])  # pragma: no cover

    monkeypatch.setattr(
        eval_ped_mod,
        "build_gateway_model",
        lambda model_name, *, role="tutor", **kw: (
            FunctionModel(hanging_judge) if role == "judge" else offline_model(role)
        ),
    )
    # Give candidate local retrieval + offline tutor ample headroom so only hanging_judge (5s) hits timeout.
    judge_timeout_report = run_pedagogy_benchmark(
        models=("deepseek/deepseek-v4.1-flash",),
        case_ids=("p09_out_of_scope_refusal",),
        retriever=local_retriever,
        api_key="vck-dry-run",
        case_timeout_seconds=0.5,
    )
    assert judge_timeout_report["models"][0]["errors"] == 1
    assert "judge_error: TimeoutError:" in str(judge_timeout_report["models"][0]["cases"][0]["error"])


# ---------------------------------------------------------------------------------------------------
# Part C: CLI unit tests for ragbot eval thresholds/retriever & ragbot eval-pedagogy
# ---------------------------------------------------------------------------------------------------


def test_cli_eval_parser_retriever_and_threshold_exit_codes(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    parser = cli.build_parser()
    parsed = parser.parse_args(["eval"])
    assert parsed.min_recall == 0.0
    assert parsed.min_grounded == 0.0
    assert parsed.max_errors is None
    assert parsed.retriever == "auto"

    monkeypatch.setattr("ragbot.cli.load_env_file", lambda *a, **k: None)
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    golden = tmp_path / "golden.json"
    golden.write_text(
        json.dumps(
            [
                {
                    "id": "g01",
                    "question": "What is survivor bias?",
                    "expected_chunk_ids": ["c1"],
                    "out_of_corpus": False,
                    "kind": "slide",
                    "notes": "",
                }
            ]
        ),
        encoding="utf-8",
    )
    out = tmp_path / "summary.json"

    seen_retriever: list[Any] = []

    def fake_run_eval(items: Any, *, settings: Settings, retriever: Any = None) -> dict[str, Any]:
        seen_retriever.append(retriever)
        return {
            "cutoff": 8,
            "item_count": len(items),
            "answered": 1,
            "errors": 0,
            "in_corpus_count": 1,
            "recall_at_cutoff": 0.5,
            "grounded_count": 1,
            "graded_count": 1,
            "grounded_rate": 1.0,
        }

    monkeypatch.setattr("ragbot.cli.run_eval", fake_run_eval)

    # 1. --retriever local passes a LocalCorpusRetriever and passes when thresholds met
    cli.main(["eval", "--golden", str(golden), "--out", str(out), "--retriever", "local", "--min-recall", "0.5"])
    assert isinstance(seen_retriever[-1], LocalCorpusRetriever)
    assert "recall@8: 0.50" in capsys.readouterr().out

    # 2. Failing --min-recall prints failure to stderr and exits 1
    with pytest.raises(SystemExit) as exc_recall:
        cli.main(["eval", "--golden", str(golden), "--out", str(out), "--min-recall", "0.90"])
    assert exc_recall.value.code == 1
    assert "threshold failed:" in capsys.readouterr().err

    # 3. Failing --min-grounded prints failure to stderr and exits 1
    def low_grounded_eval(items: Any, *, settings: Settings, retriever: Any = None) -> dict[str, Any]:
        return {
            "cutoff": 8,
            "item_count": 1,
            "answered": 1,
            "errors": 1,
            "in_corpus_count": 1,
            "recall_at_cutoff": 1.0,
            "grounded_count": 0,
            "graded_count": 1,
            "grounded_rate": 0.0,
        }

    monkeypatch.setattr("ragbot.cli.run_eval", low_grounded_eval)
    with pytest.raises(SystemExit) as exc_ground:
        cli.main(["eval", "--golden", str(golden), "--out", str(out), "--min-grounded", "0.9", "--max-errors", "1"])
    assert exc_ground.value.code == 1
    assert "grounded_rate" in capsys.readouterr().err

    # 4. --max-errors 1 allows 1 error when other thresholds are disabled
    cli.main(["eval", "--golden", str(golden), "--out", str(out), "--max-errors", "1"])

    # 5. --retriever pinecone without PINECONE_API_KEY exits naming PINECONE_API_KEY
    monkeypatch.delenv("PINECONE_API_KEY", raising=False)
    with pytest.raises(SystemExit) as exc_pc:
        cli.main(["eval", "--golden", str(golden), "--out", str(out), "--retriever", "pinecone"])
    assert PINECONE_KEY in str(exc_pc.value.code)

    # 6. --retriever pinecone with PINECONE_API_KEY constructs PineconeRetriever
    monkeypatch.setenv("PINECONE_API_KEY", "pc-test")
    built_pc = cli._eval_retriever("pinecone", Settings(pinecone_api_key="pc-test"))
    assert built_pc is not None


def test_cli_eval_pedagogy_arg_parsing_strict_and_errors(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    parser = cli.build_parser()
    parsed = parser.parse_args(
        [
            "eval-pedagogy",
            "--models",
            "deepseek/deepseek-v4.1-flash,google/gemini-2.5-flash",
            "--judge-model",
            ALT_JUDGE_MODEL,
            "--cases",
            "p01_acc_welcome,p09_out_of_scope_refusal",
            "--retriever",
            "local",
            "--strict",
        ]
    )
    assert parsed.command == "eval-pedagogy"
    assert parsed.judge_model == ALT_JUDGE_MODEL
    assert parsed.strict is True
    assert parsed.retriever == "local"

    monkeypatch.setattr("ragbot.cli.load_env_file", lambda *a, **k: None)
    out_json = tmp_path / "ped.json"
    out_md = tmp_path / "ped.md"

    # Empty --models exits cleanly
    with pytest.raises(SystemExit) as exc_empty:
        cli.main(["eval-pedagogy", "--models", " , "])
    assert "--models" in str(exc_empty.value.code)

    # Passing report with --strict exits 0 and prints leaderboard + paths
    captured_kwargs: dict[str, Any] = {}

    def fake_bench_pass(**kwargs: Any) -> dict[str, Any]:
        captured_kwargs.update(kwargs)
        return {
            "run_at": "2026-01-01T00:00:00+00:00",
            "provider": "vercel",
            "retriever": "local",
            "case_ids": ["p01_acc_welcome"],
            "models": [
                {
                    "model": "deepseek/deepseek-v4.1-flash",
                    "judge_model": DEFAULT_JUDGE_MODEL,
                    "deterministic_pass_rate": 1.0,
                    "attempt1_strict_pass_rate": 1.0,
                    "fallback_rate": 0.0,
                    "mean_beginner_clarity": 4.9,
                    "mean_grounding_faithfulness": 4.9,
                    "mean_widget_step_alignment": 4.8,
                    "mean_apple_simplicity": 4.8,
                    "total_hallucinated_claims": 0,
                    "p95_ttft_ms": 900.0,
                    "p95_total_latency_ms": 2500.0,
                    "strict_passed": True,
                    "strict_failures": [],
                }
            ],
            "all_strict_passed": True,
        }

    monkeypatch.setattr("ragbot.eval_pedagogy.run_pedagogy_benchmark", fake_bench_pass)
    cli.main(
        [
            "eval-pedagogy",
            "--models",
            "deepseek/deepseek-v4.1-flash",
            "--cases",
            "p01_acc_welcome",
            "--out",
            str(out_json),
            "--markdown-out",
            str(out_md),
            "--strict",
        ]
    )
    stdout = capsys.readouterr().out
    assert "Pedagogy Benchmark Leaderboard" in stdout
    assert f"report: {out_json}" in stdout
    assert f"leaderboard: {out_md}" in stdout
    assert captured_kwargs["models"] == ["deepseek/deepseek-v4.1-flash"]
    assert captured_kwargs["case_ids"] == ["p01_acc_welcome"]

    # Failing strict report: exits 0 without --strict, exits 1 with --strict
    def fake_bench_fail(**kwargs: Any) -> dict[str, Any]:
        rep = fake_bench_pass(**kwargs)
        rep["models"][0]["strict_passed"] = False
        rep["models"][0]["strict_failures"] = ["fallback_rate 10% > 0%"]
        rep["all_strict_passed"] = False
        return rep

    monkeypatch.setattr("ragbot.eval_pedagogy.run_pedagogy_benchmark", fake_bench_fail)
    cli.main(["eval-pedagogy", "--models", "deepseek/deepseek-v4.1-flash", "--out", str(out_json)])
    with pytest.raises(SystemExit) as exc_strict:
        cli.main(["eval-pedagogy", "--models", "deepseek/deepseek-v4.1-flash", "--out", str(out_json), "--strict"])
    assert exc_strict.value.code == 1

    # MissingKeyError, LithosAIGuardError, ValueError exit cleanly with their message
    for exc_obj in (
        MissingKeyError(f"Missing {AI_GATEWAY_KEY}"),
        LithosAIGuardError("Blocked api.lithosai.cloud"),
        ValueError("Unknown pedagogy benchmark case"),
    ):
        monkeypatch.setattr(
            "ragbot.eval_pedagogy.run_pedagogy_benchmark",
            lambda _err=exc_obj, **kw: (_ for _ in ()).throw(_err),
        )
        with pytest.raises(SystemExit) as exc_err:
            cli.main(["eval-pedagogy", "--models", "deepseek/deepseek-v4.1-flash"])
        assert str(exc_obj) in str(exc_err.value.code)
