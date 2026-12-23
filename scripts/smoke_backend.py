#!/usr/bin/env python3
"""Starts the real server and goes through it over HTTP the way a learner's browser does, from /health to a test result."""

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


def _send(url: str, payload: dict[str, object], *, expected_status: int = 200, method: str = "POST") -> str:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"content-type": "application/json"},
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=20.0) as resp:
            status, raw = resp.status, resp.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        status, raw = exc.code, exc.read().decode("utf-8")
    assert status == expected_status, f"{method} {url} returned HTTP {status} (expected {expected_status}): {raw[:200]}"
    return raw


def _post_json(
    url: str, payload: dict[str, object], *, expected_status: int = 200, method: str = "POST"
) -> dict[str, object]:
    data = json.loads(_send(url, payload, expected_status=expected_status, method=method))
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
                assert body.get("edges") == 148, f"Expected 148 edges, got {body}"
                assert body.get("sessions") == 163, f"Expected 163 sessions, got {body}"
                assert body.get("lessons") == 163, f"Expected a lesson file for each, got {body}"

                curriculum = _get_json(f"{base_url}/api/curriculum")
                tracks = curriculum.get("tracks")
                assert isinstance(tracks, list) and len(tracks) == 7, f"Expected 7 courses, got {curriculum}"

                # Read the first two lessons to the end, which opens the third.
                third = f"{base_url}/api/classroom/session.1_02_income_statements"
                for lesson in ("session.1_00_preview", "session.1_01_financial_statements_overview"):
                    _post_json(f"{base_url}/api/classroom/{lesson}/progress", {"step": 3}, method="PUT")
                    _post_json(f"{base_url}/api/classroom/{lesson}/finish", {})
                assert _get_json(third).get("step") == 1

                # Take the first one's short test: pick an answer, hand it in, and get every question explained.
                test = _post_json(f"{base_url}/api/assessment/create", {"session_id": "session.1_00_preview"})
                questions = test["items"]
                assert isinstance(questions, list) and len(questions) == 5, f"Expected five questions, got {test}"
                assert all("correct_option_id" not in q for q in questions), "A test must not give its answers away"
                _post_json(
                    f"{base_url}/api/assessment/{test['assessment_id']}/save",
                    {"item_id": questions[0]["item_id"], "answer": {"selected_option_id": "opt_1"}},
                )
                result = _post_json(f"{base_url}/api/assessment/{test['assessment_id']}/submit", {})
                explained = result["questions"]
                assert isinstance(explained, list) and len(explained) == 5, f"Expected five explained, got {result}"

                # A test opens at the end of its lesson, and a lesson after the ones before it, unless all are opened.
                later = {"session_id": "session.5_07_estimating_cash_flows"}
                for asked, reason in (
                    ({"session_id": "session.1_02_income_statements"}, "lesson_not_ready"),
                    (later, "session_locked"),
                ):
                    refused = _post_json(f"{base_url}/api/assessment/create", asked, expected_status=403)["detail"]
                    assert isinstance(refused, dict) and refused.get("error") == reason, refused
                _post_json(f"{base_url}/api/curriculum/preferences", {"unlock_all": True}, method="PUT")
                _post_json(f"{base_url}/api/assessment/create", later)

                # Ask the tutor, and find the question, the model call and the search in the lesson's trace.
                reply = _send(f"{third}/ask", {"step": 1, "message": "What is revenue?", "client_turn_id": "smoke"})
                assert "event: final" in reply and "event: error" not in reply, reply[-400:]
                trace = _get_json(f"{base_url}/api/dev/sessions/session.1_02_income_statements/trace")
                timeline = trace.get("timeline")
                assert isinstance(timeline, list)
                kinds = {event["kind"] for event in timeline}
                assert {"question", "model_call", "retrieval_call"} <= kinds, f"Expected all three, got {trace}"

                meta = _get_json(f"{base_url}/api/dev/retrieval/meta")
                indexed = int(meta.get("indexed_chunks", 0))  # type: ignore[call-overload]
                assert indexed > 500, f"Expected a full search index, got {meta}"
                search = _post_json(
                    f"{base_url}/api/dev/retrieval/search",
                    {"text": "what is a risk-free rate", "concepts": ["concept.risk_free_rate"], "k": 3},
                )
                hits = search.get("hits")
                assert isinstance(hits, list) and hits, f"Expected passages, got {search}"

                for page in ("mastery", "entitlements/me", "labs/briefs"):
                    _get_json(f"{base_url}/api/{page}")

                # Someone may still have a page of the older version open.
                old = _post_json(f"{base_url}/api/lesson/session.1_00_preview/turn", {}, expected_status=410)
                assert isinstance(old.get("detail"), dict), old

                print(f"OK: backend HTTP smoke passed (health={body}, indexed_chunks={indexed}, passages={len(hits)})")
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
