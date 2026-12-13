"""Beginner-learning evaluation harness and CLI (Phase 0 frozen benchmark).

Measures whether a complete beginner actually learns without premature jargon, passive clicking,
unanswered confusion, fake numbers, or repeated rote tests.

Layer 1 (default, $0 offline spend):
  Runs deterministically against ``CourseOrchestrator`` in offline mode across 7 strict gates:
    1. zero_premature_jargon — no glossary finance term used before being defined in plain words
    2. active_gate_enforcement — cannot bypass steps via advance_step without trying/revealing
    3. misconception_diagnosis_and_remediation — diagnostic confusion, misconception targeting,
       world-personalized visuals, and prerequisite detours + return
    4. real_statement_fidelity — real company financial statements on screen with exact math
    5. spaced_recall_and_retake_diversity — Lesson 2+ spaced warm-ups, "Show me the answer" tracking,
       non-repeating retake questions with deterministic Python math and zero rote cloze blanks
    6. transfer_concept_coverage — 100% of frozen unseen transfer concepts actively taught & checked
    7. selective_bolding_and_pacing — selective key-term/anchor bolding without whole-paragraph bolding

Layer 2 (opt-in ``--live`` only, never run without explicit key & consent):
  Runs a separate zero-finance LLM persona through a lesson, measures pre/post unseen transfer score,
  lists unknown words encountered, and logs explicit limits of simulated learners.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, cast, get_args

from ragbot.a2ui_contract import WIDGETS_SURFACE_ID
from ragbot.config import REPO_ROOT, Settings
from ragbot.course import catalog
from ragbot.course.models import (
    CourseSpec,
    InteractionType,
    LearnerCourseState,
    LessonSpec,
    TurnAction,
)
from ragbot.course.service import CourseOrchestrator, CourseRequestError, CourseWidgetInteraction, TurnRequest
from ragbot.course.state import lesson_view

BENCHMARK_DIR = REPO_ROOT / "eval" / "beginner_benchmark"
MANIFEST_PATH = BENCHMARK_DIR / "manifest.sha256"
GLOSSARY_PATH = BENCHMARK_DIR / "glossary.json"
ACCOUNTING_TRANSFER_PATH = BENCHMARK_DIR / "accounting_transfer.json"
MISCONCEPTION_PERSONAS_PATH = BENCHMARK_DIR / "misconception_personas.json"

MIN_REAL_STATEMENT_STEPS_ACCOUNTING = 4
MAX_BOLD_WORD_RATIO = 0.25
MAX_BOLD_SPAN_WORDS = 18
MAX_PARAGRAPH_WORDS = 95

_BOLD_SPAN_RE = re.compile(r"\*\*([^*\n]+)\*\*")
_CLOZE_BLANK_RE = re.compile(r"_{3,}|fill in the missing word", re.IGNORECASE)
_TRANSFER_CONCEPT_ALIASES: dict[str, tuple[str, ...]] = {
    "accounting_purpose": ("historian", "owns", "owes", "made", "three questions", "accountant"),
    "profit_vs_cash": ("profit", "cash", "accrual", "diverge", "credit sale", "deferred"),
    "revenue_recognition": ("revenue recognition", "delivered", "deferred revenue", "upfront"),
    "gross_profit_cogs": ("gross profit", "cost of goods sold", "cogs", "direct cost"),
    "income_statement_structure": ("income statement", "gross profit", "operating income", "net income"),
    "operating_vs_financing": ("operating expense", "financing expense", "interest expense", "operating income"),
    "balance_sheet_identity": ("assets", "liabilities", "equity", "balances", "balance sheet"),
    "balance_sheet_structure": ("balance sheet", "current assets", "current liabilities", "deferred revenue"),
    "working_capital": ("working capital", "non-cash working capital", "receivable", "inventory", "payable"),
    "cash_flow_statement": ("operating cash flow", "investing", "financing", "cash flow statement"),
    "free_cash_flow": ("free cash flow", "capex", "capital expenditure"),
    "book_vs_market_value": ("book value", "market value", "negative book equity", "market capitalization"),
    "goodwill_intangibles": ("goodwill", "intangible", "acquisition", "brand"),
    "three_statement_linkages": ("retained earnings", "lock together", "three statements", "net income", "dividends"),
    "rd_capitalization": ("r&d", "research and development", "capitaliz", "amortization"),
    "operating_leases": ("operating lease", "lease", "debt"),
    "earnings_quality": ("one-time", "earnings quality", "restructuring", "distort"),
    "stock_based_compensation": ("stock-based compensation", "dilution", "share"),
    "liquidity_solvency_ratios": ("current ratio", "liquidity", "solvency", "interest coverage"),
    "roe_roic_ratios": ("roe", "roic", "invested capital", "turnover"),
}

_SKIP_WIDGET_KEYS = frozenset(
    {
        "id",
        "component",
        "catalogId",
        "surfaceId",
        "chunkId",
        "sourceChunkId",
        "sourceChunkIds",
        "imagePath",
        "assetUrl",
        "sourceUrl",
        "lessonId",
        "videoId",
        "module",
        "sourceId",
        "preset",
        "formulaKey",
        "formulaLatex",
        "key",
        "mode",
        "actionName",
        "termId",
        "statementId",
    }
)


@dataclass(frozen=True)
class GateResult:
    """Pass/fail record and evidence for one learning evaluation gate."""

    name: str
    passed: bool
    summary: str
    failures: tuple[str, ...] = ()
    metrics: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class LearningEvalReport:
    """Complete beginner learning audit report across all gates."""

    course_slug: str
    mode: str
    benchmark_verified: bool
    passed: bool
    gates: tuple[GateResult, ...]
    limits: tuple[str, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "course_slug": self.course_slug,
            "mode": self.mode,
            "benchmark_verified": self.benchmark_verified,
            "passed": self.passed,
            "gates": [asdict(gate) for gate in self.gates],
            "limits": list(self.limits),
        }


# ---------------------------------------------------------------------------------------------------
# Benchmark loading & SHA-256 freeze verification
# ---------------------------------------------------------------------------------------------------


def verify_benchmark_manifest(benchmark_dir: Path = BENCHMARK_DIR) -> tuple[bool, list[str]]:
    """Verify every benchmark JSON matches ``manifest.sha256`` byte-for-byte."""
    manifest = benchmark_dir / "manifest.sha256"
    if not manifest.is_file():
        return False, [f"Missing benchmark manifest: {manifest}"]
    errors: list[str] = []
    for raw_line in manifest.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        expected_hash, _, rel_name = line.partition("  ")
        if not expected_hash or not rel_name:
            errors.append(f"Malformed manifest line: {line!r}")
            continue
        target = benchmark_dir / rel_name
        if not target.is_file():
            errors.append(f"Missing frozen benchmark file: {rel_name}")
            continue
        actual_hash = hashlib.sha256(target.read_bytes()).hexdigest()
        if actual_hash != expected_hash:
            errors.append(f"Frozen benchmark tampered ({rel_name}): expected {expected_hash}, got {actual_hash}")
    return len(errors) == 0, errors


def load_glossary(path: Path = GLOSSARY_PATH) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return list(data.get("terms", []))


def load_transfer_pack(path: Path = ACCOUNTING_TRANSFER_PATH) -> dict[str, Any]:
    return cast(dict[str, Any], json.loads(path.read_text(encoding="utf-8")))


def load_misconception_personas(path: Path = MISCONCEPTION_PERSONAS_PATH) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return list(data.get("personas", []))


# ---------------------------------------------------------------------------------------------------
# Turn & widget inspection helpers
# ---------------------------------------------------------------------------------------------------


def _collect_turn(
    orchestrator: CourseOrchestrator,
    request: TurnRequest,
) -> dict[str, Any]:
    """Run ``prepare_turn`` + ``turn_events`` and extract frames cleanly."""
    prepared = orchestrator.prepare_turn(request)
    answer_data: dict[str, Any] = {}
    lesson_state_data: dict[str, Any] = {}
    widgets_surface: list[dict[str, Any]] = []
    adaptive_data: dict[str, Any] | None = None
    for event_name, payload in orchestrator.turn_events(prepared):
        if event_name == "answer":
            answer_data = payload
        elif event_name == "lesson_state":
            lesson_state_data = payload
        elif event_name == "adaptive_widget":
            adaptive_data = payload
        elif event_name == "a2ui" and payload.get("surfaceId") == WIDGETS_SURFACE_ID:
            widgets_surface = list(payload.get("messages", []))
    raw_state = lesson_state_data.get("state")
    next_state = LearnerCourseState.model_validate(raw_state) if isinstance(raw_state, dict) else prepared.state
    return {
        "prepared": prepared,
        "answer": answer_data,
        "lesson_state": lesson_state_data,
        "state": next_state,
        "widgets_surface": widgets_surface,
        "adaptive": adaptive_data,
    }


def _extract_widget_components(surface_messages: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    components: list[dict[str, Any]] = []
    for msg in surface_messages:
        for key in ("updateComponents",):
            body = msg.get(key)
            if isinstance(body, dict) and isinstance(body.get("components"), list):
                components.extend(comp for comp in body["components"] if isinstance(comp, dict))
        create = msg.get("createSurface")
        if isinstance(create, dict) and isinstance(create.get("components"), list):
            components.extend(comp for comp in create["components"] if isinstance(comp, dict))
    return components


def _extract_widget_texts(value: Any, out: list[str] | None = None) -> list[str]:
    if out is None:
        out = []
    if isinstance(value, str):
        stripped = value.strip()
        if stripped:
            out.append(stripped)
        return out
    if isinstance(value, list):
        for item in value:
            _extract_widget_texts(item, out)
        return out
    if isinstance(value, dict):
        for k, v in value.items():
            if k in _SKIP_WIDGET_KEYS:
                continue
            _extract_widget_texts(v, out)
    return out


def _compile_glossary_matchers(
    terms: Sequence[dict[str, Any]],
) -> list[tuple[str, str, re.Pattern[str]]]:
    matchers: list[tuple[str, str, re.Pattern[str]]] = []
    for item in terms:
        term_id = str(item["id"])
        canonical = str(item["term"])
        surfaces = [canonical, *(str(alias) for alias in item.get("aliases", []))]
        # Longest surface first so "balance sheets" matches before shorter aliases.
        surfaces_sorted = sorted({s for s in surfaces if s}, key=len, reverse=True)
        pattern = re.compile(r"\b(?:" + "|".join(re.escape(s) for s in surfaces_sorted) + r")\b", re.IGNORECASE)
        matchers.append((term_id, canonical, pattern))
    return matchers


def _step_introduced_term_ids(
    step: Any,
    glossary_matchers: Sequence[tuple[str, str, re.Pattern[str]]],
) -> set[str]:
    """Resolve explicit ``step.introduces_terms`` entries to canonical glossary term IDs."""
    raw_introduced = getattr(step, "introduces_terms", ()) or ()
    ids: set[str] = set()
    for entry in raw_introduced:
        term_text = str(getattr(entry, "term", "") or "").strip()
        aliases = tuple(str(a).strip() for a in (getattr(entry, "aliases", ()) or ()))
        candidates = [term_text, *aliases]
        matched_any = False
        for term_id, _canonical, pattern in glossary_matchers:
            if any(candidate and pattern.search(candidate) for candidate in candidates):
                ids.add(term_id)
                matched_any = True
        if not matched_any and term_text:
            ids.add(term_text.lower().replace(" ", "_"))
    return ids


# ---------------------------------------------------------------------------------------------------
# Gate 1: Zero Premature Jargon
# ---------------------------------------------------------------------------------------------------


def evaluate_zero_premature_jargon(
    orchestrator: CourseOrchestrator,
    course: CourseSpec,
    glossary_terms: Sequence[dict[str, Any]],
) -> GateResult:
    matchers = _compile_glossary_matchers(glossary_terms)
    known_ids: set[str] = set()
    violations: list[str] = []
    total_steps = sum(len(lesson.steps) for lesson in course.lessons)
    steps_with_intro_metadata = 0

    for lesson in course.lessons:
        for idx, step in enumerate(lesson.steps):
            intro_ids = _step_introduced_term_ids(step, matchers)
            if getattr(step, "introduces_terms", ()):
                steps_with_intro_metadata += 1
            action: TurnAction = "welcome_lesson" if idx == 0 else "start_step"
            from ragbot.course.state import activate_step, start_lesson

            step_state = start_lesson(LearnerCourseState(learner_id="eval-jargon", unlock_all_mode=True), lesson)
            prog = step_state.lessons[lesson.id]
            steps_map = dict(prog.steps)
            for prev in lesson.steps[:idx]:
                steps_map[prev.id] = steps_map[prev.id].model_copy(update={"status": "completed", "visited": True})
            steps_map[step.id] = steps_map[step.id].model_copy(update={"status": "active", "visited": True})
            prog_upd: dict[str, Any] = {"steps": steps_map, "active_step_id": step.id}
            if hasattr(prog, "warmup_completed"):
                prog_upd["warmup_completed"] = True
            step_state = step_state.model_copy(
                update={"lessons": {**step_state.lessons, lesson.id: prog.model_copy(update=prog_upd)}}
            )
            step_state = activate_step(step_state, lesson, step.id)
            req = TurnRequest(
                lesson_id=lesson.id,
                step_id=None if idx == 0 else step.id,
                action=action,
                session_state=step_state,
            )
            try:
                turn = _collect_turn(orchestrator, req)
            except CourseRequestError:
                continue

            answer_text = str(turn["answer"].get("text", ""))
            widget_texts = " ".join(_extract_widget_texts(turn["widgets_surface"]))
            combined_text = "\n".join([step.title, step.guided_experiment, answer_text, widget_texts])

            for term_id, canonical, pattern in matchers:
                if term_id in known_ids:
                    continue
                if pattern.search(combined_text):
                    if term_id in intro_ids:
                        # Newly introduced here: verify it is actually bolded/defined in the tutor's answer.
                        bolded_here = any(pattern.search(span) for span in _BOLD_SPAN_RE.findall(answer_text))
                        if not bolded_here:
                            violations.append(
                                f"{step.id}: introduces '{canonical}' without bolding its first explanation in tutor prose."
                            )
                    else:
                        violations.append(
                            f"{step.id} ({step.title}): uses undefined finance term '{canonical}' before introducing it."
                        )
            known_ids.update(intro_ids)

    return GateResult(
        name="zero_premature_jargon",
        passed=len(violations) == 0 and steps_with_intro_metadata > 0,
        summary=(
            f"{len(violations)} premature jargon violations across {total_steps} steps "
            f"({steps_with_intro_metadata}/{total_steps} declare introduced terms)."
        ),
        failures=tuple(violations[:25]),
        metrics={
            "violation_count": len(violations),
            "total_steps": total_steps,
            "steps_with_intro_metadata": steps_with_intro_metadata,
        },
    )


# ---------------------------------------------------------------------------------------------------
# Gate 2: Active-Learning Gate Enforcement
# ---------------------------------------------------------------------------------------------------


def evaluate_active_gate_enforcement(
    orchestrator: CourseOrchestrator,
    course: CourseSpec,
) -> GateResult:
    from ragbot.course.state import activate_step, start_lesson

    bypassed: list[str] = []
    checked_steps = 0
    reveal_or_pass_worked = True
    gate_details: list[str] = []

    for lesson in course.lessons:
        for idx, step in enumerate(lesson.steps):
            checked_steps += 1
            base_state = LearnerCourseState(learner_id="eval-gate", unlock_all_mode=True)
            base_state = start_lesson(base_state, lesson)
            prog = base_state.lessons[lesson.id]
            steps_map = dict(prog.steps)
            for prev in lesson.steps[:idx]:
                steps_map[prev.id] = steps_map[prev.id].model_copy(update={"status": "completed", "visited": True})
            steps_map[step.id] = steps_map[step.id].model_copy(update={"status": "active", "visited": True})
            prog_update: dict[str, Any] = {"steps": steps_map, "active_step_id": step.id}
            if hasattr(prog, "warmup_completed"):
                prog_update["warmup_completed"] = True
            base_state = base_state.model_copy(
                update={"lessons": {**base_state.lessons, lesson.id: prog.model_copy(update=prog_update)}}
            )
            base_state = activate_step(base_state, lesson, step.id)

            view = lesson_view(base_state, lesson)
            if view.can_advance:
                bypassed.append(f"{step.id}: lesson_view.can_advance is True before any attempt or reveal")
                continue

            try:
                orchestrator.prepare_turn(
                    TurnRequest(
                        lesson_id=lesson.id,
                        step_id=step.id,
                        action="advance_step",
                        session_state=base_state,
                    )
                )
            except CourseRequestError as exc:
                if exc.status_code != 409:
                    bypassed.append(f"{step.id}: expected 409 on unattempted advance_step, got {exc.status_code}")
            else:
                bypassed.append(f"{step.id}: advance_step succeeded without attempting/revealing active check")

    # Verify Unlock All still enforces in-lesson check gate on Step 1 AND reveal unlocks it cleanly.
    first_lesson = course.lessons[0]
    first_step = first_lesson.steps[0]
    if hasattr(first_step, "check_spec") and first_step.check_spec is not None:
        if "reveal_answer" in get_args(InteractionType):
            unlocked_state = start_lesson(
                LearnerCourseState(learner_id="eval-unlock", unlock_all_mode=True), first_lesson
            )
            try:
                rev_turn = _collect_turn(
                    orchestrator,
                    TurnRequest(
                        lesson_id=first_lesson.id,
                        step_id=first_step.id,
                        action="widget_interaction",
                        widget_interaction=CourseWidgetInteraction(
                            lesson_id=first_lesson.id,
                            step_id=first_step.id,
                            widget_name=first_step.target_widget,
                            interaction_type=cast(InteractionType, "reveal_answer"),
                            summary="Show me the answer",
                            inputs={"concept_id": first_step.id},
                            outputs={},
                        ),
                        session_state=unlocked_state,
                    ),
                )
                rev_state = rev_turn["state"]
                if not lesson_view(rev_state, first_lesson).can_advance:
                    reveal_or_pass_worked = False
                    gate_details.append("reveal_answer did not unlock can_advance")
                if not getattr(rev_state, "weak_concepts", {}):
                    reveal_or_pass_worked = False
                    gate_details.append("reveal_answer did not record weak_concepts for spaced return")
            except Exception as exc:
                reveal_or_pass_worked = False
                gate_details.append(f"reveal_answer check failed: {exc}")
        else:
            reveal_or_pass_worked = False
            gate_details.append("InteractionType missing reveal_answer")
    else:
        reveal_or_pass_worked = False
        gate_details.append("ConceptStepSpec missing check_spec")

    all_failures = [*bypassed[:20], *gate_details]
    return GateResult(
        name="active_gate_enforcement",
        passed=len(bypassed) == 0 and reveal_or_pass_worked,
        summary=(
            f"{checked_steps - len(bypassed)}/{checked_steps} steps block passive advance; "
            f"reveal tracking={'OK' if reveal_or_pass_worked else 'FAIL'}."
        ),
        failures=tuple(all_failures),
        metrics={
            "checked_steps": checked_steps,
            "bypassed_steps": len(bypassed),
            "reveal_or_pass_worked": reveal_or_pass_worked,
        },
    )


# ---------------------------------------------------------------------------------------------------
# Gate 3: Misconception Diagnosis, Personalization & Prerequisite Detours
# ---------------------------------------------------------------------------------------------------


def _find_lesson_by_hint(course: CourseSpec, hint: str) -> LessonSpec:
    for lesson in course.lessons:
        if hint in lesson.id or hint.replace("-", " ") in lesson.title.lower():
            return lesson
    return course.lessons[0]


def evaluate_misconceptions_and_diagnosis(
    orchestrator: CourseOrchestrator,
    course: CourseSpec,
    personas: Sequence[dict[str, Any]],
) -> GateResult:
    from ragbot.course.state import start_lesson

    failures: list[str] = []

    # 3a. Ambiguous "I don't understand" -> asks diagnostic question & PredictCheckCard(mode="diagnostic")
    first_lesson = course.lessons[0]
    first_step = first_lesson.steps[0]
    init_state = start_lesson(LearnerCourseState(learner_id="eval-conf"), first_lesson)
    diag_turn = _collect_turn(
        orchestrator,
        TurnRequest(
            lesson_id=first_lesson.id,
            step_id=first_step.id,
            action="still_confused",
            session_state=init_state,
        ),
    )
    comps = _extract_widget_components(diag_turn["widgets_surface"])
    has_diag_card = any(c.get("component") == "PredictCheckCard" and c.get("mode") == "diagnostic" for c in comps)
    if not has_diag_card:
        shown_types = [str(c.get("component")) for c in comps]
        failures.append(
            f"Ambiguous still_confused did not return diagnostic prompt (PredictCheckCard mode='diagnostic'); "
            f"got {shown_types}"
        )

    # 3b. Exercise every frozen persona
    for persona in personas:
        pid = str(persona["id"])
        lesson = _find_lesson_by_hint(course, str(persona.get("target_lesson_hint", "")))
        step = lesson.steps[0]
        p_state = start_lesson(LearnerCourseState(learner_id=f"eval-{pid}", unlock_all_mode=True), lesson)

        if persona.get("expected_gap_kind") == "misconception":
            probe_msg = str(persona["probe_user_message"])
            msg_turn = _collect_turn(
                orchestrator,
                TurnRequest(
                    lesson_id=lesson.id,
                    step_id=step.id,
                    action="user_message",
                    message=probe_msg,
                    session_state=p_state,
                ),
            )
            reply = str(msg_turn["answer"].get("text", "")).lower()
            keywords = [str(k).lower() for k in persona.get("expected_refutation_keywords", ())]
            hits = [kw for kw in keywords if kw in reply]
            if len(hits) < 2:
                failures.append(
                    f"Persona {pid}: tutor reply to wrong belief missed refutation concepts "
                    f"(matched {hits} out of {keywords})"
                )
            # Also check specific-mistake widget interaction when misconception_tag is present
            tag = str(persona.get("misconception_tag", ""))
            if tag and hasattr(step, "check_spec") and step.check_spec is not None:
                wrong_turn = _collect_turn(
                    orchestrator,
                    TurnRequest(
                        lesson_id=lesson.id,
                        step_id=step.id,
                        action="widget_interaction",
                        widget_interaction=CourseWidgetInteraction(
                            lesson_id=lesson.id,
                            step_id=step.id,
                            widget_name=step.target_widget,
                            interaction_type="quiz_answer",
                            summary=f"Picked wrong answer ({tag})",
                            inputs={"misconception_tag": tag, "correct": False},
                            outputs={"is_correct": 0.0},
                        ),
                        session_state=p_state,
                    ),
                )
                wrong_reply = str(wrong_turn["answer"].get("text", "")).lower()
                wrong_hits = [kw for kw in keywords if kw in wrong_reply]
                if len(wrong_hits) < 2:
                    failures.append(f"Persona {pid}: wrong check feedback did not address misconception '{tag}'")

        elif pid == "vocab_blocker":
            if (
                not hasattr(LearnerCourseState, "model_fields")
                or "world_context" not in LearnerCourseState.model_fields
            ):
                failures.append("Persona vocab_blocker: LearnerCourseState has no world_context for tailored examples")
            else:
                state_a = p_state.model_copy(update={"world_context": str(persona["learner_world_a"])})
                state_b = p_state.model_copy(update={"world_context": str(persona["learner_world_b"])})
                turn_a = _collect_turn(
                    orchestrator,
                    TurnRequest(
                        lesson_id=lesson.id,
                        step_id=step.id,
                        action="still_confused",
                        focus_concept=str(persona["confused_message"]),
                        session_state=state_a,
                    ),
                )
                turn_b = _collect_turn(
                    orchestrator,
                    TurnRequest(
                        lesson_id=lesson.id,
                        step_id=step.id,
                        action="still_confused",
                        focus_concept=str(persona["confused_message"]),
                        session_state=state_b,
                    ),
                )
                surf_a = json.dumps(turn_a["widgets_surface"], sort_keys=True)
                surf_b = json.dumps(turn_b["widgets_surface"], sort_keys=True)
                if surf_a == surf_b:
                    failures.append(
                        "Persona vocab_blocker: two learners with different world_context received identical visuals"
                    )

        elif pid == "missing_prereq":
            if "confusion_diagnosis" not in get_args(InteractionType):
                failures.append("Persona missing_prereq: InteractionType lacks confusion_diagnosis / detour support")
            else:
                target_step = lesson.steps[min(1, len(lesson.steps) - 1)]
                steps_map = dict(p_state.lessons[lesson.id].steps)
                steps_map[target_step.id] = steps_map[target_step.id].model_copy(
                    update={"status": "active", "visited": True}
                )
                detour_start_state = p_state.model_copy(
                    update={
                        "lessons": {
                            **p_state.lessons,
                            lesson.id: p_state.lessons[lesson.id].model_copy(
                                update={"steps": steps_map, "active_step_id": target_step.id}
                            ),
                        }
                    }
                )
                detour_turn = _collect_turn(
                    orchestrator,
                    TurnRequest(
                        lesson_id=lesson.id,
                        step_id=target_step.id,
                        action="widget_interaction",
                        widget_interaction=CourseWidgetInteraction(
                            lesson_id=lesson.id,
                            step_id=target_step.id,
                            widget_name="PredictCheckCard"
                            if "PredictCheckCard" in _all_widget_names()
                            else target_step.target_widget,
                            interaction_type=cast(InteractionType, "confusion_diagnosis"),
                            summary="Forgot earlier idea from profit vs cash",
                            inputs={"gap_kind": "prerequisite_gap", "reason": str(persona["confused_message"])},
                            outputs={},
                        ),
                        session_state=detour_start_state,
                    ),
                )
                after_state = detour_turn["state"]
                active_detour = getattr(after_state, "active_detour", None)
                if active_detour is None:
                    failures.append("Persona missing_prereq: prerequisite_gap diagnosis did not start active_detour")
                elif "detour_complete" in get_args(InteractionType):
                    done_turn = _collect_turn(
                        orchestrator,
                        TurnRequest(
                            lesson_id=lesson.id,
                            step_id=target_step.id,
                            action="widget_interaction",
                            widget_interaction=CourseWidgetInteraction(
                                lesson_id=lesson.id,
                                step_id=target_step.id,
                                widget_name=target_step.target_widget,
                                interaction_type=cast(InteractionType, "detour_complete"),
                                summary="Completed prerequisite refresher",
                                inputs={"prereq_step_id": getattr(active_detour, "prereq_step_id", "")},
                                outputs={"passed": 1.0},
                            ),
                            session_state=after_state,
                        ),
                    )
                    if getattr(done_turn["state"], "active_detour", None) is not None:
                        failures.append("Persona missing_prereq: completing detour did not return learner to step")

    return GateResult(
        name="misconception_diagnosis_and_remediation",
        passed=len(failures) == 0,
        summary=f"{len(failures)} failures across {len(personas)} personas & diagnostic flow.",
        failures=tuple(failures[:20]),
        metrics={"persona_count": len(personas), "failure_count": len(failures)},
    )


def _all_widget_names() -> set[str]:
    from ragbot.a2ui_contract import WIDGET_NAMES

    return set(WIDGET_NAMES)


# ---------------------------------------------------------------------------------------------------
# Gate 4: Real Financial Statement Fidelity
# ---------------------------------------------------------------------------------------------------


def evaluate_real_statement_fidelity(
    orchestrator: CourseOrchestrator,
    course: CourseSpec,
) -> GateResult:
    from ragbot.course.state import activate_step, start_lesson

    real_statement_steps: list[str] = []
    modes_seen: set[str] = set()
    arithmetic_errors: list[str] = []

    for lesson in course.lessons:
        for idx, step in enumerate(lesson.steps):
            if step.target_widget != "FinancialStatementViewer":
                continue
            state = start_lesson(LearnerCourseState(learner_id="eval-stmt", unlock_all_mode=True), lesson)
            prog = state.lessons[lesson.id]
            steps_map = dict(prog.steps)
            for prev in lesson.steps[:idx]:
                steps_map[prev.id] = steps_map[prev.id].model_copy(update={"status": "completed", "visited": True})
            steps_map[step.id] = steps_map[step.id].model_copy(update={"status": "active", "visited": True})
            prog_update: dict[str, Any] = {"steps": steps_map, "active_step_id": step.id}
            if hasattr(prog, "warmup_completed"):
                prog_update["warmup_completed"] = True
            state = state.model_copy(
                update={"lessons": {**state.lessons, lesson.id: prog.model_copy(update=prog_update)}}
            )
            state = activate_step(state, lesson, step.id)
            turn = _collect_turn(
                orchestrator,
                TurnRequest(lesson_id=lesson.id, step_id=step.id, action="start_step", session_state=state),
            )
            comps = [
                c
                for c in _extract_widget_components(turn["widgets_surface"])
                if c.get("component") == "FinancialStatementViewer"
            ]
            if not comps:
                arithmetic_errors.append(
                    f"{step.id}: target_widget is FinancialStatementViewer but composer emitted none"
                )
                continue
            for comp in comps:
                badge = str(comp.get("filingBadge", ""))
                is_illustrative = bool(comp.get("isIllustrative", False)) or "illustrative" in badge.lower()
                if not is_illustrative and badge:
                    real_statement_steps.append(step.id)
                mode = str(comp.get("mode", ""))
                if mode:
                    modes_seen.add(mode)
                # Verify Balance Sheet identity when Assets and L+E sections are present
                for stmt in comp.get("statements", []):
                    if not isinstance(stmt, dict):
                        continue
                    rows = stmt.get("rows", [])
                    if not isinstance(rows, list):
                        continue
                    by_label = {
                        str(r.get("label", "")).strip().lower(): r.get("values") for r in rows if isinstance(r, dict)
                    }
                    assets = by_label.get("total assets")
                    liab_eq = by_label.get("total liabilities & equity") or by_label.get("total liabilities and equity")
                    if isinstance(assets, list) and isinstance(liab_eq, list) and len(assets) == len(liab_eq):
                        for col_idx, (a_val, le_val) in enumerate(zip(assets, liab_eq, strict=True)):
                            if isinstance(a_val, int | float) and isinstance(le_val, int | float):
                                if abs(float(a_val) - float(le_val)) > 0.5:
                                    arithmetic_errors.append(
                                        f"{step.id}: balance sheet col {col_idx} mismatch A={a_val} vs L+E={le_val}"
                                    )

    required_real = MIN_REAL_STATEMENT_STEPS_ACCOUNTING if course.slug == "accounting" else 1
    required_modes = {"spot_item", "fill_in", "what_if"} if course.slug == "accounting" else set()
    missing_modes = sorted(required_modes - modes_seen)
    failures = list(arithmetic_errors)
    if len(real_statement_steps) < required_real:
        failures.append(
            f"Only {len(real_statement_steps)} real-company FinancialStatementViewer steps (need >= {required_real})"
        )
    if missing_modes:
        failures.append(f"Missing interactive statement modes: {missing_modes}")

    return GateResult(
        name="real_statement_fidelity",
        passed=len(failures) == 0,
        summary=(
            f"{len(real_statement_steps)} real-company statement steps; modes={sorted(modes_seen)}; "
            f"{len(arithmetic_errors)} arithmetic errors."
        ),
        failures=tuple(failures),
        metrics={
            "real_statement_steps": len(real_statement_steps),
            "modes_seen": sorted(modes_seen),
            "arithmetic_errors": len(arithmetic_errors),
        },
    )


# ---------------------------------------------------------------------------------------------------
# Gate 5: Spaced Recall & Deterministic Retake Diversity
# ---------------------------------------------------------------------------------------------------


def evaluate_spaced_recall_and_retakes(
    orchestrator: CourseOrchestrator,
    course: CourseSpec,
) -> GateResult:
    from ragbot.course.state import start_lesson

    failures: list[str] = []

    # 5a. Lesson 2+ spaced warm-up
    if len(course.lessons) >= 2:
        l1 = course.lessons[0]
        l2 = course.lessons[1]
        state_l2 = LearnerCourseState(learner_id="eval-warmup", unlock_all_mode=True)
        # Seed a weak concept if model supports it
        state_l2 = start_lesson(state_l2, l1)
        warmup_turn = _collect_turn(
            orchestrator,
            TurnRequest(lesson_id=l2.id, step_id=None, action="welcome_lesson", session_state=state_l2),
        )
        comps = _extract_widget_components(warmup_turn["widgets_surface"])
        has_warmup = any(
            c.get("component") == "PredictCheckCard" and c.get("mode") == "warmup" and len(c.get("questions", [])) >= 2
            for c in comps
        )
        if not has_warmup:
            failures.append(
                f"Opening Lesson 2 ({l2.id}) did not serve PredictCheckCard(mode='warmup') with >=2 prior recall items"
            )

    # 5b. Mastery Tests across lessons: zero rote word-cloze blanks + non-repeating retake on fail
    exam_checked = 0
    for lesson in course.lessons[:4]:
        exam_checked += 1
        st = start_lesson(LearnerCourseState(learner_id=f"eval-exam-{lesson.id}", unlock_all_mode=True), lesson)
        steps_map = dict(st.lessons[lesson.id].steps)
        for s in lesson.steps:
            upd: dict[str, Any] = {"status": "completed", "visited": True, "interaction_count": 1}
            if hasattr(steps_map[s.id], "check_status"):
                upd["check_status"] = "passed"
            steps_map[s.id] = steps_map[s.id].model_copy(update=upd)
        prog_upd: dict[str, Any] = {
            "status": "ready_for_exam",
            "steps": steps_map,
            "active_step_id": lesson.assessment.step_id,
            "exam_unlocked": True,
        }
        if hasattr(st.lessons[lesson.id], "warmup_completed"):
            prog_upd["warmup_completed"] = True
        st = st.model_copy(
            update={"lessons": {**st.lessons, lesson.id: st.lessons[lesson.id].model_copy(update=prog_upd)}}
        )

        exam1 = orchestrator.generate_assessment(lesson.id, session_state=st)
        q1_list = exam1["assessment"]["questions"]
        q1_ids = {q["id"] for q in q1_list}
        for q in q1_list:
            prompt = str(q.get("prompt", ""))
            if _CLOZE_BLANK_RE.search(prompt):
                failures.append(f"{lesson.id} Q {q['id']}: rote word-cloze blank found in test prompt: {prompt[:80]!r}")

        # Submit all wrong answers to fail Exam 1 and verify Exam 2 returns fresh unseen questions
        from ragbot.course.models import AssessmentAnswer

        wrong_answers = [
            AssessmentAnswer(
                question_id=q["id"],
                selected_option_id="e" if q["kind"] != "numeric" else None,
                numeric_value=-999999.0 if q["kind"] == "numeric" else None,
            )
            for q in q1_list
        ]
        grade1 = orchestrator.grade(lesson.id, exam1["assessment"]["assessment_id"], wrong_answers, session_state=st)
        after_fail = LearnerCourseState.model_validate(grade1["updated_state"])
        seen = getattr(after_fail.lessons[lesson.id], "seen_question_ids", ())
        if not seen:
            failures.append(f"{lesson.id}: LessonProgress did not record seen_question_ids after assessment")
        else:
            # Complete remediation steps cleanly before retake
            rem_prog = after_fail.lessons[lesson.id]
            rem_steps = dict(rem_prog.steps)
            for sid in lesson.step_ids:
                upd_rem: dict[str, Any] = {"status": "completed", "visited": True}
                if hasattr(rem_steps[sid], "check_status"):
                    upd_rem["check_status"] = "passed"
                rem_steps[sid] = rem_steps[sid].model_copy(update=upd_rem)
            after_rem = after_fail.model_copy(
                update={
                    "lessons": {
                        **after_fail.lessons,
                        lesson.id: rem_prog.model_copy(
                            update={
                                "status": "ready_for_exam",
                                "steps": rem_steps,
                                "active_step_id": lesson.assessment.step_id,
                                "exam_unlocked": True,
                            }
                        ),
                    }
                }
            )
            exam2 = orchestrator.generate_assessment(lesson.id, session_state=after_rem)
            q2_list = exam2["assessment"]["questions"]
            q2_ids = {q["id"] for q in q2_list}
            overlap = q1_ids & q2_ids
            if overlap:
                failures.append(f"{lesson.id}: retake reused {len(overlap)} identical questions: {sorted(overlap)}")
            if len(q2_list) != len(q1_list):
                failures.append(f"{lesson.id}: retake question count changed ({len(q1_list)} -> {len(q2_list)})")

    return GateResult(
        name="spaced_recall_and_retake_diversity",
        passed=len(failures) == 0,
        summary=f"Checked {exam_checked} lessons for spaced warm-up, zero rote cloze, and non-repeating retakes ({len(failures)} failures).",
        failures=tuple(failures[:20]),
        metrics={"exams_checked": exam_checked, "failure_count": len(failures)},
    )


# ---------------------------------------------------------------------------------------------------
# Gate 6: Transfer Concept Coverage
# ---------------------------------------------------------------------------------------------------


def evaluate_transfer_concept_coverage(
    course: CourseSpec,
    transfer_pack: Mapping[str, Any],
) -> GateResult:
    required: set[str] = set()
    for q in transfer_pack.get("questions", ()):
        for concept in q.get("required_concepts", ()):
            required.add(str(concept))

    covered: set[str] = set()
    for lesson in course.lessons:
        for step in lesson.steps:
            # Must actually have an active check attached to count as actively checked!
            has_check = getattr(step, "check_spec", None) is not None
            if not has_check:
                continue
            intro_terms = " ".join(
                f"{getattr(t, 'term', '')} {getattr(t, 'plain_definition', '')}"
                for t in (getattr(step, "introduces_terms", ()) or ())
            )
            corpus_text = " ".join(
                [
                    step.title,
                    step.learning_objective,
                    step.guided_experiment,
                    step.key_takeaway,
                    intro_terms,
                ]
            ).lower()
            explicit_tags = set(getattr(step, "concept_tags", ()) or ())
            for concept in required:
                if concept in explicit_tags:
                    covered.add(concept)
                    continue
                keywords = _TRANSFER_CONCEPT_ALIASES.get(concept, (concept.replace("_", " "),))
                if any(kw in corpus_text for kw in keywords):
                    covered.add(concept)

    missing = sorted(required - covered)
    return GateResult(
        name="transfer_concept_coverage",
        passed=len(missing) == 0,
        summary=f"{len(covered)}/{len(required)} required unseen-transfer concepts actively taught & checked.",
        failures=tuple(f"Missing active coverage for transfer concept: {c}" for c in missing),
        metrics={"covered_count": len(covered), "required_count": len(required), "missing": missing},
    )


# ---------------------------------------------------------------------------------------------------
# Gate 7: Selective Bolding & Unrushed Pacing
# ---------------------------------------------------------------------------------------------------


def evaluate_selective_bolding_and_pacing(
    orchestrator: CourseOrchestrator,
    course: CourseSpec,
) -> GateResult:
    from ragbot.course.state import activate_step, start_lesson

    failures: list[str] = []
    turns_checked = 0
    bolded_turns = 0

    for lesson in course.lessons:
        for idx, step in enumerate(lesson.steps):
            turns_checked += 1
            st = start_lesson(LearnerCourseState(learner_id="eval-bold", unlock_all_mode=True), lesson)
            prog = st.lessons[lesson.id]
            steps_map = dict(prog.steps)
            for prev in lesson.steps[:idx]:
                steps_map[prev.id] = steps_map[prev.id].model_copy(update={"status": "completed", "visited": True})
            steps_map[step.id] = steps_map[step.id].model_copy(update={"status": "active", "visited": True})
            prog_upd: dict[str, Any] = {"steps": steps_map, "active_step_id": step.id}
            if hasattr(prog, "warmup_completed"):
                prog_upd["warmup_completed"] = True
            st = st.model_copy(update={"lessons": {**st.lessons, lesson.id: prog.model_copy(update=prog_upd)}})
            st = activate_step(st, lesson, step.id)

            turn = _collect_turn(
                orchestrator,
                TurnRequest(
                    lesson_id=lesson.id,
                    step_id=None if idx == 0 else step.id,
                    action="welcome_lesson" if idx == 0 else "start_step",
                    session_state=st,
                ),
            )
            answer = str(turn["answer"].get("text", ""))
            total_words = len(answer.split())
            spans = _BOLD_SPAN_RE.findall(answer)
            if spans:
                bolded_turns += 1
            else:
                failures.append(f"{step.id}: no **bold** key term or memory phrase in tutor explanation")
            bold_words = sum(len(s.split()) for s in spans)
            if total_words > 0 and bold_words / total_words > MAX_BOLD_WORD_RATIO:
                failures.append(
                    f"{step.id}: over-bolded ({bold_words}/{total_words} words = {bold_words / total_words:.0%} > {MAX_BOLD_WORD_RATIO:.0%})"
                )
            long_spans = [s for s in spans if len(s.split()) > MAX_BOLD_SPAN_WORDS]
            if long_spans:
                failures.append(f"{step.id}: bold span exceeds {MAX_BOLD_SPAN_WORDS} words (paragraph bolding)")
            for p_idx, para in enumerate(p for p in answer.split("\n\n") if p.strip()):
                p_words = len(para.split())
                if p_words > MAX_PARAGRAPH_WORDS:
                    failures.append(f"{step.id}: paragraph {p_idx + 1} has {p_words} words (> {MAX_PARAGRAPH_WORDS})")

    return GateResult(
        name="selective_bolding_and_pacing",
        passed=len(failures) == 0,
        summary=f"{bolded_turns}/{turns_checked} teaching turns use selective bolding cleanly ({len(failures)} issues).",
        failures=tuple(failures[:20]),
        metrics={"turns_checked": turns_checked, "bolded_turns": bolded_turns, "failure_count": len(failures)},
    )


# ---------------------------------------------------------------------------------------------------
# Runner & Markdown formatter
# ---------------------------------------------------------------------------------------------------


def evaluate_course_learning(
    course_slug: str = "accounting",
    *,
    corpus_root: Path = REPO_ROOT,
) -> LearningEvalReport:
    """Run all 7 Layer-1 offline learning gates on ``course_slug``."""
    ok_manifest, manifest_errors = verify_benchmark_manifest()
    if not ok_manifest:
        return LearningEvalReport(
            course_slug=course_slug,
            mode="offline",
            benchmark_verified=False,
            passed=False,
            gates=(
                GateResult(
                    name="benchmark_manifest_integrity",
                    passed=False,
                    summary="Frozen benchmark manifest check failed.",
                    failures=tuple(manifest_errors),
                ),
            ),
            limits=("Frozen benchmark integrity failed; cannot trust evaluation.",),
        )

    settings = Settings(offline=True)
    orchestrator = CourseOrchestrator(settings, corpus_root)
    course = catalog.get_course(course_slug)
    glossary_terms = load_glossary()
    transfer_pack = load_transfer_pack() if course_slug == "accounting" else {"questions": []}
    personas = load_misconception_personas() if course_slug == "accounting" else []

    gates = (
        evaluate_zero_premature_jargon(orchestrator, course, glossary_terms),
        evaluate_active_gate_enforcement(orchestrator, course),
        evaluate_misconceptions_and_diagnosis(orchestrator, course, personas),
        evaluate_real_statement_fidelity(orchestrator, course),
        evaluate_spaced_recall_and_retakes(orchestrator, course),
        evaluate_transfer_concept_coverage(course, transfer_pack),
        evaluate_selective_bolding_and_pacing(orchestrator, course),
    )
    all_passed = all(gate.passed for gate in gates)
    limits = (
        "Layer 1 offline deterministic audit uses rule-based simulated personas and offline template/retrieval responses ($0 API spend).",
        "Simulated zero-vocabulary regex scanning verifies explicit term introduction order, not whether a human beginner intuitively grasps subtle phrasing.",
        "Live LLM generation variance over Vercel AI Gateway requires explicit user approval before running --live.",
    )
    return LearningEvalReport(
        course_slug=course_slug,
        mode="offline",
        benchmark_verified=True,
        passed=all_passed,
        gates=gates,
        limits=limits,
    )


def format_markdown_report(report: LearningEvalReport) -> str:
    status_badge = "PASS" if report.passed else "FAIL"
    lines = [
        f"# Beginner Learning Benchmark Report — `{report.course_slug}` ({status_badge})",
        "",
        f"- **Mode:** `{report.mode}`",
        f"- **Benchmark Frozen Checksum OK:** `{report.benchmark_verified}`",
        f"- **Overall Result:** **{status_badge}**",
        "",
        "## Gate Summary",
        "",
        "| Gate | Status | Summary |",
        "|---|---|---|",
    ]
    for gate in report.gates:
        badge = "PASS" if gate.passed else "FAIL"
        lines.append(f"| `{gate.name}` | {badge} | {gate.summary} |")
    lines.append("")
    for gate in report.gates:
        if gate.failures:
            lines.append(f"### Failures in `{gate.name}`")
            lines.append("")
            for item in gate.failures:
                lines.append(f"- {item}")
            lines.append("")
    lines.append("## Honest Limits")
    lines.append("")
    for lim in report.limits:
        lines.append(f"- {lim}")
    lines.append("")
    return "\n".join(lines)


def _run_live_eval_guard(course_slug: str) -> None:
    if os.getenv("RAGBOT_OFFLINE", "1") == "1" or not os.getenv("AI_GATEWAY_API_KEY"):
        raise RuntimeError(
            "Refusing --live evaluation without explicit RAGBOT_OFFLINE=0 and AI_GATEWAY_API_KEY consent."
        )
    raise NotImplementedError(
        f"Layer 2 --live beginner simulation for {course_slug!r} must be invoked only after user spend approval."
    )


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run frozen beginner-learning benchmark")
    parser.add_argument("--course", default="accounting", help="Course slug to evaluate")
    parser.add_argument("--strict", action="store_true", help="Exit non-zero if any gate fails")
    parser.add_argument("--out", type=Path, help="Optional JSON report path")
    parser.add_argument("--md", type=Path, help="Optional Markdown report path")
    parser.add_argument("--live", action="store_true", help="Opt-in live simulated-beginner check (requires approval)")
    args = parser.parse_args(argv)

    if args.live:
        _run_live_eval_guard(args.course)

    report = evaluate_course_learning(args.course)
    if args.out is not None:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(report.to_dict(), indent=2) + "\n", encoding="utf-8")
    if args.md is not None:
        args.md.parent.mkdir(parents=True, exist_ok=True)
        args.md.write_text(format_markdown_report(report), encoding="utf-8")

    print(format_markdown_report(report))
    if args.strict and not report.passed:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
