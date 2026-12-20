"""Tests for pure linear progression, DB progression persistence, and curriculum/lesson progression APIs."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from api.app import create_app
from core.loader import load_curriculum
from core.progression import compute_curriculum_progression, ordered_catalog_sessions
from persistence.db import Database
from persistence.migrator import apply_migrations
from persistence.progression import (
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
    assert ordered[0].title in (p0.get_session(ordered[1].session_id).locked_reason or "")
    assert p0.get_track("track.1_accounting").unlocked is True
    assert p0.get_track("track.2_statistics").unlocked is False
    assert p0.resume_session_id == ordered[0].session_id

    # Complete all sessions in Class 1 -> Lab 1.2 unlocks; Class 2 stays gated until Lab 1.2 is completed.
    class1_ids = [s.session_id for s in ordered if s.track_id == "track.1_accounting"]
    class2_first = next(s for s in ordered if s.track_id == "track.2_statistics")
    p_c1 = compute_curriculum_progression(catalog, completed_session_ids=class1_ids)
    assert p_c1.get_track("track.1_accounting").completed_count == len(class1_ids)
    assert p_c1.get_track("track.1_accounting").total_count == len(class1_ids)
    assert p_c1.get_lab("lab.1_2").unlocked is True
    assert p_c1.get_track("track.2_statistics").unlocked is False
    assert p_c1.get_session(class2_first.session_id).unlocked is False
    assert "Lab 1.2" in (p_c1.get_session(class2_first.session_id).locked_reason or "")

    # Completing Lab 1.2 unlocks Class 2's first session automatically.
    p_c1_done = compute_curriculum_progression(
        catalog,
        completed_session_ids=class1_ids,
        completed_lab_ids={"lab.1_2"},
    )
    assert p_c1_done.get_track("track.2_statistics").unlocked is True
    assert p_c1_done.get_session(class2_first.session_id).unlocked is True
    assert p_c1_done.resume_session_id == class2_first.session_id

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


def test_curriculum_preferences_and_non_test_completion_api(tmp_path: Path) -> None:
    """HTTP API enforces linear locks, allows exercise-only /complete, rejects /complete on has_test=True, and persists unlock_all."""
    app = create_app(f"sqlite:///{tmp_path / 'api_prog.db'}")
    headers = {"x-learner-id": "learner.api_prog"}
    try:
        with TestClient(app) as client:
            # Initial curriculum: unlock_all=False, resume_session_id=session.1_00_preview
            cur0 = client.get("/api/curriculum", headers=headers).json()
            assert cur0["unlock_all"] is False
            assert cur0["resume_session_id"] == "session.1_00_preview"
            assert cur0["tracks"][0]["unlocked"] is True
            assert cur0["tracks"][1]["unlocked"] is False

            # Completing locked session returns 403
            locked_comp = client.post(
                "/api/lesson/session.1_01_financial_statements_overview/complete", headers=headers
            )
            assert locked_comp.status_code == 403

            # Completing unknown session returns 404
            assert client.post("/api/lesson/session.missing_xyz/complete", headers=headers).status_code == 404

            # Completing unlocked exercise-only session 1.00 unlocks session 1.01
            c0 = client.post("/api/lesson/session.1_00_preview/complete", headers=headers)
            assert c0.status_code == 200
            c0_body = c0.json()
            assert c0_body["session_completed"] is True
            assert c0_body["next_session_id"] == "session.1_01_financial_statements_overview"

            # Completing session 1.01 unlocks testable session 1.02
            c1 = client.post("/api/lesson/session.1_01_financial_statements_overview/complete", headers=headers)
            assert c1.status_code == 200
            assert c1.json()["next_session_id"] == "session.1_02_income_statements"

            # Calling /complete on a testable session (has_test=True) must return 400!
            bad_comp = client.post("/api/lesson/session.1_02_income_statements/complete", headers=headers)
            assert bad_comp.status_code == 400

            # Persisted unlock_all toggle unlocks all 7 classes & all 163 sessions
            pref = client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers)
            assert pref.status_code == 200
            assert pref.json()["unlock_all"] is True

            cur1 = client.get("/api/curriculum", headers=headers).json()
            assert cur1["unlock_all"] is True
            assert all(t["unlocked"] for t in cur1["tracks"])
            assert all(s["unlocked"] for t in cur1["tracks"] for m in t["modules"] for s in m["sessions"])
            all_labs = [lab for t in cur1["tracks"] for lab in t["labs"]]
            assert len(all_labs) == 17
            assert all(lab["unlocked"] for lab in all_labs)
    finally:
        app.state.db.close()


def test_seventeen_real_world_lab_milestones_and_class_end_gating() -> None:
    """Progression models all 17 Real-World Labs, keeps mid-Class Labs non-blocking, and gates only enabled Class-end Labs."""
    from core.lab_milestones import REAL_WORLD_LAB_MILESTONES

    catalog = load_curriculum()
    ordered = ordered_catalog_sessions(catalog)
    session_ids = {s.session_id for s in ordered}
    track_ids = {t.track_id for t in catalog.tracks}

    # All 17 milestones span Classes 1-7 with valid session anchors and exactly 7 Class-end gates.
    assert len(REAL_WORLD_LAB_MILESTONES) == 17
    assert {m.class_number for m in REAL_WORLD_LAB_MILESTONES} == {1, 2, 3, 4, 5, 6, 7}
    assert sum(1 for m in REAL_WORLD_LAB_MILESTONES if m.is_class_gate) == 7
    for milestone in REAL_WORLD_LAB_MILESTONES:
        assert milestone.track_id in track_ids
        assert milestone.after_session_id in session_ids
        if milestone.class_number == 1:
            assert milestone.enabled is True  # Class 1 labs (Lab 1.1 & Lab 1.2) are live in #104/#105
        else:
            assert milestone.enabled is False  # Classes 2-7 stay disabled until their Lab tickets ship

    class1_ids = [s.session_id for s in ordered if s.track_id == "track.1_accounting"]
    class2_first = next(s for s in ordered if s.track_id == "track.2_statistics")
    after_1_04a_idx = next(
        i for i, s in enumerate(ordered) if s.session_id == "session.1_04a_cashflow_statements_illustrations"
    )
    sessions_through_1_04a = [s.session_id for s in ordered[: after_1_04a_idx + 1]]
    next_after_1_04a = ordered[after_1_04a_idx + 1]

    # Mid-Class Lab 1.1 is recommended/non-blocking even when enabled.
    p_mid = compute_curriculum_progression(
        catalog,
        completed_session_ids=sessions_through_1_04a,
    )
    lab_1_1 = p_mid.get_lab("lab.1_1")
    assert lab_1_1.enabled is True
    assert lab_1_1.unlocked is True
    assert lab_1_1.is_class_gate is False
    assert p_mid.get_session(next_after_1_04a.session_id).unlocked is True

    # Default (Lab 1.2 enabled by default in #105): completing Class 1 unlocks Lab 1.2 and gates Class 2 until Lab 1.2 is completed.
    p_default = compute_curriculum_progression(catalog, completed_session_ids=class1_ids)
    assert p_default.get_lab("lab.1_2").enabled is True
    assert p_default.get_lab("lab.1_2").unlocked is True
    assert p_default.get_lab("lab.1_2").completed is False
    assert p_default.get_session(class2_first.session_id).unlocked is False
    assert p_default.get_track("track.2_statistics").unlocked is False
    assert "Lab 1.2" in (p_default.get_session(class2_first.session_id).locked_reason or "")

    # Explicitly disabling all labs still keeps Class 2 unblocked when testing legacy/override mode.
    p_no_labs = compute_curriculum_progression(
        catalog,
        completed_session_ids=class1_ids,
        enabled_lab_ids=set(),
    )
    assert p_no_labs.get_session(class2_first.session_id).unlocked is True
    assert p_no_labs.get_track("track.2_statistics").unlocked is True

    # Completing Lab 1.2 unlocks Class 2 under the default enabled milestone set.
    p_cleared = compute_curriculum_progression(
        catalog,
        completed_session_ids=class1_ids,
        completed_lab_ids={"lab.1_2"},
    )
    assert p_cleared.get_lab("lab.1_2").completed is True
    assert p_cleared.get_session(class2_first.session_id).unlocked is True
    assert p_cleared.get_track("track.2_statistics").unlocked is True
    assert p_cleared.resume_session_id == class2_first.session_id

    # unlock_all overrides both gated Lessons and enabled Class-end Labs cleanly.
    p_override = compute_curriculum_progression(
        catalog,
        completed_session_ids=(),
        enabled_lab_ids={"lab.1_2", "lab.2_2"},
        unlock_all=True,
    )
    assert p_override.get_lab("lab.1_2").unlocked is True
    assert p_override.get_lab("lab.2_2").unlocked is True
    assert p_override.get_session(class2_first.session_id).unlocked is True
    assert p_override.get_track("track.2_statistics").unlocked is True
