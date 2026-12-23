"""Puts the course into the database: its courses, ideas, links between ideas and lessons. Running it again is safe."""

from __future__ import annotations

import json
from datetime import UTC, datetime

from core.dag import ConceptGraph
from core.domain import Track
from core.loader import CurriculumCatalog
from persistence.db import Connection, Database
from persistence.seed_catalog import seed_catalog_rows

_UPSERT_TRACK_SQL = """
INSERT INTO tracks (track_id, number, title, purpose, module_ids_json)
VALUES (?, ?, ?, ?, ?)
ON CONFLICT (track_id) DO UPDATE SET
    title = excluded.title, purpose = excluded.purpose, module_ids_json = excluded.module_ids_json
"""

_UPSERT_CONCEPT_SQL = """
INSERT INTO concepts (
    concept_id, name, plain_definition, track_id, introduced_in_session_id, difficulty, abbreviations_json
) VALUES (?, ?, ?, ?, NULL, ?, ?)
ON CONFLICT (concept_id) DO UPDATE SET
    name = excluded.name, plain_definition = excluded.plain_definition, track_id = excluded.track_id,
    difficulty = excluded.difficulty, abbreviations_json = excluded.abbreviations_json
"""

_UPSERT_CONCEPT_EDGE_SQL = """
INSERT INTO concept_edges (prerequisite_id, dependent_id, reason)
VALUES (?, ?, ?)
ON CONFLICT (prerequisite_id, dependent_id) DO UPDATE SET
    reason = excluded.reason
"""


def ensure_user(db: Database, user_id: str) -> None:
    """Idempotently ensure a user row exists before recording foreign-keyed learner telemetry."""
    now = datetime.now(UTC).isoformat()
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO users (user_id, email, display_name, created_at, updated_at) "
            "VALUES (?, NULL, ?, ?, ?) ON CONFLICT (user_id) DO NOTHING",
            (user_id, user_id, now, now),
        )


def _upsert_track(conn: Connection, track: Track) -> None:
    conn.execute(
        _UPSERT_TRACK_SQL,
        (track.track_id, track.number, track.title, track.purpose, json.dumps(track.module_ids)),
    )


def _reconcile_tracks_and_concepts(conn: Connection, tracks: list[Track], concept_graph: ConceptGraph) -> None:
    """Reconcile renamed Track 6/7 IDs without losing concepts, then upsert tracks, concepts, and edges."""
    incoming_by_num: dict[int, str] = {int(t.number): t.track_id for t in tracks}
    existing = conn.fetch_all("SELECT track_id, number FROM tracks")
    existing_nums = {int(r["number"]) for r in existing}
    obsolete = [
        str(r["track_id"])
        for r in existing
        if int(r["number"]) in incoming_by_num and incoming_by_num[int(r["number"])] != str(r["track_id"])
    ]
    if obsolete:
        for track in tracks:
            if track.number not in existing_nums:
                _upsert_track(conn, track)
        anchor = next(t.track_id for t in tracks if t.track_id not in obsolete)
        for old_tid in obsolete:
            conn.execute("UPDATE concepts SET track_id = ? WHERE track_id = ?", (anchor, old_tid))
            conn.execute("DELETE FROM tracks WHERE track_id = ?", (old_tid,))

    for track in tracks:
        _upsert_track(conn, track)

    for c in concept_graph.all_concepts():
        conn.execute(
            _UPSERT_CONCEPT_SQL,
            (c.concept_id, c.name, c.plain_definition, c.track_id, c.difficulty, json.dumps(c.abbreviations)),
        )

    existing_edges = {
        (str(r["prerequisite_id"]), str(r["dependent_id"])): str(r["reason"])
        for r in conn.fetch_all("SELECT prerequisite_id, dependent_id, reason FROM concept_edges")
    }
    desired_edges = {(edge.prerequisite_id, edge.dependent_id): edge.reason for edge in concept_graph.all_edges()}
    for pre_id, dep_id in sorted(set(existing_edges) - set(desired_edges)):
        conn.execute(
            "DELETE FROM concept_edges WHERE prerequisite_id = ? AND dependent_id = ?",
            (pre_id, dep_id),
        )
    for (pre_id, dep_id), reason in desired_edges.items():
        if existing_edges.get((pre_id, dep_id)) != reason:
            conn.execute(_UPSERT_CONCEPT_EDGE_SQL, (pre_id, dep_id, reason))


def seed_baseline_rows(
    db: Database,
    tracks: list[Track],
    concept_graph: ConceptGraph,
    catalog: CurriculumCatalog | None = None,
) -> None:
    """Bring the course rows up to date with the course files. Learner rows are never touched."""
    with db.transaction() as conn:
        _reconcile_tracks_and_concepts(conn, tracks, concept_graph)
        if catalog is not None:
            seeded = seed_catalog_rows(conn, catalog)
            current_intro = {
                str(r["concept_id"]): r["introduced_in_session_id"]
                for r in conn.fetch_all("SELECT concept_id, introduced_in_session_id FROM concepts")
            }
            for c in concept_graph.all_concepts():
                target = c.introduced_in_session_id if c.introduced_in_session_id in seeded else None
                if target is not None and current_intro.get(c.concept_id) != target:
                    conn.execute(
                        "UPDATE concepts SET introduced_in_session_id = ? WHERE concept_id = ?",
                        (target, c.concept_id),
                    )
