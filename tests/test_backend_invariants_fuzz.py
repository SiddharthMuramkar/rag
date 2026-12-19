"""Backend invariant & fuzzing suite covering migrations, DAG, finance, visuals, and API isolation."""

from __future__ import annotations

import random
import shutil
from pathlib import Path

import psycopg.adapt
import pytest
from fastapi.testclient import TestClient
from psycopg._queries import PostgresQuery

from api.app import create_app
from assessment.remediation import evaluate_attempt_outcome
from core.dag import BackwardEdgeError, ConceptGraph, CycleError
from core.domain import ConceptEdge, DataModelEntry, ItemGrade
from core.loader import load_curriculum
from core.progression import compute_curriculum_progression
from persistence.db import Connection, Database
from persistence.migrator import DEFAULT_MIGRATIONS_DIR, applied_versions, apply_migrations
from persistence.seed import seed_baseline_rows
from persistence.visual_state import (
    MAX_VISUAL_HISTORY,
    load_visual_state_checkpoint,
    save_visual_state_checkpoint,
)
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.service import RetrievalService
from tests._backend_fuzz_data import (
    DEV_ROUTES,
    MACRO_BOUNDARY_OVERRIDES,
    MACRO_INVALID_CASES,
    MALFORMED_WRITE_ROUTES,
    POSTGRES_SQL_CASES,
    SQLITE_ONLY_SQL_CASES,
    UNKNOWN_ID_ROUTES,
)
from tests._backend_fuzz_helpers import (
    assert_cross_user_isolation,
    assert_finance_21_http_fuzz,
    assert_finance_algebraic_identities,
    assert_surface_invariants,
    load_banned_jargon_rules,
    seed_and_verify_pre_v2_upgrade,
    signed_headers,
)
from visuals.catalog import INITIAL_MACRO_NAMES
from visuals.macros import build_macro_snapshot
from visuals.step_openers import CLASS1_STEP_OPENERS, build_step_opener_snapshot
from visuals.validator import VisualValidationError, validate_snapshot


def test_migrations_idempotency_and_partial_upgrade_006_to_008(tmp_path: Path) -> None:
    fresh = Database(f"sqlite:///{tmp_path / 'fresh.db'}")
    first = apply_migrations(fresh)
    assert len(first) == 8 and first[0].startswith("001_") and first[-1].startswith("008_")
    assert apply_migrations(fresh) == [] and applied_versions(fresh) == first

    partial_dir = tmp_path / "migs"
    partial_dir.mkdir()
    all_sql = sorted(DEFAULT_MIGRATIONS_DIR.glob("*.sql"))
    for p in all_sql[:6]:
        shutil.copy(p, partial_dir / p.name)
    db = Database(f"sqlite:///{tmp_path / 'upgrade.db'}")
    assert len(apply_migrations(db, partial_dir)) == 6

    def _apply_007_008() -> None:
        for p in all_sql[6:]:
            shutil.copy(p, partial_dir / p.name)
        assert apply_migrations(db, partial_dir) == [p.name for p in all_sql[6:]]
        assert apply_migrations(db, partial_dir) == []

    seed_and_verify_pre_v2_upgrade(db, "2026-01-01T00:00:00Z", _apply_007_008)


def test_postgres_sql_translation_fuzz() -> None:
    conn = Connection(None, "postgres")
    cases = list(POSTGRES_SQL_CASES)
    rng = random.Random(2026)
    literals = ("'why?'", "'50%?'", '\'{"a":"?"}\'', "'it''s?'")
    for idx in range(25):
        n_params = rng.randint(1, 5)
        clauses = [f"c{j} = ? AND d{j} = {rng.choice(literals)}" for j in range(n_params)]
        cases.append(
            (f"SELECT /* q? {idx}% */ * FROM t WHERE " + " AND ".join(clauses), tuple(range(n_params)), n_params)
        )

    for sql, params, expected in cases:
        adapted = conn._adapt_sql(sql)
        pq = PostgresQuery(psycopg.adapt.Transformer())
        pq.convert(adapted, params)
        assert len(pq.params or []) == expected

    for bad_sql in SQLITE_ONLY_SQL_CASES:
        with pytest.raises(ValueError, match="ON CONFLICT"):
            conn._adapt_sql(bad_sql)


def test_concept_dag_reseed_progression_and_critical_objectives(tmp_path: Path) -> None:
    catalog = load_curriculum()
    graph = catalog.concept_graph
    concepts, edges = graph.all_concepts(), graph.all_edges()
    assert len(concepts) == 76 and len(edges) == 148
    topo = graph.topological_order()
    assert len(topo) == 76 and set(topo) == {c.concept_id for c in concepts}
    assert graph.validate_session_callbacks(catalog.sessions) == []
    for edge in edges:
        assert (
            graph._track_rank(graph.get(edge.prerequisite_id).track_id)[0]
            <= (graph._track_rank(graph.get(edge.dependent_id).track_id)[0])
        )

    c1 = next(c.concept_id for c in concepts if c.track_id.startswith("track.1"))
    c5 = next(c.concept_id for c in concepts if c.track_id.startswith("track.5"))
    with pytest.raises(BackwardEdgeError):
        ConceptGraph(concepts, [*edges, ConceptEdge(prerequisite_id=c5, dependent_id=c1, reason="bad")])
    same_track = next(e for e in edges if graph.get(e.prerequisite_id).track_id == graph.get(e.dependent_id).track_id)
    with pytest.raises(CycleError):
        ConceptGraph(
            concepts,
            [
                *edges,
                ConceptEdge(
                    prerequisite_id=same_track.dependent_id, dependent_id=same_track.prerequisite_id, reason="cyc"
                ),
            ],
        )

    db = Database(f"sqlite:///{tmp_path / 'dag.db'}")
    apply_migrations(db)
    seed_baseline_rows(db, catalog.tracks, graph, catalog)
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO concept_edges (prerequisite_id, dependent_id, reason) VALUES (?, ?, 'stale') "
            "ON CONFLICT (prerequisite_id, dependent_id) DO NOTHING",
            (c1, c5),
        )
        assert conn.fetch_one("SELECT COUNT(*) AS n FROM concept_edges") == {"n": 149}
    seed_baseline_rows(db, catalog.tracks, graph, catalog)
    with db.transaction() as conn:
        assert conn.fetch_one("SELECT COUNT(*) AS n FROM concept_edges") == {"n": 148}
        assert (
            conn.fetch_one("SELECT 1 FROM concept_edges WHERE prerequisite_id = ? AND dependent_id = ?", (c1, c5))
            is None
        )

    c1_sessions = [s.session_id for s in catalog.sessions if s.track_id == "track.1_accounting"]
    t2_first = next(s.session_id for s in catalog.sessions if s.track_id == "track.2_statistics" and s.order == 1)
    p_locked = compute_curriculum_progression(catalog, completed_session_ids=c1_sessions, enabled_lab_ids=("lab.1_2",))
    p_open = compute_curriculum_progression(
        catalog, completed_session_ids=c1_sessions, completed_lab_ids=("lab.1_2",), enabled_lab_ids=("lab.1_2",)
    )
    assert p_locked.get_session(t2_first).unlocked is False and p_open.get_session(t2_first).unlocked is True

    critical_objs = [o for objs in catalog.objectives_by_session.values() for o in objs if o.critical]
    assert len(critical_objs) == 14
    titles = {c.concept_id: c.name for c in concepts}
    for obj in critical_objs:
        lesson = catalog.get_lesson(obj.session_id)
        grades = [
            ItemGrade(
                item_id=f"item.c{i}",
                objective_id=obj.objective_id,
                concept_ids=obj.concept_ids,
                correct=(i < 2),
                justification="checked",
            )
            for i in range(3)
        ]
        fail_ev = evaluate_attempt_outcome(lesson=lesson, objectives=[obj], grades=grades, concept_titles=titles)
        assert fail_ev.passed is False and obj.objective_id in fail_ev.failed_critical_objective_ids
        pass_ev = evaluate_attempt_outcome(
            lesson=lesson,
            objectives=[obj],
            grades=[g.model_copy(update={"correct": True}) for g in grades],
            concept_titles=titles,
        )
        assert pass_ev.passed is True and pass_ev.failed_critical_objective_ids == []


def test_finance_algebraic_identities_and_21_op_boundary_fuzz(monkeypatch: pytest.MonkeyPatch) -> None:
    assert_finance_algebraic_identities()
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(":memory:")
    assert_finance_21_http_fuzz(TestClient(app, raise_server_exceptions=False))
    app.state.db.close()


def test_visual_macros_openers_checkpoints_and_copy_invariants(tmp_path: Path) -> None:
    rules = load_banned_jargon_rules()
    assert set(MACRO_BOUNDARY_OVERRIDES) == set(INITIAL_MACRO_NAMES)
    snaps = []
    for name in INITIAL_MACRO_NAMES:
        for params in MACRO_BOUNDARY_OVERRIDES[name]:
            s1, s2 = build_macro_snapshot(name, params), build_macro_snapshot(name, params)
            assert s1.model_dump(mode="json") == s2.model_dump(mode="json")
            assert_surface_invariants(s1, rules)
        snaps.append(build_macro_snapshot(name, {}))

    assert len(CLASS1_STEP_OPENERS) == 36
    for spec in CLASS1_STEP_OPENERS.values():
        o1 = build_step_opener_snapshot(spec.session_id, spec.rung, starter_macro=spec.starter_macro)
        o2 = build_step_opener_snapshot(spec.session_id, spec.rung, starter_macro=spec.starter_macro)
        assert o1.model_dump(mode="json") == o2.model_dump(mode="json")
        assert_surface_invariants(o1, rules)

    for bad_name, bad_params in MACRO_INVALID_CASES:
        with pytest.raises(VisualValidationError):
            build_macro_snapshot(bad_name, bad_params)
    from pydantic import ValidationError

    with pytest.raises(ValidationError, match="finite"):
        DataModelEntry(path="/computed/bad", value=float("nan"))
    with pytest.raises(VisualValidationError, match="non-finite"):
        validate_snapshot(
            snaps[0].model_copy(
                update={
                    "data_model": [
                        *snaps[0].data_model,
                        DataModelEntry.model_construct(path="/computed/bad", value=float("nan")),
                    ]
                }
            )
        )

    catalog = load_curriculum()
    db = Database(f"sqlite:///{tmp_path / 'vis.db'}")
    apply_migrations(db)
    seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog)
    session, lesson = catalog.get_session("session.1_00_preview"), catalog.get_lesson("session.1_00_preview")
    for idx, snap in enumerate(snaps):
        _, hist = save_visual_state_checkpoint(
            db, user_id="u1", session=session, lesson=lesson, snapshot=snap, active_rung=(idx % 3) + 1
        )
        assert len(hist) <= MAX_VISUAL_HISTORY
    active, hist, _ = load_visual_state_checkpoint(db, user_id="u1", session_id=session.session_id)
    assert active is not None and active.surface_id == snaps[-1].surface_id and len(hist) == MAX_VISUAL_HISTORY


def test_api_error_behavior_auth_isolation_and_dev_404(monkeypatch: pytest.MonkeyPatch) -> None:
    secret = "fuzz-hmac-secret"
    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", secret)
    monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", "maint-1")
    monkeypatch.setenv("RAGBOT_PROVIDER", "offline")
    svc = RetrievalService(
        embeddings=LocalHashEmbeddings(), store=InMemoryVectorStore(), reranker=LexicalHybridReranker()
    )
    app = create_app(":memory:", retrieval_service=svc)
    client = TestClient(app, raise_server_exceptions=False)
    hdr_a, hdr_b, hdr_m = (
        signed_headers("user-a", secret),
        signed_headers("user-b", secret),
        signed_headers("maint-1", secret),
    )

    for method, path, body in DEV_ROUTES:
        assert client.request(method, path, json=body, headers=hdr_a).status_code == 404
        assert client.request(method, path, json=body).status_code == 401
    assert (
        client.post(
            "/api/dev/visuals/macros/ratio_stress/preview", json={"params": {"revenue_shock_pct": -200}}, headers=hdr_m
        ).status_code
        == 422
    )
    for method, path in MALFORMED_WRITE_ROUTES:
        r_bad = client.request(method, path, content=b"{bad", headers={**hdr_a, "content-type": "application/json"})
        assert r_bad.status_code == 422 and client.request(method, path, json={}, headers=hdr_a).status_code == 422
    for method, path, body in UNKNOWN_ID_ROUTES:
        hdr = hdr_m if path.startswith("/api/dev/") else hdr_a
        assert client.request(method, path, json=body, headers=hdr).status_code == 404

    assert_cross_user_isolation(client, hdr_a, hdr_b)
    app.state.db.close()
