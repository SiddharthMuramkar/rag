"""Full create_app() end-to-end integration tests across all four v4 pillars (Slice 4)."""

from __future__ import annotations

import hmac
import json
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.app import create_app
from classroom.progress import right_choice
from core.domain import FORMULA_DECAY_WINDOWS_DAYS, FormulaId
from core.formulas import WACC_FORMULA_ID, get_formula_entry
from persistence.progression import record_session_completion
from persistence.tutor_usage import usage_for

L_100 = "session.1_00_preview"
L_101 = "session.1_01_financial_statements_overview"
L_413 = "session.4_13_hurdle_rates_weights_and_wacc"


def _parse_sse(body: str) -> list[tuple[str, dict[str, Any]]]:
    frames: list[tuple[str, dict[str, Any]]] = []
    for block in filter(str.strip, body.split("\n\n")):
        event, data = block.strip().split("\n", 1)
        frames.append((event.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return frames


def _hdr(user_id: str) -> dict[str, str]:
    return {"x-learner-id": user_id}


def _signed_hdr(user_id: str, secret: str) -> dict[str, str]:
    sig = hmac.digest(secret.encode(), user_id.encode(), "sha256").hex()
    return {"x-learner-id": user_id, "x-learner-sig": sig}


@pytest.fixture
def live_app(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[FastAPI]:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(f"sqlite:///{tmp_path / 'v4_integration.db'}")
    yield app
    app.state.db.close()


def test_v4_classroom_breakdown_explicit_lost_twice_rehydration_followup_and_dev_telemetry(
    live_app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Explicit kind='breakdown', automatic lost_twice, persistence/rehydration, active follow-up, and /api/dev/calls."""
    headers = _hdr("u.v4.breakdown")
    with TestClient(live_app) as client:
        # 1. Explicit kind="breakdown" SSE stream -> validated Scene persisted
        res_explicit = client.post(
            f"/api/classroom/{L_100}/ask",
            headers=headers,
            json={"step": 1, "kind": "breakdown", "message": "Break this down", "client_turn_id": "v4-bd-1"},
        )
        assert res_explicit.status_code == 200
        frames = _parse_sse(res_explicit.text)
        assert frames[0][0] == "ack" and frames[1][0] == "status" and frames[-1][0] == "final"
        turn_explicit = frames[-1][1]["turn"]
        assert turn_explicit["kind"] == "breakdown"
        bd_scene = turn_explicit["answer"]["breakdown"]
        assert bd_scene is not None
        assert bd_scene["view"]["kind"] == "receipt"
        assert bd_scene["controls"][0]["id"] == "share"

        # 2. Persistence & rehydration on GET /api/classroom/{session_id}
        rehydrated = client.get(f"/api/classroom/{L_100}", headers=headers)
        assert rehydrated.status_code == 200
        turns = rehydrated.json()["turns"]
        assert len(turns) == 1
        assert turns[0]["turn_id"] == turn_explicit["turn_id"]
        assert turns[0]["answer"]["breakdown"] == bd_scene

        # 3. Active breakdown follow-up (active_breakdown_turn_id + breakdown_positions)
        res_followup = client.post(
            f"/api/classroom/{L_100}/ask",
            headers=headers,
            json={
                "step": 1,
                "kind": "ask",
                "message": "What changes if I take out 40 instead?",
                "active_breakdown_turn_id": turn_explicit["turn_id"],
                "breakdown_positions": {"share": 40},
                "client_turn_id": "v4-bd-followup",
            },
        )
        assert res_followup.status_code == 200
        fu_frames = _parse_sse(res_followup.text)
        assert fu_frames[-1][0] == "final"
        assert fu_frames[-1][1]["turn"]["answer"]["say"]
        assert fu_frames[-1][1]["turn"]["answer"]["breakdown"] is None

        # 4. Automatic lost_twice escalation on step 2 (simpler -> "I still don't get it")
        res_lost_1 = client.post(
            f"/api/classroom/{L_100}/ask",
            headers=headers,
            json={"step": 2, "kind": "simpler", "client_turn_id": "v4-lost-1"},
        )
        assert res_lost_1.status_code == 200
        assert _parse_sse(res_lost_1.text)[-1][1]["turn"]["answer"]["breakdown"] is None

        res_lost_2 = client.post(
            f"/api/classroom/{L_100}/ask",
            headers=headers,
            json={
                "step": 2,
                "kind": "ask",
                "message": "I still don't get it",
                "client_turn_id": "v4-lost-2",
            },
        )
        assert res_lost_2.status_code == 200
        lost_2_turn = _parse_sse(res_lost_2.text)[-1][1]["turn"]
        assert lost_2_turn["answer"]["breakdown"] is not None
        assert lost_2_turn["answer"]["breakdown"]["view"]["kind"] == "receipt"

        # 5. Breakdown claim accounting persisted on tutor_usage (1 Flash explicit + 1 Kimi lost_twice)
        with live_app.state.db.transaction() as conn:
            usage = usage_for(conn, "u.v4.breakdown", datetime.now(UTC))
        assert usage.breakdowns_today == 2
        assert usage.careful_breakdowns_today == 1

        # 6. Maintainer GET /api/dev/calls returns isolated summary.breakdown telemetry (offline mode)
        dev_res = client.get(f"/api/dev/calls?session_id={L_100}&limit=200")
        assert dev_res.status_code == 200
        bd_summary = dev_res.json()["summary"]["breakdown"]
        assert bd_summary is not None
        assert bd_summary["sample_count"] == 2
        assert bd_summary["first_attempt_valid_rate"] == 1.0
        assert bd_summary["retry_rate"] == 0.0
        assert bd_summary["fallback_rate"] == 0.0
        assert {g["gate_id"] for g in bd_summary["gates"]} == {
            "breakdown_first_attempt_valid",
            "breakdown_fallback_rate",
            "breakdown_p50_ttft_ms",
            "breakdown_flash_p90_ms",
        }

        # 7. Signed maintainer auth gate: non-maintainer gets 404, authenticated maintainer gets 200
        secret = "v4-integration-hmac-secret"
        monkeypatch.setenv("RAGBOT_OFFLINE", "0")
        monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", secret)
        monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", "u.maint.alice")
        assert (
            client.get(f"/api/dev/calls?session_id={L_100}", headers=_signed_hdr("u.regular.bob", secret)).status_code
            == 404
        )
        authed = client.get(f"/api/dev/calls?session_id={L_100}", headers=_signed_hdr("u.maint.alice", secret))
        assert authed.status_code == 200
        assert authed.json()["summary"]["breakdown"]["sample_count"] == 2


def test_v4_formula_vault_auto_add_recall_races_and_mastery_backfill_clearing(live_app: FastAPI) -> None:
    """Completing 4_13 S2 auto-adds formula.wacc; vault pin/recall/409/reveal + /api/mastery backfill & clearing."""
    wacc_headers = _hdr("u.v4.wacc")
    lesson_413 = live_app.state.lessons.get(L_413)
    right_413_s2 = right_choice(lesson_413.steps[1])
    wacc_entry = get_formula_entry(WACC_FORMULA_ID)
    assert wacc_entry is not None

    with TestClient(live_app) as client:
        # Unlock all so learner can jump directly to 4_13
        pref = client.put("/api/curriculum/preferences", headers=wacc_headers, json={"unlock_all": True})
        assert pref.status_code == 200

        # Completing 4_13 step 2 auto-adds formula.wacc with next_due_at ~ now + 3d
        before = datetime.now(UTC)
        prog = client.put(
            f"/api/classroom/{L_413}/progress",
            headers=wacc_headers,
            json={"step": 2, "answers": {"2": right_413_s2}, "positions": {}},
        )
        assert prog.status_code == 200

        vault = client.get("/api/vault/formulas", headers=wacc_headers)
        assert vault.status_code == 200
        v_body = vault.json()
        assert v_body["unlocked_count"] == 1
        assert [it["formula"]["id"] for it in v_body["items"]] == [WACC_FORMULA_ID]
        due_dt = datetime.fromisoformat(v_body["items"][0]["state"]["next_due_at"])
        assert timedelta(days=FORMULA_DECAY_WINDOWS_DAYS[0] - 1) < (due_dt - before) < timedelta(days=4)

        # Reaching step 3 and calling POST /finish on L_100 auto-adds formula.accounting_identity
        assert client.put(f"/api/classroom/{L_100}/progress", headers=wacc_headers, json={"step": 3}).status_code == 200
        assert client.post(f"/api/classroom/{L_100}/finish", headers=wacc_headers).status_code == 200
        vault_after_finish = client.get("/api/vault/formulas", headers=wacc_headers).json()
        assert {it["formula"]["id"] for it in vault_after_finish["items"]} == {
            WACC_FORMULA_ID,
            "formula.accounting_identity",
        }

        # Pin toggle
        pin = client.patch(f"/api/vault/formulas/{WACC_FORMULA_ID}", headers=wacc_headers, json={"pinned": True})
        assert pin.status_code == 200 and pin.json()["state"]["pinned"] is True

        # Recall GET (zero answer leakage) -> POST submit -> idempotent retry -> 409 stale cycle -> reveal=True
        prompt_res = client.get(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall", headers=wacc_headers)
        assert prompt_res.status_code == 200
        prompt = prompt_res.json()
        assert prompt["stage"] == "cloze" and prompt["recall_cycle"] == 0
        assert "correct_choice_id" not in prompt
        cloze_def = next(c for c in wacc_entry.cloze_prompts if c.prompt_id == prompt["prompt_id"])

        submit_payload = {
            "client_attempt_id": "v4-wacc-att-1",
            "recall_cycle": 0,
            "stage": "cloze",
            "prompt_id": cloze_def.prompt_id,
            "choice_id": cloze_def.correct_choice_id,
        }
        sub1 = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit", headers=wacc_headers, json=submit_payload
        )
        assert sub1.status_code == 200
        assert sub1.json()["passed"] is True and sub1.json()["recall_cycle"] == 1

        # Idempotent retry with identical client_attempt_id
        sub_retry = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit", headers=wacc_headers, json=submit_payload
        )
        assert sub_retry.status_code == 200 and sub_retry.json()["recall_cycle"] == 1

        # Second tab stale cycle -> 409 cycle_already_completed
        sub_stale = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=wacc_headers,
            json={**submit_payload, "client_attempt_id": "v4-wacc-att-stale"},
        )
        assert sub_stale.status_code == 409 and sub_stale.json()["detail"]["error"] == "cycle_already_completed"

        # Escape hatch reveal=True on current cycle=1 resets stage=0 and next_due=+3d
        p2 = client.get(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall", headers=wacc_headers).json()
        assert p2["recall_cycle"] == 1
        sub_reveal = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=wacc_headers,
            json={
                "client_attempt_id": "v4-wacc-att-reveal",
                "recall_cycle": 1,
                "stage": p2["stage"],
                "prompt_id": p2["prompt_id"],
                "reveal": True,
            },
        )
        assert sub_reveal.status_code == 200
        r_rev = sub_reveal.json()
        assert r_rev["revealed_first"] is True and r_rev["passed"] is False and r_rev["next_review_stage"] == 0
        assert r_rev["recall_cycle"] == 2

        # --- Mastery lazy backfill + due_for_refresh clearing for a returning learner ---
        uid_b = "u.v4.backfill"
        b_headers = _hdr(uid_b)
        client.put("/api/curriculum/preferences", headers=b_headers, json={"unlock_all": True})
        for sid in (
            L_101,
            "session.1_02_income_statements",
            "session.1_03_balance_sheets",
            "session.1_04_cashflow_statements",
            "session.1_06_financial_ratios",
            L_413,
        ):
            record_session_completion(
                live_app.state.db, user_id=uid_b, session_id=sid, completion_kind="lesson_completed"
            )
        # Seed an overdue non-formula concept on L_101 step 2 so both action_kinds appear in due_for_refresh
        step2_101 = live_app.state.lessons.get(L_101).steps[1]
        due_cid = step2_101.concept_ids[0]
        old_at = datetime.now(UTC) - timedelta(days=12)
        live_app.state.mastery_repo.record_lesson_evidence(
            user_id=uid_b,
            concept_id=due_cid,
            kind="lesson_ack",
            target_level="introduced",
            source_id=f"{L_101}:s2",
            summary="Previously introduced",
            recorded_at=old_at,
        )

        # GET /api/mastery runs lazy anti-avalanche backfill and surfaces both formula_recall and step_check items
        m1 = client.get("/api/mastery", headers=b_headers)
        assert m1.status_code == 200
        due_items = m1.json()["due_for_refresh"]
        formula_due = [it for it in due_items if it["action_kind"] == "formula_recall"]
        step_due = [it for it in due_items if it["action_kind"] == "step_check" and it["concept_id"] == due_cid]
        assert len(formula_due) == 3  # anti-avalanche cap of 3 due immediately
        assert len(step_due) == 1
        assert step_due[0]["step_question"] is not None
        assert all("correct" not in ch for ch in step_due[0]["step_question"]["choices"])

        # Completing recall for the first due formula clears it from due_for_refresh
        target_fid: FormulaId = formula_due[0]["formula_id"]
        target_entry = get_formula_entry(target_fid)
        assert target_entry is not None
        tp = client.get(f"/api/vault/formulas/{target_fid}/recall", headers=b_headers).json()
        assert tp["stage"] in ("cloze", "discriminate")
        if tp["stage"] == "discriminate":
            disc = next(d for d in target_entry.discrimination_prompts if d.prompt_id == tp["prompt_id"])
            res_sub = client.post(
                f"/api/vault/formulas/{target_fid}/recall/submit",
                headers=b_headers,
                json={
                    "client_attempt_id": "v4-bf-disc-1",
                    "recall_cycle": tp["recall_cycle"],
                    "stage": "discriminate",
                    "prompt_id": disc.prompt_id,
                    "discriminate_formula_id": disc.correct_formula_id,
                },
            )
            assert res_sub.status_code == 200 and res_sub.json()["passed"] is True
        else:
            cl = next(c for c in target_entry.cloze_prompts if c.prompt_id == tp["prompt_id"])
            res_sub = client.post(
                f"/api/vault/formulas/{target_fid}/recall/submit",
                headers=b_headers,
                json={
                    "client_attempt_id": "v4-bf-cloze-1",
                    "recall_cycle": tp["recall_cycle"],
                    "stage": "cloze",
                    "prompt_id": cl.prompt_id,
                    "choice_id": cl.correct_choice_id,
                },
            )
            assert res_sub.status_code == 200 and res_sub.json()["passed"] is True

        m2 = client.get("/api/mastery", headers=b_headers).json()["due_for_refresh"]
        assert all(it["formula_id"] != target_fid for it in m2)

        # Answering the due step_check via lone-answer PUT clears it from due_for_refresh
        right_101_s2 = right_choice(step2_101)
        lone = client.put(
            f"/api/classroom/{L_101}/progress",
            headers=b_headers,
            json={"answers": {"2": right_101_s2}},
        )
        assert lone.status_code == 200
        m3 = client.get("/api/mastery", headers=b_headers).json()["due_for_refresh"]
        assert all(it["concept_id"] != due_cid for it in m3)


def test_v4_saved_widgets_lesson_and_real_breakdown_crud_copy_idor_and_validation(live_app: FastAPI) -> None:
    """Full Saved Widgets lifecycle for both lesson_widget and a real breakdown_widget, plus IDOR 404 and spec 422."""
    a_headers = _hdr("u.v4.alice")
    b_headers = _hdr("u.v4.bob")

    with TestClient(live_app) as client:
        # 1. Save a lesson_widget
        r_lesson = client.post(
            "/api/saved-widgets",
            headers=a_headers,
            json={
                "client_save_id": "v4-sw-lesson-1",
                "source_kind": "lesson_widget",
                "lesson_id": L_101,
                "step_index": 3,
                "control_positions": {"paid": 0},
                "title": "Clinic cash baseline",
                "note": "Nothing paid yet",
            },
        )
        assert r_lesson.status_code == 201 and r_lesson.json()["deduped"] is False
        lesson_wid = r_lesson.json()["widget"]["saved_widget_id"]
        assert r_lesson.json()["widget"]["computed_outputs"]["takeaway"]

        # 2. Generate a real breakdown turn via POST /api/classroom/{L_100}/ask, then save it as breakdown_widget
        res_bd = client.post(
            f"/api/classroom/{L_100}/ask",
            headers=a_headers,
            json={"step": 1, "kind": "breakdown", "client_turn_id": "v4-sw-bd-turn"},
        )
        assert res_bd.status_code == 200
        bd_turn_id = _parse_sse(res_bd.text)[-1][1]["turn"]["turn_id"]

        r_bd = client.post(
            "/api/saved-widgets",
            headers=a_headers,
            json={
                "client_save_id": "v4-sw-bd-1",
                "source_kind": "breakdown_widget",
                "lesson_id": L_100,
                "step_index": 1,
                "turn_id": bd_turn_id,
                "control_positions": {"share": 40},
                "title": "My $60 split",
            },
        )
        assert r_bd.status_code == 201 and r_bd.json()["deduped"] is False
        bd_widget = r_bd.json()["widget"]
        bd_wid = bd_widget["saved_widget_id"]
        assert bd_widget["turn_id"] == bd_turn_id
        assert bd_widget["control_positions"] == {"share": 40.0}
        assert "$60" in bd_widget["computed_outputs"]["takeaway"]

        # 3. GET /api/saved-widgets returns lightweight summaries omitting widget_spec
        r_list = client.get("/api/saved-widgets", headers=a_headers)
        assert r_list.status_code == 200 and r_list.json()["total"] == 2
        assert {it["saved_widget_id"] for it in r_list.json()["items"]} == {lesson_wid, bd_wid}
        assert all("widget_spec" not in it for it in r_list.json()["items"])

        # 4. GET /{id} returns full widget_spec
        r_get = client.get(f"/api/saved-widgets/{bd_wid}", headers=a_headers)
        assert r_get.status_code == 200 and r_get.json()["widget_spec"]["view"]["kind"] == "receipt"

        # 5. PATCH /{id} updates title/note and recomputes computed_outputs server-side
        r_patch = client.patch(
            f"/api/saved-widgets/{bd_wid}",
            headers=a_headers,
            json={"title": "My $30 split", "note": "Took out 70", "control_positions": {"share": 70}},
        )
        assert r_patch.status_code == 200
        assert r_patch.json()["title"] == "My $30 split"
        assert r_patch.json()["note"] == "Took out 70"
        assert "$30" in r_patch.json()["computed_outputs"]["takeaway"]

        # 6. POST /{id}/copy creates independent copy
        r_copy = client.post(
            f"/api/saved-widgets/{bd_wid}/copy",
            headers=a_headers,
            json={"client_save_id": "v4-sw-copy-1"},
        )
        assert r_copy.status_code == 201 and r_copy.json()["deduped"] is False
        copy_wid = r_copy.json()["widget"]["saved_widget_id"]
        assert copy_wid != bd_wid and r_copy.json()["widget"]["title"] == "My $30 split (copy)"

        # 7. DELETE /{id} removes copy; subsequent GET returns 404
        r_del = client.delete(f"/api/saved-widgets/{copy_wid}", headers=a_headers)
        assert r_del.status_code == 200 and r_del.json()["deleted"] is True
        assert client.get(f"/api/saved-widgets/{copy_wid}", headers=a_headers).status_code == 404

        # 8. Cross-user breakdown IDOR -> 404, and cross-user GET -> 404
        r_idor = client.post(
            "/api/saved-widgets",
            headers=b_headers,
            json={
                "client_save_id": "v4-sw-idor-1",
                "source_kind": "breakdown_widget",
                "lesson_id": L_100,
                "step_index": 1,
                "turn_id": bd_turn_id,
                "control_positions": {},
            },
        )
        assert r_idor.status_code == 404 and r_idor.json()["detail"]["code"] == "breakdown_not_found"
        assert client.get(f"/api/saved-widgets/{bd_wid}", headers=b_headers).status_code == 404

        # 9. Client-authored widget_spec rejected with 422 extra_forbidden
        r_spec = client.post(
            "/api/saved-widgets",
            headers=a_headers,
            json={
                "client_save_id": "v4-sw-bad-spec",
                "source_kind": "lesson_widget",
                "lesson_id": L_101,
                "step_index": 1,
                "control_positions": {},
                "widget_spec": {"title": "Injected"},
            },
        )
        assert r_spec.status_code == 422
        assert any(err["type"] == "extra_forbidden" for err in r_spec.json()["detail"])
