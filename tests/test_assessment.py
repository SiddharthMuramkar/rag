"""End-to-end Phase 4 assessment engine, isolated surface, grading, gating, retakes, and /dev/items tests."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from api.app import create_app
from assessment.grader import grade_item, normalize_unit
from assessment.item_bank import load_seed_items
from assessment.ports import RubricGradeOutput
from assessment.remediation import find_remediation_beats
from assessment.sampler import sample_assessment
from core.domain import (
    Chunk,
    ClassificationItem,
    CriterionScore,
    InterpretationItem,
    ModelTaskItem,
    MultipleChoiceItem,
    NumericItem,
    Response,
)
from core.loader import load_curriculum
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.ports import VectorRecord
from retrieval.service import RetrievalService


class _StubRubricGrader:
    """Deterministic stub implementing RubricGraderPort for pure unit tests."""

    def __init__(self, *, score_ratio: float = 1.0) -> None:
        self._ratio = score_ratio
        self.calls: list[tuple[str, str]] = []

    def grade_interpretation(
        self,
        *,
        item: InterpretationItem,
        response_text: str,
        session_id: str | None = None,
    ) -> RubricGradeOutput:
        self.calls.append((item.item_id, response_text))
        scores = [
            CriterionScore(
                criterion_id=c.criterion_id,
                points_awarded=int(round(c.max_points * self._ratio)),
                max_points=c.max_points,
                justification=f"Evaluated {c.criterion_id}.",
            )
            for c in item.rubric
        ]
        return RubricGradeOutput(
            criterion_scores=scores,
            justification="Stub rubric evaluation complete.",
        )


def _response_for(item_id: str, answer: dict[str, Any], *, work_shown: str | None = None) -> Response:
    return Response(
        response_id=f"resp.{item_id}",
        attempt_id="att.unit",
        item_id=item_id,
        answer=answer,
        work_shown=work_shown,
        answered_at=datetime(2026, 12, 16, 12, 0, tzinfo=UTC),
    )


def _correct_answer_for_item(item: Any) -> tuple[dict[str, Any], str | None]:
    """Compute a valid correct answer payload for any of the 5 Item types."""
    if isinstance(item, MultipleChoiceItem):
        return {"selected_option_id": item.correct_option_id}, None
    if isinstance(item, NumericItem):
        return {"value": item.expected_value, "unit": item.unit}, "Computed directly from filing inputs."
    if isinstance(item, ClassificationItem):
        return {"mapping": dict(item.expected_mapping)}, None
    if isinstance(item, InterpretationItem):
        # Craft a thorough grounded response referencing all rubric criteria keywords.
        criteria_text = " ".join(c.description for c in item.rubric)
        return {"text": f"Based on the filing excerpt ({item.artifact_excerpt}), {criteria_text}"}, None
    if isinstance(item, ModelTaskItem):
        updated = dict(item.initial_props)
        updated.update(item.expected_assertions)
        return {"inputs": updated, "outputs": dict(item.expected_assertions)}, None
    raise AssertionError(f"Unsupported item type: {type(item)}")


def _wrong_answer_for_item(item: Any) -> tuple[dict[str, Any], str | None]:
    """Craft a clearly wrong answer for any Item type."""
    if isinstance(item, MultipleChoiceItem):
        return {"selected_option_id": item.distractors[0].option_id}, None
    if isinstance(item, NumericItem):
        return {"value": item.expected_value + item.tolerance * 20.0 + 100.0, "unit": item.unit}, None
    if isinstance(item, ClassificationItem):
        first_item = item.prompt_items[0]
        wrong_cat = next(c for c in item.categories if c != item.expected_mapping[first_item])
        return {"mapping": {first_item: wrong_cat}}, None
    if isinstance(item, InterpretationItem):
        return {"text": "No idea."}, None
    if isinstance(item, ModelTaskItem):
        return {"inputs": dict(item.initial_props), "outputs": {}}, None
    raise AssertionError(f"Unsupported item type: {type(item)}")


def _seed_retrieval_for_dev_gen(app: Any) -> None:
    """Populate in-memory retrieval store with grounded Damodaran chunks for /api/dev/items/generate."""
    store = InMemoryVectorStore()
    embeddings = LocalHashEmbeddings()
    reranker = LexicalHybridReranker()
    chunks = [
        Chunk(
            chunk_id="chunk.gen_bs",
            source_id="src.accounting_101",
            source_kind="slide",
            track_id="track.1_accounting",
            module_id="module.1_1_three_statements",
            concept_ids=["concept.balance_sheet", "concept.accounting_identity", "concept.income_statement"],
            locator="Accounting 101 · Slide 12",
            difficulty=1,
            text=(
                "The balance sheet is a point-in-time snapshot enforcing Assets = Liabilities + Equity. "
                "The income statement measures revenues earned and expenses incurred over a period."
            ),
            text_for_embedding="balance sheet accounting identity assets liabilities equity income statement",
        ),
        Chunk(
            chunk_id="chunk.gen_wacc",
            source_id="src.corp_fin_wacc",
            source_kind="slide",
            track_id="track.3_foundations_of_finance",
            module_id="module.3_3_wacc",
            concept_ids=["concept.wacc", "concept.capital_structure_weights", "concept.after_tax_cost_of_debt"],
            locator="Cost of Capital · Slide 18",
            difficulty=2,
            text=(
                "WACC blends cost of equity and after-tax cost of debt using current market-value weights, "
                "not historical book values."
            ),
            text_for_embedding="wacc market value weights cost of equity after tax cost of debt",
        ),
    ]
    vectors = embeddings.embed_texts([c.text_for_embedding for c in chunks])
    store.upsert([VectorRecord(chunk=c, vector=v) for c, v in zip(chunks, vectors, strict=True)])
    svc = RetrievalService(
        store=store,
        embeddings=embeddings,
        reranker=reranker,
        db=app.state.db,
    )
    app.state.retrieval = svc
    app.state.item_generator._retrieval = svc


def _build_test_client(tmp_path: Path, monkeypatch: Any) -> tuple[Any, TestClient]:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'assessment_test.db'}")
    app = create_app()
    _seed_retrieval_for_dev_gen(app)
    return app, TestClient(app)


def test_deterministic_graders_all_five_item_types_and_anti_spoofing() -> None:
    """Verify MC misconception routing, numeric tolerance + unit check, classification, model_task anti-spoof, and rubric grading."""
    catalog = load_curriculum()
    items_by_id = {it.item_id: it for it in load_seed_items(catalog)}

    # 1. Multiple choice: correct, named misconception distractor, and Official solution appendix
    stub_pass = _StubRubricGrader(score_ratio=1.0)
    mc_item = items_by_id["item.1_02_income_statements_q01"]
    assert isinstance(mc_item, MultipleChoiceItem)
    g_mc_ok = grade_item(
        mc_item,
        _response_for(mc_item.item_id, {"selected_option_id": "opt_a"}),
        rubric_grader=stub_pass,
    )
    assert g_mc_ok.correct is True
    assert g_mc_ok.remediation is None
    assert "Official solution:" in g_mc_ok.justification

    g_mc_bad = grade_item(
        mc_item,
        _response_for(mc_item.item_id, {"selected_option_id": "opt_b"}),
        rubric_grader=stub_pass,
    )
    assert g_mc_bad.correct is False
    assert g_mc_bad.remediation is not None
    assert g_mc_bad.remediation.concept_id == "concept.income_statement"
    assert g_mc_bad.remediation.beat_id == "beat.1_02_income_statements_01_framing"
    assert "Official solution:" in g_mc_bad.justification

    # 1b. Track 2-6 MC distractor with misconception=None degrades cleanly without boilerplate (S4)
    mc_null_item = items_by_id["item.5_15_pe_ratios_q01"]
    assert isinstance(mc_null_item, MultipleChoiceItem)
    g_mc_null = grade_item(
        mc_null_item,
        _response_for(mc_null_item.item_id, {"selected_option_id": "opt_a"}),
        rubric_grader=stub_pass,
    )
    assert g_mc_null.correct is False
    assert "Does not match Damodaran" not in g_mc_null.justification
    assert "Not quite. The right choice is:" in g_mc_null.justification
    assert "Official solution:" in g_mc_null.justification

    # Unanswered MC
    g_mc_empty = grade_item(mc_item, None, rubric_grader=stub_pass)
    assert g_mc_empty.correct is False
    assert "No answer" in g_mc_empty.justification

    # 2. Numeric: unit normalization, tolerance pass, out-of-tolerance fail, wrong unit fail, work_shown echoed
    num_item = items_by_id["item.1_03_balance_sheets_num01"]
    assert isinstance(num_item, NumericItem)
    assert normalize_unit("pct") == "%"
    assert normalize_unit("percent") == "%"
    assert normalize_unit("USD millions") == "$m"

    g_num_ok = grade_item(
        num_item,
        _response_for(num_item.item_id, {"value": 21098.5, "unit": "USD millions"}, work_shown="86381 - 65283 = 21098"),
        rubric_grader=stub_pass,
    )
    assert g_num_ok.correct is True
    assert "Work shown was recorded" in g_num_ok.justification
    assert "Official solution:" in g_num_ok.justification

    g_num_wrong_unit = grade_item(
        num_item,
        _response_for(num_item.item_id, {"value": 21098.0, "unit": "%"}),
        rubric_grader=stub_pass,
    )
    assert g_num_wrong_unit.correct is False
    assert "unit" in g_num_wrong_unit.justification.lower()

    g_num_far = grade_item(
        num_item,
        _response_for(num_item.item_id, {"value": 25000.0, "unit": "$M"}),
        rubric_grader=stub_pass,
    )
    assert g_num_far.correct is False

    # 3. Classification: full match & partial miss
    cls_item = items_by_id["item.1_02_income_statements_cls01"]
    assert isinstance(cls_item, ClassificationItem)
    g_cls_ok = grade_item(
        cls_item,
        _response_for(cls_item.item_id, {"mapping": dict(cls_item.expected_mapping)}),
        rubric_grader=stub_pass,
    )
    assert g_cls_ok.correct is True

    bad_map = dict(cls_item.expected_mapping)
    bad_map["Long-Term Debt ($27,516M)"] = "Income Statement"
    g_cls_bad = grade_item(
        cls_item,
        _response_for(cls_item.item_id, {"mapping": bad_map}),
        rubric_grader=stub_pass,
    )
    assert g_cls_bad.correct is False
    assert "Long-Term Debt" in g_cls_bad.justification

    # 4. Model task (WaccAssembler & BondBuilder): real deterministic recomputation + spoof rejection
    from widgets.registry import get_widget_spec

    wacc_fixture = get_widget_spec("WaccAssembler").build_fixture().model_dump(mode="json")
    wacc_item = ModelTaskItem(
        item_id="item.unit_wacc_mdl",
        objective_id="obj.4_13_hurdle_rates_weights_and_wacc",
        concept_ids=["concept.wacc"],
        prompt="Raise debt weight to 25% and compute WACC.",
        explanation="WACC falls to 6.2059% when debt weight increases to 25%.",
        initial_props={"widget": "WaccAssembler", **wacc_fixture},
        expected_assertions={"debt_weight_pct": 25.0, "after_tax_cost_of_debt_pct": 3.825, "wacc_pct": 6.2059},
        tolerance=0.05,
        remediation_concept_id="concept.wacc",
    )
    wacc_inputs = dict(wacc_item.initial_props)
    wacc_inputs["debt_weight_pct"] = 25.0
    g_wacc_ok = grade_item(
        wacc_item,
        _response_for(wacc_item.item_id, {"inputs": wacc_inputs}),
        rubric_grader=stub_pass,
    )
    assert g_wacc_ok.correct is True

    # Spoofing output while leaving debt_weight_pct unchanged at 18.0 MUST fail
    g_wacc_spoof = grade_item(
        wacc_item,
        _response_for(
            wacc_item.item_id,
            {
                "inputs": dict(wacc_item.initial_props),  # debt_weight_pct still 18.0
                "outputs": {"debt_weight_pct": 25.0, "after_tax_cost_of_debt_pct": 3.825, "wacc_pct": 6.2059},
            },
        ),
        rubric_grader=stub_pass,
    )
    assert g_wacc_spoof.correct is False
    assert "WACC" in g_wacc_spoof.justification or "debt weight" in g_wacc_spoof.justification

    bond_item = items_by_id["item.3_07_valuing_bonds_mdl01"]
    assert isinstance(bond_item, ModelTaskItem)
    bond_inputs = dict(bond_item.initial_props)
    bond_inputs["yield_pct"] = 6.0
    g_bond_ok = grade_item(
        bond_item,
        _response_for(bond_item.item_id, {"inputs": bond_inputs}),
        rubric_grader=stub_pass,
    )
    assert g_bond_ok.correct is True

    # 5. Interpretation: rubric-graded with criterion scores + justification + official solution
    int_item = items_by_id["item.1_02_income_statements_q02"]
    assert isinstance(int_item, InterpretationItem)
    g_int_ok = grade_item(
        int_item,
        _response_for(
            int_item.item_id,
            {"text": "Material, labor, and factory maintenance are COGS; selling and G&A are operating expenses."},
        ),
        rubric_grader=stub_pass,
    )
    assert g_int_ok.correct is True
    assert len(g_int_ok.criterion_scores) == len(int_item.rubric)
    assert "Official solution:" in g_int_ok.justification

    stub_fail = _StubRubricGrader(score_ratio=0.0)
    g_int_fail = grade_item(
        int_item,
        _response_for(int_item.item_id, {"text": "All expenses are COGS."}),
        rubric_grader=stub_fail,
    )
    assert g_int_fail.correct is False
    assert len(g_int_fail.criterion_scores) == len(int_item.rubric)


def test_sampler_covers_all_objectives_weights_critical_and_avoids_identical_retakes() -> None:
    """Sampler serves Damodaran post-class tests, rotates retakes when pool > 6, and rejects has_test=False (§4.3, §8.2)."""
    import pytest

    from assessment.ports import EmptyItemPoolError

    catalog = load_curriculum()
    pool = load_seed_items(catalog)

    # Exercise-only session (has_test=False) must be rejected cleanly.
    preview = catalog.get_session("session.1_00_preview")
    with pytest.raises(EmptyItemPoolError):
        sample_assessment(
            user_id="offline-learner",
            session=preview,
            objectives=catalog.get_objectives(preview.session_id),
            pool_items=pool,
            mastery={},
            previous_item_sets=(),
        )

    # Session with 8 real Damodaran items samples 6 items under thin mastery and rotates retakes.
    session = catalog.get_session("session.5_07_estimating_cash_flows")
    objectives = catalog.get_objectives(session.session_id)

    first = sample_assessment(
        user_id="offline-learner",
        session=session,
        objectives=objectives,
        pool_items=pool,
        mastery={},
        previous_item_sets=(),
    )
    first_ids = frozenset(it.item_id for it in first.items)
    covered_objs = {it.objective_id for it in first.items}
    assert covered_objs == set(session.objective_ids)
    assert len(first.items) == 6

    second = sample_assessment(
        user_id="offline-learner",
        session=session,
        objectives=objectives,
        pool_items=pool,
        mastery={},
        previous_item_sets=[first_ids],
    )
    second_ids = frozenset(it.item_id for it in second.items)
    assert second_ids != first_ids
    assert {it.objective_id for it in second.items} == set(session.objective_ids)

    # Remediation beat finder maps each concept to concrete session beats.
    beats = find_remediation_beats(
        "concept.fcff_reinvestment",
        catalog.get_lesson("session.5_07_estimating_cash_flows"),
    )
    assert "beat.5_07_estimating_cash_flows_01_framing" in beats


def test_end_to_end_isolated_assessment_critical_gate_immutability_retake_and_solid_promotion(
    tmp_path: Path, monkeypatch: Any
) -> None:
    """Full lifecycle over FastAPI: has_test=False 422 -> freeze -> strip keys -> save/resume -> discard -> fail -> 409 immutable -> pass -> linear unlock & solid promotion -> retake rotation."""
    app, client = _build_test_client(tmp_path, monkeypatch)
    session_id = "session.1_02_income_statements"
    dependent_session_id = "session.1_02a_income_statements_illustrations"

    # 0. Brand-new learner hits 403 session_locked on locked lesson, then 403 lesson_not_ready until steps finish (§4.3, S5).
    assert client.post("/api/assessment/create", json={"session_id": "session.1_00_preview"}).status_code == 422
    locked_res = client.post("/api/assessment/create", json={"session_id": session_id, "resume_existing": False})
    assert locked_res.status_code == 403
    assert locked_res.json()["detail"]["error"] == "session_locked"

    assert client.post("/api/lesson/session.1_00_preview/complete").status_code == 200
    assert client.post("/api/lesson/session.1_01_financial_statements_overview/complete").status_code == 200

    not_ready_res = client.post("/api/assessment/create", json={"session_id": session_id, "resume_existing": False})
    assert not_ready_res.status_code == 403
    assert not_ready_res.json()["detail"]["error"] == "lesson_not_ready"

    # Mark all beats of session.1_02_income_statements finished so the short test unlocks cleanly.
    from core.domain import LessonProgress
    from persistence.lessons import upsert_lesson_progress

    lesson_1_02 = app.state.catalog.get_lesson(session_id)
    if lesson_1_02.beats:
        beat_ids = [b.beat_id for b in lesson_1_02.beats]
        visual_state: dict[str, object] = {}
    else:
        slug = session_id.removeprefix("session.")
        beat_ids = [f"beat.{slug}.rung_{r.rung}" for r in lesson_1_02.rungs]
        with app.state.db.transaction() as conn:
            for r, bid in zip(lesson_1_02.rungs, beat_ids, strict=True):
                conn.execute(
                    "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, "
                    "paragraphs_json, widgets_json, check_json) VALUES (?, ?, ?, ?, ?, '[]', '[]', NULL) "
                    "ON CONFLICT (beat_id) DO NOTHING",
                    (bid, session_id, r.rung, r.concept_ids[0], r.title),
                )
        visual_state = {"ladder": {"wrap_up_reached": True}}
    upsert_lesson_progress(
        app.state.db,
        LessonProgress(
            user_id="offline-learner",
            session_id=session_id,
            current_beat_id=beat_ids[-1],
            completed_beat_ids=beat_ids,
            visual_state=visual_state,
            updated_at=datetime.now(UTC),
        ),
    )

    # 1. Create frozen assessment and confirm answer keys & explanations are stripped (§4.2)
    create_res = client.post("/api/assessment/create", json={"session_id": session_id, "resume_existing": False})
    assert create_res.status_code == 200, create_res.text
    attempt_view = create_res.json()
    aid_discard = attempt_view["assessment_id"]
    assert attempt_view["frozen"] is True
    assert attempt_view["status"] == "in_progress"
    assert len(attempt_view["items"]) == 5

    forbidden_answer_keys = {
        "correct_option_id",
        "distractors",
        "expected_value",
        "expected_mapping",
        "explanations",
        "explanation",
        "rubric",
        "expected_assertions",
    }
    for item_view in attempt_view["items"]:
        assert forbidden_answer_keys.isdisjoint(item_view.keys())

    # 2. Save a draft answer, re-fetch to prove resume restores it, then discard without penalty (§4.2)
    first_item_id = attempt_view["items"][0]["item_id"]
    save1 = client.post(
        f"/api/assessment/{aid_discard}/save",
        json={"item_id": first_item_id, "answer": {"selected_option_id": "opt_a"}, "work_shown": "draft 1"},
    )
    assert save1.status_code == 200
    save2 = client.post(
        f"/api/assessment/{aid_discard}/save",
        json={"item_id": first_item_id, "answer": {"selected_option_id": "opt_b"}, "work_shown": "draft 2"},
    )
    assert save2.status_code == 200

    resumed_view = client.get(f"/api/assessment/{aid_discard}").json()
    assert resumed_view["draft_answers"][first_item_id]["work_shown"] == "draft 2"
    # Verify append-only responses table stored both drafts
    stored_attempt = app.state.assessment_repo.get_attempt_for_assessment(aid_discard)
    assert stored_attempt is not None
    assert len(stored_attempt.responses) == 2

    # Curriculum overview exposes in_progress_assessment_id while open
    curr_mid = client.get("/api/curriculum").json()
    sess_1_02_mid = next(
        s
        for t in curr_mid["tracks"]
        for m in t["modules"]
        for s in m["sessions"]
        if s["session"]["session_id"] == session_id
    )
    assert sess_1_02_mid["in_progress_assessment_id"] == aid_discard

    # Discard without failing or writing assessment mastery evidence
    disc_res = client.post(f"/api/assessment/{aid_discard}/discard")
    assert disc_res.status_code == 200
    assert disc_res.json()["status"] == "discarded"
    assert disc_res.json()["passed"] is None
    assert client.post(f"/api/assessment/{aid_discard}/submit").status_code == 409

    # 3. Start a real attempt: answer only 2/5 correctly (< 67% pass threshold -> FAIL, blocks next session)
    att_fail_view = client.post(
        "/api/assessment/create",
        json={"session_id": session_id, "resume_existing": False},
    ).json()
    aid_fail = att_fail_view["assessment_id"]

    for idx, item_view in enumerate(att_fail_view["items"]):
        full_item = app.state.assessment_repo.get_pool_item(item_view["item_id"])
        assert full_item is not None
        if idx < 2:
            ans, work = _correct_answer_for_item(full_item)
        else:
            ans, work = _wrong_answer_for_item(full_item)
        res_save = client.post(
            f"/api/assessment/{aid_fail}/save",
            json={"item_id": full_item.item_id, "answer": ans, "work_shown": work},
        )
        assert res_save.status_code == 200

    submit_fail = client.post(f"/api/assessment/{aid_fail}/submit")
    assert submit_fail.status_code == 200, submit_fail.text
    fail_result = submit_fail.json()

    assert fail_result["passed"] is False
    assert fail_result["failed_critical_objective_ids"] == ["obj.1_02_income_statements"]
    assert dependent_session_id in fail_result["blocked_session_ids"]
    assert dependent_session_id not in fail_result["unlocked_session_ids"]
    assert all("Official solution:" in g["justification"] for g in fail_result["item_grades"])

    # Dependent session remains locked in /api/curriculum because test was not passed
    curr_after_fail = client.get("/api/curriculum").json()
    sess_dep_after_fail = next(
        s
        for t in curr_after_fail["tracks"]
        for m in t["modules"]
        for s in m["sessions"]
        if s["session"]["session_id"] == dependent_session_id
    )
    assert sess_dep_after_fail["unlocked"] is False

    # Immutability after submit: save, discard, and re-submit all return 409; GET /result returns identical payload (§4.2)
    assert (
        client.post(
            f"/api/assessment/{aid_fail}/save",
            json={"item_id": att_fail_view["items"][0]["item_id"], "answer": {}},
        ).status_code
        == 409
    )
    assert client.post(f"/api/assessment/{aid_fail}/discard").status_code == 409
    assert client.post(f"/api/assessment/{aid_fail}/submit").status_code == 409
    assert client.get(f"/api/assessment/{aid_fail}/result").json() == fail_result

    # 4. Ace the retake -> promotes concepts to SOLID, records completion, unlocks next linear session!
    att_pass_view = client.post(
        "/api/assessment/create",
        json={"session_id": session_id, "resume_existing": False},
    ).json()
    aid_pass = att_pass_view["assessment_id"]

    for item_view in att_pass_view["items"]:
        full_item = app.state.assessment_repo.get_pool_item(item_view["item_id"])
        assert full_item is not None
        ans, work = _correct_answer_for_item(full_item)
        assert (
            client.post(
                f"/api/assessment/{aid_pass}/save",
                json={"item_id": full_item.item_id, "answer": ans, "work_shown": work},
            ).status_code
            == 200
        )

    submit_pass = client.post(f"/api/assessment/{aid_pass}/submit")
    assert submit_pass.status_code == 200, submit_pass.text
    pass_result = submit_pass.json()
    assert pass_result["passed"] is True
    assert pass_result["failed_critical_objective_ids"] == []
    assert pass_result["next_session_id"] == dependent_session_id
    assert dependent_session_id in pass_result["unlocked_session_ids"]
    assert all(row["status"] == "solid" for row in pass_result["concept_breakdown"])

    # Verify solid mastery promotion + immutable mastery_evidence with attempt_id & item_id (§9.1, §9.2)
    mastery_map = app.state.mastery_repo.get_mastery("offline-learner")
    for row in pass_result["concept_breakdown"]:
        cid = row["concept_id"]
        assert mastery_map[cid].level == "solid"
        ev_rows = app.state.mastery_repo.list_evidence(user_id="offline-learner", concept_id=cid, limit=10)
        assert any(ev.kind == "assessment_item" and ev.attempt_id == pass_result["attempt_id"] for ev in ev_rows)

    curr_after_pass = client.get("/api/curriculum").json()
    by_sid = {
        s["session"]["session_id"]: s for t in curr_after_pass["tracks"] for m in t["modules"] for s in m["sessions"]
    }
    assert by_sid[session_id]["completed"] is True
    assert by_sid[session_id]["assessment_passed"] is True
    assert by_sid[dependent_session_id]["unlocked"] is True

    # List session attempts returns all 3 attempts (discarded, failed, passed)
    hist = client.get(f"/api/assessment/session/{session_id}").json()
    assert len(hist["attempts"]) == 3

    # 5. Retake on a large-pool session (>6 items): locked first (403), then unlocks when unlock_all=True (§4.3, S5)
    locked_big = client.post(
        "/api/assessment/create",
        json={"session_id": "session.5_07_estimating_cash_flows", "resume_existing": False},
    )
    assert locked_big.status_code == 403
    assert locked_big.json()["detail"]["error"] == "session_locked"

    assert client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200
    big_1 = client.post(
        "/api/assessment/create",
        json={"session_id": "session.5_07_estimating_cash_flows", "resume_existing": False},
    ).json()
    big_2 = client.post(
        "/api/assessment/create",
        json={"session_id": "session.5_07_estimating_cash_flows", "resume_existing": False},
    ).json()
    assert {it["item_id"] for it in big_1["items"]} != {it["item_id"] for it in big_2["items"]}


def test_offline_rubric_grading_logs_model_calls_and_isolates_context(tmp_path: Path, monkeypatch: Any) -> None:
    """Submitting an InterpretationItem invokes offline ModelPort(call_site='grading') and logs model_calls row (§5.4, §8.3)."""
    app, client = _build_test_client(tmp_path, monkeypatch)
    pool_item = app.state.assessment_repo.get_pool_item("item.1_02_income_statements_q02")
    assert isinstance(pool_item, InterpretationItem)

    good_out = app.state.assessment_runtime._rubric_grader.grade_interpretation(
        item=pool_item,
        response_text=(
            "Material, labor, and factory maintenance costs are directly related to products sold so they belong in "
            "cost of goods sold, whereas selling and marketing and G&A are other operating expenses."
        ),
        session_id="session.1_02_income_statements",
    )
    assert sum(c.points_awarded for c in good_out.criterion_scores) >= 2
    assert good_out.justification

    weak_out = app.state.assessment_runtime._rubric_grader.grade_interpretation(
        item=pool_item,
        response_text="Because sales grew.",
        session_id="session.1_02_income_statements",
    )
    assert sum(c.points_awarded for c in weak_out.criterion_scores) < 2

    # Verify both grading calls logged to SQL model_calls with call_site='rubric_grading' and prompt_version='grader_v1'
    dev_calls = client.get("/api/dev/calls?limit=10").json()["model_calls"]
    grading_calls = [c for c in dev_calls if c["call_site"] == "rubric_grading"]
    assert len(grading_calls) == 2
    assert all(c["prompt_version"] == "grader_v1" and c["first_attempt_valid"] for c in grading_calls)


def test_dev_items_review_generation_edit_and_deactivation(tmp_path: Path, monkeypatch: Any) -> None:
    """Maintainer /api/dev/items lists pool, generates grounded unreviewed items, approves, edits, and kills items (§8.2, §11)."""
    app, client = _build_test_client(tmp_path, monkeypatch)

    # 1. List initial seeded pool
    listed = client.get("/api/dev/items").json()
    assert listed["total_count"] >= 681
    assert listed["unreviewed_count"] == 0
    assert len(listed["objectives"]) == 163

    # 2. Trigger grounded generation -> lands reviewed=False with source_refs and logs call_site='item_generation'
    gen_res = client.post(
        "/api/dev/items/generate",
        json={
            "session_id": "session.1_02_income_statements",
            "objective_id": "obj.1_02_income_statements",
            "count": 2,
        },
    )
    assert gen_res.status_code == 200, gen_res.text
    gen_body = gen_res.json()
    assert len(gen_body["generated"]) == 2
    for new_item in gen_body["generated"]:
        assert new_item["reviewed"] is False
        assert new_item["active"] is True
        assert new_item["objective_id"] == "obj.1_02_income_statements"
        assert len(new_item["source_refs"]) >= 1

    dev_calls = client.get("/api/dev/calls?limit=10").json()["model_calls"]
    assert any(c["call_site"] == "item_generation" and c["prompt_version"] == "item_gen_v1" for c in dev_calls)

    # Filter for unreviewed items only
    unrev = client.get("/api/dev/items?reviewed=false").json()
    assert len(unrev["items"]) == 2

    # 3. Approve first generated item and edit its prompt
    first_gen_id = gen_body["generated"][0]["item_id"]
    patched = client.patch(
        f"/api/dev/items/{first_gen_id}",
        json={"reviewed": True, "prompt": "Updated maintainer-reviewed prompt for Coca-Cola balance sheet."},
    )
    assert patched.status_code == 200
    assert patched.json()["reviewed"] is True
    assert "maintainer-reviewed" in patched.json()["prompt"]

    # 4. Deactivate (kill) second generated item and verify active-only listing excludes it
    second_gen_id = gen_body["generated"][1]["item_id"]
    killed = client.patch(f"/api/dev/items/{second_gen_id}", json={"active": False})
    assert killed.status_code == 200
    assert killed.json()["active"] is False

    active_only = client.get("/api/dev/items?active=true").json()
    active_ids = {it["item_id"] for it in active_only["items"]}
    assert first_gen_id in active_ids
    assert second_gen_id not in active_ids


def test_remediation_synthesizes_plain_deduped_gaps_and_avoids_pass_downgrade() -> None:
    """S1: never dump raw Misclassified/arrow strings, deduplicate reasons, and keep 4/5 passed concepts solid."""
    from assessment.remediation import evaluate_attempt_outcome
    from core.domain import ItemGrade, RemediationTarget

    catalog = load_curriculum()
    session_id = "session.1_02_income_statements"
    lesson = catalog.get_lesson(session_id)
    objectives = catalog.get_objectives(session_id)
    obj_id = objectives[0].objective_id
    titles = {c.concept_id: c.name for c in catalog.concept_graph.all_concepts()}

    # 1. Classification failure touching 3 concepts must produce 3 crisp, distinct sentences with zero raw arrows.
    cls_grade = ItemGrade(
        item_id="item.1_02_income_statements_cls01",
        objective_id=obj_id,
        concept_ids=["concept.income_statement", "concept.balance_sheet", "concept.cash_flow_statement"],
        correct=False,
        justification=(
            "Misclassified 4 of 4: Net Operating Revenues ($37,266M) -> Income Statement "
            "(Revenues earned over a period belong on the income statement.)"
        ),
        remediation=RemediationTarget(
            concept_id="concept.income_statement",
            reason="Net Operating Revenues ($37,266M) -> Income Statement (Revenues earned.)",
        ),
    )
    ev_fail = evaluate_attempt_outcome(lesson=lesson, objectives=objectives, grades=[cls_grade], concept_titles=titles)
    assert ev_fail.passed is False
    summaries = [row.summary for row in ev_fail.concept_breakdown]
    assert len(summaries) == 3
    assert len(set(summaries)) == 3
    for text in summaries:
        assert "Misclassified" not in text
        assert "->" not in text
        assert "Official solution" not in text

    # 2. On a non-critical objective, passing at 4/5 keeps the passed concept solid while flagging a separate 0/1 concept as a gap.
    non_crit_session_id = "session.1_03_balance_sheets"
    non_crit_lesson = catalog.get_lesson(non_crit_session_id)
    non_crit_objectives = catalog.get_objectives(non_crit_session_id)
    non_crit_obj_id = non_crit_objectives[0].objective_id
    assert non_crit_objectives[0].critical is False
    grades_4_of_5 = [
        ItemGrade(
            item_id=f"item.ok_{i}",
            objective_id=non_crit_obj_id,
            concept_ids=["concept.income_statement"],
            correct=True,
            justification="Correct.",
        )
        for i in range(4)
    ] + [
        ItemGrade(
            item_id="item.miss_5",
            objective_id=non_crit_obj_id,
            concept_ids=["concept.income_statement", "concept.balance_sheet"],
            correct=False,
            justification="Incorrect — Prepaid cash is recorded as a liability until earned.",
            remediation=RemediationTarget(
                concept_id="concept.balance_sheet",
                reason="Prepaid cash is recorded as a liability until earned.",
            ),
        )
    ]
    ev_pass = evaluate_attempt_outcome(
        lesson=non_crit_lesson, objectives=non_crit_objectives, grades=grades_4_of_5, concept_titles=titles
    )
    assert ev_pass.passed is True
    by_cid = {row.concept_id: row for row in ev_pass.concept_breakdown}
    assert by_cid["concept.income_statement"].status == "solid"
    assert by_cid["concept.balance_sheet"].status == "gap"
    assert "Prepaid cash is recorded as a liability until earned." in by_cid["concept.balance_sheet"].summary

    # 3. 3-point interpretation rubric passes at 2/3 (canonical two-thirds pass mark).
    int_item = next(
        it
        for it in load_seed_items(catalog)
        if isinstance(it, InterpretationItem) and sum(c.max_points for c in it.rubric) >= 3
    )
    stub_two_thirds = _StubRubricGrader(score_ratio=2 / 3)
    graded_two_thirds = grade_item(
        int_item,
        _response_for(int_item.item_id, {"text": "Solid partial explanation covering two of three points."}),
        rubric_grader=stub_two_thirds,
    )
    awarded = sum(c.points_awarded for c in graded_two_thirds.criterion_scores)
    total = sum(c.max_points for c in graded_two_thirds.criterion_scores)
    assert awarded * 3 >= total * 2
    assert graded_two_thirds.correct is True


def test_fourteen_critical_objectives_enforce_100_percent_gate_while_non_critical_keeps_two_thirds(
    tmp_path: Path, monkeypatch: Any
) -> None:
    """All 14 load-bearing objectives carry critical=True and require 100% accuracy; non-critical retains >= 2/3."""
    from assessment.remediation import evaluate_attempt_outcome
    from core.domain import ItemGrade, RemediationTarget

    expected_critical_objectives = {
        "obj.1_02_income_statements",
        "obj.1_04_cashflow_statements",
        "obj.1_06a_financial_ratios_illustrations",
        "obj.2_02_sampling_lead_in",
        "obj.2_05_data_relationships_lead_in",
        "obj.3_04_what_is_risk",
        "obj.3_06_time_value_of_money",
        "obj.4_13_hurdle_rates_weights_and_wacc",
        "obj.4_14_investment_returns_setting_table",
        "obj.5_07_estimating_cash_flows",
        "obj.5_14_relative_valuation",
        "obj.6_07_market_efficiency_groundwork",
        "obj.7_04_transitions",
        "obj.7_20_aging_gracefully",
    }

    catalog = load_curriculum()
    actual_critical = {
        obj.objective_id for objs in catalog.objectives_by_session.values() for obj in objs if obj.critical
    }
    assert actual_critical == expected_critical_objectives

    titles = {c.concept_id: c.name for c in catalog.concept_graph.all_concepts()}
    for session in catalog.sessions:
        objectives = catalog.get_objectives(session.session_id)
        for obj in objectives:
            if not obj.critical:
                continue
            lesson = catalog.get_lesson(session.session_id)
            cid = obj.concept_ids[0]
            # 4/5 (80%) must FAIL on every critical objective.
            grades_4_of_5 = [
                ItemGrade(
                    item_id=f"item.crit_ok_{i}",
                    objective_id=obj.objective_id,
                    concept_ids=[cid],
                    correct=True,
                    justification="Correct.",
                )
                for i in range(4)
            ] + [
                ItemGrade(
                    item_id="item.crit_miss",
                    objective_id=obj.objective_id,
                    concept_ids=[cid],
                    correct=False,
                    justification="Incorrect.",
                    remediation=RemediationTarget(concept_id=cid, reason="Missed critical question."),
                )
            ]
            ev_miss = evaluate_attempt_outcome(
                lesson=lesson, objectives=objectives, grades=grades_4_of_5, concept_titles=titles
            )
            assert ev_miss.passed is False, f"Critical objective {obj.objective_id} passed at 4/5"
            assert ev_miss.failed_critical_objective_ids == [obj.objective_id]

            # 5/5 (100%) must PASS on every critical objective.
            grades_5_of_5 = [
                ItemGrade(
                    item_id=f"item.crit_all_{i}",
                    objective_id=obj.objective_id,
                    concept_ids=[cid],
                    correct=True,
                    justification="Correct.",
                )
                for i in range(5)
            ]
            ev_all = evaluate_attempt_outcome(
                lesson=lesson, objectives=objectives, grades=grades_5_of_5, concept_titles=titles
            )
            assert ev_all.passed is True, f"Critical objective {obj.objective_id} failed at 5/5"
            assert ev_all.failed_critical_objective_ids == []

    # End-to-end isolated Mastery Test API: missing 1 item fails a critical session (4/5) but passes a non-critical session (4/5).
    app, client = _build_test_client(tmp_path, monkeypatch)
    assert client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200

    # Critical session: session.1_04_cashflow_statements (5 items) — 4/5 must FAIL with failed_critical_objective_ids.
    crit_view = client.post(
        "/api/assessment/create",
        json={"session_id": "session.1_04_cashflow_statements", "resume_existing": False},
    ).json()
    crit_aid = crit_view["assessment_id"]
    assert len(crit_view["items"]) == 5
    for idx, item_view in enumerate(crit_view["items"]):
        full_item = app.state.assessment_repo.get_pool_item(item_view["item_id"])
        assert full_item is not None
        ans, work = _wrong_answer_for_item(full_item) if idx == 0 else _correct_answer_for_item(full_item)
        assert (
            client.post(
                f"/api/assessment/{crit_aid}/save",
                json={"item_id": full_item.item_id, "answer": ans, "work_shown": work},
            ).status_code
            == 200
        )
    crit_res = client.post(f"/api/assessment/{crit_aid}/submit").json()
    assert crit_res["passed"] is False
    assert crit_res["failed_critical_objective_ids"] == ["obj.1_04_cashflow_statements"]

    # Non-critical session: session.1_03_balance_sheets (5 Form A sampled items) — 4/5 (>= 2/3) must PASS.
    non_crit_view = client.post(
        "/api/assessment/create",
        json={"session_id": "session.1_03_balance_sheets", "resume_existing": False},
    ).json()
    non_crit_aid = non_crit_view["assessment_id"]
    assert len(non_crit_view["items"]) == 5
    for idx, item_view in enumerate(non_crit_view["items"]):
        full_item = app.state.assessment_repo.get_pool_item(item_view["item_id"])
        assert full_item is not None
        ans, work = _wrong_answer_for_item(full_item) if idx == 0 else _correct_answer_for_item(full_item)
        assert (
            client.post(
                f"/api/assessment/{non_crit_aid}/save",
                json={"item_id": full_item.item_id, "answer": ans, "work_shown": work},
            ).status_code
            == 200
        )
    non_crit_res = client.post(f"/api/assessment/{non_crit_aid}/submit").json()
    assert non_crit_res["passed"] is True
    assert non_crit_res["failed_critical_objective_ids"] == []

    # Verify DB persistence of objectives.critical = 1 for all 14 critical objectives.
    with app.state.db.transaction() as conn:
        db_critical = {
            str(r["objective_id"]) for r in conn.fetch_all("SELECT objective_id FROM objectives WHERE critical = 1")
        }
    assert db_critical == expected_critical_objectives
