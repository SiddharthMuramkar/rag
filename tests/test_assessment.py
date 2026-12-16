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

    # 1. Multiple choice: correct & named misconception distractor
    stub_pass = _StubRubricGrader(score_ratio=1.0)
    mc_item = items_by_id["item.1_1_id_mc_01"]
    assert isinstance(mc_item, MultipleChoiceItem)
    g_mc_ok = grade_item(
        mc_item,
        _response_for(mc_item.item_id, {"selected_option_id": "opt_a"}),
        rubric_grader=stub_pass,
    )
    assert g_mc_ok.correct is True
    assert g_mc_ok.remediation is None

    g_mc_bad = grade_item(
        mc_item,
        _response_for(mc_item.item_id, {"selected_option_id": "opt_b"}),
        rubric_grader=stub_pass,
    )
    assert g_mc_bad.correct is False
    assert g_mc_bad.remediation is not None
    assert "equity" in g_mc_bad.remediation.reason.lower()
    assert g_mc_bad.remediation.concept_id == "concept.accounting_identity"
    assert g_mc_bad.remediation.beat_id == "beat.1_1_01_balance_sheet"

    # Unanswered MC
    g_mc_empty = grade_item(mc_item, None, rubric_grader=stub_pass)
    assert g_mc_empty.correct is False
    assert "No answer" in g_mc_empty.justification

    # 2. Numeric: unit normalization, tolerance pass, out-of-tolerance fail, wrong unit fail, work_shown echoed
    num_item = items_by_id["item.3_3_ke_num_01"]
    assert isinstance(num_item, NumericItem)
    assert normalize_unit("pct") == "%"
    assert normalize_unit("percent") == "%"
    assert normalize_unit("USD millions") == "$m"

    g_num_ok = grade_item(
        num_item,
        _response_for(num_item.item_id, {"value": 7.01, "unit": "pct"}, work_shown="4.25 + 0.65 * 4.23 = 6.9995"),
        rubric_grader=stub_pass,
    )
    assert g_num_ok.correct is True
    assert "Work shown was recorded" in g_num_ok.justification

    g_num_wrong_unit = grade_item(
        num_item,
        _response_for(num_item.item_id, {"value": 7.0, "unit": "$M"}),
        rubric_grader=stub_pass,
    )
    assert g_num_wrong_unit.correct is False
    assert "unit" in g_num_wrong_unit.justification.lower()

    g_num_far = grade_item(
        num_item,
        _response_for(num_item.item_id, {"value": 9.5, "unit": "%"}),
        rubric_grader=stub_pass,
    )
    assert g_num_far.correct is False

    # 3. Classification: full match & partial miss
    cls_item = items_by_id["item.1_1_id_cls_02"]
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
    wacc_item = items_by_id["item.3_3_wacc_mdl_02"]
    assert isinstance(wacc_item, ModelTaskItem)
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
    assert "wacc_pct" in g_wacc_spoof.justification or "debt_weight_pct" in g_wacc_spoof.justification

    bond_item = items_by_id["item.3_2_bnd_mdl_03"]
    assert isinstance(bond_item, ModelTaskItem)
    bond_inputs = dict(bond_item.initial_props)
    bond_inputs["yield_pct"] = 6.0
    g_bond_ok = grade_item(
        bond_item,
        _response_for(bond_item.item_id, {"inputs": bond_inputs}),
        rubric_grader=stub_pass,
    )
    assert g_bond_ok.correct is True

    # 5. Interpretation: rubric-graded with criterion scores + justification
    int_item = items_by_id["item.1_1_id_int_04"]
    assert isinstance(int_item, InterpretationItem)
    g_int_ok = grade_item(
        int_item,
        _response_for(int_item.item_id, {"text": "Net income is accrual while cash flow shows upfront content spend."}),
        rubric_grader=stub_pass,
    )
    assert g_int_ok.correct is True
    assert len(g_int_ok.criterion_scores) == len(int_item.rubric)

    stub_fail = _StubRubricGrader(score_ratio=0.0)
    g_int_fail = grade_item(
        int_item,
        _response_for(int_item.item_id, {"text": "Profit equals cash."}),
        rubric_grader=stub_fail,
    )
    assert g_int_fail.correct is False
    assert len(g_int_fail.criterion_scores) == len(int_item.rubric)


def test_sampler_covers_all_objectives_weights_critical_and_avoids_identical_retakes() -> None:
    """Sampler covers every Session Objective, prioritizes critical/thin concepts, and rotates retakes (§4.3, §8.2)."""
    catalog = load_curriculum()
    pool = load_seed_items(catalog)
    session = catalog.get_session("session.1_1_three_statements")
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
    # Both objectives in session 1.1 are critical with 4 seed items -> 2 items each = 4 frozen items.
    assert len(first.items) == 4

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
        "concept.three_statement_links",
        catalog.get_lesson("session.1_1_three_statements"),
    )
    assert "beat.1_1_04_three_links" in beats


def test_end_to_end_isolated_assessment_critical_gate_immutability_retake_and_solid_promotion(
    tmp_path: Path, monkeypatch: Any
) -> None:
    """Full lifecycle over FastAPI: freeze -> strip answer keys -> draft save/resume -> discard -> critical gate fail -> 409 immutable -> fresh retake -> solid promotion & unlock."""
    app, client = _build_test_client(tmp_path, monkeypatch)
    catalog = load_curriculum()
    session_id = "session.1_1_three_statements"
    dependent_session_id = "session.1_2_claims_and_taxes"

    # 1. Create frozen assessment and confirm answer keys are stripped (§4.2)
    create_res = client.post("/api/assessment/create", json={"session_id": session_id, "resume_existing": False})
    assert create_res.status_code == 200, create_res.text
    attempt_view = create_res.json()
    aid_discard = attempt_view["assessment_id"]
    assert attempt_view["frozen"] is True
    assert attempt_view["status"] == "in_progress"
    assert len(attempt_view["items"]) >= 2

    forbidden_answer_keys = {
        "correct_option_id",
        "distractors",
        "expected_value",
        "expected_mapping",
        "explanations",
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
    sess_1_1_mid = curr_mid["tracks"][0]["modules"][0]["sessions"][0]
    assert sess_1_1_mid["in_progress_assessment_id"] == aid_discard

    # Discard without failing or writing assessment mastery evidence
    disc_res = client.post(f"/api/assessment/{aid_discard}/discard")
    assert disc_res.status_code == 200
    assert disc_res.json()["status"] == "discarded"
    assert disc_res.json()["passed"] is None
    assert client.post(f"/api/assessment/{aid_discard}/submit").status_code == 409

    # 3. Start a real attempt: pass one critical objective completely, FAIL the other critical objective (§4.3)
    att_fail_view = client.post(
        "/api/assessment/create",
        json={"session_id": session_id, "resume_existing": False},
    ).json()
    aid_fail = att_fail_view["assessment_id"]
    first_frozen_ids = {it["item_id"] for it in att_fail_view["items"]}

    for item_view in att_fail_view["items"]:
        full_item = app.state.assessment_repo.get_pool_item(item_view["item_id"])
        assert full_item is not None
        if full_item.objective_id == "obj.1_1_identify_statements":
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
    assert "obj.1_1_trace_links" in fail_result["failed_critical_objective_ids"]
    assert dependent_session_id in fail_result["blocked_session_ids"]
    assert dependent_session_id not in fail_result["unlocked_session_ids"]

    breakdown_by_concept = {row["concept_id"]: row for row in fail_result["concept_breakdown"]}
    assert breakdown_by_concept["concept.three_statement_links"]["status"] == "gap"
    assert "beat.1_1_04_three_links" in breakdown_by_concept["concept.three_statement_links"]["remediation_beat_ids"]

    # Dependent session remains locked in /api/curriculum because failed critical concept is below working
    curr_after_fail = client.get("/api/curriculum").json()
    sess_1_2_after_fail = curr_after_fail["tracks"][0]["modules"][0]["sessions"][1]
    assert sess_1_2_after_fail["session"]["session_id"] == dependent_session_id
    assert sess_1_2_after_fail["unlocked"] is False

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

    # 4. Retake MUST serve a different frozen item set (§4.3)
    att_pass_view = client.post(
        "/api/assessment/create",
        json={"session_id": session_id, "resume_existing": False},
    ).json()
    aid_pass = att_pass_view["assessment_id"]
    second_frozen_ids = {it["item_id"] for it in att_pass_view["items"]}
    assert second_frozen_ids != first_frozen_ids

    # Seed any remaining non-probed prerequisite concepts of session 1.2 if needed, then ace the retake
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
    assert all(row["status"] == "solid" for row in pass_result["concept_breakdown"])

    # Verify solid mastery promotion + immutable mastery_evidence with attempt_id & item_id (§9.1, §9.2)
    mastery_map = app.state.mastery_repo.get_mastery("offline-learner")
    for row in pass_result["concept_breakdown"]:
        cid = row["concept_id"]
        assert mastery_map[cid].level == "solid"
        ev_rows = app.state.mastery_repo.list_evidence(user_id="offline-learner", concept_id=cid, limit=10)
        assert any(ev.kind == "assessment_item" and ev.attempt_id == pass_result["attempt_id"] for ev in ev_rows)

    # Confirm session 1.2 unlocks once all its prerequisites are >= working (if all were probed in retake)
    dep_session = catalog.get_session(dependent_session_id)
    dep_unlocked, _ = catalog.concept_graph.is_session_unlockable(
        dep_session,
        catalog.get_objectives(dependent_session_id),
        mastery_map,
    )
    if dep_unlocked:
        assert dependent_session_id in pass_result["unlocked_session_ids"]
        curr_after_pass = client.get("/api/curriculum").json()
        assert curr_after_pass["tracks"][0]["modules"][0]["sessions"][0]["assessment_passed"] is True
        assert curr_after_pass["tracks"][0]["modules"][0]["sessions"][1]["unlocked"] is True

    # List session attempts returns all 3 attempts (discarded, failed, passed)
    hist = client.get(f"/api/assessment/session/{session_id}").json()
    assert len(hist["attempts"]) == 3


def test_offline_rubric_grading_logs_model_calls_and_isolates_context(tmp_path: Path, monkeypatch: Any) -> None:
    """Submitting an InterpretationItem invokes offline ModelPort(call_site='grading') and logs model_calls row (§5.4, §8.3)."""
    app, client = _build_test_client(tmp_path, monkeypatch)
    # Create an assessment for session.3_2_bonds_and_risk_free or force-inspect an interpretation item via runtime
    pool_item = app.state.assessment_repo.get_pool_item("item.1_1_id_int_04")
    assert isinstance(pool_item, InterpretationItem)

    good_out = app.state.assessment_runtime._rubric_grader.grade_interpretation(
        item=pool_item,
        response_text=(
            "Net Income reflects accrual accounting while Operating Cash Flow tracks actual cash entering and leaving the bank. "
            "Netflix paid -$13,917M upfront cash for streaming content exceeding the accounting expense recognized in 2019."
        ),
        session_id="session.1_1_three_statements",
    )
    assert sum(c.points_awarded for c in good_out.criterion_scores) >= 3
    assert good_out.justification

    weak_out = app.state.assessment_runtime._rubric_grader.grade_interpretation(
        item=pool_item,
        response_text="Because sales grew.",
        session_id="session.1_1_three_statements",
    )
    assert sum(c.points_awarded for c in weak_out.criterion_scores) < 3

    # Verify both grading calls logged to SQL model_calls with call_site='grading' and prompt_version='grader_v1'
    dev_calls = client.get("/api/dev/calls?limit=10").json()["model_calls"]
    grading_calls = [c for c in dev_calls if c["call_site"] == "grading"]
    assert len(grading_calls) == 2
    assert all(c["prompt_version"] == "grader_v1" and c["first_attempt_valid"] for c in grading_calls)


def test_dev_items_review_generation_edit_and_deactivation(tmp_path: Path, monkeypatch: Any) -> None:
    """Maintainer /api/dev/items lists pool, generates grounded unreviewed items, approves, edits, and kills items (§8.2, §11)."""
    app, client = _build_test_client(tmp_path, monkeypatch)

    # 1. List initial seeded pool
    listed = client.get("/api/dev/items").json()
    assert listed["total_count"] >= 76
    assert listed["unreviewed_count"] == 0
    assert len(listed["objectives"]) == 19

    # 2. Trigger grounded generation -> lands reviewed=False with source_refs and logs call_site='item_generation'
    gen_res = client.post(
        "/api/dev/items/generate",
        json={
            "session_id": "session.1_1_three_statements",
            "objective_id": "obj.1_1_identify_statements",
            "count": 2,
        },
    )
    assert gen_res.status_code == 200, gen_res.text
    gen_body = gen_res.json()
    assert len(gen_body["generated"]) == 2
    for new_item in gen_body["generated"]:
        assert new_item["reviewed"] is False
        assert new_item["active"] is True
        assert new_item["objective_id"] == "obj.1_1_identify_statements"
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
