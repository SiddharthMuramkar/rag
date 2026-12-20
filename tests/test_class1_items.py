"""CI quality gates for Class 1 Accounting item bank, Form A/B disjointness, exhibits, persistence, and /dev/items (#101)."""

from __future__ import annotations

import json
import re
from pathlib import Path

from fastapi.testclient import TestClient

from api.app import create_app
from assessment.item_bank import load_seed_items
from assessment.sampler import sample_assessment
from core.domain import Chunk, InterpretationItem, Item, MultipleChoiceItem
from core.loader import load_curriculum
from persistence import cli as persistence_cli
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Database
from persistence.migrator import apply_migrations
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.ports import VectorRecord
from retrieval.service import RetrievalService

REPO_ROOT = Path(__file__).resolve().parents[1]
TRACK_1_ITEMS_PATH = REPO_ROOT / "content" / "items" / "track_1_items.json"

TESTED_CLASS1_SESSIONS: tuple[str, ...] = (
    "session.1_02_income_statements",
    "session.1_02a_income_statements_illustrations",
    "session.1_03_balance_sheets",
    "session.1_03a_balance_sheets_illustrations",
    "session.1_04_cashflow_statements",
    "session.1_04a_cashflow_statements_illustrations",
    "session.1_05_accounting_inconsistencies",
    "session.1_05a_accounting_inconsistencies_illustrations",
    "session.1_06_financial_ratios",
    "session.1_06a_financial_ratios_illustrations",
)

ILLUSTRATION_OBJECTIVES: frozenset[str] = frozenset(
    {
        "obj.1_02a_income_statements_illustrations",
        "obj.1_03a_balance_sheets_illustrations",
        "obj.1_04a_cashflow_statements_illustrations",
        "obj.1_05a_accounting_inconsistencies_illustrations",
        "obj.1_06a_financial_ratios_illustrations",
    }
)

FORBIDDEN_TYPOS: tuple[str, ...] = (
    "loss is value",
    "highgrowth",
    "post- tax",
    "Lease efficient",
)


def _load_class1_items() -> list[Item]:
    catalog = load_curriculum()
    return [it for it in load_seed_items(catalog) if it.item_id.startswith("item.1_")]


def _normalize_prompt(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def test_class1_raw_json_has_explicit_v2_metadata_and_zero_missing_exhibits() -> None:
    """Every Class 1 item in raw JSON declares valid provenance, form_group, and exhibit_ready=True."""
    raw = json.loads(TRACK_1_ITEMS_PATH.read_text(encoding="utf-8"))
    raw_items = raw["items"]
    assert len(raw_items) == 100, f"Expected 100 Class 1 items (50 Form A + 50 Form B), got {len(raw_items)}"

    for entry in raw_items:
        iid = entry["item_id"]
        assert entry.get("provenance") in ("damodaran", "diversified_authored"), f"Missing/invalid provenance on {iid}"
        assert entry.get("form_group") in ("A", "B"), f"Class 1 item must be Form A or B (not shared): {iid}"
        assert entry.get("exhibit_ready") is True, f"Selectable Class 1 item has exhibit_ready != True: {iid}"
        if entry["form_group"] == "A":
            assert entry["provenance"] == "damodaran", f"Form A item must have provenance=damodaran: {iid}"
        else:
            assert entry["provenance"] == "diversified_authored", (
                f"Form B item must have provenance=diversified_authored: {iid}"
            )


def test_class1_form_a_and_form_b_disjointness_and_counts_across_all_10_lessons() -> None:
    """All 10 tested Class 1 lessons have 5 Form A + 5 Form B disjoint, active, reviewed, exhibit-ready items."""
    catalog = load_curriculum()
    class1_items = _load_class1_items()

    assert len(class1_items) == 100
    assert sum(1 for it in class1_items if it.active and not it.exhibit_ready) == 0

    by_obj: dict[str, list[Item]] = {}
    for it in class1_items:
        by_obj.setdefault(it.objective_id, []).append(it)

    for session_id in TESTED_CLASS1_SESSIONS:
        objectives = catalog.get_objectives(session_id)
        assert len(objectives) == 1
        obj = objectives[0]
        pool = by_obj.get(obj.objective_id, [])

        form_a = [it for it in pool if it.form_group == "A"]
        form_b = [it for it in pool if it.form_group == "B"]
        assert len(form_a) == 5, f"{obj.objective_id}: expected 5 Form A items, got {len(form_a)}"
        assert len(form_b) == 5, f"{obj.objective_id}: expected 5 Form B items, got {len(form_b)}"

        assert all(it.active and it.reviewed and it.exhibit_ready and it.provenance == "damodaran" for it in form_a)
        assert all(
            it.active and it.reviewed and it.exhibit_ready and it.provenance == "diversified_authored" for it in form_b
        )

        ids_a = {it.item_id for it in form_a}
        ids_b = {it.item_id for it in form_b}
        assert ids_a.isdisjoint(ids_b), f"{obj.objective_id}: Form A and B share item IDs"

        prompts_a = {_normalize_prompt(it.prompt) for it in form_a}
        prompts_b = {_normalize_prompt(it.prompt) for it in form_b}
        assert prompts_a.isdisjoint(prompts_b), f"{obj.objective_id}: Form A and B share prompts"

        # Form B illustration items must use completely fresh companies (never Navistar, Nordstrom, or Google).
        if obj.objective_id in ILLUSTRATION_OBJECTIVES:
            for it in form_b:
                blob = " ".join(
                    [
                        it.prompt,
                        it.explanation or "",
                        getattr(it, "artifact_excerpt", ""),
                    ]
                ).lower()
                for forbidden_company in ("navistar", "nordstrom", "google"):
                    assert forbidden_company not in blob, (
                        f"Form B item {it.item_id} must not reuse Form A company {forbidden_company!r}"
                    )


def test_class1_objective_concept_and_difficulty_parity() -> None:
    """Every Class 1 objective concept (including ebitda, D&A, working capital) is covered with matched Form A/B difficulty."""
    catalog = load_curriculum()
    class1_items = _load_class1_items()
    concepts_by_id = {c.concept_id: c for c in catalog.concept_graph.all_concepts()}

    by_obj: dict[str, list[Item]] = {}
    for it in class1_items:
        by_obj.setdefault(it.objective_id, []).append(it)

    all_covered_concepts: set[str] = set()
    for session_id in TESTED_CLASS1_SESSIONS:
        obj = catalog.get_objectives(session_id)[0]
        pool = by_obj[obj.objective_id]
        form_a = [it for it in pool if it.form_group == "A"]
        form_b = [it for it in pool if it.form_group == "B"]

        expected_concepts = set(obj.concept_ids)
        pool_concepts = {cid for it in pool for cid in it.concept_ids}
        form_b_concepts = {cid for it in form_b for cid in it.concept_ids}
        all_covered_concepts.update(pool_concepts)

        assert expected_concepts.issubset(pool_concepts), (
            f"{obj.objective_id} uncovered concepts in pool: {expected_concepts - pool_concepts}"
        )
        assert expected_concepts.issubset(form_b_concepts), (
            f"{obj.objective_id} uncovered concepts in Form B: {expected_concepts - form_b_concepts}"
        )

        # Every Form A lesson covers all objective concepts (1_02 Form A is Damodaran's original 5 items;
        # Form B explicitly supplies the 6th concept ebitda, while difficulty bands match identically).
        max_diff_a = max(concepts_by_id[cid].difficulty for it in form_a for cid in it.concept_ids)
        max_diff_b = max(concepts_by_id[cid].difficulty for it in form_b for cid in it.concept_ids)
        assert max_diff_a == max_diff_b, (
            f"{obj.objective_id} difficulty mismatch: Form A max={max_diff_a}, Form B max={max_diff_b}"
        )

    for previously_uncovered in (
        "concept.ebitda",
        "concept.depreciation_amortization",
        "concept.working_capital",
    ):
        assert previously_uncovered in all_covered_concepts


def test_class1_exhibits_rubrics_and_standalone_hygiene() -> None:
    """Restored primary exhibits, complete rubrics, restored 1_02 Q5, standalone prompts, and zero known typos."""
    class1_items = _load_class1_items()
    by_id = {it.item_id: it for it in class1_items}

    # Restored Damodaran 1_02 Q5 (extraordinary expense)
    q05 = by_id.get("item.1_02_income_statements_q05")
    assert isinstance(q05, MultipleChoiceItem)
    assert q05.form_group == "A" and q05.provenance == "damodaran"
    assert "extraordinary" in q05.prompt.lower()

    # Standalone fixes
    assert not by_id["item.1_04_cashflow_statements_q02"].prompt.lower().startswith("following up")
    assert "explain why" not in by_id["item.1_06_financial_ratios_q03"].prompt.lower()

    # Verified primary PNG sentinel figures on restored Form A exhibits
    sentinel_checks: dict[str, tuple[str, ...]] = {
        "item.1_02a_income_statements_illustrations_q01": ("|---|", "9,585.00", "15,524.00", "161,857.0"),
        "item.1_02a_income_statements_illustrations_q02": ("|---|", "742.00", "4,776.00", "27,461.0"),
        "item.1_02a_income_statements_illustrations_q03": ("|---|", "187.00", "108.00", "88.00"),
        "item.1_02a_income_statements_illustrations_q05": ("|---|", "(4.00)", "103.0"),
        "item.1_03a_balance_sheets_illustrations_q01": ("|---|", "3,660.00", "13,131.00", "115,148.00"),
        "item.1_03a_balance_sheets_illustrations_q02": ("|---|", "4,525.00", "3,230.00", "152,578.00"),
        "item.1_04a_cashflow_statements_illustrations_q01": ("|---|", "141.00", "82.00", "(1,844.00)"),
        "item.1_04a_cashflow_statements_illustrations_q03": ("|---|", "(250.00)", "(935.00)", "(24,180.00)"),
        "item.1_04a_cashflow_statements_illustrations_q04": ("|---|", "1,310.00", "507.00", "1,898.00"),
        "item.1_04a_cashflow_statements_illustrations_q05": ("|---|", "(227.00)", "(229.00)", "(27,142.00)"),
        "item.1_05a_accounting_inconsistencies_illustrations_q04": ("|---|", "$374.00", "3%", "25%"),
        "item.1_05a_accounting_inconsistencies_illustrations_q05": ("|---|", "$374.00", "3%", "25%"),
        "item.1_06a_financial_ratios_illustrations_q01": ("|---|", "9,585.00", "421.00", "184.00"),
        "item.1_06a_financial_ratios_illustrations_q02": ("|---|", "873.0", "979.0", "2,677.0"),
        "item.1_06a_financial_ratios_illustrations_q03": ("|---|", "7,886.0", "9,737.0", "9,585.00"),
        "item.1_06a_financial_ratios_illustrations_q04": ("|---|", "979.0", "2,676.0", "1,875.0"),
        "item.1_06a_financial_ratios_illustrations_q05": ("|---|", "421.00", "187.00", "88.00"),
    }
    for item_id, sentinels in sentinel_checks.items():
        item = by_id[item_id]
        assert isinstance(item, InterpretationItem)
        for token in sentinels:
            assert token in item.artifact_excerpt, f"{item_id} missing exhibit sentinel {token!r}"

    for item in class1_items:
        # Zero typos across prompts, explanations, excerpts, options, rubrics
        texts = [item.prompt, item.explanation or ""]
        if isinstance(item, MultipleChoiceItem):
            texts.extend(opt.label for opt in item.options)
            texts.extend(d.misconception or "" for d in item.distractors)
        if isinstance(item, InterpretationItem):
            texts.append(item.artifact_excerpt)
            assert "Practice problem —" not in item.artifact_excerpt, (
                f"Placeholder excerpt still present on {item.item_id}"
            )
            if item.objective_id in ILLUSTRATION_OBJECTIVES:
                assert "|---|" in item.artifact_excerpt, f"Illustration {item.item_id} missing Markdown table exhibit"
                assert len(item.artifact_excerpt) >= 150, f"Illustration {item.item_id} exhibit too short"
            total_pts = sum(c.max_points for c in item.rubric)
            assert total_pts >= 3, f"{item.item_id} rubric total points < 3"
            for crit in item.rubric:
                desc = crit.description.strip()
                texts.append(desc)
                assert len(desc) != 328, f"Truncated 328-char rubric on {item.item_id}:{crit.criterion_id}"
                assert desc[-1] in ".?!\"')", (
                    f"Rubric description appears truncated on {item.item_id}:{crit.criterion_id}: {desc[-40:]!r}"
                )

        joined = "\n".join(texts)
        for typo in FORBIDDEN_TYPOS:
            assert typo not in joined, f"Typo {typo!r} found in {item.item_id}"


def test_seed_item_pool_upserts_restored_exhibits_and_v2_metadata_while_preserving_flags(tmp_path: Path) -> None:
    """Re-seeding an existing DB propagates restored exhibits/rubrics/v2 metadata while preserving reviewed/active flags."""
    catalog = load_curriculum()
    db = Database(f"sqlite:///{tmp_path / 'reseed.db'}")
    try:
        apply_migrations(db)
        repo = AssessmentRepository(db)
        persistence_cli.sync_seed_if_needed(db, catalog, repo)

        target_id = "item.1_02a_income_statements_illustrations_q01"
        current = repo.get_pool_item(target_id)
        assert isinstance(current, InterpretationItem)

        # Simulate a stale pre-#101 DB row with placeholder exhibit, missing v2 metadata, and maintainer flags set to False.
        stale = current.model_copy(
            update={
                "artifact_excerpt": "Practice problem — Income Statements: Illustrations",
                "form_group": "shared",
                "exhibit_ready": False,
                "reviewed": False,
                "active": False,
            }
        )
        repo.upsert_pool_item(stale)
        persistence_cli.write_seed_metadata(db, persistence_cli.ITEMS_HASH_KEY, "pre-101-stale-hash")

        # Boot/re-seed reconciliation must restore the primary exhibit and v2 metadata without clobbering reviewed/active.
        persistence_cli.sync_seed_if_needed(db, catalog, repo)
        reconciled = repo.get_pool_item(target_id)
        assert isinstance(reconciled, InterpretationItem)
        assert "|---|" in reconciled.artifact_excerpt
        assert "9,585.00" in reconciled.artifact_excerpt
        assert reconciled.form_group == "A"
        assert reconciled.provenance == "damodaran"
        assert reconciled.exhibit_ready is True
        assert reconciled.reviewed is False
        assert reconciled.active is False

        # Re-running seed_item_pool with identical baseline items performs zero writes.
        assert repo.seed_item_pool(load_seed_items(catalog)) == 0
    finally:
        db.close()


def test_list_pool_items_filters_by_provenance_form_group_and_exhibit_ready(tmp_path: Path) -> None:
    """AssessmentRepository.list_pool_items filters cleanly by provenance, form_group, and exhibit_ready."""
    catalog = load_curriculum()
    db = Database(f"sqlite:///{tmp_path / 'filter.db'}")
    try:
        apply_migrations(db)
        repo = AssessmentRepository(db)
        persistence_cli.sync_seed_if_needed(db, catalog, repo)

        class1_objectives = [catalog.get_objectives(sid)[0].objective_id for sid in TESTED_CLASS1_SESSIONS]

        form_a = repo.list_pool_items(
            objective_ids=class1_objectives,
            provenance="damodaran",
            form_group="A",
            exhibit_ready=True,
        )
        form_b = repo.list_pool_items(
            objective_ids=class1_objectives,
            provenance="diversified_authored",
            form_group="B",
            exhibit_ready=True,
        )
        assert len(form_a) == 50
        assert len(form_b) == 50
        assert repo.list_pool_items(objective_ids=class1_objectives, exhibit_ready=False) == []

        # Insert one temporary item with exhibit_ready=False and verify filter catches only it.
        sample = form_b[0]
        missing = sample.model_copy(
            update={
                "item_id": "item.1_02a_temp_missing_exhibit",
                "form_group": "shared",
                "exhibit_ready": False,
            }
        )
        repo.upsert_pool_item(missing)

        flagged = repo.list_pool_items(objective_ids=class1_objectives, exhibit_ready=False)
        assert [it.item_id for it in flagged] == ["item.1_02a_temp_missing_exhibit"]
        shared = repo.list_pool_items(objective_ids=class1_objectives, form_group="shared")
        assert [it.item_id for it in shared] == ["item.1_02a_temp_missing_exhibit"]
    finally:
        db.close()


def test_dev_items_api_exposes_v2_filters_summary_counts_exhibit_patch_and_generate_provenance(
    tmp_path: Path, monkeypatch: object
) -> None:
    """/api/dev/items exposes provenance/form_group/exhibit_ready filters, counts, exhibit editing, and Form B generation."""
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")  # type: ignore[attr-defined]
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'dev_items_v2.db'}")  # type: ignore[attr-defined]
    app = create_app()
    try:
        store = InMemoryVectorStore()
        embeddings = LocalHashEmbeddings()
        reranker = LexicalHybridReranker()
        chunk = Chunk(
            chunk_id="chunk.dev_gen_101",
            source_id="src.accounting_101",
            source_kind="slide",
            track_id="track.1_accounting",
            module_id="module.1_1_three_statements",
            concept_ids=["concept.income_statement", "concept.ebitda"],
            locator="Accounting 101 · Slide 4",
            difficulty=1,
            text="Operating income separates core operations from financing and extraordinary items.",
            text_for_embedding="income statement operating income ebitda extraordinary items",
        )
        store.upsert([VectorRecord(chunk=chunk, vector=embeddings.embed_texts([chunk.text_for_embedding])[0])])
        svc = RetrievalService(store=store, embeddings=embeddings, reranker=reranker, db=app.state.db)
        app.state.retrieval = svc
        app.state.item_generator._retrieval = svc

        client = TestClient(app)

        # 1. Summary counts & clean initial state
        listed = client.get("/api/dev/items").json()
        assert listed["total_count"] == 730
        assert listed["missing_exhibit_count"] == 0
        assert listed["form_a_count"] == 50
        assert listed["form_b_count"] == 50
        assert listed["diversified_authored_count"] == 50

        # 2. Filter by session_id + provenance + form_group + exhibit_ready
        form_a_resp = client.get(
            "/api/dev/items",
            params={
                "session_id": "session.1_02a_income_statements_illustrations",
                "provenance": "damodaran",
                "form_group": "A",
                "exhibit_ready": "true",
            },
        )
        assert form_a_resp.status_code == 200
        assert len(form_a_resp.json()["items"]) == 5

        form_b_resp = client.get(
            "/api/dev/items",
            params={
                "session_id": "session.1_02a_income_statements_illustrations",
                "provenance": "diversified_authored",
                "form_group": "B",
                "exhibit_ready": "true",
            },
        )
        assert form_b_resp.status_code == 200
        assert len(form_b_resp.json()["items"]) == 5

        assert client.get("/api/dev/items", params={"exhibit_ready": "false"}).json()["items"] == []

        # 3. PATCH provenance, form_group, exhibit_ready, and artifact_excerpt on an interpretation item
        patch_resp = client.patch(
            "/api/dev/items/item.1_02a_income_statements_illustrations_q01",
            json={
                "provenance": "diversified_authored",
                "form_group": "shared",
                "exhibit_ready": False,
                "artifact_excerpt": "| Metric | Value |\n|---|---|\n| Revenue | $100M |",
            },
        )
        assert patch_resp.status_code == 200, patch_resp.text
        patched = patch_resp.json()
        assert patched["provenance"] == "diversified_authored"
        assert patched["form_group"] == "shared"
        assert patched["exhibit_ready"] is False
        assert "| Revenue | $100M |" in patched["artifact_excerpt"]

        missing_resp = client.get("/api/dev/items", params={"exhibit_ready": "false"}).json()
        assert missing_resp["missing_exhibit_count"] == 1
        assert [it["item_id"] for it in missing_resp["items"]] == ["item.1_02a_income_statements_illustrations_q01"]

        # 4. PATCH artifact_excerpt on non-interpretation item -> 422
        bad_patch = client.patch(
            "/api/dev/items/item.1_02_income_statements_q01",
            json={"artifact_excerpt": "Not valid for multiple choice"},
        )
        assert bad_patch.status_code == 422

        # 5. POST /api/dev/items/generate stamps provenance=diversified_authored and requested form_group
        gen_resp = client.post(
            "/api/dev/items/generate",
            json={
                "session_id": "session.1_02_income_statements",
                "objective_id": "obj.1_02_income_statements",
                "count": 2,
                "form_group": "B",
            },
        )
        assert gen_resp.status_code == 200, gen_resp.text
        generated = gen_resp.json()["generated"]
        assert len(generated) == 2
        for it in generated:
            assert it["provenance"] == "diversified_authored"
            assert it["form_group"] == "B"
            assert it["reviewed"] is False
            assert it["active"] is True
    finally:
        app.state.db.close()


def test_class1_assessment_items_do_not_leak_into_lessons_or_datasets() -> None:
    """Assessment-only companies (Google/Alphabet/Navistar + Form B firms) never leak into lesson datasets or sessions."""
    real_statements = (REPO_ROOT / "content" / "datasets" / "real_statements.json").read_text(encoding="utf-8").lower()
    lab_library = (
        (REPO_ROOT / "content" / "datasets" / "real_world_lab_library.json").read_text(encoding="utf-8").lower()
    )
    track1_sessions = (
        (REPO_ROOT / "content" / "sessions" / "track_1_accounting.json").read_text(encoding="utf-8").lower()
    )

    form_b_companies = (
        "forgeworks",
        "alder & loom",
        "stratos cloud",
        "helix biolabs",
        "harborline retail",
        "ironclad mobility",
    )

    for forbidden in ("navistar", "google", "alphabet", *form_b_companies):
        assert forbidden not in real_statements, (
            f"Assessment-only company {forbidden!r} leaked into real_statements.json"
        )
        assert forbidden not in lab_library, (
            f"Assessment-only company {forbidden!r} leaked into real_world_lab_library.json"
        )

    for forbidden in ("navistar", "alphabet", *form_b_companies):
        assert forbidden not in track1_sessions, (
            f"Assessment-only company {forbidden!r} leaked into track_1_accounting.json"
        )

    # Verify primary postclass PNG exhibit tables never appear in Class 1 lessons.
    for postclass_sentinel in ("9,585.00", "161,857.0", "152,578.00", "(27,142.00)"):
        assert postclass_sentinel not in track1_sessions, (
            f"Postclass exhibit figure {postclass_sentinel!r} leaked into track_1_accounting.json"
        )


def test_class1_sampler_serves_form_a_then_disjoint_form_b_across_all_10_lessons() -> None:
    """#100 + #101 integration: Attempt 1 samples 5 Form A Damodaran items; Attempt 2 samples 5 disjoint Form B items."""
    catalog = load_curriculum()
    pool = load_seed_items(catalog)

    for session_id in TESTED_CLASS1_SESSIONS:
        session = catalog.get_session(session_id)
        objectives = catalog.get_objectives(session_id)

        attempt_1 = sample_assessment(
            user_id="learner-ab-check",
            session=session,
            objectives=objectives,
            pool_items=pool,
            mastery={},
            previous_item_sets=(),
        )
        ids_1 = frozenset(it.item_id for it in attempt_1.items)
        assert len(attempt_1.items) == 5, f"{session_id} Attempt 1 expected 5 Form A items, got {len(attempt_1.items)}"
        assert all(it.form_group == "A" and it.provenance == "damodaran" and it.exhibit_ready for it in attempt_1.items)

        attempt_2 = sample_assessment(
            user_id="learner-ab-check",
            session=session,
            objectives=objectives,
            pool_items=pool,
            mastery={},
            previous_item_sets=[ids_1],
        )
        ids_2 = frozenset(it.item_id for it in attempt_2.items)
        assert len(attempt_2.items) == 5, f"{session_id} Attempt 2 expected 5 Form B items, got {len(attempt_2.items)}"
        assert all(
            it.form_group == "B" and it.provenance == "diversified_authored" and it.exhibit_ready
            for it in attempt_2.items
        )
        assert ids_1.isdisjoint(ids_2), f"{session_id} Attempt 1 & 2 overlapped: {ids_1 & ids_2}"
