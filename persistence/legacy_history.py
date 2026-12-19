"""Read-only history from the previous course, scoped to the signed-in account."""

import json
import math
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict

from persistence.db import Connection, Database

# Titles from the last course catalog, before the new curriculum IDs.
_LESSON_TITLES = {
    "acc-01-financial-statements-overview": "First Look: What Accounting Actually Records",
    "acc-02-cash-vs-profit": "Cash vs. Profit: Why Bank Cash and Profit Disagree",
    "acc-03-income-statement": "The Income Statement: How Profit Is Built Layer by Layer",
    "acc-04-balance-sheet": "The Balance Sheet: What a Company Owns, Owes, and Actually Built",
    "acc-05-cash-flow-statement": "The Cash Flow Statement: Following Every Dollar",
    "acc-06-how-statements-connect": "How the Three Financial Statements Lock Together",
    "acc-07-fixing-accounting": "Fixing Accounting Distortions Like an Analyst",
    "acc-08-ratios-and-real-filings": "Judging Any Real Company With Ratios and Filings",
    "stat-01-data-and-sampling": "Data, Samples & Bias in Financial Markets",
    "stat-02-descriptive-statistics": "Averages, Spread & What Typical Really Means",
    "stat-03-distributions-and-tails": "Distributions, Skewness & Fat Tails",
    "stat-04-correlation-and-regression": "Covariance, Correlation & Linear Regression",
    "stat-05-probability-expected-value": "Probability, Expected Value & Decision Trees",
    "stat-06-simulation-and-uncertainty": "Monte Carlo Simulation & Living With Uncertainty",
    "fin-01-first-steps-business-structure": "First Steps in Finance & Business Decisions",
    "fin-02-understanding-measuring-risk": "What Is Risk? Diversification & Risk Models",
    "fin-03-time-value-of-money": "Time Value of Money: Compounding & Discounting",
    "fin-04-valuing-bonds-and-yields": "Valuing Bonds, Yields & Interest Rate Risk",
    "fin-05-equity-and-option-basics": "Equity Valuation & Option Thinking Basics",
    "fin-06-inflation-rates-currencies": "Inflation, Interest Rates & Global Currencies",
    "cf-01-objective-function-governance": "The Objective Function & Corporate Governance",
    "cf-02-risk-free-rates-erp": "Risk-Free Rates & Equity Risk Premiums",
    "cf-03-regression-bottom-up-betas": "Regression Betas vs. Bottom-Up Betas",
    "cf-04-cost-of-debt-and-wacc": "Cost of Debt, Synthetic Ratings & WACC",
    "cf-05-investment-returns-npv-irr": "Measuring Investment Returns: NPV, IRR & Hurdle Rates",
    "cf-06-financing-tradeoff-optimal-mix": "The Financing Trade-Off & Optimal Capital Structure",
    "cf-07-designing-debt-moving-optimal": "Designing the Right Debt & Moving to Optimal",
    "cf-08-dividend-policy-returning-cash": "Dividend Policy, Buybacks & Returning Cash",
    "val-01-intrinsic-value-narrative-numbers": "Intrinsic Value, Myths & Narrative to Numbers",
    "val-02-discount-rates-country-risk": "Valuation Discount Rates & Operating Consistency",
    "val-03-free-cash-flows-reinvestment": "Estimating Free Cash Flows (FCFF) & Reinvestment",
    "val-04-fundamental-growth-terminal-value": "Fundamental Growth & Terminal Value Discipline",
    "val-05-loose-ends-cash-options-distress": "Loose Ends: Cash, Debt, Employee Options & Distress",
    "val-06-relative-valuation-multiples": "Relative Valuation & Multiples (PE, EV/EBITDA, PBV)",
    "val-07-young-cyclical-private-firms": "Valuing Young, Cyclical, Commodity & Private Firms",
    "val-08-real-options-synergy-acquisitions": "Real Options, Acquisition Synergy & Value Enhancement",
    "inv-01-risk-trading-costs-efficiency": "Risk, Trading Costs & Market Efficiency",
    "inv-02-momentum-technical-analysis": "Technical Analysis, Momentum & Behavioral Biases",
    "inv-03-value-investing-contrarian-activist": "Value Investing: Screeners, Contrarians & Activists",
    "inv-04-growth-investing-ipos-garp": "Growth Investing, Small Caps, IPOs & GARP",
    "inv-05-information-trading-arbitrage": "Information Trading, Earnings Surprises & Arbitrage",
    "inv-06-market-timing-indexing-alternatives": "Market Timing, Passive Indexing & Picking Your Style",
    "clc-01-six-stage-life-cycle-framework": "The Six-Stage Corporate Life Cycle Framework",
    "clc-02-startups-young-growth-firms": "Start-Ups & Young Growth Companies",
    "clc-03-scaling-transitions-growth-financing": "Scaling Up, Transitions & Growth Financing",
    "clc-04-mature-cash-cows-dividends": "Mature Cash Cows, Dividends & Valuation Stability",
    "clc-05-decline-aging-gracefully-capstone": "Decline, Aging Gracefully & Complete Finance Capstone",
}

_FINISHED_STATUSES = frozenset({"ready_for_exam", "passed", "needs_remediation"})


class LegacyLesson(BaseModel):
    """Read-only summary of one lesson from the previous course catalog."""

    model_config = ConfigDict(extra="forbid")

    lesson_id: str
    title: str
    started: bool
    finished: bool
    mastered: bool
    attempts: int
    best_score: float
    last_score: float | None


class LegacyAttempt(BaseModel):
    """Read-only assessment attempt recorded in the previous course version."""

    model_config = ConfigDict(extra="forbid")

    lesson_id: str
    title: str
    assessment_id: str
    submitted_at: datetime
    score: float | None
    max_score: float | None
    passed: bool | None


class LegacyHistory(BaseModel):
    """Paginated response returned by GET /api/course/history for a signed-in learner."""

    model_config = ConfigDict(extra="forbid")

    lessons: list[LegacyLesson]
    attempts: list[LegacyAttempt]
    next_offset: int | None


def _table_exists(conn: Connection, table: str) -> bool:
    if conn.dialect == "postgres":
        row = conn.fetch_one("SELECT to_regclass(?) IS NOT NULL AS present", (table,))
        return bool(row and row["present"])
    return conn.fetch_one("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (table,)) is not None


def _finite_number(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return number if math.isfinite(number) else None


def _lesson_score(value: Any) -> float | None:
    score = _finite_number(value)
    return score if score is not None and 0 <= score <= 1 else None


def _lesson_summaries(conn: Connection, user_id: str) -> list[LegacyLesson]:
    if not _table_exists(conn, "learner_state"):
        return []
    if conn.dialect == "postgres":
        row = conn.fetch_one(
            "SELECT state_json -> 'lessons' AS lessons FROM learner_state WHERE learner_id = ?",
            (user_id,),
        )
        lessons = row["lessons"] if row else None
    else:
        row = conn.fetch_one(
            """
            SELECT CASE WHEN json_valid(state_json) THEN
                CASE WHEN json_type(state_json, '$.lessons') = 'object' THEN json_extract(state_json, '$.lessons') END
            END AS lessons
            FROM learner_state WHERE learner_id = ?
            """,
            (user_id,),
        )
        lessons = json.loads(row["lessons"]) if row and isinstance(row["lessons"], str) else None
    if not isinstance(lessons, dict):
        return []

    summaries: list[LegacyLesson] = []
    for lesson_id, progress in sorted(lessons.items()):
        if (
            not isinstance(lesson_id, str)
            or not isinstance(progress, dict)
            or progress.get("lesson_id", lesson_id) not in (None, lesson_id)
        ):
            continue
        status = progress.get("status")
        mastered = progress.get("mastered") is True
        finished = (
            progress.get("exam_unlocked") is True
            or mastered
            or (isinstance(status, str) and status in _FINISHED_STATUSES)
        )
        attempts = progress.get("attempts")
        summaries.append(
            LegacyLesson(
                lesson_id=lesson_id,
                title=_LESSON_TITLES.get(lesson_id, lesson_id),
                started=finished or status in ("in_progress", "ready_for_exam", "passed", "needs_remediation"),
                finished=finished,
                mastered=mastered,
                attempts=attempts if type(attempts) is int and attempts >= 0 else 0,
                best_score=_lesson_score(progress.get("best_score")) or 0.0,
                last_score=_lesson_score(progress.get("last_score")),
            )
        )
    return summaries


def _attempt_summary(row: dict[str, Any]) -> LegacyAttempt:
    submitted_at = row["submitted_at"]
    if isinstance(submitted_at, str):
        submitted_at = datetime.fromisoformat(submitted_at)
    if submitted_at.tzinfo is None:
        submitted_at = submitted_at.replace(tzinfo=UTC)
    lesson_id = row["lesson_id"]
    passed = row["passed"]
    return LegacyAttempt(
        lesson_id=lesson_id,
        title=_LESSON_TITLES.get(lesson_id, lesson_id),
        assessment_id=row["assessment_id"],
        submitted_at=submitted_at,
        score=_finite_number(row["score"]),
        max_score=_finite_number(row["max_score"]),
        passed=bool(passed) if passed is not None else None,
    )


def read_legacy_history(db: Database, user_id: str, limit: int, offset: int) -> LegacyHistory:
    with db.transaction() as conn:
        lessons = _lesson_summaries(conn, user_id)
        rows = (
            conn.fetch_all(
                """
                SELECT lesson_id, assessment_id, submitted_at, score, max_score, passed
                FROM test_attempts
                WHERE workos_user_id = ?
                ORDER BY submitted_at DESC, assessment_id DESC
                LIMIT ? OFFSET ?
                """,
                (user_id, limit + 1, offset),
            )
            if _table_exists(conn, "test_attempts")
            else []
        )
    return LegacyHistory(
        lessons=lessons,
        attempts=[_attempt_summary(row) for row in rows[:limit]],
        next_offset=offset + limit if len(rows) > limit else None,
    )
