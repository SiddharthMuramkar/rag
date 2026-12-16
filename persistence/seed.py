"""Idempotent baseline seeding of tracks, concepts, edges, pilot sessions, users, and dev sandbox."""

from __future__ import annotations

import json
from datetime import UTC, datetime

from core.dag import ConceptGraph
from core.domain import Track
from core.loader import CurriculumCatalog
from persistence.db import Database

DEV_WIDGETS_MODULE_ID = "module.dev_widgets"
DEV_WIDGETS_SESSION_ID = "session.dev_widgets"
DEV_WIDGETS_LESSON_ID = "lesson.dev_widgets"
DEV_WIDGETS_BEAT_ID = "beat.dev_widgets"
DEV_WIDGETS_TRACK_ID = "track.1_accounting"
DEV_WIDGETS_CONCEPT_ID = "concept.three_statement_links"


def ensure_user(db: Database, user_id: str) -> None:
    """Idempotently ensure a user row exists before recording foreign-keyed learner telemetry."""
    now = datetime.now(UTC).isoformat()
    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO users (user_id, email, display_name, created_at, updated_at)
            VALUES (?, NULL, ?, ?, ?)
            ON CONFLICT (user_id) DO NOTHING
            """,
            (user_id, user_id, now, now),
        )


def seed_baseline_rows(
    db: Database,
    tracks: list[Track],
    concept_graph: ConceptGraph,
    catalog: CurriculumCatalog | None = None,
) -> None:
    """Seed canonical tracks, concepts, edges, authored sessions, and /dev/widgets sandbox idempotently."""
    with db.transaction() as conn:
        for track in tracks:
            conn.execute(
                """
                INSERT INTO tracks (track_id, number, title, purpose, module_ids_json)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (track_id) DO UPDATE SET
                    title = excluded.title,
                    purpose = excluded.purpose,
                    module_ids_json = excluded.module_ids_json
                """,
                (
                    track.track_id,
                    track.number,
                    track.title,
                    track.purpose,
                    json.dumps(track.module_ids),
                ),
            )

        for concept in concept_graph.all_concepts():
            conn.execute(
                """
                INSERT INTO concepts (
                    concept_id, name, plain_definition, track_id,
                    introduced_in_session_id, difficulty, abbreviations_json
                )
                VALUES (?, ?, ?, ?, NULL, ?, ?)
                ON CONFLICT (concept_id) DO UPDATE SET
                    name = excluded.name,
                    plain_definition = excluded.plain_definition,
                    difficulty = excluded.difficulty,
                    abbreviations_json = excluded.abbreviations_json
                """,
                (
                    concept.concept_id,
                    concept.name,
                    concept.plain_definition,
                    concept.track_id,
                    concept.difficulty,
                    json.dumps(concept.abbreviations),
                ),
            )

        for edge in concept_graph.all_edges():
            conn.execute(
                """
                INSERT INTO concept_edges (prerequisite_id, dependent_id, reason)
                VALUES (?, ?, ?)
                ON CONFLICT (prerequisite_id, dependent_id) DO NOTHING
                """,
                (edge.prerequisite_id, edge.dependent_id, edge.reason),
            )

        seeded_session_ids: set[str] = set()
        if catalog is not None:
            for module in catalog.modules:
                conn.execute(
                    """
                    INSERT INTO modules (module_id, track_id, sort_order, title, summary, session_ids_json)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT (module_id) DO UPDATE SET
                        sort_order = excluded.sort_order,
                        title = excluded.title,
                        summary = excluded.summary,
                        session_ids_json = excluded.session_ids_json
                    """,
                    (
                        module.module_id,
                        module.track_id,
                        module.order,
                        module.title,
                        module.summary,
                        json.dumps(module.session_ids),
                    ),
                )

            for session in catalog.sessions:
                seeded_session_ids.add(session.session_id)
                conn.execute(
                    """
                    INSERT INTO sessions (
                        session_id, module_id, track_id, sort_order, title, summary,
                        lesson_id, objective_ids_json, callbacks_json, is_capstone
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (session_id) DO UPDATE SET
                        sort_order = excluded.sort_order,
                        title = excluded.title,
                        summary = excluded.summary,
                        objective_ids_json = excluded.objective_ids_json,
                        callbacks_json = excluded.callbacks_json,
                        is_capstone = excluded.is_capstone
                    """,
                    (
                        session.session_id,
                        session.module_id,
                        session.track_id,
                        session.order,
                        session.title,
                        session.summary,
                        session.lesson_id,
                        json.dumps(session.objective_ids),
                        json.dumps(session.callbacks),
                        1 if session.is_capstone else 0,
                    ),
                )
                for obj in catalog.get_objectives(session.session_id):
                    conn.execute(
                        """
                        INSERT INTO objectives (
                            objective_id, session_id, description, concept_ids_json, critical, outcome_ref
                        )
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT (objective_id) DO UPDATE SET
                            description = excluded.description,
                            concept_ids_json = excluded.concept_ids_json,
                            critical = excluded.critical,
                            outcome_ref = excluded.outcome_ref
                        """,
                        (
                            obj.objective_id,
                            obj.session_id,
                            obj.description,
                            json.dumps(obj.concept_ids),
                            1 if obj.critical else 0,
                            obj.outcome_ref,
                        ),
                    )
                for beat in catalog.get_lesson(session.session_id).beats:
                    conn.execute(
                        """
                        INSERT INTO beats (
                            beat_id, session_id, sort_order, concept_id, title,
                            paragraphs_json, widgets_json, check_json
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (beat_id) DO UPDATE SET
                            sort_order = excluded.sort_order,
                            concept_id = excluded.concept_id,
                            title = excluded.title,
                            paragraphs_json = excluded.paragraphs_json,
                            widgets_json = excluded.widgets_json,
                            check_json = excluded.check_json
                        """,
                        (
                            beat.beat_id,
                            beat.session_id,
                            beat.order,
                            beat.concept_id,
                            beat.title,
                            json.dumps([p.model_dump(mode="json") for p in beat.paragraphs]),
                            json.dumps([w.model_dump(mode="json") for w in beat.widgets]),
                            json.dumps(beat.check.model_dump(mode="json")) if beat.check else None,
                        ),
                    )

            for concept in concept_graph.all_concepts():
                if concept.introduced_in_session_id and concept.introduced_in_session_id in seeded_session_ids:
                    conn.execute(
                        "UPDATE concepts SET introduced_in_session_id = ? WHERE concept_id = ?",
                        (concept.introduced_in_session_id, concept.concept_id),
                    )

        # Stable sandbox backing live widget event telemetry on /dev/widgets.
        conn.execute(
            """
            INSERT INTO modules (module_id, track_id, sort_order, title, summary, session_ids_json)
            VALUES (?, ?, 99, ?, ?, ?)
            ON CONFLICT (module_id) DO NOTHING
            """,
            (
                DEV_WIDGETS_MODULE_ID,
                DEV_WIDGETS_TRACK_ID,
                "Maintainer Widget Gallery Sandbox",
                "Fixture session backing live widget event telemetry on /dev/widgets.",
                json.dumps([DEV_WIDGETS_SESSION_ID]),
            ),
        )
        conn.execute(
            """
            INSERT INTO sessions (
                session_id, module_id, track_id, sort_order, title, summary,
                lesson_id, objective_ids_json, callbacks_json, is_capstone
            )
            VALUES (?, ?, ?, 99, ?, ?, ?, '[]', '[]', 0)
            ON CONFLICT (session_id) DO NOTHING
            """,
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
            """
            INSERT INTO beats (
                beat_id, session_id, sort_order, concept_id, title,
                paragraphs_json, widgets_json, check_json
            )
            VALUES (?, ?, 1, ?, ?, '[]', '[]', NULL)
            ON CONFLICT (beat_id) DO NOTHING
            """,
            (
                DEV_WIDGETS_BEAT_ID,
                DEV_WIDGETS_SESSION_ID,
                DEV_WIDGETS_CONCEPT_ID,
                "Widget Gallery Inspection Beat",
            ),
        )
