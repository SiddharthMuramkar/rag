"""Idempotent seeding of curriculum catalog rows (modules, sessions, objectives, and beats)."""

from __future__ import annotations

import json

from core.loader import CurriculumCatalog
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


def seed_catalog_rows(conn: Connection, catalog: CurriculumCatalog) -> set[str]:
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
        lesson = catalog.get_lesson(s.session_id)
        for b in lesson.beats:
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
        if lesson.pedagogy_version == "v2_ladder" and not lesson.beats and lesson.rungs:
            slug = s.session_id.removeprefix("session.")
            for rung in lesson.rungs:
                beat_id = f"beat.{slug}.rung_{rung.rung}"
                paragraphs_json = json.dumps(
                    [
                        {"text": rung.guiding_question, "terms": list(rung.concept_ids)},
                        {"text": rung.summary, "terms": list(rung.concept_ids)},
                    ]
                )
                b_sig = (s.session_id, rung.rung, rung.concept_ids[0], rung.title, paragraphs_json, "[]", None)
                if beat_rows.get(beat_id) != b_sig:
                    conn.execute(_UPSERT_BEAT_SQL, (beat_id, *b_sig))
    return seeded_sessions
