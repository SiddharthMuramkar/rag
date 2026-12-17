#!/usr/bin/env python3
"""End-to-end backend HTTP smoke runner (Phase A offline + restart; Phase B live HMAC BFF).

Used by both ``scripts/verify.sh`` and ``.github/workflows/ci.yml`` with zero external API calls:

  Phase A (Offline + SQLite Restart Round-Trip + SSE):
    1. Start server #1 offline with a temporary ``RAGBOT_STATE_DB``.
    2. Verify ``/health``, ``/api/corpus/facets``, ``/api/course/catalog``, ``/api/course/journey``.
    3. Verify ``/api/chat/stream`` SSE frames + ``validate_messages`` on both A2UI surfaces.
    4. Verify ``/api/a2ui/action`` returns 200 for a valid envelope and 422 for an invalid one.
    5. Verify ``/api/course/turn/stream`` SSE frames: ``answer_delta`` join == ``answer.text``,
       valid A2UI surfaces, and zero ``experiment_note`` components.
    6. Verify persisted v2 ``/api/course/lessons/{id}/turn``, ``/api/course/preferences``,
       and ``/api/course/progress``.
    7. Stop server #1, start server #2 on the exact same ``RAGBOT_STATE_DB``, and verify
       lesson progress and ``unlock_all_mode`` preferences survived the restart.

  Phase B (Live-Mode HMAC BFF Verification, zero external API calls):
    1. Start server #3 in live mode with ``RAGBOT_BFF_HMAC_SECRET`` and dummy provider keys.
    2. Verify public routes return 200 unsigned (``/health``, catalog, lesson blueprint) and
       never leak secret values.
    3. Verify protected routes return 401 on missing, unsigned, forged, wrong-user, or
       wrong-secret ``X-Learner-Sig`` headers.
    4. Verify protected routes return 200 with a valid HMAC-SHA256 ``X-Learner-Id`` +
       ``X-Learner-Sig`` pair without making any external LLM or Pinecone calls.
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import httpx

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ragbot.a2ui_composer import validate_messages  # noqa: E402
from ragbot.a2ui_contract import SOURCES_SURFACE_ID, WIDGETS_SURFACE_ID  # noqa: E402
from ragbot.server import INVALID_LEARNER_SIGNATURE, learner_signature  # noqa: E402

LESSON_ID = "acc-01-financial-statements-overview"
STEP_ID = f"{LESSON_ID}--s1"
HEALTH_POLL_TIMEOUT_SECONDS = 30.0
HEALTH_POLL_INTERVAL_SECONDS = 0.25

SANITIZED_EMPTY_ENV: dict[str, str] = {
    "LITHOSAI_API_KEY": "",
    "PINECONE_API_KEY": "",
    "AI_GATEWAY_API_KEY": "",
    "VERCEL_AI_GATEWAY_API_KEY": "",
    "VERCEL_OIDC_TOKEN": "",
    "AI_GATEWAY_BASE_URL": "",
    "RAGBOT_PROVIDER": "",
    "RAGBOT_ANSWER_MODEL": "",
    "RAGBOT_TUTOR_MODEL": "",
    "RAGBOT_WIDGET_MODEL": "",
    "RAGBOT_ASSESSMENT_MODEL": "",
    "RAGBOT_JUDGE_MODEL": "",
    "RAGBOT_FALLBACK_MODELS": "",
    "RAGBOT_PARALLEL_WIDGETS": "",
    "LOGFIRE_TOKEN": "",
    "LOGFIRE_API_KEY": "",
    "DATABASE_URL": "",
    "RAGBOT_BFF_HMAC_SECRET": "",
    "RAGBOT_STATE_DB": "",
}

VALID_ACTION_ENVELOPE: dict[str, Any] = {
    "version": "1.0",
    "action": {
        "name": "apply_module_filter",
        "surfaceId": WIDGETS_SURFACE_ID,
        "sourceComponentId": "btn_0",
        "timestamp": "2026-12-12T00:00:00Z",
        "context": {"module": "statistics", "question": "What is survivor bias?"},
    },
}

INVALID_ACTION_ENVELOPE: dict[str, Any] = {
    "version": "1.0",
    "action": {
        "name": "not_a_real_a2ui_action",
        "surfaceId": WIDGETS_SURFACE_ID,
        "sourceComponentId": "btn_0",
        "timestamp": "2026-12-12T00:00:00Z",
        "context": {},
    },
}


def _pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _sanitized_env(**overrides: str) -> dict[str, str]:
    env = os.environ.copy()
    env.update(SANITIZED_EMPTY_ENV)
    env.update(overrides)
    return env


def _tail_log(log_path: Path, max_lines: int = 40) -> str:
    if not log_path.is_file():
        return "(no server log found)"
    lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
    return "\n".join(lines[-max_lines:])


@contextmanager
def _running_server(
    *,
    port: int,
    env: dict[str, str],
    log_path: Path,
    label: str,
) -> Iterator[str]:
    base_url = f"http://127.0.0.1:{port}"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("a", encoding="utf-8") as log_file:
        log_file.write(f"\n=== {label} (port={port}) ===\n")
        log_file.flush()
        proc = subprocess.Popen(
            [
                sys.executable,
                "-c",
                "from ragbot.cli import main; main()",
                "serve",
                "--host",
                "127.0.0.1",
                "--port",
                str(port),
            ],
            cwd=REPO_ROOT,
            env=env,
            stdout=log_file,
            stderr=subprocess.STDOUT,
        )
        try:
            deadline = time.monotonic() + HEALTH_POLL_TIMEOUT_SECONDS
            while time.monotonic() < deadline:
                if proc.poll() is not None:
                    raise RuntimeError(
                        f"{label} exited prematurely with code {proc.returncode}.\n"
                        f"Server log tail:\n{_tail_log(log_path)}"
                    )
                try:
                    res = httpx.get(f"{base_url}/health", timeout=2.0)
                    if res.status_code == 200:
                        break
                except httpx.HTTPError:
                    pass
                time.sleep(HEALTH_POLL_INTERVAL_SECONDS)
            else:
                raise RuntimeError(
                    f"{label} failed to become healthy within {HEALTH_POLL_TIMEOUT_SECONDS}s.\n"
                    f"Server log tail:\n{_tail_log(log_path)}"
                )

            try:
                yield base_url
            except Exception:
                print(f"\n--- Server log tail ({label}) ---\n{_tail_log(log_path)}\n", file=sys.stderr)
                raise
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=10.0)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=5.0)


def _read_sse_frames(
    client: httpx.Client,
    url: str,
    *,
    json_body: dict[str, Any],
    headers: dict[str, str] | None = None,
) -> list[tuple[str, dict[str, Any]]]:
    frames: list[tuple[str, dict[str, Any]]] = []
    with client.stream("POST", url, json=json_body, headers=headers, timeout=60.0) as response:
        assert response.status_code == 200, (
            f"POST {url} returned {response.status_code}: {response.read().decode('utf-8', errors='replace')}"
        )
        content_type = response.headers.get("content-type", "")
        assert "text/event-stream" in content_type, f"Expected text/event-stream, got {content_type!r}"

        current_event: str | None = None
        data_lines: list[str] = []
        for raw_line in response.iter_lines():
            line = raw_line.rstrip("\r")
            if line == "":
                if current_event is not None:
                    payload = json.loads("\n".join(data_lines)) if data_lines else {}
                    frames.append((current_event, payload))
                current_event = None
                data_lines = []
            elif line.startswith("event: "):
                current_event = line[len("event: ") :].strip()
            elif line.startswith("data: "):
                data_lines.append(line[len("data: ") :])
        if current_event is not None:
            payload = json.loads("\n".join(data_lines)) if data_lines else {}
            frames.append((current_event, payload))

    event_names = [name for name, _ in frames]
    assert "error" not in event_names, f"Unexpected SSE error event in {url}: {frames}"
    assert event_names and event_names[-1] == "done", f"SSE stream did not end with 'done': {event_names}"
    return frames


def _assert_valid_a2ui_surfaces(
    frames: list[tuple[str, dict[str, Any]]],
    *,
    forbid_experiment_note: bool,
) -> None:
    surfaces: dict[str, list[dict[str, Any]]] = {}
    for event, data in frames:
        if event == "a2ui":
            surface_id = data["surfaceId"]
            messages = data["messages"]
            validate_messages(messages)
            surfaces[surface_id] = messages

    assert SOURCES_SURFACE_ID in surfaces, f"Missing {SOURCES_SURFACE_ID} in SSE surfaces: {list(surfaces)}"
    assert WIDGETS_SURFACE_ID in surfaces, f"Missing {WIDGETS_SURFACE_ID} in SSE surfaces: {list(surfaces)}"

    if forbid_experiment_note:
        widgets_msgs = surfaces[WIDGETS_SURFACE_ID]
        for msg in widgets_msgs:
            update = msg.get("updateComponents")
            if isinstance(update, dict):
                for comp in update.get("components", []):
                    assert comp.get("id") != "experiment_note", f"Forbidden experiment_note component: {comp}"
        assert "experiment_note" not in json.dumps(widgets_msgs), (
            f"Forbidden experiment_note found in widgets surface: {widgets_msgs}"
        )


def _reconstruct_streamed_text(frames: list[tuple[str, dict[str, Any]]]) -> str:
    deltas = [data for event, data in frames if event == "answer_delta"]
    assert deltas, "Expected at least one answer_delta frame in course SSE stream"
    parts: list[str] = []
    for item in deltas:
        if item.get("reset"):
            parts.clear()
        parts.append(str(item.get("delta", "")))
    return "".join(parts)


def run_phase_a(*, port: int | None, log_path: Path) -> None:
    """Phase A: Offline HTTP, chat & course SSE, A2UI validation, and SQLite restart persistence."""
    learner_id = "smoke-restart-learner"
    with tempfile.TemporaryDirectory(prefix="ragbot-smoke-a-") as tmp_dir:
        db_path = Path(tmp_dir) / "state.db"
        env = _sanitized_env(RAGBOT_OFFLINE="1", RAGBOT_STATE_DB=str(db_path))

        server1_port = port if port is not None else _pick_free_port()
        with _running_server(port=server1_port, env=env, log_path=log_path, label="Phase A / Server #1") as base:
            with httpx.Client(timeout=30.0) as client:
                # 1. /health
                health_res = client.get(f"{base}/health")
                assert health_res.status_code == 200, health_res.text
                health = health_res.json()
                assert health["status"] == "ok", health
                assert health["keys_configured"] == {"pinecone": False, "lithosai": False, "vercel": False}, health
                assert health["mode"] == "offline", health
                assert health["provider"] == "offline", health

                # 2. Facets, catalog, journey
                facets_res = client.get(f"{base}/api/corpus/facets")
                assert facets_res.status_code == 200, facets_res.text
                facets = facets_res.json()
                assert len(facets["modules"]) == 13, len(facets["modules"])
                assert sum(m["total_chunks"] for m in facets["modules"]) > 0
                assert facets["source_kinds"] == ["slide", "transcript", "image"], facets["source_kinds"]

                catalog_res = client.get(f"{base}/api/course/catalog")
                assert catalog_res.status_code == 200, catalog_res.text
                catalog = catalog_res.json()
                assert len(catalog["courses"]) == 7, len(catalog["courses"])
                assert catalog.get("total_lessons") == 47, catalog.get("total_lessons")

                journey_res = client.get(f"{base}/api/course/journey", params={"learner_id": learner_id})
                assert journey_res.status_code == 200, journey_res.text
                journey_body = journey_res.json()
                assert journey_body["persisted"] is True and journey_body["storage_backend"] == "sqlite", journey_body
                assert journey_body["journey"]["unlock_all_mode"] is False, journey_body

                # 3. /api/chat/stream + validate_messages
                chat_frames = _read_sse_frames(
                    client,
                    f"{base}/api/chat/stream",
                    json_body={"question": "What is survivor bias?"},
                )
                chat_events = [name for name, _ in chat_frames]
                assert "phase" in chat_events and "answer" in chat_events and "sources" in chat_events, chat_events
                chat_answer = next(data for name, data in chat_frames if name == "answer")
                assert chat_answer["refusal"] is False and chat_answer["text"].strip(), chat_answer
                _assert_valid_a2ui_surfaces(chat_frames, forbid_experiment_note=False)

                # 4. /api/a2ui/action (200 valid & 422 invalid)
                valid_action_res = client.post(f"{base}/api/a2ui/action", json=VALID_ACTION_ENVELOPE)
                assert valid_action_res.status_code == 200, valid_action_res.text
                assert valid_action_res.json()["filter"] == {"module": "statistics"}, valid_action_res.json()

                invalid_action_res = client.post(f"{base}/api/a2ui/action", json=INVALID_ACTION_ENVELOPE)
                assert invalid_action_res.status_code == 422, invalid_action_res.text

                # 5. Stateless /api/course/turn/stream (delta join == answer.text, zero experiment_note)
                v1_frames = _read_sse_frames(
                    client,
                    f"{base}/api/course/turn/stream",
                    json_body={"lesson_id": LESSON_ID, "step_id": STEP_ID, "action": "welcome_lesson"},
                )
                v1_answer = next(data for name, data in v1_frames if name == "answer")
                v1_delta_text = _reconstruct_streamed_text(v1_frames)
                assert v1_delta_text == v1_answer["text"] and v1_answer["text"].strip(), (
                    f"Delta mismatch: len(delta)={len(v1_delta_text)} vs len(answer)={len(v1_answer['text'])}"
                )
                _assert_valid_a2ui_surfaces(v1_frames, forbid_experiment_note=True)

                # 6. Persisted v2 /turn + /preferences + /progress
                v2_headers = {"x-learner-id": learner_id}
                v2_frames = _read_sse_frames(
                    client,
                    f"{base}/api/course/lessons/{LESSON_ID}/turn",
                    headers=v2_headers,
                    json_body={"action": "welcome_lesson"},
                )
                v2_answer = next(data for name, data in v2_frames if name == "answer")
                v2_delta_text = _reconstruct_streamed_text(v2_frames)
                assert v2_delta_text == v2_answer["text"] and v2_answer["text"].strip()
                _assert_valid_a2ui_surfaces(v2_frames, forbid_experiment_note=True)
                v2_state = next(data for name, data in v2_frames if name == "lesson_state")["state"]
                assert LESSON_ID in v2_state["lessons"], v2_state["lessons"]

                # Active-check gate: unattempted advance_step MUST be blocked with HTTP 409
                blocked_adv = client.post(
                    f"{base}/api/course/lessons/{LESSON_ID}/turn",
                    headers=v2_headers,
                    json={"step_id": STEP_ID, "action": "advance_step"},
                )
                assert blocked_adv.status_code == 409, blocked_adv.text

                # Completing the step check unlocks advance_step -> moves to step 2
                chk_frames = _read_sse_frames(
                    client,
                    f"{base}/api/course/lessons/{LESSON_ID}/turn",
                    headers=v2_headers,
                    json_body={
                        "step_id": STEP_ID,
                        "action": "widget_interaction",
                        "widget_interaction": {
                            "lesson_id": LESSON_ID,
                            "step_id": STEP_ID,
                            "widget_name": "PredictCheckCard",
                            "interaction_type": "predict_answer",
                            "summary": "Predicted accountant records past transactions",
                            "inputs": {"correct": True},
                            "outputs": {"is_correct": 1.0},
                        },
                    },
                )
                chk_view = next(data for name, data in chk_frames if name == "lesson_state")
                assert chk_view["can_advance"] is True, chk_view
                adv_frames = _read_sse_frames(
                    client,
                    f"{base}/api/course/lessons/{LESSON_ID}/turn",
                    headers=v2_headers,
                    json_body={"step_id": STEP_ID, "action": "advance_step"},
                )
                adv_view = next(data for name, data in adv_frames if name == "lesson_state")
                assert adv_view["active_step_id"] == f"{LESSON_ID}--s2", adv_view

                pref_res = client.post(
                    f"{base}/api/course/preferences",
                    headers=v2_headers,
                    json={"unlock_all_mode": True},
                )
                assert pref_res.status_code == 200, pref_res.text
                pref_body = pref_res.json()
                assert pref_body["persisted"] is True, pref_body
                assert pref_body["state"]["unlock_all_mode"] is True, pref_body
                assert pref_body["journey"]["unlock_all_mode"] is True, pref_body
                assert all(course["unlocked"] for course in pref_body["journey"]["courses"])

                get_prog_res = client.get(f"{base}/api/course/progress", headers=v2_headers)
                assert get_prog_res.status_code == 200, get_prog_res.text
                prog_body = get_prog_res.json()
                assert prog_body["persisted"] is True and prog_body["storage_backend"] == "sqlite", prog_body
                assert prog_body["state"]["unlock_all_mode"] is True, prog_body
                assert LESSON_ID in prog_body["state"]["lessons"], prog_body

                post_prog_res = client.post(
                    f"{base}/api/course/progress",
                    headers=v2_headers,
                    json={"learner_id": learner_id, "state": prog_body["state"]},
                )
                assert post_prog_res.status_code == 200 and post_prog_res.json()["persisted"] is True, (
                    post_prog_res.text
                )

        # 7. Restart Server #2 on the EXACT SAME SQLite DB and verify persistence
        server2_port = port if port is not None else _pick_free_port()
        with _running_server(port=server2_port, env=env, log_path=log_path, label="Phase A / Server #2") as base:
            with httpx.Client(timeout=30.0) as client:
                v2_headers = {"x-learner-id": learner_id}
                reloaded_prog = client.get(f"{base}/api/course/progress", headers=v2_headers)
                assert reloaded_prog.status_code == 200, reloaded_prog.text
                reloaded_body = reloaded_prog.json()
                assert reloaded_body["persisted"] is True and reloaded_body["storage_backend"] == "sqlite", (
                    reloaded_body
                )
                assert reloaded_body["state"]["unlock_all_mode"] is True, reloaded_body
                assert LESSON_ID in reloaded_body["state"]["lessons"], reloaded_body
                assert reloaded_body["state"]["lessons"][LESSON_ID]["active_step_id"] == f"{LESSON_ID}--s2", (
                    reloaded_body["state"]["lessons"][LESSON_ID]
                )

                reloaded_journey = client.get(f"{base}/api/course/journey", headers=v2_headers)
                assert reloaded_journey.status_code == 200, reloaded_journey.text
                rj_body = reloaded_journey.json()
                assert rj_body["journey"]["unlock_all_mode"] is True, rj_body
                assert all(course["unlocked"] for course in rj_body["journey"]["courses"])

    print(
        "OK: Phase A offline HTTP, chat/course SSE, A2UI validation & SQLite restart round-trip passed "
        f"(7 courses, {len(v1_frames)} v1 SSE frames, {len(v2_frames)} v2 SSE frames)"
    )


def run_phase_b(*, port: int | None, log_path: Path) -> None:
    """Phase B: Live-mode HMAC BFF verification with zero external API calls."""
    bff_secret = "smoke-bff-hmac-secret-0123456789"
    dummy_pinecone = "pc-smoke-dummy-key"
    dummy_vercel = "vg-smoke-dummy-key"
    valid_user = "user_smoke_hmac"

    expected_sig = hmac.new(bff_secret.encode(), valid_user.encode("latin-1"), hashlib.sha256).hexdigest()
    assert expected_sig == learner_signature(valid_user, bff_secret)
    wrong_secret_sig = hmac.new(b"wrong-hmac-secret", valid_user.encode("latin-1"), hashlib.sha256).hexdigest()

    bad_header_cases: list[tuple[str, dict[str, str]]] = [
        ("missing", {}),
        ("unsigned", {"x-learner-id": valid_user}),
        ("forged", {"x-learner-id": valid_user, "x-learner-sig": "0" * 64}),
        ("wrong-user", {"x-learner-id": "user_other", "x-learner-sig": expected_sig}),
        ("wrong-secret", {"x-learner-id": valid_user, "x-learner-sig": wrong_secret_sig}),
    ]
    good_headers = {"x-learner-id": valid_user, "x-learner-sig": expected_sig}

    with tempfile.TemporaryDirectory(prefix="ragbot-smoke-b-") as tmp_dir:
        db_path = Path(tmp_dir) / "live-state.db"
        env = _sanitized_env(
            RAGBOT_OFFLINE="0",
            RAGBOT_BFF_HMAC_SECRET=bff_secret,
            RAGBOT_STATE_DB=str(db_path),
            PINECONE_API_KEY=dummy_pinecone,
            AI_GATEWAY_API_KEY=dummy_vercel,
        )
        server_port = port if port is not None else _pick_free_port()
        with _running_server(port=server_port, env=env, log_path=log_path, label="Phase B / Live HMAC") as base:
            with httpx.Client(timeout=30.0) as client:
                # 1. Public routes: 200 unsigned and zero secret leaks
                health_res = client.get(f"{base}/health")
                assert health_res.status_code == 200, health_res.text
                for secret_val in (bff_secret, dummy_pinecone, dummy_vercel):
                    assert secret_val not in health_res.text, "Secret leaked in /health response"
                health = health_res.json()
                assert health["status"] == "ok", health
                assert health["mode"] == "live", health
                assert health["provider"] == "vercel", health
                assert health["keys_configured"] == {"pinecone": True, "lithosai": False, "vercel": True}, health

                catalog_res = client.get(f"{base}/api/course/catalog")
                assert catalog_res.status_code == 200 and len(catalog_res.json()["courses"]) == 7, catalog_res.text

                lesson_res = client.get(f"{base}/api/course/lessons/{LESSON_ID}")
                assert lesson_res.status_code == 200 and lesson_res.json()["lesson"]["id"] == LESSON_ID, lesson_res.text

                # 2. Protected routes: 401 on missing, unsigned, forged, wrong-user, wrong-secret
                for case_name, headers in bad_header_cases:
                    for method, path, body in (
                        ("GET", "/api/corpus/facets", None),
                        ("GET", "/api/course/progress", None),
                        ("GET", "/api/course/journey", None),
                        ("POST", "/api/course/preferences", {"unlock_all_mode": True}),
                        ("POST", "/api/a2ui/action", VALID_ACTION_ENVELOPE),
                    ):
                        res = client.request(method, f"{base}{path}", headers=headers, json=body)
                        assert res.status_code == 401, (
                            f"Expected 401 for {method} {path} ({case_name}), got {res.status_code}: {res.text}"
                        )
                        assert res.json() == {"detail": INVALID_LEARNER_SIGNATURE}, res.json()

                # 3. Protected routes: 200 with valid HMAC-SHA256 headers (zero external API calls)
                facets_res = client.get(f"{base}/api/corpus/facets", headers=good_headers)
                assert facets_res.status_code == 200 and len(facets_res.json()["modules"]) == 13, facets_res.text

                prog_res = client.get(f"{base}/api/course/progress", headers=good_headers)
                assert prog_res.status_code == 200, prog_res.text
                assert prog_res.json()["state"]["learner_id"] == valid_user, prog_res.json()
                assert prog_res.json()["persisted"] is True, prog_res.json()

                pref_res = client.post(
                    f"{base}/api/course/preferences",
                    headers=good_headers,
                    json={"unlock_all_mode": True},
                )
                assert pref_res.status_code == 200, pref_res.text
                assert pref_res.json()["journey"]["unlock_all_mode"] is True, pref_res.json()
                assert pref_res.json()["state"]["learner_id"] == valid_user, pref_res.json()

                journey_res = client.get(f"{base}/api/course/journey", headers=good_headers)
                assert journey_res.status_code == 200, journey_res.text
                assert journey_res.json()["journey"]["unlock_all_mode"] is True, journey_res.json()
                assert journey_res.json()["journey"]["learner_id"] == valid_user, journey_res.json()

                action_res = client.post(
                    f"{base}/api/a2ui/action",
                    headers=good_headers,
                    json=VALID_ACTION_ENVELOPE,
                )
                assert action_res.status_code == 200, action_res.text

    print("OK: Phase B live-mode HMAC BFF auth verification passed (0 external API calls)")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run backend HTTP smoke checks (Phase A offline + Phase B live HMAC).")
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ["RAGBOT_SMOKE_PORT"]) if os.environ.get("RAGBOT_SMOKE_PORT") else None,
        help="Optional fixed localhost port (default: ephemeral free port per server).",
    )
    parser.add_argument(
        "--log-file",
        type=Path,
        default=Path("/tmp/ragbot-smoke.log"),
        help="Path to write server logs for diagnostics (default: /tmp/ragbot-smoke.log).",
    )
    args = parser.parse_args(argv)

    # Start a clean log file for this invocation.
    args.log_file.parent.mkdir(parents=True, exist_ok=True)
    args.log_file.write_text("", encoding="utf-8")

    run_phase_a(port=args.port, log_path=args.log_file)
    run_phase_b(port=args.port, log_path=args.log_file)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
