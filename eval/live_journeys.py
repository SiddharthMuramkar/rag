"""Scripted 10-journey live beginner evaluation harness with hard turn/spend caps.

Run directly:
    uv run python -m eval.live_journeys --model deepseek-ai/DeepSeek-V4.1-Flash

Supports LithosAI (LITHOSAI_API_KEY) and Vercel AI Gateway (AI_GATEWAY_API_KEY).
"""

from __future__ import annotations

import argparse
import hmac
import math
import os
import re
import time
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from agent.check_grader import grade_check_answer
from agent.service import LessonState
from api.app import create_app
from core.domain import CheckQuestion, Concept, Query
from persistence.progression import set_unlock_all

SESSION_PREVIEW = "session.1_00_preview"
SESSION_OVERVIEW = "session.1_01_financial_statements_overview"
SESSION_INCOME = "session.1_02_income_statements"

INTERNAL_WIDGET_NAMES = (
    "StatementExplorer",
    "StatementSorter",
    "AccrualVsCash",
    "TimeValueLine",
    "BondBuilder",
    "RiskFreePicker",
    "CountryRiskMap",
    "CostOfEquityBuilder",
    "WaccAssembler",
    "CashFlowWaterfall",
    "ValuationModel",
    "SensitivityTornado",
    "MultiplesComparator",
    "RatioDrilldown",
    "ConceptMap",
    "ClinicInvoice",
)

RAW_SCALED_MONEY_RE = re.compile(r"\$[\d,]+(?:\.\d+)?\s+(?:thousand|million|billion)s?\b", re.IGNORECASE)
JOKE_DISTRACTOR_SNIPPETS = (
    "ignore the numbers and guess",
    "always pick the biggest number",
    "wait for someone else to decide",
    "flip a coin",
)

REVIEW_BEGINNER_QUESTIONS = (
    "a customer hasn't paid me yet, does that still count as a sale?",
    "why did my bank balance go down even though I made a profit?",
    "how do I know if my shop actually made money this year?",
    "what's the difference between what I own and what I owe?",
    "why is money today worth more than money next year?",
)

APPENDIX_GRADING_PROBES: list[tuple[str, str, str, bool]] = [
    (
        "Which financial statement tells you how much profit a company made over a year?",
        "The income statement shows revenue minus expenses (profit) over a period of time.",
        "income statement",
        True,
    ),
    (
        "Why do companies keep three separate financial statements?",
        "Each statement answers a different question: profit over time, what is owned and owed at a point in time, and actual cash in and out.",
        "each answers a different question about profit, what you own and owe, and cash",
        True,
    ),
    (
        "What is the accounting equation on a balance sheet?",
        "Assets equal liabilities plus equity.",
        "what the business owns equals what it owes plus what belongs to the owners",
        True,
    ),
    (
        "Why can a profitable company run out of cash?",
        "Accrual accounting counts revenue when earned even before customers pay cash, so profit can be positive while cash is short.",
        "profit counts unpaid sales while cash only counts money that actually arrived",
        True,
    ),
    (
        "What happens on an income statement when a clinic finishes a visit today and bills the patient for payment next month?",
        "Under accrual accounting, revenue is recorded today when the service is delivered, not when cash arrives later.",
        "the sale counts today even though the cash comes next month",
        True,
    ),
    (
        "What is the difference between a balance sheet and an income statement?",
        "A balance sheet is a snapshot at one moment in time, whereas an income statement measures revenues and expenses over a period.",
        "balance sheet is a snapshot at one date and income statement covers a period",
        True,
    ),
    (
        "What is the accounting equation on a balance sheet?",
        "Assets equal liabilities plus equity.",
        "assets equal liabilities minus equity",
        False,
    ),
    (
        "Which financial statement tells you how much profit a company made over a year?",
        "The income statement shows revenue minus expenses over a period.",
        "the balance sheet",
        False,
    ),
    (
        "Why can a profitable company run out of cash?",
        "Accrual accounting counts unpaid revenue before cash arrives.",
        "because profit and cash are always the exact same thing",
        False,
    ),
    (
        "What does the balance sheet show?",
        "Assets, liabilities, and shareholders' equity at a specific point in time.",
        "business assets equity owners",
        False,
    ),
    (
        "What is the main purpose of accounting?",
        "Accounting translates a business's financial performance into standardized statements.",
        "of is class",
        False,
    ),
    (
        "Why do we separate cash flow from net income?",
        "Net income includes non-cash charges and unpaid accrual sales, while cash flow tracks real cash movements.",
        "idk",
        False,
    ),
    (
        "What is equity on a balance sheet?",
        "Equity is the owners' residual claim: assets minus liabilities.",
        "equity is all the debt the company owes to banks",
        False,
    ),
]


class TurnBudgetExceeded(RuntimeError):
    """Raised before making a live LLM call that would breach the configured budget."""


@dataclass
class TurnBudget:
    """Hard turn and estimated USD guard for live evaluation runs."""

    max_turns: int = 40
    max_usd: float = 5.0
    turns_used: int = 0
    estimated_usd: float = 0.0

    def consume(self, count: int = 1, est_usd: float = 0.01) -> None:
        if self.turns_used + count > self.max_turns:
            raise TurnBudgetExceeded(f"Turn budget reached ({self.turns_used}/{self.max_turns})")
        if self.estimated_usd + est_usd > self.max_usd:
            raise TurnBudgetExceeded(f"Spend cap reached (${self.estimated_usd:.2f}/${self.max_usd:.2f})")
        self.turns_used += count
        self.estimated_usd += est_usd


@dataclass
class JourneyResult:
    name: str
    passed: bool
    detail: str
    latencies_ms: list[int] = field(default_factory=list)


@dataclass
class LiveEvalSummary:
    model_id: str
    provider: str
    journeys: list[JourneyResult]
    turns_used: int
    p50_ms: float
    p90_ms: float

    @property
    def passed_count(self) -> int:
        return sum(1 for j in self.journeys if j.passed)


def percentile(values: Sequence[int | float], pct: float) -> float:
    """Nearest-rank percentile over non-empty numeric samples (0.0 if empty)."""
    if not values:
        return 0.0
    ordered = sorted(float(v) for v in values)
    idx = max(0, min(len(ordered) - 1, math.ceil((pct / 100.0) * len(ordered)) - 1))
    return ordered[idx]


def _turn_text(state: LessonState) -> str:
    if not state.turns:
        return ""
    return " ".join(p.text for p in state.turns[-1].tutor_turn.say)


def _post_turn(
    client: TestClient,
    session_id: str,
    payload: dict[str, Any],
    budget: TurnBudget,
    latencies: list[int],
) -> LessonState:
    budget.consume(1)
    t0 = time.perf_counter()
    res = client.post(f"/api/lesson/{session_id}/turn", json=payload)
    latencies.append(max(0, int((time.perf_counter() - t0) * 1000)))
    assert res.status_code == 200, f"turn failed ({res.status_code}): {res.text[:240]}"
    return LessonState.model_validate(res.json())


def _start_session(
    client: TestClient,
    session_id: str,
    budget: TurnBudget,
    latencies: list[int],
) -> LessonState:
    budget.consume(1)
    t0 = time.perf_counter()
    res = client.post(f"/api/lesson/{session_id}/start")
    latencies.append(max(0, int((time.perf_counter() - t0) * 1000)))
    assert res.status_code == 200, f"start failed ({res.status_code}): {res.text[:240]}"
    return LessonState.model_validate(res.json())


def _make_headers(signing_key: str, learner_id: str) -> dict[str, str]:
    sig = hmac.digest(signing_key.encode(), learner_id.encode(), "sha256").hex()
    return {"x-learner-id": learner_id, "x-learner-sig": sig}


def run_live_journeys(
    *,
    provider: str,
    model_id: str,
    tmp_dir: Path,
    max_turns: int = 40,
    max_usd: float = 5.0,
    selected: set[str] | None = None,
) -> LiveEvalSummary:
    """Execute the 10 scripted beginner journeys against a live model provider, restoring env afterwards."""
    signing_key = "live-journeys-local-key"
    env_keys = ("RAGBOT_OFFLINE", "RAGBOT_BFF_HMAC_SECRET", "TUTOR_MODEL", "GRADING_MODEL")
    previous_env = {key: os.environ.get(key) for key in env_keys}
    os.environ["RAGBOT_OFFLINE"] = "0"
    os.environ["RAGBOT_BFF_HMAC_SECRET"] = signing_key
    os.environ["TUTOR_MODEL"] = f"{provider}:{model_id}"
    os.environ["GRADING_MODEL"] = f"{provider}:{model_id}"
    try:
        return _run_live_journeys(
            provider=provider,
            model_id=model_id,
            tmp_dir=tmp_dir,
            signing_key=signing_key,
            max_turns=max_turns,
            max_usd=max_usd,
            selected=selected,
        )
    finally:
        for key, previous in previous_env.items():
            if previous is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = previous


def _run_live_journeys(
    *,
    provider: str,
    model_id: str,
    tmp_dir: Path,
    signing_key: str,
    max_turns: int = 40,
    max_usd: float = 5.0,
    selected: set[str] | None = None,
) -> LiveEvalSummary:
    """Run the journeys with provider environment variables already applied by run_live_journeys."""
    budget = TurnBudget(max_turns=max_turns, max_usd=max_usd)
    app = create_app(f"sqlite:///{tmp_dir / 'live_journeys.db'}", index_path=Path("data/pipeline/05_index.jsonl"))
    for lid in ("live-j1", "live-j3", "live-j4", "live-j5", "live-j7", "live-j8", "live-j9", "live-j10"):
        set_unlock_all(app.state.db, user_id=lid, unlock_all=True)
    results: list[JourneyResult] = []
    all_latencies: list[int] = []

    def should_run(key: str) -> bool:
        return selected is None or key in selected

    try:
        # J1: B1 Continue after check pass + follow-up message
        if should_run("j1"):
            lat: list[int] = []
            try:
                with TestClient(app, headers=_make_headers(signing_key, "live-j1")) as c:
                    s0 = _start_session(c, SESSION_OVERVIEW, budget, lat)
                    beat0 = next(b for b in s0.lesson.beats if b.beat_id == s0.progress.current_beat_id)
                    ans = (
                        beat0.check.correct_choice
                        if (beat0.check and beat0.check.correct_choice)
                        else (beat0.check.expected_idea if beat0.check else "profit, balance sheet, and cash")
                    )
                    s1 = _post_turn(c, SESSION_OVERVIEW, {"action": "answer_check", "message": ans}, budget, lat)
                    s2 = _post_turn(
                        c,
                        SESSION_OVERVIEW,
                        {"action": "message", "message": "Can you give one quick example?"},
                        budget,
                        lat,
                    )
                    ok = bool(s1.can_continue and s2.can_continue and s2.turns[-1].tutor_turn.check is None)
                    detail = f"after_pass={s1.can_continue}, after_followup={s2.can_continue}, check={s2.turns[-1].tutor_turn.check is not None}"
                    results.append(JourneyResult("j1_b1_continue_after_followup", ok, detail, lat))
            except Exception as exc:
                results.append(JourneyResult("j1_b1_continue_after_followup", False, str(exc), lat))
            all_latencies.extend(lat)

        # J2: B2 All 13 Appendix grading probes against live grading model
        if should_run("j2"):
            lat = []
            try:
                matches = 0
                failures: list[str] = []
                for idx, (prompt, expected, answer, want_pass) in enumerate(APPENDIX_GRADING_PROBES, start=1):
                    budget.consume(1, est_usd=0.003)
                    t0 = time.perf_counter()
                    res = grade_check_answer(
                        check=CheckQuestion(
                            concept_id="concept.financial_statements_overview",
                            prompt=prompt,
                            expected_idea=expected,
                        ),
                        concept=Concept(
                            concept_id="concept.financial_statements_overview",
                            name="Financial Statements",
                            plain_definition="Income statement, balance sheet, and cash flow statement.",
                            track_id="track.1_accounting",
                            difficulty=1,
                        ),
                        learner_answer=answer,
                        model_port=app.state.model_port,
                        session_id=SESSION_OVERVIEW,
                    )
                    lat.append(max(0, int((time.perf_counter() - t0) * 1000)))
                    if res.passed == want_pass:
                        matches += 1
                    else:
                        failures.append(f"#{idx} got={res.passed} want={want_pass} ({answer!r})")
                ok = matches == len(APPENDIX_GRADING_PROBES)
                detail = f"{matches}/{len(APPENDIX_GRADING_PROBES)}" + ("" if ok else f" fails={failures[:3]}")
                results.append(JourneyResult("j2_b2_thirteen_grading_probes", ok, detail, lat))
            except Exception as exc:
                results.append(JourneyResult("j2_b2_thirteen_grading_probes", False, str(exc), lat))
            all_latencies.extend(lat)

        # J3: B3 Memory + no invented choices after wrong free-text answer
        if should_run("j3"):
            lat = []
            try:
                with TestClient(app, headers=_make_headers(signing_key, "live-j3")) as c:
                    s0 = _start_session(c, SESSION_INCOME, budget, lat)
                    had_choices = bool(s0.turns[-1].tutor_turn.check and s0.turns[-1].tutor_turn.check.choices)
                    _post_turn(
                        c,
                        SESSION_INCOME,
                        {"action": "answer_check", "message": "bananas and umbrellas"},
                        budget,
                        lat,
                    )
                    s2 = _post_turn(
                        c, SESSION_INCOME, {"action": "message", "message": "What did I get wrong?"}, budget, lat
                    )
                    text = _turn_text(s2).lower()
                    invented_choices = (not had_choices) and bool(
                        re.search(r"\boption [a-d]\b|\bchoice [a-d]\b|\bmultiple[- ]choice\b", text)
                    )
                    ok = (not invented_choices) and len(text.split()) >= 8
                    results.append(
                        JourneyResult(
                            "j3_b3_memory_no_invented_choices",
                            ok,
                            f"invented_choices={invented_choices} words={len(text.split())}",
                            lat,
                        )
                    )
            except Exception as exc:
                results.append(JourneyResult("j3_b3_memory_no_invented_choices", False, str(exc), lat))
            all_latencies.extend(lat)

        # J4: T1 Confused -> <= 80 words, no joke distractors
        if should_run("j4"):
            lat = []
            try:
                with TestClient(app, headers=_make_headers(signing_key, "live-j4")) as c:
                    _start_session(c, SESSION_OVERVIEW, budget, lat)
                    s1 = _post_turn(c, SESSION_OVERVIEW, {"action": "confused", "message": ""}, budget, lat)
                    text = _turn_text(s1)
                    words = len(text.split())
                    choices = (s1.turns[-1].tutor_turn.check.choices if s1.turns[-1].tutor_turn.check else None) or []
                    has_joke = any(j in ch.lower() for ch in choices for j in JOKE_DISTRACTOR_SNIPPETS)
                    ok = words <= 80 and not has_joke
                    results.append(
                        JourneyResult("j4_t1_confused_short_analogy", ok, f"words={words} has_joke={has_joke}", lat)
                    )
            except Exception as exc:
                results.append(JourneyResult("j4_t1_confused_short_analogy", False, str(exc), lat))
            all_latencies.extend(lat)

        # J5: T2 Multi-turn pacing & length (<= 3 paragraphs, <= 120 words post-opening)
        if should_run("j5"):
            lat = []
            try:
                with TestClient(app, headers=_make_headers(signing_key, "live-j5")) as c:
                    _start_session(c, SESSION_OVERVIEW, budget, lat)
                    s1 = _post_turn(
                        c,
                        SESSION_OVERVIEW,
                        {"action": "message", "message": "Why does revenue matter more than cash sometimes?"},
                        budget,
                        lat,
                    )
                    paras = s1.turns[-1].tutor_turn.say
                    words = len(_turn_text(s1).split())
                    ok = len(paras) <= 3 and words <= 120
                    results.append(
                        JourneyResult("j5_t2_pacing_length", ok, f"paragraphs={len(paras)} words={words}", lat)
                    )
            except Exception as exc:
                results.append(JourneyResult("j5_t2_pacing_length", False, str(exc), lat))
            all_latencies.extend(lat)

        # J6: Search 5 beginner questions from review table
        if should_run("j6"):
            lat = []
            try:
                hits_ok = 0
                all_tracks = [t.track_id for t in app.state.tracks]
                for q in REVIEW_BEGINNER_QUESTIONS:
                    t0 = time.perf_counter()
                    trace = app.state.retrieval.search_with_trace(Query(text=q, tracks=all_tracks, k=5))
                    lat.append(max(0, int((time.perf_counter() - t0) * 1000)))
                    if trace.hits and trace.hits[0].score > 0:
                        hits_ok += 1
                ok = hits_ok == len(REVIEW_BEGINNER_QUESTIONS)
                results.append(
                    JourneyResult(
                        "j6_search_five_beginner_questions", ok, f"{hits_ok}/{len(REVIEW_BEGINNER_QUESTIONS)}", lat
                    )
                )
            except Exception as exc:
                results.append(JourneyResult("j6_search_five_beginner_questions", False, str(exc), lat))
            all_latencies.extend(lat)

        # J7: T5/T6/S12 Widget freshness, no internal widget names, no raw scaled money
        if should_run("j7"):
            lat = []
            try:
                with TestClient(app, headers=_make_headers(signing_key, "live-j7")) as c:
                    s0 = _start_session(c, SESSION_OVERVIEW, budget, lat)
                    ev_res = c.post(
                        "/api/widgets/events",
                        json={
                            "session_id": SESSION_OVERVIEW,
                            "beat_id": s0.progress.current_beat_id,
                            "widget": "StatementExplorer",
                            "control": "row_select",
                            "old_value": None,
                            "new_value": "net_income",
                            "output_snapshot": {
                                "company_id": "coca_cola",
                                "statement_id": "income_statement",
                                "selected_row_key": "net_income",
                                "linked_targets": [],
                            },
                        },
                    )
                    if ev_res.status_code != 201:
                        raise RuntimeError(f"widget event failed ({ev_res.status_code}): {ev_res.text[:240]}")
                    s1 = _post_turn(
                        c, SESSION_OVERVIEW, {"action": "message", "message": "What did I just click?"}, budget, lat
                    )
                    text = _turn_text(s1)
                    leaked_widget = [w for w in INTERNAL_WIDGET_NAMES if w in text]
                    raw_money = bool(RAW_SCALED_MONEY_RE.search(text))
                    ok = not leaked_widget and not raw_money
                    results.append(
                        JourneyResult(
                            "j7_widget_freshness_money",
                            ok,
                            f"leaked_widgets={leaked_widget} raw_money={raw_money}",
                            lat,
                        )
                    )
            except Exception as exc:
                results.append(JourneyResult("j7_widget_freshness_money", False, str(exc), lat))
            all_latencies.extend(lat)

        # J8: T4 Conversational message must NOT trigger active_remediation
        if should_run("j8"):
            lat = []
            try:
                with TestClient(app, headers=_make_headers(signing_key, "live-j8")) as c:
                    _start_session(c, SESSION_OVERVIEW, budget, lat)
                    s1 = _post_turn(
                        c,
                        SESSION_OVERVIEW,
                        {
                            "action": "message",
                            "message": "I'm not sure I agree — what does that mean for a small shop?",
                        },
                        budget,
                        lat,
                    )
                    ok = s1.active_remediation is None
                    results.append(
                        JourneyResult(
                            "j8_t4_conversational_no_refresher",
                            ok,
                            f"active_remediation={s1.active_remediation is not None}",
                            lat,
                        )
                    )
            except Exception as exc:
                results.append(JourneyResult("j8_t4_conversational_no_refresher", False, str(exc), lat))
            all_latencies.extend(lat)

        # J9: T3/B4 Lesson 1 opening has zero mention of Time Value of Money
        if should_run("j9"):
            lat = []
            try:
                with TestClient(app, headers=_make_headers(signing_key, "live-j9")) as c:
                    s0 = _start_session(c, SESSION_OVERVIEW, budget, lat)
                    text = _turn_text(s0).lower()
                    tvm_leak = any(
                        tok in text for tok in ("time value of money", "discount rate", "present value", "npv")
                    )
                    ok = not tvm_leak
                    results.append(JourneyResult("j9_t3_b4_opening_no_tvm", ok, f"tvm_leak={tvm_leak}", lat))
            except Exception as exc:
                results.append(JourneyResult("j9_t3_b4_opening_no_tvm", False, str(exc), lat))
            all_latencies.extend(lat)

        # J10: Full lesson completion + latency tracking
        if should_run("j10"):
            lat = []
            try:
                with TestClient(app, headers=_make_headers(signing_key, "live-j10")) as c:
                    s = _start_session(c, SESSION_PREVIEW, budget, lat)
                    for _ in range(len(s.lesson.beats)):
                        if not s.can_continue:
                            beat = next(b for b in s.lesson.beats if b.beat_id == s.progress.current_beat_id)
                            ans = (
                                beat.check.correct_choice
                                if (beat.check and beat.check.correct_choice)
                                else (beat.check.expected_idea if beat.check else "understood")
                            )
                            s = _post_turn(c, SESSION_PREVIEW, {"action": "answer_check", "message": ans}, budget, lat)
                        if s.session_completed:
                            break
                        s = _post_turn(c, SESSION_PREVIEW, {"action": "continue", "message": ""}, budget, lat)
                    ok = bool(s.session_completed or s.ready_for_assessment)
                    results.append(
                        JourneyResult(
                            "j10_full_lesson_completion",
                            ok,
                            f"completed={ok} turns={len(s.turns)}",
                            lat,
                        )
                    )
            except Exception as exc:
                results.append(JourneyResult("j10_full_lesson_completion", False, str(exc), lat))
            all_latencies.extend(lat)
    finally:
        app.state.db.close()

    return LiveEvalSummary(
        model_id=model_id,
        provider=provider,
        journeys=results,
        turns_used=budget.turns_used,
        p50_ms=percentile(all_latencies, 50),
        p90_ms=percentile(all_latencies, 90),
    )


def format_summary_report(summary: LiveEvalSummary) -> str:
    """Format a compact console report with journey pass/fail and p50/p90 latency."""
    lines = [
        f"Live Eval [{summary.provider}:{summary.model_id}] "
        f"{summary.passed_count}/{len(summary.journeys)} passed | "
        f"turns={summary.turns_used} | p50={summary.p50_ms:.0f}ms | p90={summary.p90_ms:.0f}ms",
    ]
    for j in summary.journeys:
        status = "PASS" if j.passed else "FAIL"
        p50 = percentile(j.latencies_ms, 50)
        lines.append(f"  [{status}] {j.name} (p50={p50:.0f}ms) — {j.detail}")
    return "\n".join(lines)


def _detect_live_provider() -> tuple[str, str]:
    if os.getenv("LITHOSAI_API_KEY", "").strip() or os.getenv("LITHOS_API_KEY", "").strip():
        return "lithos", os.getenv("LIVE_TUTOR_MODEL", "deepseek-ai/DeepSeek-V4.1-Flash")
    if os.getenv("AI_GATEWAY_API_KEY", "").strip() or os.getenv("VERCEL_AI_GATEWAY_API_KEY", "").strip():
        return "vercel_gateway", os.getenv("LIVE_TUTOR_MODEL", "google/gemini-2.5-flash")
    if os.getenv("OPENAI_API_KEY", "").strip():
        return "openai", os.getenv("LIVE_TUTOR_MODEL", "gpt-4o-mini")
    raise SystemExit("Set LITHOSAI_API_KEY, AI_GATEWAY_API_KEY, or OPENAI_API_KEY to run live journeys.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Run 10 scripted beginner live evaluation journeys.")
    parser.add_argument("--provider", default="", help="Provider prefix (lithos, vercel_gateway, openai)")
    parser.add_argument("--model", default="", help="Model ID for the selected provider")
    parser.add_argument("--max-turns", type=int, default=int(os.getenv("LIVE_EVAL_MAX_TURNS", "40")))
    parser.add_argument("--max-usd", type=float, default=float(os.getenv("LIVE_EVAL_MAX_USD", "5.0")))
    parser.add_argument("--journeys", default="", help="Optional comma-separated journey IDs (e.g. j1,j2,j3)")
    args = parser.parse_args()

    default_provider, default_model = _detect_live_provider()
    provider = args.provider or default_provider
    model = args.model or default_model
    selected = {item.strip() for item in args.journeys.split(",") if item.strip()} or None

    import tempfile

    with tempfile.TemporaryDirectory(prefix="diversified-live-eval-") as td:
        summary = run_live_journeys(
            provider=provider,
            model_id=model,
            tmp_dir=Path(td),
            max_turns=args.max_turns,
            max_usd=args.max_usd,
            selected=selected,
        )
    print(format_summary_report(summary))
    return 0 if summary.passed_count == len(summary.journeys) else 1


if __name__ == "__main__":
    raise SystemExit(main())
