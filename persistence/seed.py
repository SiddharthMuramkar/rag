"""Idempotent baseline seeding of tracks, concepts, edges, Damodaran sessions, users, and dev sandbox."""

from __future__ import annotations

import json
from datetime import UTC, datetime

from core.dag import ConceptGraph
from core.domain import Track
from core.loader import CurriculumCatalog
from persistence.db import Connection, Database

DEV_WIDGETS_MODULE_ID = "module.dev_widgets"
DEV_WIDGETS_SESSION_ID = "session.dev_widgets"
DEV_WIDGETS_LESSON_ID = "lesson.dev_widgets"
DEV_WIDGETS_BEAT_ID = "beat.dev_widgets"
DEV_WIDGETS_TRACK_ID = "track.1_accounting"
DEV_WIDGETS_CONCEPT_ID = "concept.three_statement_links"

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

_UPSERT_MODULE_SQL = """
INSERT INTO modules (module_id, track_id, sort_order, title, summary, session_ids_json)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT (module_id) DO UPDATE SET
    track_id = excluded.track_id, sort_order = excluded.sort_order,
    title = excluded.title, summary = excluded.summary, session_ids_json = excluded.session_ids_json
"""

_UPSERT_SESSION_SQL = """
INSERT INTO sessions (
    session_id, module_id, track_id, sort_order, title, summary,
    lesson_id, objective_ids_json, callbacks_json, has_test, is_capstone
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (session_id) DO UPDATE SET
    module_id = excluded.module_id, track_id = excluded.track_id, sort_order = excluded.sort_order,
    title = excluded.title, summary = excluded.summary, objective_ids_json = excluded.objective_ids_json,
    callbacks_json = excluded.callbacks_json, has_test = excluded.has_test, is_capstone = excluded.is_capstone
"""

_UPSERT_OBJECTIVE_SQL = """
INSERT INTO objectives (objective_id, session_id, description, concept_ids_json, critical, outcome_ref)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT (objective_id) DO UPDATE SET
    description = excluded.description, concept_ids_json = excluded.concept_ids_json,
    critical = excluded.critical, outcome_ref = excluded.outcome_ref
"""

_UPSERT_BEAT_SQL = """
INSERT INTO beats (
    beat_id, session_id, sort_order, concept_id, title, paragraphs_json, widgets_json, check_json
) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (beat_id) DO UPDATE SET
    sort_order = excluded.sort_order, concept_id = excluded.concept_id, title = excluded.title,
    paragraphs_json = excluded.paragraphs_json, widgets_json = excluded.widgets_json, check_json = excluded.check_json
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
        (str(r["prerequisite_id"]), str(r["dependent_id"]))
        for r in conn.fetch_all("SELECT prerequisite_id, dependent_id FROM concept_edges")
    }
    for edge in concept_graph.all_edges():
        if (edge.prerequisite_id, edge.dependent_id) not in existing_edges:
            conn.execute(
                "INSERT INTO concept_edges (prerequisite_id, dependent_id, reason) "
                "VALUES (?, ?, ?) ON CONFLICT (prerequisite_id, dependent_id) DO NOTHING",
                (edge.prerequisite_id, edge.dependent_id, edge.reason),
            )


def _seed_catalog_rows(conn: Connection, catalog: CurriculumCatalog) -> set[str]:
    """Upsert modules, sessions, objectives, and beats while skipping unchanged rows."""
    mod_rows = {
        str(r["module_id"]): (
            str(r["track_id"]),
            int(r["sort_order"]),
            str(r["title"]),
            str(r["summary"]),
            str(r["session_ids_json"]),
        )
        for r in conn.fetch_all("SELECT module_id, track_id, sort_order, title, summary, session_ids_json FROM modules")
    }
    for m in catalog.modules:
        sig = (m.track_id, m.order, m.title, m.summary, json.dumps(m.session_ids))
        if mod_rows.get(m.module_id) != sig:
            conn.execute(_UPSERT_MODULE_SQL, (m.module_id, *sig))

    sess_rows = {
        str(r["session_id"]): (
            str(r["module_id"]),
            str(r["track_id"]),
            int(r["sort_order"]),
            str(r["title"]),
            str(r["summary"]),
            str(r["lesson_id"]),
            str(r["objective_ids_json"]),
            str(r["callbacks_json"]),
            int(r["has_test"]),
            int(r["is_capstone"]),
        )
        for r in conn.fetch_all(
            "SELECT session_id, module_id, track_id, sort_order, title, summary, "
            "lesson_id, objective_ids_json, callbacks_json, has_test, is_capstone FROM sessions"
        )
    }
    obj_rows = {
        str(r["objective_id"]): (
            str(r["session_id"]),
            str(r["description"]),
            str(r["concept_ids_json"]),
            int(r["critical"]),
            r["outcome_ref"],
        )
        for r in conn.fetch_all(
            "SELECT objective_id, session_id, description, concept_ids_json, critical, outcome_ref FROM objectives"
        )
    }
    beat_rows = {
        str(r["beat_id"]): (
            str(r["session_id"]),
            int(r["sort_order"]),
            str(r["concept_id"]),
            str(r["title"]),
            str(r["paragraphs_json"]),
            str(r["widgets_json"]),
            r["check_json"],
        )
        for r in conn.fetch_all(
            "SELECT beat_id, session_id, sort_order, concept_id, title, "
            "paragraphs_json, widgets_json, check_json FROM beats"
        )
    }

    seeded_sessions: set[str] = set()
    for s in catalog.sessions:
        seeded_sessions.add(s.session_id)
        s_sig = (
            s.module_id,
            s.track_id,
            s.order,
            s.title,
            s.summary,
            s.lesson_id,
            json.dumps(s.objective_ids),
            json.dumps(s.callbacks),
            int(s.has_test),
            int(s.is_capstone),
        )
        if sess_rows.get(s.session_id) != s_sig:
            conn.execute(_UPSERT_SESSION_SQL, (s.session_id, *s_sig))
        for o in catalog.get_objectives(s.session_id):
            o_sig = (o.session_id, o.description, json.dumps(o.concept_ids), int(o.critical), o.outcome_ref)
            if obj_rows.get(o.objective_id) != o_sig:
                conn.execute(_UPSERT_OBJECTIVE_SQL, (o.objective_id, *o_sig))
        for b in catalog.get_lesson(s.session_id).beats:
            b_sig = (
                b.session_id,
                b.order,
                b.concept_id,
                b.title,
                json.dumps([p.model_dump(mode="json") for p in b.paragraphs]),
                json.dumps([w.model_dump(mode="json") for w in b.widgets]),
                json.dumps(b.check.model_dump(mode="json")) if b.check else None,
            )
            if beat_rows.get(b.beat_id) != b_sig:
                conn.execute(_UPSERT_BEAT_SQL, (b.beat_id, *b_sig))
    return seeded_sessions


def _seed_dev_sandbox(conn: Connection) -> None:
    """Ensure the /dev/widgets telemetry sandbox module, session, and beat exist."""
    conn.execute(
        "INSERT INTO modules (module_id, track_id, sort_order, title, summary, session_ids_json) "
        "VALUES (?, ?, 99, ?, ?, ?) ON CONFLICT (module_id) DO NOTHING",
        (
            DEV_WIDGETS_MODULE_ID,
            DEV_WIDGETS_TRACK_ID,
            "Maintainer Widget Gallery Sandbox",
            "Fixture session backing live widget event telemetry on /dev/widgets.",
            json.dumps([DEV_WIDGETS_SESSION_ID]),
        ),
    )
    conn.execute(
        "INSERT INTO sessions (session_id, module_id, track_id, sort_order, title, summary, "
        "lesson_id, objective_ids_json, callbacks_json, has_test, is_capstone) "
        "VALUES (?, ?, ?, 99, ?, ?, ?, '[]', '[]', 0, 0) ON CONFLICT (session_id) DO NOTHING",
        (
            DEV_WIDGETS_SESSION_ID,
            DEV_WIDGETS_MODULE_ID,
            DEV_WIDGETS_TRACK_ID,
            "Widget Gallery Verification Session",
            "Interactive sandbox verifying typed WidgetEvent round-trips on /dev/widgets.",
            DEV_WIDGETS_LESSON_ID,
        ),
    )
    conn.execute(
        "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, "
        "paragraphs_json, widgets_json, check_json) "
        "VALUES (?, ?, 1, ?, ?, '[]', '[]', NULL) ON CONFLICT (beat_id) DO NOTHING",
        (DEV_WIDGETS_BEAT_ID, DEV_WIDGETS_SESSION_ID, DEV_WIDGETS_CONCEPT_ID, "Widget Gallery Inspection Beat"),
    )


def seed_baseline_rows(
    db: Database,
    tracks: list[Track],
    concept_graph: ConceptGraph,
    catalog: CurriculumCatalog | None = None,
) -> None:
    """Seed canonical tracks, concepts, edges, authored sessions, and /dev/widgets sandbox idempotently."""
    with db.transaction() as conn:
        _reconcile_tracks_and_concepts(conn, tracks, concept_graph)
        if catalog is not None:
            seeded = _seed_catalog_rows(conn, catalog)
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
        _seed_dev_sandbox(conn)
