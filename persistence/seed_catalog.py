"""Writes the course outline to the database: modules, sessions, objectives, and one row per lesson step."""

from __future__ import annotations

import json

from core.loader import CurriculumCatalog
from core.reading import step_id
from persistence.db import Connection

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
    lesson_id, objective_ids_json, has_test
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (session_id) DO UPDATE SET
    module_id = excluded.module_id, track_id = excluded.track_id, sort_order = excluded.sort_order,
    title = excluded.title, summary = excluded.summary, objective_ids_json = excluded.objective_ids_json,
    has_test = excluded.has_test
"""

_UPSERT_OBJECTIVE_SQL = """
INSERT INTO objectives (objective_id, session_id, description, concept_ids_json, critical, outcome_ref)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT (objective_id) DO UPDATE SET
    description = excluded.description, concept_ids_json = excluded.concept_ids_json,
    critical = excluded.critical, outcome_ref = excluded.outcome_ref
"""

# The rows learners' places point at. Rows from earlier versions of a lesson are never touched, and neither is the text
# in an old row: lessons are read from their files now.
_UPSERT_STEP_SQL = """
INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, paragraphs_json)
VALUES (?, ?, ?, ?, ?, '[]')
ON CONFLICT (beat_id) DO UPDATE SET concept_id = excluded.concept_id, title = excluded.title
"""


def seed_catalog_rows(conn: Connection, catalog: CurriculumCatalog) -> set[str]:
    """Bring the course outline up to date, writing only the rows that changed."""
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
            int(r["has_test"]),
        )
        for r in conn.fetch_all(
            "SELECT session_id, module_id, track_id, sort_order, title, summary, "
            "lesson_id, objective_ids_json, has_test FROM sessions"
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
    step_rows = {
        str(r["beat_id"]): (str(r["concept_id"]), str(r["title"]))
        for r in conn.fetch_all("SELECT beat_id, concept_id, title FROM beats")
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
            int(s.has_test),
        )
        if sess_rows.get(s.session_id) != s_sig:
            conn.execute(_UPSERT_SESSION_SQL, (s.session_id, *s_sig))
        for o in catalog.get_objectives(s.session_id):
            o_sig = (o.session_id, o.description, json.dumps(o.concept_ids), int(o.critical), o.outcome_ref)
            if obj_rows.get(o.objective_id) != o_sig:
                conn.execute(_UPSERT_OBJECTIVE_SQL, (o.objective_id, *o_sig))
        for step in catalog.lessons.get(s.session_id).steps if s.session_id in catalog.lessons else ():
            here, shown = step_id(s.session_id, step.step), (step.concept_ids[0], step.title)
            if step_rows.get(here) != shown:
                conn.execute(_UPSERT_STEP_SQL, (here, s.session_id, step.step, *shown))
    return seeded_sessions
