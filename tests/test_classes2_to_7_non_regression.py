"""Permanent backend non-regression suite for Classes 2-7 (legacy v1_beats, 15 widgets, mastery tests, progression, 7_00 Concept Map)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agent.service import LessonState
from api.app import create_app
from core.domain import (
    ClassificationItem,
    InterpretationItem,
    ModelTaskItem,
    MultipleChoiceItem,
    NumericItem,
)
from core.loader import load_concept_graph, load_curriculum
from core.progression import compute_curriculum_progression, ordered_catalog_sessions
from widgets.registry import validate_mount
from widgets.schemas.cash_flow_waterfall import compute_waterfall_snapshot
from widgets.schemas.wacc_assembler import compute_wacc_snapshot

CLASSES_2_TO_7_TRACKS: tuple[str, ...] = (
    "track.2_statistics",
    "track.3_foundations",
    "track.4_corporate_finance",
    "track.5_valuation",
    "track.6_investment_philosophies",
    "track.7_corporate_life_cycle",
)

EXPECTED_15_LEGACY_WIDGETS: frozenset[str] = frozenset(
    {
        "AccrualVsCash",
        "BondBuilder",
        "CashFlowWaterfall",
        "ClinicInvoice",
        "ConceptMap",
        "CostOfEquityBuilder",
        "CountryRiskMap",
        "MultiplesComparator",
        "RatioDrilldown",
        "RiskFreePicker",
        "SensitivityTornado",
        "StatementExplorer",
        "TimeValueLine",
        "ValuationModel",
        "WaccAssembler",
    }
)

# Representative v1_beats sessions spanning every Class 2-7 track (including Class 2 Statistics,
# Class 3 Foundations, Class 4 Corporate Finance, Class 5 Valuation, Class 6 Investment Philosophies,
# and Class 7 Corporate Life Cycle).
REPRESENTATIVE_CLASS_2_TO_7_SESSIONS: tuple[str, ...] = (
    "session.2_01_statistics_101",
    "session.3_02_structure_of_business",
    "session.4_01_what_is_corporate_finance",
    "session.5_01_intro_to_valuation",
    "session.6_01_intro_investment_philosophies",
    "session.7_00_class_overview",
)

REPRESENTATIVE_TESTABLE_SESSIONS: tuple[str, ...] = (
    "session.2_01_statistics_101",
    "session.3_02_structure_of_business",
    "session.4_01_what_is_corporate_finance",
    "session.5_01_intro_to_valuation",
    "session.6_01_intro_investment_philosophies",
)

FORBIDDEN_ASSESSMENT_ANSWER_KEYS: frozenset[str] = frozenset(
    {
        "correct_option_id",
        "distractors",
        "expected_value",
        "expected_mapping",
        "explanations",
        "explanation",
        "rubric",
        "expected_assertions",
    }
)

VALID_CONCEPT_MAP_LEVELS: frozenset[str] = frozenset({"unseen", "introduced", "working", "solid"})
VALID_CONCEPT_MAP_STATUSES: frozenset[str] = frozenset({"solid", "working", "introduced", "frontier", "locked"})


def _parse_sse_frames(body: str) -> list[tuple[str, dict[str, Any]]]:
    frames: list[tuple[str, dict[str, Any]]] = []
    for raw_block in body.split("\n\n"):
        block = raw_block.strip()
        if not block:
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data_lines.append(line.split(":", 1)[1].strip())
        if data_lines:
            frames.append((event_name, json.loads("\n".join(data_lines))))
    return frames


def _correct_answer_for_item(item: Any) -> tuple[dict[str, Any], str | None]:
    """Compute a valid correct answer payload for any of the 5 Assessment Item types."""
    if isinstance(item, MultipleChoiceItem):
        return {"selected_option_id": item.correct_option_id}, None
    if isinstance(item, NumericItem):
        return {"value": item.expected_value, "unit": item.unit}, "Computed directly from filing inputs."
    if isinstance(item, ClassificationItem):
        return {"mapping": dict(item.expected_mapping)}, None
    if isinstance(item, InterpretationItem):
        criteria_text = " ".join(c.description for c in item.rubric)
        return {"text": f"Based on the filing excerpt ({item.artifact_excerpt}), {criteria_text}"}, None
    if isinstance(item, ModelTaskItem):
        updated = dict(item.initial_props)
        updated.update(item.expected_assertions)
        return {"inputs": updated, "outputs": dict(item.expected_assertions)}, None
    raise AssertionError(f"Unsupported assessment item type: {type(item)}")


def test_all_classes_2_to_7_lessons_preserve_v1_beats_structure_widgets_and_refs() -> None:
    """Every Class 2-7 lesson stays v1_beats with 3 valid beats, 15 legacy widgets, zero forward callbacks, and valid refs."""
    catalog = load_curriculum()
    graph = load_concept_graph()
    concepts_by_id = {c.concept_id: c for c in graph.all_concepts()}
    assert len(concepts_by_id) == 76

    track_order = {track.track_id: track.number for track in catalog.tracks}
    assert set(CLASSES_2_TO_7_TRACKS).issubset(track_order.keys())

    session_order = {s.session_id: (track_order[s.track_id], s.order) for s in catalog.sessions}
    c2_to_7_sessions = [s for s in catalog.sessions if s.track_id in CLASSES_2_TO_7_TRACKS]
    assert len(c2_to_7_sessions) == 151

    mounted_widgets: set[str] = set()
    total_beats = 0

    for session in c2_to_7_sessions:
        # Objective references resolve cleanly and every objective concept exists in the DAG.
        objectives = catalog.get_objectives(session.session_id)
        assert [obj.objective_id for obj in objectives] == session.objective_ids
        for obj in objectives:
            assert obj.concept_ids, f"Objective {obj.objective_id} has no concept_ids"
            for cid in obj.concept_ids:
                assert cid in concepts_by_id, f"Unknown objective concept {cid} on {session.session_id}"

        # Callbacks exist in the DAG and strictly point backward (zero forward callbacks).
        cur_pos = session_order[session.session_id]
        for cb_id in session.callbacks:
            assert cb_id in concepts_by_id, f"Unknown callback concept {cb_id} on {session.session_id}"
            cb_concept = concepts_by_id[cb_id]
            assert cb_concept.introduced_in_session_id is not None
            intro_pos = session_order[cb_concept.introduced_in_session_id]
            assert intro_pos < cur_pos, (
                f"Forward callback on {session.session_id}: {cb_id} introduced in "
                f"{cb_concept.introduced_in_session_id} ({intro_pos} >= {cur_pos})"
            )

        # Lesson remains frozen v1_beats with zero v2-only fields populated.
        lesson = catalog.get_lesson(session.session_id)
        assert lesson.session_id == session.session_id
        assert lesson.lesson_id == session.lesson_id
        assert lesson.pedagogy_version == "v1_beats", (
            f"Class 2-7 lesson {session.session_id} regressed to {lesson.pedagogy_version!r}"
        )
        assert lesson.rungs == []
        assert lesson.learning_goals == []
        assert lesson.optional_practice == []

        # Exactly 3 beats ordered [1, 2, 3], each with valid refs, check, and validated legacy widget mounts.
        assert len(lesson.beats) == 3, f"{session.session_id} expected 3 beats, got {len(lesson.beats)}"
        assert [b.order for b in lesson.beats] == [1, 2, 3]

        for beat in lesson.beats:
            total_beats += 1
            assert beat.concept_id in concepts_by_id, f"Unknown beat concept {beat.concept_id} on {beat.beat_id}"
            assert beat.paragraphs, f"Empty paragraphs on {beat.beat_id}"
            for para in beat.paragraphs:
                for term_id in para.terms:
                    assert term_id in concepts_by_id, f"Unknown term {term_id} on {beat.beat_id}"

            assert beat.check is not None, f"Missing CheckQuestion on {beat.beat_id}"
            assert beat.check.concept_id in concepts_by_id, (
                f"Unknown check concept {beat.check.concept_id} on {beat.beat_id}"
            )
            assert beat.check.choices is not None and len(beat.check.choices) >= 3
            assert beat.check.correct_choice in beat.check.choices

            assert beat.widgets, f"Missing widget mount on {beat.beat_id}"
            assert beat.allowed_widgets, f"Missing allowed_widgets on {beat.beat_id}"
            for mount in beat.widgets:
                assert mount.widget in beat.allowed_widgets, (
                    f"{beat.beat_id} mounts {mount.widget} outside allowed_widgets {beat.allowed_widgets}"
                )
                validated = validate_mount(mount)
                assert validated.spec.name == mount.widget
                mounted_widgets.add(mount.widget)

    assert total_beats == 453
    assert mounted_widgets == EXPECTED_15_LEGACY_WIDGETS


def test_all_15_legacy_widgets_validate_via_api_and_persist_events_on_classes_2_to_7(tmp_path: Path) -> None:
    """Every one of the 15 legacy mounted widgets passes /api/widgets/validate, and /api/widgets/events persists cleanly."""
    app = create_app(f"sqlite:///{tmp_path / 'widgets_c2_7.db'}")
    headers = {"x-learner-id": "learner.widgets_c2_7"}
    try:
        catalog = app.state.catalog
        sample_mount_by_widget: dict[str, dict[str, Any]] = {}
        for session in catalog.sessions:
            if session.track_id not in CLASSES_2_TO_7_TRACKS:
                continue
            for beat in catalog.get_lesson(session.session_id).beats:
                for mount in beat.widgets:
                    sample_mount_by_widget.setdefault(mount.widget, mount.model_dump(mode="json"))

        assert set(sample_mount_by_widget.keys()) == EXPECTED_15_LEGACY_WIDGETS

        with TestClient(app) as client:
            cat_res = client.get("/api/widgets/catalog", headers=headers)
            assert cat_res.status_code == 200
            registered = {w["name"] for w in cat_res.json()["widgets"]}
            assert EXPECTED_15_LEGACY_WIDGETS.issubset(registered)

            for widget_name, mount_payload in sorted(sample_mount_by_widget.items()):
                val_res = client.post("/api/widgets/validate", json=mount_payload, headers=headers)
                assert val_res.status_code == 200, f"{widget_name}: {val_res.text}"
                body = val_res.json()
                assert body["valid"] is True, f"{widget_name}: {body['errors']}"
                assert body["widget"] == widget_name
                assert body["errors"] == []

            # Persist real typed widget events across Class 2 (RatioDrilldown), Class 4 (WaccAssembler),
            # and Class 7 (CashFlowWaterfall).
            wacc_snap = compute_wacc_snapshot(
                risk_free_rate_pct=4.25,
                beta=0.85,
                equity_risk_premium_pct=4.5,
                pre_tax_cost_of_debt_pct=5.0,
                tax_rate_pct=25.0,
                debt_weight_pct=30.0,
            ).model_dump(mode="json")
            waterfall_snap = compute_waterfall_snapshot(
                revenue=37266.0,
                operating_margin_pct=25.0,
                tax_rate_pct=25.0,
                da_pct_of_revenue=3.66,
                capex_pct_of_revenue=5.5,
                wc_change_pct_of_revenue=1.0,
            ).model_dump(mode="json")

            event_payloads = [
                {
                    "session_id": "session.2_01_statistics_101",
                    "beat_id": "beat.2_01_statistics_101_01_framing",
                    "widget": "RatioDrilldown",
                    "control": "numerator_stress_pct",
                    "old_value": 0.0,
                    "new_value": -25.0,
                    "output_snapshot": {
                        "company_id": "netflix",
                        "ratio_key": "interest_coverage",
                        "base_value": 4.16,
                        "stressed_value": 3.12,
                        "stress_pct": -25.0,
                        "in_danger_zone": False,
                    },
                },
                {
                    "session_id": "session.4_01_what_is_corporate_finance",
                    "beat_id": "beat.4_01_what_is_corporate_finance_02_mechanics",
                    "widget": "WaccAssembler",
                    "control": "debt_weight_pct",
                    "old_value": 20.0,
                    "new_value": 30.0,
                    "output_snapshot": wacc_snap,
                },
                {
                    "session_id": "session.7_00_class_overview",
                    "beat_id": "beat.7_00_class_overview_01_framing",
                    "widget": "CashFlowWaterfall",
                    "control": "operating_margin_pct",
                    "old_value": 27.06,
                    "new_value": 25.0,
                    "output_snapshot": waterfall_snap,
                },
            ]
            for payload in event_payloads:
                ev_res = client.post("/api/widgets/events", json=payload, headers=headers)
                assert ev_res.status_code == 201, f"{payload['widget']}: {ev_res.text}"
                ev = ev_res.json()["event"]
                assert ev["widget"] == payload["widget"]
                assert ev["session_id"] == payload["session_id"]
                assert ev["beat_id"] == payload["beat_id"]

            listed = client.get("/api/widgets/events?limit=10", headers=headers)
            assert listed.status_code == 200
            recorded_widgets = {e["widget"] for e in listed.json()["events"]}
            assert {"RatioDrilldown", "WaccAssembler", "CashFlowWaterfall"}.issubset(recorded_widgets)
    finally:
        app.state.db.close()


@pytest.mark.parametrize("session_id", REPRESENTATIVE_CLASS_2_TO_7_SESSIONS)
def test_representative_v1_beats_start_stream_and_progress_resume(tmp_path: Path, session_id: str) -> None:
    """Starting, streaming turns, saving widget state, continuing, and resuming preserves v1_beats LessonProgress cleanly."""
    app = create_app(f"sqlite:///{tmp_path / f'{session_id}.db'}")
    headers = {"x-learner-id": f"learner.{session_id}"}
    try:
        with TestClient(app) as client:
            assert (
                client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers).status_code == 200
            )

            # 1. Start lesson -> v1_beats LessonState on Beat 1 with clean default v2 fields.
            start_res = client.post(f"/api/lesson/{session_id}/start", headers=headers)
            assert start_res.status_code == 200, start_res.text
            started = LessonState.model_validate(start_res.json())
            assert started.lesson.pedagogy_version == "v1_beats"
            assert len(started.lesson.beats) == 3
            beat0, beat1 = started.lesson.beats[0], started.lesson.beats[1]
            assert started.progress.current_beat_id == beat0.beat_id
            assert started.progress.completed_beat_ids == []
            assert started.progress.active_rung == 1
            assert started.progress.visual_state == {}
            assert started.progress.goal_evidence == {}
            assert len(started.turns) == 1
            assert len(started.turns[0].tutor_turn.mount) >= 1

            # 2. Stream a learner question over /turn/stream -> zero error frames, valid ack/visual/delta/final.
            msg_res = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "message", "message": f"How does {beat0.title} work in practice?"},
                headers=headers,
            )
            assert msg_res.status_code == 200
            assert msg_res.headers["content-type"].startswith("text/event-stream")
            msg_frames = _parse_sse_frames(msg_res.text)
            msg_events = [name for name, _ in msg_frames]
            assert msg_events[0] == "ack"
            assert "error" not in msg_events
            assert "visual" in msg_events
            assert "delta" in msg_events
            assert msg_events[-1] == "final"
            after_msg = LessonState.model_validate(msg_frames[-1][1])
            assert after_msg.lesson.pedagogy_version == "v1_beats"
            assert len(after_msg.turns) == 2

            # 3. Save a widget state checkpoint on Beat 1 via /progress.
            widget_name = beat0.widgets[0].widget
            saved_widget_state = {widget_name: {"checkpoint_control": "verified", "step": 1}}
            prog_res = client.post(
                f"/api/lesson/{session_id}/progress",
                json={"current_beat_id": beat0.beat_id, "widget_states": saved_widget_state},
                headers=headers,
            )
            assert prog_res.status_code == 200
            assert prog_res.json()["progress"]["widget_states"] == saved_widget_state

            # 4. Stream answer_check with the authored expected_idea -> unlocks continue without errors.
            assert beat0.check is not None
            check_res = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "answer_check", "message": beat0.check.expected_idea},
                headers=headers,
            )
            assert check_res.status_code == 200
            check_frames = _parse_sse_frames(check_res.text)
            check_events = [name for name, _ in check_frames]
            assert check_events[0] == "ack"
            assert "error" not in check_events
            assert check_events[-1] == "final"
            after_check = LessonState.model_validate(check_frames[-1][1])
            assert after_check.can_continue is True

            # 5. Stream continue -> advances to Beat 2 and marks Beat 1 completed.
            cont_res = client.post(
                f"/api/lesson/{session_id}/turn/stream",
                json={"action": "continue"},
                headers=headers,
            )
            assert cont_res.status_code == 200
            cont_frames = _parse_sse_frames(cont_res.text)
            cont_events = [name for name, _ in cont_frames]
            assert cont_events[0] == "ack"
            assert "error" not in cont_events
            assert cont_events[-1] == "final"
            after_cont = LessonState.model_validate(cont_frames[-1][1])
            assert after_cont.progress.current_beat_id == beat1.beat_id
            assert beat0.beat_id in after_cont.progress.completed_beat_ids
            assert after_cont.progress.widget_states == saved_widget_state

            # 6. Resume via POST /start -> restores exact LessonProgress, turns, and clean v2 defaults.
            resume_res = client.post(f"/api/lesson/{session_id}/start", headers=headers)
            assert resume_res.status_code == 200
            resumed = LessonState.model_validate(resume_res.json())
            assert resumed.lesson.pedagogy_version == "v1_beats"
            assert resumed.progress.current_beat_id == beat1.beat_id
            assert resumed.progress.completed_beat_ids == after_cont.progress.completed_beat_ids
            assert resumed.progress.widget_states == saved_widget_state
            assert resumed.progress.active_rung == 1
            assert resumed.progress.visual_state == {}
            assert resumed.progress.goal_evidence == {}
            assert len(resumed.turns) == len(after_cont.turns)
    finally:
        app.state.db.close()


def test_representative_classes_2_to_7_mastery_tests_and_progression(tmp_path: Path) -> None:
    """Mastery tests across Classes 2-6 pass cleanly with zero v2 schema breaks, and Class 7 non-test completion unlocks next."""
    app = create_app(f"sqlite:///{tmp_path / 'assessments_c2_7.db'}")
    headers = {"x-learner-id": "learner.assessments_c2_7"}
    try:
        with TestClient(app) as client:
            assert (
                client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers).status_code == 200
            )

            for session_id in REPRESENTATIVE_TESTABLE_SESSIONS:
                create_res = client.post(
                    "/api/assessment/create",
                    json={"session_id": session_id, "resume_existing": False},
                    headers=headers,
                )
                assert create_res.status_code == 200, f"{session_id}: {create_res.text}"
                attempt_view = create_res.json()
                aid = attempt_view["assessment_id"]
                assert attempt_view["frozen"] is True
                assert attempt_view["status"] == "in_progress"
                assert len(attempt_view["items"]) >= 3

                for item_view in attempt_view["items"]:
                    assert FORBIDDEN_ASSESSMENT_ANSWER_KEYS.isdisjoint(item_view.keys()), (
                        f"Answer key leaked in {session_id}: {item_view.keys()}"
                    )
                    full_item = app.state.assessment_repo.get_pool_item(item_view["item_id"])
                    assert full_item is not None
                    ans, work = _correct_answer_for_item(full_item)
                    save_res = client.post(
                        f"/api/assessment/{aid}/save",
                        json={"item_id": full_item.item_id, "answer": ans, "work_shown": work},
                        headers=headers,
                    )
                    assert save_res.status_code == 200, f"{session_id}/{full_item.item_id}: {save_res.text}"

                submit_res = client.post(f"/api/assessment/{aid}/submit", headers=headers)
                assert submit_res.status_code == 200, f"{session_id}: {submit_res.text}"
                result = submit_res.json()
                assert result["passed"] is True, f"{session_id} failed unexpectedly: {result}"
                assert result["failed_critical_objective_ids"] == []
                assert all(row["status"] == "solid" for row in result["concept_breakdown"])

                # Immutable result endpoint matches submit payload identically.
                fetched = client.get(f"/api/assessment/{aid}/result", headers=headers)
                assert fetched.status_code == 200
                assert fetched.json() == result

            # Non-test Class 7 overview rejects /api/assessment/create cleanly with 422,
            # and completes via /api/lesson/{id}/complete to advance to session 7.01.
            no_test_res = client.post(
                "/api/assessment/create",
                json={"session_id": "session.7_00_class_overview", "resume_existing": False},
                headers=headers,
            )
            assert no_test_res.status_code == 422

            comp_res = client.post("/api/lesson/session.7_00_class_overview/complete", headers=headers)
            assert comp_res.status_code == 200, comp_res.text
            comp_body = comp_res.json()
            assert comp_body["session_completed"] is True
            assert comp_body["next_session_id"] == "session.7_01_search_unifying_theory"

            # Verify /api/curriculum reflects every completed session cleanly.
            curr = client.get("/api/curriculum", headers=headers).json()
            by_sid = {
                s["session"]["session_id"]: s for t in curr["tracks"] for m in t["modules"] for s in m["sessions"]
            }
            for session_id in REPRESENTATIVE_TESTABLE_SESSIONS:
                assert by_sid[session_id]["completed"] is True
                assert by_sid[session_id]["assessment_passed"] is True
            assert by_sid["session.7_00_class_overview"]["completed"] is True

        # Pure progression across Classes 1 -> 7 transitions cleanly across every Class boundary:
        # Class 1 -> Class 2 requires enabled Lab 1.2 (or unlock_all); Classes 2 -> 7 gates remain disabled.
        catalog = app.state.catalog
        ordered = ordered_catalog_sessions(catalog)
        completed_so_far: list[str] = []
        completed_labs: set[str] = set()
        for track in catalog.tracks[:-1]:
            track_sids = [s.session_id for s in ordered if s.track_id == track.track_id]
            completed_so_far.extend(track_sids)
            next_track = catalog.tracks[track.number]
            next_first = next(s for s in ordered if s.track_id == next_track.track_id)
            if track.track_id == "track.1_accounting":
                gated = compute_curriculum_progression(catalog, completed_session_ids=completed_so_far)
                assert gated.get_track(next_track.track_id).unlocked is False
                assert gated.get_session(next_first.session_id).unlocked is False
                assert "Lab 1.2" in (gated.get_session(next_first.session_id).locked_reason or "")
                unlocked_override = compute_curriculum_progression(
                    catalog, completed_session_ids=completed_so_far, unlock_all=True
                )
                assert unlocked_override.get_track(next_track.track_id).unlocked is True
                completed_labs.add("lab.1_2")
            prog = compute_curriculum_progression(
                catalog,
                completed_session_ids=completed_so_far,
                completed_lab_ids=completed_labs,
            )
            assert prog.get_track(next_track.track_id).unlocked is True
            assert prog.get_session(next_first.session_id).unlocked is True
            assert prog.resume_session_id == next_first.session_id
    finally:
        app.state.db.close()


def test_mastery_map_and_7_00_sse_stream_hydrate_live_76_concepts_148_edges(tmp_path: Path) -> None:
    """GET /api/mastery and 7_00 SSE stream (both pre-prose visual and final frames) serve live 76-node / 148-edge mastery."""
    app = create_app(f"sqlite:///{tmp_path / 'live_map_c2_7.db'}")
    headers = {"x-learner-id": "learner.live_map_c2_7"}
    try:
        with TestClient(app) as client:
            assert (
                client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers).status_code == 200
            )

            # 1. GET /api/mastery serves all 76 concepts and 148 edges (67 cross-track) across all 7 tracks.
            overview_res = client.get("/api/mastery", headers=headers)
            assert overview_res.status_code == 200
            overview = overview_res.json()
            assert len(overview["concepts"]) == 76
            assert {c["track_id"] for c in overview["concepts"]} == {
                "track.1_accounting",
                *CLASSES_2_TO_7_TRACKS,
            }
            for row in overview["concepts"]:
                assert row["level"] in VALID_CONCEPT_MAP_LEVELS
                assert row["status"] in VALID_CONCEPT_MAP_STATUSES
                assert row["level"] != "solid"

            map_props = overview["concept_map_mount"]["props"]
            assert overview["concept_map_mount"]["widget"] == "ConceptMap"
            assert len(map_props["tracks"]) == 7
            assert len(map_props["nodes"]) == 76
            assert len(map_props["edges"]) == 148
            assert sum(1 for e in map_props["edges"] if e["cross_track"]) == 67
            assert [n for n in map_props["nodes"] if n["level"] == "solid"] == []

            # 2. Stream 7_00 Beat 2 over /turn/stream -> BOTH early `event: visual` AND `event: final`
            # must carry the live 76-node / 148-edge ConceptMap (NOT the stale 135-edge static fixture!).
            assert client.post("/api/lesson/session.7_00_class_overview/start", headers=headers).status_code == 200
            stream_res = client.post(
                "/api/lesson/session.7_00_class_overview/turn/stream",
                json={"action": "jump_beat", "beat_id": "beat.7_00_class_overview_02_mechanics"},
                headers=headers,
            )
            assert stream_res.status_code == 200
            frames = _parse_sse_frames(stream_res.text)
            assert "error" not in [name for name, _ in frames]

            visual_frames = [payload for name, payload in frames if name == "visual"]
            assert visual_frames, "Expected pre-prose event: visual frame on 7_00 Beat 2 stream"
            early_map = next(m for m in visual_frames[-1]["mounts"] if m["widget"] == "ConceptMap")

            final_state = LessonState.model_validate(frames[-1][1])
            final_turn_map = next(m for m in final_state.turns[-1].tutor_turn.mount if m.widget == "ConceptMap")

            for label, props in (
                ("sse_visual", early_map["props"]),
                ("sse_final", final_turn_map.props),
            ):
                assert len(props["tracks"]) == 7, label
                assert len(props["nodes"]) == 76, label
                assert len(props["edges"]) == 148, label
                assert sum(1 for e in props["edges"] if e["cross_track"]) == 67, label
                assert all(n["level"] in VALID_CONCEPT_MAP_LEVELS for n in props["nodes"]), label
                assert all(n["status"] in VALID_CONCEPT_MAP_STATUSES for n in props["nodes"]), label
                assert [n for n in props["nodes"] if n["level"] == "solid"] == [], (
                    f"{label} leaked stale static-fixture solid concepts"
                )

            # 3. Pass a real Class 2 mastery test -> live mastery updates BOTH /api/mastery and 7_00 SSE visual/final!
            att = client.post(
                "/api/assessment/create",
                json={"session_id": "session.2_01_statistics_101", "resume_existing": False},
                headers=headers,
            ).json()
            for item_view in att["items"]:
                full_item = app.state.assessment_repo.get_pool_item(item_view["item_id"])
                assert full_item is not None
                ans, work = _correct_answer_for_item(full_item)
                assert (
                    client.post(
                        f"/api/assessment/{att['assessment_id']}/save",
                        json={"item_id": full_item.item_id, "answer": ans, "work_shown": work},
                        headers=headers,
                    ).status_code
                    == 200
                )
            sub = client.post(f"/api/assessment/{att['assessment_id']}/submit", headers=headers).json()
            assert sub["passed"] is True
            promoted_cids = {row["concept_id"] for row in sub["concept_breakdown"] if row["status"] == "solid"}
            assert promoted_cids

            # Confirm GET /api/mastery reflects the promoted Class 2 concept(s).
            after_overview = client.get("/api/mastery", headers=headers).json()
            after_solid_overview = {
                n["concept_id"] for n in after_overview["concept_map_mount"]["props"]["nodes"] if n["level"] == "solid"
            }
            assert promoted_cids.issubset(after_solid_overview)

            # Confirm streaming another turn on 7_00 Beat 2 reflects promoted solid concepts in BOTH visual and final!
            live_stream = client.post(
                "/api/lesson/session.7_00_class_overview/turn/stream",
                json={"action": "message", "message": "How do statistics concepts connect to valuation on this map?"},
                headers=headers,
            )
            assert live_stream.status_code == 200
            live_frames = _parse_sse_frames(live_stream.text)
            live_visual_map = next(
                m for m in [p for n, p in live_frames if n == "visual"][-1]["mounts"] if m["widget"] == "ConceptMap"
            )
            live_final = LessonState.model_validate(live_frames[-1][1])
            live_final_map = next(m for m in live_final.turns[-1].tutor_turn.mount if m.widget == "ConceptMap")

            for label, props in (
                ("live_sse_visual", live_visual_map["props"]),
                ("live_sse_final", live_final_map.props),
            ):
                solid_ids = {n["concept_id"] for n in props["nodes"] if n["level"] == "solid"}
                assert promoted_cids.issubset(solid_ids), f"{label} missed newly solid concepts {promoted_cids}"
    finally:
        app.state.db.close()
