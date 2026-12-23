"""Which lessons are open, what counts as finished, and where to carry on: the rule itself, in the database, and over HTTP."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from api.app import create_app
from core.loader import load_curriculum
from core.progression import compute_curriculum_progression, ordered_catalog_sessions
from persistence.db import Database
from persistence.migrator import apply_migrations
from persistence.progression import (
    CompletionKind,
    get_unlock_all,
    list_completed_session_ids,
    record_session_completion,
    set_unlock_all,
)
from persistence.seed import seed_baseline_rows


def test_linear_progression_unlocks_step_by_step_and_across_class_boundaries() -> None:
    """Completing session i unlocks i+1 linearly, including unlocking Class k+1 after Class k finishes."""
    catalog = load_curriculum()
    ordered = ordered_catalog_sessions(catalog)
    assert len(ordered) == 163

    # Fresh learner: only session 0 is unlocked, Class 1 unlocked, Classes 2-7 locked.
    p0 = compute_curriculum_progression(catalog, completed_session_ids=())
    assert p0.get_session(ordered[0].session_id).unlocked is True
    assert p0.get_session(ordered[0].session_id).locked_reason is None
    assert p0.get_session(ordered[1].session_id).unlocked is False
    assert ordered[0].name in (p0.get_session(ordered[1].session_id).locked_reason or "")
    assert p0.get_track("track.1_accounting").unlocked is True
    assert p0.get_track("track.2_statistics").unlocked is False
    assert p0.resume_session_id == ordered[0].session_id

    # The last lesson of course 1 opens course 2 straight away, and the practice beside it.
    class1_ids = [s.session_id for s in ordered if s.track_id == "track.1_accounting"]
    class2_first = next(s for s in ordered if s.track_id == "track.2_statistics")
    p_c1 = compute_curriculum_progression(catalog, completed_session_ids=class1_ids)
    assert p_c1.get_track("track.1_accounting").completed_count == len(class1_ids)
    assert p_c1.get_track("track.1_accounting").total_count == len(class1_ids)
    assert p_c1.get_lab("lab.1_2").unlocked is True
    assert p_c1.get_track("track.2_statistics").unlocked is True
    assert p_c1.get_session(class2_first.session_id).unlocked is True
    assert p_c1.resume_session_id == class2_first.session_id

    # Started incomplete unlocked session takes precedence as resume_session_id when unlock_all=True.
    mid_session = ordered[40].session_id
    p_all = compute_curriculum_progression(
        catalog,
        completed_session_ids=class1_ids,
        started_session_ids=[mid_session],
        unlock_all=True,
    )
    assert all(p_all.get_session(s.session_id).unlocked for s in ordered)
    assert all(p_all.get_session(s.session_id).locked_reason is None for s in ordered)
    assert all(p_all.get_track(t.track_id).unlocked for t in catalog.tracks)
    assert p_all.resume_session_id == mid_session

    # When all 163 sessions are completed, resume_session_id falls back cleanly to the final session.
    p_done = compute_curriculum_progression(catalog, completed_session_ids={s.session_id for s in ordered})
    assert p_done.resume_session_id == ordered[-1].session_id


def test_resume_starts_from_the_lesson_touched_last() -> None:
    """Someone who opened every lesson and jumped ahead carries on there, not at the first lesson they left half done."""
    catalog = load_curriculum()
    ids = [s.session_id for s in ordered_catalog_sessions(catalog)]

    def resume(
        last: str, *, done: set[str] | None = None, started: set[str] | None = None, open_all: bool = True
    ) -> str:
        progression = compute_curriculum_progression(
            catalog,
            completed_session_ids=done or set(),
            started_session_ids=started or set(),
            unlock_all=open_all,
            last_session_id=last,
        )
        assert progression.resume_session_id is not None
        return progression.resume_session_id

    # Two lessons half done: the later visit wins, whichever comes first in the course.
    assert resume(ids[60], started={ids[0], ids[60]}) == ids[60]
    assert resume(ids[0], started={ids[0], ids[60]}) == ids[0]
    # The last lesson touched is finished: the next unfinished one after it, wrapping round at the end of the course.
    assert resume(ids[60], done={ids[60], ids[61]}, started={ids[0], ids[60]}) == ids[62]
    assert resume(ids[-1], done={ids[-1]}, started={ids[-1]}) == ids[0]
    # Back in guided order, a lesson they were already in can still be carried on with.
    assert resume(ids[60], started={ids[60]}, open_all=False) == ids[60]
    # In guided order this changes nothing: finish one, get the next.
    assert resume(ids[1], done={ids[0], ids[1]}, started={ids[0], ids[1]}, open_all=False) == ids[2]


def test_progression_persistence_round_trip_and_idempotency(tmp_path: Path) -> None:
    """user_preferences and session_completions persist cleanly across connections and are idempotent."""
    catalog = load_curriculum()
    db_path = tmp_path / "progression.db"
    db = Database(f"sqlite:///{db_path}")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        user_id = "learner.linear"

        assert get_unlock_all(db, user_id=user_id) is False
        assert set_unlock_all(db, user_id=user_id, unlock_all=True) is True
        assert get_unlock_all(db, user_id=user_id) is True
        assert set_unlock_all(db, user_id=user_id, unlock_all=False) is False

        assert list_completed_session_ids(db, user_id=user_id) == set()
        record_session_completion(
            db,
            user_id=user_id,
            session_id="session.1_00_preview",
            completion_kind="lesson_completed",
        )
        # Re-recording is idempotent and upgrades/updates cleanly without duplicate key errors.
        record_session_completion(
            db,
            user_id=user_id,
            session_id="session.1_00_preview",
            completion_kind="lesson_completed",
        )
        assert list_completed_session_ids(db, user_id=user_id) == {"session.1_00_preview"}
    finally:
        db.close()


def test_finishing_again_keeps_the_first_time_and_never_undoes_a_passed_test(tmp_path: Path) -> None:
    """Either kind of completion opens the next lesson; a later one never moves the date or downgrades a pass."""
    db = Database(f"sqlite:///{tmp_path / 'again.db'}")
    apply_migrations(db)
    catalog = load_curriculum()
    seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
    sid = "session.1_02_income_statements"

    def _record(kind: CompletionKind, day: int) -> tuple[str, str]:
        when = datetime(2026, 12, day, tzinfo=UTC)
        record_session_completion(db, user_id="learner-a", session_id=sid, completion_kind=kind, completed_at=when)
        with db.transaction() as conn:
            row = conn.fetch_one("SELECT completion_kind, completed_at FROM session_completions")
        assert row is not None
        return row["completion_kind"], row["completed_at"][:10]

    assert _record("lesson_completed", 1) == ("lesson_completed", "2026-12-01")
    assert _record("test_passed", 2) == ("test_passed", "2026-12-01")
    assert _record("lesson_completed", 3) == ("test_passed", "2026-12-01")
    assert list_completed_session_ids(db, user_id="learner-a") == {sid}


def test_finishing_a_lesson_opens_the_next_and_one_switch_opens_them_all(tmp_path: Path) -> None:
    app = create_app(f"sqlite:///{tmp_path / 'api_prog.db'}")
    first, second, third = [s.session_id for s in ordered_catalog_sessions(app.state.catalog)[:3]]
    last_course = "session.7_00_class_overview"

    def finish(session_id: str) -> Response:
        return client.post(f"/api/classroom/{session_id}/finish")

    try:
        with TestClient(app, headers={"x-learner-id": "learner.api_prog"}) as client:
            fresh = client.get("/api/curriculum").json()
            assert (fresh["unlock_all"], fresh["resume_session_id"]) == (False, first)
            assert [track["unlocked"] for track in fresh["tracks"][:2]] == [True, False]

            # A lesson counts once its last step has been reached, whether or not it has a test.
            assert finish(last_course).status_code == 403
            assert finish("session.missing_xyz").status_code == 404
            assert finish(first).status_code == 409
            assert client.put(f"/api/classroom/{first}/progress", json={"step": 3}).status_code == 200
            done = finish(first).json()
            assert (done["finished"], done["has_test"], done["next_session_id"]) == (True, True, second)
            assert client.get("/api/curriculum").json()["resume_session_id"] == second
            assert client.get(f"/api/classroom/{third}").status_code == 403

            assert client.put(f"/api/classroom/{second}/progress", json={"step": 3}).status_code == 200
            assert finish(second).status_code == 200

            # The switch opens every lesson and every lab, and takes nothing back.
            assert client.put("/api/curriculum/preferences", json={"unlock_all": True}).json() == {"unlock_all": True}
            opened = client.get("/api/curriculum").json()
            assert opened["unlock_all"] is True
            assert all(track["unlocked"] for track in opened["tracks"])
            lessons = [s for track in opened["tracks"] for module in track["modules"] for s in module["sessions"]]
            assert len(lessons) == 163 and all(lesson["unlocked"] for lesson in lessons)
            labs = [lab for track in opened["tracks"] for lab in track["labs"]]
            assert len(labs) == 17 and all(lab["unlocked"] for lab in labs)
            assert client.get(f"/api/classroom/{last_course}").status_code == 200

            times = [lesson["completed_at"] for lesson in lessons]
            assert times[0] and times[1] and times[0] <= times[1], "the progress page lists the newest lesson first"
            assert set(times[2:]) == {None}
    finally:
        app.state.db.close()


def test_the_seventeen_practices_follow_real_lessons() -> None:
    from core.lab_milestones import REAL_WORLD_LAB_MILESTONES

    catalog = load_curriculum()
    track_of = {s.session_id: s.track_id for s in catalog.sessions}
    assert len(REAL_WORLD_LAB_MILESTONES) == 17
    assert {m.class_number for m in REAL_WORLD_LAB_MILESTONES} == {1, 2, 3, 4, 5, 6, 7}
    assert {m.lab_id for m in REAL_WORLD_LAB_MILESTONES if m.enabled} == {"lab.1_1", "lab.1_2"}  # the two we built
    for milestone in REAL_WORLD_LAB_MILESTONES:
        assert track_of[milestone.after_session_id] == milestone.track_id


@pytest.mark.parametrize("labs_done", [set(), {"lab.1_1"}, {"lab.1_1", "lab.1_2"}])
@pytest.mark.parametrize("labs_built", [None, set(), {"lab.1_1", "lab.1_2", "lab.2_2", "lab.4_3"}])
def test_no_practice_ever_holds_a_lesson_back(labs_done: set[str], labs_built: set[str] | None) -> None:
    """Whatever is built or finished, the lessons that are open are the same. Walk the whole course in order."""
    catalog = load_curriculum()
    ordered = [s.session_id for s in ordered_catalog_sessions(catalog)]
    done: list[str] = []
    for sid, following in zip(ordered, [*ordered[1:], None], strict=True):
        done.append(sid)
        if sid[8:9] == (following or "")[8:9] and len(done) % 20:
            continue  # look at every course end, and now and then in between
        state = compute_curriculum_progression(
            catalog, completed_session_ids=done, completed_lab_ids=labs_done, enabled_lab_ids=labs_built
        )
        assert [s for s in ordered if state.get_session(s).unlocked] == ordered[: len(done) + 1]
        assert state.resume_session_id == (following or sid)


def test_a_practice_opens_with_the_lesson_it_follows_and_stays_done() -> None:
    catalog = load_curriculum()
    ordered = [s.session_id for s in ordered_catalog_sessions(catalog)]
    before = ordered[: ordered.index("session.1_04a_cashflow_statements_illustrations")]
    shut = compute_curriculum_progression(catalog, completed_session_ids=before)
    opened = compute_curriculum_progression(catalog, completed_session_ids=ordered[: len(before) + 1])
    assert (shut.get_lab("lab.1_1").unlocked, opened.get_lab("lab.1_1").unlocked) == (False, True)
    assert catalog.get_session("session.1_04a_cashflow_statements_illustrations").name in str(
        shut.get_lab("lab.1_1").locked_reason
    )

    # Someone who finished it before the rules changed keeps it, whatever else they have done.
    kept = compute_curriculum_progression(catalog, completed_session_ids=(), completed_lab_ids={"lab.1_2"})
    assert kept.get_lab("lab.1_2").completed is True
    assert kept.get_lab("lab.1_2").unlocked is True
    assert kept.get_track("track.1_accounting").lab_completed_count == 1

    everything = compute_curriculum_progression(catalog, completed_session_ids=(), unlock_all=True)
    assert all(lab.unlocked for lab in everything.labs.values())
