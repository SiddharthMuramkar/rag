"""TDD tests for v2_ladder curriculum loader cross-validation and progression readiness (#95)."""

from __future__ import annotations

import json
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from core.domain import (
    LadderRung,
    LearningGoal,
    Lesson,
    LessonProgress,
    PracticeQuestion,
    RemediationPath,
    RemediationStep,
)
from core.loader import DEFAULT_CONTENT_DIR, load_curriculum
from core.progression import is_lesson_ready


def _make_v2_lesson(*, has_practice: bool = True) -> Lesson:
    return Lesson(
        lesson_id="lesson.1_02_income_statements",
        session_id="session.1_02_income_statements",
        pedagogy_version="v2_ladder",
        beats=[],
        rungs=[
            LadderRung(
                rung=1,
                title="Profitable Month, Empty Till",
                guiding_question="How can a busy clinic show profit while cash falls?",
                summary="Everyday clinic story showing bills sent vs cash collected.",
                concept_ids=["concept.income_statement", "concept.accrual_vs_cash"],
                starter_macro="clinic_scenario",
            ),
            LadderRung(
                rung=2,
                title="Shift Collection Timing",
                guiding_question="What changes when insurers pay slower?",
                summary="Interactive timing mechanism separating accrual profit from cash.",
                concept_ids=["concept.accrual_vs_cash", "concept.revenue_recognition"],
                starter_macro="accrual_vs_cash",
            ),
            LadderRung(
                rung=3,
                title="The Profit Ladder",
                guiding_question="How do Gross Profit, EBIT, and Net Income fit together?",
                summary="Formal Income Statement waterfall on Coca-Cola.",
                concept_ids=["concept.operating_income_ebit", "concept.ebitda"],
                starter_macro="three_statements",
            ),
        ],
        learning_goals=[
            LearningGoal(
                goal_id="goal.1_02.accrual_vs_cash",
                objective_id="obj.1_02_income_statements",
                concept_id="concept.accrual_vs_cash",
                statement="Explain why accrual profit differs from short-term cash flow.",
                evidence_hint="Learner contrasts earned billing with delayed cash collection.",
            ),
            LearningGoal(
                goal_id="goal.1_02.ebit_vs_ebitda",
                objective_id="obj.1_02_income_statements",
                concept_id="concept.ebitda",
                statement="Explain why EBITDA is not free cash flow.",
                evidence_hint="Learner notes EBITDA ignores equipment replacement, interest, and taxes.",
            ),
        ],
        optional_practice=(
            [
                PracticeQuestion(
                    practice_id="prac.1_02.deposit",
                    concept_id="concept.revenue_recognition",
                    prompt="A firm collects $24,000 upfront for 12 months. After 3 months, what is revenue?",
                    expected_idea="$6,000 earned revenue and $24,000 cash collected.",
                    choices=[
                        "$6,000 revenue and $24,000 cash collected",
                        "$24,000 revenue and $24,000 cash collected",
                    ],
                    correct_choice="$6,000 revenue and $24,000 cash collected",
                )
            ]
            if has_practice
            else []
        ),
    )


def _copy_content_with_v2_lesson(
    tmp_path: Path, *, lesson_override: dict[str, Any], session_id: str = "session.1_02_income_statements"
) -> Path:
    dest = tmp_path / "content"
    shutil.copytree(DEFAULT_CONTENT_DIR / "curriculum", dest / "curriculum")
    shutil.copytree(DEFAULT_CONTENT_DIR / "concepts", dest / "concepts")
    shutil.copytree(DEFAULT_CONTENT_DIR / "datasets", dest / "datasets")
    (dest / "sessions").mkdir(parents=True, exist_ok=True)
    src_file = DEFAULT_CONTENT_DIR / "sessions" / "track_1_accounting.json"
    data = json.loads(src_file.read_text(encoding="utf-8"))
    replaced = False
    for mod in data["modules"]:
        for bundle in mod["sessions"]:
            if bundle["session"]["session_id"] == session_id:
                bundle["lesson"] = lesson_override
                replaced = True
    assert replaced
    (dest / "sessions" / "track_1_accounting.json").write_text(json.dumps(data), encoding="utf-8")
    return dest


def test_is_lesson_ready_never_vacuously_true_for_v2_ladder_on_turn_1() -> None:
    lesson = _make_v2_lesson()
    fresh_progress = LessonProgress(
        user_id="user.local",
        session_id=lesson.session_id,
        current_beat_id="beat.1_02_income_statements.rung_1",
        completed_beat_ids=[],
        active_rung=1,
        visual_state={"ladder": {"phase": "rung", "wrap_up_reached": False, "rungs_visited": [1]}},
        goal_evidence={"goal.1_02.accrual_vs_cash": "not_yet", "goal.1_02.ebit_vs_ebitda": "not_yet"},
        updated_at=datetime.now(UTC),
    )
    assert is_lesson_ready(lesson, fresh_progress, None) is False
    assert is_lesson_ready(lesson, None, None) is False


def test_is_lesson_ready_true_on_v2_wrap_up_even_with_unverified_goals() -> None:
    lesson = _make_v2_lesson()
    wrap_up_progress = LessonProgress(
        user_id="user.local",
        session_id=lesson.session_id,
        current_beat_id="beat.1_02_income_statements.rung_3",
        completed_beat_ids=[],
        active_rung=3,
        visual_state={"ladder": {"phase": "wrap_up", "wrap_up_reached": True, "rungs_visited": [1, 3]}},
        goal_evidence={"goal.1_02.accrual_vs_cash": "not_yet", "goal.1_02.ebit_vs_ebitda": "observed"},
        updated_at=datetime.now(UTC),
    )
    assert is_lesson_ready(lesson, wrap_up_progress, None) is True

    active_rem = RemediationPath(
        path_id="rem.test",
        user_id="user.local",
        session_id=lesson.session_id,
        target_concept_id="concept.accrual_vs_cash",
        frontier_concept_id="concept.accounting_identity",
        steps=[RemediationStep(concept_id="concept.accounting_identity", demonstrated=False)],
        reassembled=False,
        created_at=datetime.now(UTC),
    )
    assert is_lesson_ready(lesson, wrap_up_progress, active_rem) is False


def test_loader_accepts_valid_v2_ladder_and_finds_rung_for_concept(tmp_path: Path) -> None:
    lesson = _make_v2_lesson()
    content_dir = _copy_content_with_v2_lesson(tmp_path, lesson_override=lesson.model_dump(mode="json"))
    catalog = load_curriculum(content_dir)

    loaded = catalog.get_lesson("session.1_02_income_statements")
    assert loaded.pedagogy_version == "v2_ladder"
    assert loaded.beats == []
    match = catalog.find_rung_for_concept("concept.ebitda")
    assert match is not None
    session, rung = match
    assert session.session_id == "session.1_02_income_statements"
    assert rung.rung == 3


def test_loader_rejects_invalid_v2_ladder_references_and_constraints(tmp_path: Path) -> None:
    base = _make_v2_lesson().model_dump(mode="json")

    # 1. Invalid starter_macro (lab-only macro forbidden in lessons)
    bad_macro = json.loads(json.dumps(base))
    bad_macro["rungs"][0]["starter_macro"] = "lab_workspace"
    with pytest.raises(ValueError, match="starter_macro"):
        load_curriculum(_copy_content_with_v2_lesson(tmp_path / "m1", lesson_override=bad_macro))

    # 2. Fewer than 2 learning goals
    too_few_goals = json.loads(json.dumps(base))
    too_few_goals["learning_goals"] = [too_few_goals["learning_goals"][0]]
    with pytest.raises(ValueError, match="learning_goals"):
        load_curriculum(_copy_content_with_v2_lesson(tmp_path / "m2", lesson_override=too_few_goals))

    # 3. Unknown objective_id on learning goal
    bad_obj = json.loads(json.dumps(base))
    bad_obj["learning_goals"][0]["objective_id"] = "obj.1_00_preview"
    with pytest.raises(ValueError, match="objective_id"):
        load_curriculum(_copy_content_with_v2_lesson(tmp_path / "m3", lesson_override=bad_obj))

    # 4. Unknown concept_id on rung
    bad_concept = json.loads(json.dumps(base))
    bad_concept["rungs"][1]["concept_ids"] = ["concept.does_not_exist"]
    with pytest.raises(KeyError):
        load_curriculum(_copy_content_with_v2_lesson(tmp_path / "m4", lesson_override=bad_concept))

    # 5. Non-tested lesson (1_00) declaring optional_practice
    non_test_lesson = _make_v2_lesson(has_practice=True).model_dump(mode="json")
    non_test_lesson["lesson_id"] = "lesson.1_00_preview"
    non_test_lesson["session_id"] = "session.1_00_preview"
    for g in non_test_lesson["learning_goals"]:
        g["objective_id"] = "obj.1_00_preview"
    with pytest.raises(ValueError, match="optional_practice"):
        load_curriculum(
            _copy_content_with_v2_lesson(
                tmp_path / "m5",
                lesson_override=non_test_lesson,
                session_id="session.1_00_preview",
            )
        )
