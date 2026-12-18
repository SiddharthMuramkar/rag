#!/usr/bin/env python3
"""Minimal HTTP smoke test verifying the Diversified FastAPI server boots and serves /health."""

import argparse
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _wait_health(base_url: str, timeout_s: float = 15.0) -> dict[str, object]:
    deadline = time.monotonic() + timeout_s
    last_err: Exception | None = None
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{base_url}/health", timeout=2.0) as resp:
                if resp.status == 200:
                    data = json.loads(resp.read().decode("utf-8"))
                    if isinstance(data, dict):
                        return data
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            time.sleep(0.2)
    raise RuntimeError(f"Backend did not become healthy at {base_url}/health: {last_err}")


def _get_json(url: str) -> dict[str, object]:
    with urllib.request.urlopen(url, timeout=5.0) as resp:
        assert resp.status == 200, f"GET {url} returned HTTP {resp.status}"
        data = json.loads(resp.read().decode("utf-8"))
        assert isinstance(data, dict)
        return data


def _post_json(
    url: str,
    payload: dict[str, object],
    *,
    expected_status: int = 200,
    method: str = "POST",
) -> dict[str, object]:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"content-type": "application/json"},
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=5.0) as resp:
            status = resp.status
            raw = resp.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        status = exc.code
        raw = exc.read().decode("utf-8")
    assert status == expected_status, f"{method} {url} returned HTTP {status} (expected {expected_status}): {raw[:200]}"
    data = json.loads(raw)
    assert isinstance(data, dict)
    return data


def main() -> int:
    parser = argparse.ArgumentParser(description="Smoke-test Diversified FastAPI backend over HTTP.")
    parser.add_argument("--log-file", default="/tmp/diversified-smoke.log")
    args = parser.parse_args()

    port = _free_port()
    base_url = f"http://127.0.0.1:{port}"

    with tempfile.TemporaryDirectory(prefix="diversified-smoke-") as tmp_dir:
        db_path = Path(tmp_dir) / "smoke.db"
        index_path = REPO_ROOT / "data" / "pipeline" / "05_index.jsonl"
        env = {
            **os.environ,
            "DATABASE_URL": f"sqlite:///{db_path}",
            "RAGBOT_OFFLINE": "1",
        }
        if not index_path.is_file():
            tmp_index = Path(tmp_dir) / "05_index.jsonl"
            subprocess.run(
                [
                    sys.executable,
                    "-m",
                    "retrieval.cli",
                    "--index-path",
                    str(tmp_index),
                    "ingest",
                    "--out-dir",
                    str(Path(tmp_dir) / "pipeline"),
                    "--concept-tags",
                    str(Path(tmp_dir) / "concept_tags.json"),
                ],
                cwd=REPO_ROOT,
                env=env,
                check=True,
            )
            env["DIVERSIFIED_INDEX_PATH"] = str(tmp_index)

        with Path(args.log_file).open("w", encoding="utf-8") as log_fp:
            proc = subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(port)],
                cwd=REPO_ROOT,
                env=env,
                stdout=log_fp,
                stderr=subprocess.STDOUT,
            )
            try:
                body = _wait_health(base_url)
                assert body.get("status") == "ok", f"Unexpected health body: {body}"
                assert body.get("tracks") == 7, f"Expected 7 tracks, got {body}"
                assert body.get("concepts") == 76, f"Expected 76 concepts, got {body}"
                assert body.get("edges") == 135, f"Expected 135 edges, got {body}"
                assert body.get("sessions") == 163, f"Expected 163 sessions, got {body}"
                assert int(body.get("items", 0)) >= 681, f"Expected >= 681 seeded pool items, got {body}"  # type: ignore[call-overload]

                curriculum = _get_json(f"{base_url}/api/curriculum")
                tracks = curriculum.get("tracks")
                assert isinstance(tracks, list) and len(tracks) == 7, (
                    f"Expected 7 tracks in /api/curriculum, got {curriculum}"
                )
                concept_card = _get_json(f"{base_url}/api/curriculum/concepts/concept.wacc")
                assert isinstance(concept_card.get("concept"), dict), (
                    f"Expected concept drawer card, got {concept_card}"
                )

                # Complete the two intro exercise-only sessions linearly, then start session.1_02_income_statements.
                _post_json(f"{base_url}/api/lesson/session.1_00_preview/complete", {})
                _post_json(f"{base_url}/api/lesson/session.1_01_financial_statements_overview/complete", {})

                started = _post_json(f"{base_url}/api/lesson/session.1_02_income_statements/start", {})
                start_turns = started.get("turns")
                assert isinstance(start_turns, list) and len(start_turns) == 1, (
                    f"Expected initial tutor turn on start, got {started}"
                )

                confused = _post_json(
                    f"{base_url}/api/lesson/session.1_02_income_statements/turn",
                    {"action": "confused", "message": "I don't get this yet"},
                )
                assert isinstance(confused.get("active_remediation"), dict), (
                    f"Expected active_remediation on confusion, got {confused}"
                )

                resumed = _post_json(f"{base_url}/api/lesson/session.1_02_income_statements/start", {})
                resumed_turns = resumed.get("turns")
                assert isinstance(resumed_turns, list) and len(resumed_turns) == 2, (
                    f"Expected exact resume without duplicate turn, got {resumed}"
                )

                dev_calls = _get_json(f"{base_url}/api/dev/calls?session_id=session.1_02_income_statements&limit=10")
                model_calls = dev_calls.get("model_calls")
                assert isinstance(model_calls, list) and len(model_calls) >= 2, (
                    f"Expected logged model_calls, got {dev_calls}"
                )

                trace = _get_json(f"{base_url}/api/dev/sessions/session.1_02_income_statements/trace")
                timeline = trace.get("timeline")
                assert isinstance(timeline, list) and len(timeline) >= 4, (
                    f"Expected populated per-session trace timeline, got {trace}"
                )

                meta = _get_json(f"{base_url}/api/dev/retrieval/meta")
                indexed = int(meta.get("indexed_chunks", 0))  # type: ignore[call-overload]
                assert indexed > 500, f"Expected populated retrieval index, got {meta}"

                search = _post_json(
                    f"{base_url}/api/dev/retrieval/search",
                    {
                        "text": "what is a risk-free rate",
                        "concepts": ["concept.risk_free_rate"],
                        "max_difficulty": 2,
                        "k": 3,
                    },
                )
                hits = search.get("hits")
                assert isinstance(hits, list) and len(hits) >= 1, f"Expected grounded hits, got {search}"

                logs = _get_json(f"{base_url}/api/dev/retrieval/logs?limit=5")
                calls = logs.get("calls")
                assert isinstance(calls, list) and len(calls) >= 1, f"Expected SQL retrieval log, got {logs}"

                catalog = _get_json(f"{base_url}/api/widgets/catalog")
                cat_widgets = catalog.get("widgets")
                assert isinstance(cat_widgets, list) and len(cat_widgets) == 16, (
                    f"Expected 16 registered widgets, got {catalog}"
                )

                fixtures = _get_json(f"{base_url}/api/dev/widgets/fixtures")
                fix_widgets = fixtures.get("widgets")
                assert isinstance(fix_widgets, list) and len(fix_widgets) == 16, (
                    f"Expected 16 dev widget fixtures, got {fixtures}"
                )
                session_id = str(fixtures["default_session_id"])
                beat_id = str(fixtures["default_beat_id"])

                recorded = _post_json(
                    f"{base_url}/api/widgets/events",
                    {
                        "session_id": session_id,
                        "beat_id": beat_id,
                        "widget": "WaccAssembler",
                        "control": "debt_weight_pct",
                        "old_value": 18.0,
                        "new_value": 30.0,
                        "output_snapshot": {
                            "cost_of_equity_pct": 6.9995,
                            "pre_tax_cost_of_debt_pct": 5.1,
                            "after_tax_cost_of_debt_pct": 3.825,
                            "equity_weight_pct": 70.0,
                            "debt_weight_pct": 30.0,
                            "wacc_pct": 6.0472,
                            "tax_shield_benefit_pct": 1.275,
                        },
                    },
                    expected_status=201,
                )
                assert isinstance(recorded.get("event"), dict), f"Unexpected widget event response: {recorded}"

                val_recorded = _post_json(
                    f"{base_url}/api/widgets/events",
                    {
                        "session_id": session_id,
                        "beat_id": beat_id,
                        "widget": "ValuationModel",
                        "control": "wacc_pct",
                        "old_value": 6.49,
                        "new_value": 7.0,
                        "output_snapshot": {
                            "valid_model": True,
                            "pv_explicit_fcff": 31664.52,
                            "pv_terminal_value": 140681.28,
                            "operating_value": 172345.8,
                            "equity_value": 140757.8,
                            "value_per_share": 32.63,
                            "current_market_price": 55.35,
                            "gap_to_price_pct": -41.05,
                            "terminal_share_pct": 81.63,
                            "valuation_status": "overvalued",
                        },
                    },
                    expected_status=201,
                )
                assert isinstance(val_recorded.get("event"), dict), f"Unexpected ValuationModel event: {val_recorded}"

                events_list = _get_json(f"{base_url}/api/widgets/events?session_id={session_id}&limit=5")
                persisted_events = events_list.get("events")
                assert isinstance(persisted_events, list) and len(persisted_events) >= 2, (
                    f"Expected persisted widget events, got {events_list}"
                )

                dev_items = _get_json(f"{base_url}/api/dev/items")
                assert int(dev_items.get("total_count", 0)) >= 681, (
                    f"Expected seeded /api/dev/items pool (>=681), got {dev_items}"
                )  # type: ignore[call-overload]

                # Verify server-side assessment gating (403 lesson_not_ready & 403 session_locked) before unlock_all.
                not_ready = _post_json(
                    f"{base_url}/api/assessment/create",
                    {"session_id": "session.1_02_income_statements", "resume_existing": False},
                    expected_status=403,
                )
                assert (
                    isinstance(not_ready.get("detail"), dict) and not_ready["detail"].get("error") == "lesson_not_ready"
                )
                locked_test = _post_json(
                    f"{base_url}/api/assessment/create",
                    {"session_id": "session.5_07_estimating_cash_flows", "resume_existing": False},
                    expected_status=403,
                )
                assert (
                    isinstance(locked_test.get("detail"), dict)
                    and locked_test["detail"].get("error") == "session_locked"
                )
                _post_json(f"{base_url}/api/curriculum/preferences", {"unlock_all": True}, method="PUT")

                created_assessment = _post_json(
                    f"{base_url}/api/assessment/create",
                    {"session_id": "session.5_07_estimating_cash_flows", "resume_existing": False},
                )
                assessment_id = str(created_assessment["assessment_id"])
                frozen_items = created_assessment.get("items")
                assert isinstance(frozen_items, list) and len(frozen_items) >= 2, (
                    f"Expected frozen items on assessment create, got {created_assessment}"
                )
                first_item = frozen_items[0]
                assert isinstance(first_item, dict)
                assert "correct_option_id" not in first_item and "expected_value" not in first_item

                fetched_assessment = _get_json(f"{base_url}/api/assessment/{assessment_id}")
                assert fetched_assessment.get("assessment_id") == assessment_id

                saved_draft = _post_json(
                    f"{base_url}/api/assessment/{assessment_id}/save",
                    {
                        "item_id": str(first_item["item_id"]),
                        "answer": {"selected_option_id": "a"}
                        if first_item.get("item_type") == "multiple_choice"
                        else {"text": "Smoke draft response"},
                    },
                )
                assert saved_draft.get("item_id") == first_item["item_id"], f"Unexpected draft save: {saved_draft}"

                submitted_result = _post_json(f"{base_url}/api/assessment/{assessment_id}/submit", {})
                breakdown = submitted_result.get("concept_breakdown")
                assert isinstance(breakdown, list) and len(breakdown) >= 1, (
                    f"Expected per-concept work order on submit, got {submitted_result}"
                )
                fetched_result = _get_json(f"{base_url}/api/assessment/{assessment_id}/result")
                assert fetched_result.get("attempt_id") == submitted_result.get("attempt_id")

                retake_assessment = _post_json(
                    f"{base_url}/api/assessment/create",
                    {"session_id": "session.5_07_estimating_cash_flows", "resume_existing": False},
                )
                retake_items = retake_assessment.get("items")
                assert isinstance(retake_items, list)
                ids_first = {str(it["item_id"]) for it in frozen_items if isinstance(it, dict)}
                ids_second = {str(it["item_id"]) for it in retake_items if isinstance(it, dict)}
                assert ids_first != ids_second, f"Expected fresh retake items, got identical sets {ids_first}"

                mastery_overview = _get_json(f"{base_url}/api/mastery")
                mount = mastery_overview.get("concept_map_mount")
                assert isinstance(mount, dict) and mount.get("widget") == "ConceptMap", (
                    f"Expected ConceptMap mount from /api/mastery, got {mastery_overview}"
                )
                wacc_detail = _get_json(f"{base_url}/api/mastery/concept.wacc")
                assert isinstance(wacc_detail.get("status"), dict), (
                    f"Expected /api/mastery/concept.wacc status, got {wacc_detail}"
                )

                print(
                    f"OK: backend HTTP smoke passed (health={body}, indexed_chunks={indexed}, "
                    f"rf_hits={len(hits)}, widgets={len(cat_widgets)}, widget_events={len(persisted_events)}, "
                    f"assessment_items={len(frozen_items)}, mastery_concepts={len(mastery_overview.get('concepts', []))})"
                )
            finally:
                proc.terminate()
                try:
                    proc.wait(timeout=5.0)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
