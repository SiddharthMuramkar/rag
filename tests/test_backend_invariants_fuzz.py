"""What must hold whatever is thrown at it: migrations, SQL for both databases, the map of ideas, the sums and the API."""

from __future__ import annotations

import random
import shutil
from pathlib import Path

import psycopg.adapt
import pytest
from fastapi.testclient import TestClient
from psycopg._queries import PostgresQuery

from api.app import create_app
from core.dag import BackwardEdgeError, ConceptGraph, CycleError
from core.domain import ConceptEdge
from core.loader import load_curriculum
from persistence.db import Connection, Database
from persistence.migrator import DEFAULT_MIGRATIONS_DIR, applied_versions, apply_migrations
from persistence.seed import seed_baseline_rows
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.service import RetrievalService
from tests._backend_fuzz_data import (
    DEV_ROUTES,
    MALFORMED_WRITE_ROUTES,
    POSTGRES_SQL_CASES,
    SQLITE_ONLY_SQL_CASES,
    UNKNOWN_ID_ROUTES,
)
from tests._backend_fuzz_helpers import (
    assert_calculator_answers_or_refuses,
    assert_finance_algebraic_identities,
    seed_and_verify_pre_v2_upgrade,
    signed_headers,
)


def test_migrations_idempotency_and_partial_upgrade_006_to_008(tmp_path: Path) -> None:
    fresh = Database(f"sqlite:///{tmp_path / 'fresh.db'}")
    first = apply_migrations(fresh)
    assert first == [path.name for path in sorted(DEFAULT_MIGRATIONS_DIR.glob("*.sql"))]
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


def test_the_map_of_ideas_is_sound_and_seeding_again_removes_what_is_no_longer_in_it(tmp_path: Path) -> None:
    catalog = load_curriculum()
    graph = catalog.concept_graph
    concepts, edges = graph.all_concepts(), graph.all_edges()
    assert len(concepts) == 76 and len(edges) == 148
    topo = graph.topological_order()
    assert len(topo) == 76 and set(topo) == {c.concept_id for c in concepts}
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


def test_the_sums_agree_with_themselves_and_the_calculator_never_breaks() -> None:
    assert_finance_algebraic_identities()
    assert_calculator_answers_or_refuses()


def test_wrong_calls_get_a_4xx_and_dev_pages_look_absent(monkeypatch: pytest.MonkeyPatch) -> None:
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
    hdr_a, hdr_m = signed_headers("user-a", secret), signed_headers("maint-1", secret)

    for method, path, body in DEV_ROUTES:
        assert client.request(method, path, json=body, headers=hdr_a).status_code == 404
        assert client.request(method, path, json=body).status_code == 401
    for method, path in MALFORMED_WRITE_ROUTES:
        r_bad = client.request(method, path, content=b"{bad", headers={**hdr_a, "content-type": "application/json"})
        assert r_bad.status_code == 422 and client.request(method, path, json={}, headers=hdr_a).status_code == 422
    for method, path, body in UNKNOWN_ID_ROUTES:
        hdr = hdr_m if path.startswith("/api/dev/") else hdr_a
        assert client.request(method, path, json=body, headers=hdr).status_code == 404

    app.state.db.close()
