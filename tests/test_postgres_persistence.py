"""Real PostgreSQL migration, persistence, and multi-worker tutor concurrency tests.

Runs against an ephemeral disposable PostgreSQL database configured via `DIVERSIFIED_TEST_POSTGRES_URL`.
Skipped locally when unset; fails loudly if `DIVERSIFIED_REQUIRE_POSTGRES=1` is set without a URL.
"""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import psycopg
import pytest

from classroom.models import TutorAnswer
from core.domain import (
    Assessment,
    Attempt,
    ChoiceOption,
    DecisionBrief,
    Distractor,
    EvidencePill,
    LabSessionState,
    LabVerdict,
    MultipleChoiceItem,
    TrapOutcome,
)
from core.loader import load_curriculum, load_lesson_library
from core.scene.snapshot import compute_state_fingerprint, compute_widget_snapshot
from persistence.assessment_repo import AssessmentRepository
from persistence.classroom import ClassroomRepository, SavedProgress, SavedTurn, StepRecord
from persistence.db import Database
from persistence.formula_repo import FormulaRepository
from persistence.lab_repo import LabRepository
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import DEFAULT_MIGRATIONS_DIR, applied_versions, apply_migrations
from persistence.progression import record_session_completion
from persistence.saved_widgets_repo import SavedWidgetRepository
from persistence.seed import seed_baseline_rows
from persistence.turn_claims import (
    AdmissionPlan,
    acquire_turn_claim,
    complete_turn_claim,
    read_turn_claim,
    release_turn_claim,
)
from persistence.tutor_usage import AskedLately, record_question, usage_for, usage_hour
from tests._classroom_helpers import FIRST, parse_sse

PG_URL = os.getenv("DIVERSIFIED_TEST_POSTGRES_URL", "").strip()
REQUIRE_PG = os.getenv("DIVERSIFIED_REQUIRE_POSTGRES", "").strip() == "1"
if REQUIRE_PG and not PG_URL:
    pytest.fail("DIVERSIFIED_REQUIRE_POSTGRES=1 requires DIVERSIFIED_TEST_POSTGRES_URL to be set.")

pytestmark = pytest.mark.skipif(not PG_URL, reason="DIVERSIFIED_TEST_POSTGRES_URL is not set")

REPO_ROOT = Path(__file__).resolve().parent.parent
AFTER_CASH = "session.1_04a_cashflow_statements_illustrations"
CASH_LAB = "lab.1_1"
NOW = datetime(2026, 12, 23, 10, 40, tzinfo=UTC)

_WORKER_ASGI_SOURCE = """
from __future__ import annotations

import fcntl
import json
import os
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

from agent.ports import ModelRunResult
from api.app import create_app
from classroom.models import TutorAnswer
from core.domain import ModelCallRecord
from persistence.model_calls import record_model_call


class _QuietRetrieval:
    def search(self, _query: Any) -> list[Any]:
        return []


class _BarrierModelPort:
    def __init__(self, db: Any, barrier_dir: Path, worker_id: str) -> None:
        self._db = db
        self._dir = barrier_dir
        self._worker = worker_id

    def _with_lock(self, fn: Any) -> Any:
        lock_path = self._dir / ".lock"
        with lock_path.open("a+", encoding="utf-8") as fh:
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX)
            try:
                return fn()
            finally:
                fcntl.flock(fh.fileno(), fcntl.LOCK_UN)

    def run_structured(
        self,
        *,
        agent: Any,
        user_prompt: str,
        deps: Any,
        call_site: Any,
        prompt_version: str,
        session_id: str | None = None,
        message_history: Any = None,
    ) -> ModelRunResult[Any]:
        instructions = getattr(deps, "instructions", "") or ""
        is_lab = "costco" in instructions.lower() or "costco" in user_prompt.lower()
        kind = "lab" if is_lab else "lesson"

        def _record_and_check_fail() -> bool:
            with (self._dir / "calls.jsonl").open("a", encoding="utf-8") as out:
                out.write(json.dumps({"worker": self._worker, "kind": kind, "session_id": session_id}) + "\\n")
            fail_file = self._dir / "fail_next"
            if fail_file.exists():
                fail_file.unlink()
                return True
            return False

        should_fail = self._with_lock(_record_and_check_fail)
        if should_fail:
            raise RuntimeError(f"simulated failure on {self._worker}")

        if (self._dir / "hold").exists():
            deadline = time.monotonic() + 15.0
            while not (self._dir / "release").exists() and time.monotonic() < deadline:
                time.sleep(0.02)

        call_record = ModelCallRecord(
            call_id=f"mcall.{uuid4().hex[:12]}",
            call_site=call_site,
            model_id="barrier-fake",
            prompt_version=prompt_version,
            provider="offline",
            input_tokens=10,
            output_tokens=10,
            latency_ms=5,
            first_attempt_valid=True,
            session_id=session_id,
            created_at=datetime.now(UTC),
        )
        record_model_call(self._db, call_record)
        reply = f"{kind.upper()}_REPLY:{self._worker}"
        return ModelRunResult(output=TutorAnswer(say=[reply]), call_record=call_record, retry_count=0)


_barrier = Path(os.environ["PG_TEST_BARRIER_DIR"])
_worker = os.environ["PG_TEST_WORKER_ID"]
app = create_app(os.environ["DATABASE_URL"], retrieval_service=_QuietRetrieval())
app.state.model_port = _BarrierModelPort(app.state.db, _barrier, _worker)
app.state.classroom.model_port = app.state.model_port
app.state.labs.model_port = app.state.model_port
"""


def _reset_public_schema(pg_url: str) -> None:
    with psycopg.connect(pg_url, autocommit=True) as raw:
        with raw.cursor() as cur:
            cur.execute("DROP SCHEMA IF EXISTS public CASCADE")
            cur.execute("CREATE SCHEMA public")


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _copy_migrations_up_to(dst: Path, last_prefix: str) -> Path:
    dst.mkdir(parents=True, exist_ok=True)
    for path in sorted(DEFAULT_MIGRATIONS_DIR.glob("*.sql")):
        if path.name[:3] <= last_prefix:
            shutil.copy(path, dst / path.name)
    return dst


def _read_calls(barrier_dir: Path) -> list[dict[str, Any]]:
    path = barrier_dir / "calls.jsonl"
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def _wait_for_calls(barrier_dir: Path, count: int, *, timeout: float = 10.0) -> list[dict[str, Any]]:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        calls = _read_calls(barrier_dir)
        if len(calls) >= count:
            return calls
        time.sleep(0.02)
    raise AssertionError(f"Timed out waiting for {count} model calls; saw {_read_calls(barrier_dir)}")


def _spawn_workers(tmp_path: Path, pg_url: str) -> tuple[Path, list[tuple[str, subprocess.Popen[str]]]]:
    worker_dir = tmp_path / "worker_mod"
    worker_dir.mkdir(parents=True, exist_ok=True)
    (worker_dir / "_pg_worker.py").write_text(_WORKER_ASGI_SOURCE, encoding="utf-8")
    barrier_dir = tmp_path / "barrier"
    barrier_dir.mkdir(parents=True, exist_ok=True)

    base_env = {
        **os.environ,
        "PYTHONPATH": f"{worker_dir}{os.pathsep}{REPO_ROOT}",
        "DATABASE_URL": pg_url,
        "DIVERSIFIED_SKIP_STARTUP_SEED": "1",
        "RAGBOT_OFFLINE": "1",
        "LITHOSAI_API_KEY": "",
        "LITHOSAI_BASE_URL": "",
        "PINECONE_API_KEY": "",
        "OPENAI_API_KEY": "",
        "ANTHROPIC_API_KEY": "",
        "RAGBOT_BFF_HMAC_SECRET": "",
        "WORKOS_CLIENT_ID": "",
        "WORKOS_API_KEY": "",
        "PG_TEST_BARRIER_DIR": str(barrier_dir),
    }

    workers: list[tuple[str, subprocess.Popen[str]]] = []
    for idx in (1, 2):
        port = _free_port()
        proc = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "_pg_worker:app",
                "--host",
                "127.0.0.1",
                "--port",
                str(port),
                "--log-level",
                "warning",
            ],
            cwd=str(REPO_ROOT),
            env={**base_env, "PG_TEST_WORKER_ID": f"w{idx}"},
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        workers.append((f"http://127.0.0.1:{port}", proc))

    # Wait until both independent OS processes report /health == 200 on Postgres.
    deadline = time.monotonic() + 25.0
    for url, proc in workers:
        while True:
            if proc.poll() is not None:
                out = proc.stdout.read() if proc.stdout else ""
                raise AssertionError(f"Worker {url} exited early ({proc.returncode}):\n{out}")
            try:
                resp = httpx.get(f"{url}/health", timeout=1.0)
                if resp.status_code == 200 and resp.json().get("dialect") == "postgres":
                    break
            except httpx.HTTPError:
                pass
            if time.monotonic() > deadline:
                raise AssertionError(f"Worker {url} did not become healthy within 25s")
            time.sleep(0.1)
    return barrier_dir, workers


def _stop_workers(workers: list[tuple[str, subprocess.Popen[str]]]) -> None:
    for _, proc in workers:
        if proc.poll() is None:
            proc.terminate()
    for _, proc in workers:
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)


@pytest.fixture
def pg_db() -> Iterator[Database]:
    _reset_public_schema(PG_URL)
    db = Database(PG_URL)
    assert db.dialect == "postgres"
    try:
        yield db
    finally:
        db.close()


def test_pg_fresh_migrations_001_to_014_and_crud(pg_db: Database) -> None:
    applied = apply_migrations(pg_db)
    assert len(applied) == 14
    assert applied[0] == "001_initial_schema.sql"
    assert applied[-1] == "014_v4_ecosystem.sql"
    assert apply_migrations(pg_db) == []
    assert applied_versions(pg_db) == applied

    catalog = load_curriculum()
    seed_baseline_rows(pg_db, catalog.tracks, catalog.concept_graph, catalog=catalog)

    user_id = "user.pg_fresh"
    # ClassroomRepository round-trip (progress, turn, completion)
    classroom = ClassroomRepository(pg_db)
    progress = SavedProgress(
        session_id=FIRST,
        step=3,
        answers={"1": StepRecord(picks=[1], seen_at=NOW, shaky=False)},
        positions={"1": {"loan": 60000}},
        updated_at=NOW,
    )
    turn = SavedTurn(
        turn_id="turn.pg_1",
        session_id=FIRST,
        client_turn_id="cid-1",
        step=1,
        kind="ask",
        question="Is the loan mine?",
        answer=TutorAnswer(say=["No, it has to go back."]).model_dump(mode="json"),
        model_call_id=None,
        created_at=NOW,
    )
    with classroom.visit(user_id, FIRST, writing_at=NOW) as visit:
        visit.save_progress(progress)
        saved_turn = visit.add_turn(turn)
        visit.complete("lesson_completed", NOW)
        assert saved_turn.turn_id == "turn.pg_1"
    with classroom.visit(user_id, FIRST) as visit:
        rec = visit.load()
        assert rec.progress[FIRST].step == 3
        assert [t.turn_id for t in rec.turns] == ["turn.pg_1"]
        assert FIRST in rec.completed

    # LabRepository round-trip
    lab_repo = LabRepository(pg_db)
    brief = DecisionBrief(
        brief_id="brief.pg_1",
        user_id=user_id,
        lab_id=CASH_LAB,
        class_number=1,
        ticker="COST",
        peer_ticker="NVDA",
        verdict=LabVerdict(primary_call="Cash-Backed"),
        evidence_pills=[
            EvidencePill(label="A", computed_path="/computed/a", formatted_value="1"),
            EvidencePill(label="B", computed_path="/computed/b", formatted_value="2"),
        ],
        falsifier="If operating cash drops.",
        trap_outcomes=[
            TrapOutcome(
                trap_id="trap.pg_1",
                concept_id="concept.working_capital",
                severity="opinion_stress",
                status="clear",
                note="Checked.",
            )
        ],
        created_at=NOW,
        updated_at=NOW,
    )
    lab_repo.save_decision_brief(brief)
    lab_repo.record_lab_completion(user_id=user_id, lab_id=CASH_LAB, brief_id=brief.brief_id, completed_at=NOW)
    assert [b.brief_id for b in lab_repo.list_decision_briefs(user_id=user_id)] == ["brief.pg_1"]

    # MasteryRepository + AssessmentRepository round-trip
    mastery = MasteryRepository(pg_db)
    updated_mastery = mastery.record_active_recall(
        user_id=user_id,
        concept_id="concept.accounting_identity",
        source_id=FIRST,
        summary="Solved step 1.",
        recorded_at=NOW,
    )
    assert updated_mastery.evidence_count == 1

    assess_repo = AssessmentRepository(pg_db)
    item = MultipleChoiceItem(
        item_id="item.pg_1",
        concept_ids=["concept.accounting_identity"],
        step=1,
        prompt="Which side is equity?",
        options=[
            ChoiceOption(option_id="opt_a", label="Assets"),
            ChoiceOption(option_id="opt_b", label="Owner's share"),
            ChoiceOption(option_id="opt_c", label="Revenue"),
        ],
        correct_option_id="opt_b",
        explanation="Equity is what belongs to owners.",
        distractors=[
            Distractor(option_id="opt_a", label="Assets", misconception="Assets are what the business has."),
            Distractor(option_id="opt_c", label="Revenue", misconception="Revenue is sales."),
        ],
    )
    assessment = Assessment(
        assessment_id="asmt.pg_1",
        user_id=user_id,
        session_id=FIRST,
        items=[item],
        created_at=NOW,
    )
    attempt = Attempt(
        attempt_id="att.pg_1",
        assessment_id=assessment.assessment_id,
        user_id=user_id,
        session_id=FIRST,
        status="in_progress",
        started_at=NOW,
    )
    _, started = assess_repo.start_attempt(assessment, attempt)
    assert started.attempt_id == "att.pg_1"

    # tutor_usage + tutor_turn_claims + FK / CHECK constraint verification on Postgres
    claim = acquire_turn_claim(
        pg_db,
        user_id=user_id,
        stream_scope=f"lesson:{FIRST}",
        client_turn_id="claim-1",
        now=NOW,
        ttl_seconds=60.0,
        plan_for=lambda _a: AdmissionPlan(admit=True),
    )
    assert claim.kind == "claimed" and claim.owner_token is not None
    assert release_turn_claim(
        pg_db,
        user_id=user_id,
        stream_scope=f"lesson:{FIRST}",
        client_turn_id="claim-1",
        owner_token=claim.owner_token,
        now=NOW,
    )
    with pg_db.transaction() as conn:
        assert usage_for(conn, user_id, NOW) == AskedLately(
            this_hour=0, today=0, careful_today=0, extra_today=0, breakdowns_today=0, careful_breakdowns_today=0
        )

    # FormulaRepository round-trip on Postgres (unlock, pin, atomic CAS recall attempt + replay)
    formula_repo = FormulaRepository(pg_db)
    assert (
        formula_repo.unlock_formula(
            user_id=user_id,
            formula_id="formula.accounting_equation",
            concept_id="concept.accounting_identity",
            session_id=FIRST,
            unlocked_at=NOW,
            next_due_at=NOW,
        )
        is True
    )
    pinned_state = formula_repo.set_pinned(user_id=user_id, formula_id="formula.accounting_equation", pinned=True)
    assert pinned_state is not None and pinned_state.pinned is True
    with pg_db.transaction() as conn:
        updated_f, attempt_f, replayed = formula_repo.record_attempt_in_tx(
            conn,
            user_id=user_id,
            formula_id="formula.accounting_equation",
            expected_cycle=0,
            client_attempt_id="pg-formula-att-1",
            stage="cloze",
            prompt_id="prompt.pg.1",
            passed=True,
            revealed_first=False,
            misconception_tag=None,
            ticker="COST",
            next_review_stage=1,
            next_due_at=NOW + timedelta(days=3),
            submitted_at=NOW,
        )
        assert replayed is False and updated_f.recall_cycle == 1 and attempt_f.passed is True
        _, _, replayed_again = formula_repo.record_attempt_in_tx(
            conn,
            user_id=user_id,
            formula_id="formula.accounting_equation",
            expected_cycle=0,
            client_attempt_id="pg-formula-att-1",
            stage="cloze",
            prompt_id="prompt.pg.1",
            passed=True,
            revealed_first=False,
            misconception_tag=None,
            ticker="COST",
            next_review_stage=1,
            next_due_at=NOW + timedelta(days=3),
            submitted_at=NOW,
        )
        assert replayed_again is True

    # SavedWidgetRepository round-trip on Postgres (create/dedupe, list, update, copy, delete)
    lesson_step = load_lesson_library().get(FIRST).steps[0]
    norm_pos, outputs = compute_widget_snapshot(lesson_step.scene, {})
    fp = compute_state_fingerprint("lesson_widget", FIRST, 1, None, norm_pos)
    saved_repo = SavedWidgetRepository(pg_db)
    saved_w, deduped = saved_repo.create_or_dedupe(
        user_id=user_id,
        client_save_id="pg-save-1",
        source_kind="lesson_widget",
        lesson_id=FIRST,
        step_index=1,
        turn_id=None,
        scene=lesson_step.scene,
        control_positions=norm_pos,
        computed_outputs=outputs,
        state_fingerprint=fp,
        note="Pg smoke note",
        now=NOW,
    )
    assert deduped is False
    listed = saved_repo.list_for_user(user_id, track_id="track.1_accounting")
    assert listed.total == 1 and listed.items[0].saved_widget_id == saved_w.saved_widget_id
    updated_w = saved_repo.update_for_user(user_id, saved_w.saved_widget_id, title="Renamed on PG", now=NOW)
    assert updated_w is not None and updated_w.title == "Renamed on PG"
    copied = saved_repo.copy_for_user(user_id, saved_w.saved_widget_id, client_save_id="pg-save-copy-1", now=NOW)
    assert copied is not None and copied[1] is False and copied[0].title == "Renamed on PG (copy)"
    assert saved_repo.delete_for_user(user_id, copied[0].saved_widget_id) is True

    with pytest.raises(psycopg.errors.CheckViolation):
        with pg_db.transaction() as conn:
            conn.execute(
                "INSERT INTO saved_widgets "
                "(saved_widget_id, user_id, client_save_id, source_kind, lesson_id, step_index, turn_id, "
                "title, view_kind, widget_spec_json, control_positions_json, computed_outputs_json, "
                "created_at, updated_at) "
                "VALUES ('sw.bad', ?, 'cid.bad', 'breakdown_widget', ?, 1, NULL, "
                "'Bad', 'bars', '{}', '{}', '{}', ?, ?)",
                (user_id, FIRST, NOW.isoformat(), NOW.isoformat()),
            )

    with pytest.raises(psycopg.errors.CheckViolation):
        with pg_db.transaction() as conn:
            conn.execute(
                "INSERT INTO tutor_turn_claims "
                "(user_id, stream_scope, client_turn_id, owner_token, status, claimed_at, expires_at, updated_at) "
                "VALUES (?, ?, ?, ?, 'invalid', ?, ?, ?)",
                (user_id, f"lesson:{FIRST}", "bad", "tok", NOW.isoformat(), NOW.isoformat(), NOW.isoformat()),
            )


def test_pg_upgrade_009_to_014_preserves_pre_rebuild_tables(pg_db: Database, tmp_path: Path) -> None:
    dir_009 = _copy_migrations_up_to(tmp_path / "m009", "009")
    initial = apply_migrations(pg_db, migrations_dir=dir_009)
    assert len(initial) == 9 and initial[-1] == "009_v2_retrieval_preview_only.sql"

    iso = NOW.isoformat()
    with pg_db.transaction() as conn:
        conn.execute(
            "INSERT INTO users (user_id, email, created_at, updated_at) VALUES (?, ?, ?, ?)",
            ("user.legacy", "legacy@example.com", iso, iso),
        )
        conn.execute(
            "INSERT INTO tracks (track_id, number, title, purpose) VALUES (?, ?, ?, ?)",
            ("track.1_accounting", 1, "Accounting", "How businesses report."),
        )
        conn.execute(
            "INSERT INTO modules (module_id, track_id, sort_order, title, summary) VALUES (?, ?, ?, ?, ?)",
            ("module.1_basics", "track.1_accounting", 1, "Basics", "Core statements."),
        )
        conn.execute(
            "INSERT INTO sessions (session_id, module_id, track_id, sort_order, title, summary, lesson_id) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (AFTER_CASH, "module.1_basics", "track.1_accounting", 1, "Cash Flow", "Cash.", "lesson.1_04a"),
        )
        conn.execute(
            "INSERT INTO concepts (concept_id, name, plain_definition, track_id, difficulty) VALUES (?, ?, ?, ?, ?)",
            ("concept.working_capital", "Working Capital", "Short-term buffer.", "track.1_accounting", 1),
        )
        conn.execute(
            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, paragraphs_json) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            ("beat.1_04a_01", AFTER_CASH, 1, "concept.working_capital", "Intro", "[]"),
        )
        conn.execute(
            "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, widget_states_json, "
            "visual_state_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            ("user.legacy", AFTER_CASH, "beat.1_04a_01", '{"w":1}', '{"v":2}', iso),
        )
        conn.execute(
            "INSERT INTO lesson_turns (turn_id, user_id, session_id, beat_id, turn_index, user_action, "
            "user_message, tutor_turn_json, created_at) VALUES (?, ?, ?, ?, 1, 'message', ?, '{}', ?)",
            ("lturn.1", "user.legacy", AFTER_CASH, "beat.1_04a_01", "Pre-rebuild question", iso),
        )
        conn.execute(
            "INSERT INTO session_completions (user_id, session_id, completion_kind, completed_at) "
            "VALUES (?, ?, 'lesson_completed', ?)",
            ("user.legacy", AFTER_CASH, iso),
        )
        conn.execute(
            "INSERT INTO mastery (user_id, concept_id, level, confidence, evidence_count, review_stage) "
            "VALUES (?, ?, 'solid', 0.9, 3, 2)",
            ("user.legacy", "concept.working_capital"),
        )
        conn.execute(
            "INSERT INTO lab_sessions (user_id, lab_id, anchor_ticker, peer_ticker, visual_state_json, updated_at) "
            "VALUES (?, ?, 'COST', 'NVDA', ?, ?)",
            ("user.legacy", CASH_LAB, '{"phase1_inputs":{"step":4}}', iso),
        )
        legacy_pills = json.dumps(
            [
                {"label": "A", "computed_path": "/computed/a", "formatted_value": "1"},
                {"label": "B", "computed_path": "/computed/b", "formatted_value": "2"},
            ]
        )
        conn.execute(
            "INSERT INTO decision_briefs (brief_id, user_id, lab_id, class_number, ticker, peer_ticker, "
            "verdict_json, evidence_pills_json, falsifier, trap_outcomes_json, created_at, updated_at) "
            "VALUES (?, ?, ?, 1, 'COST', 'NVDA', ?, ?, 'Falsifier', '[]', ?, ?)",
            ("brief.legacy", "user.legacy", CASH_LAB, '{"primary_call":"Cash-Backed"}', legacy_pills, iso, iso),
        )
        conn.execute(
            "INSERT INTO lab_completions (user_id, lab_id, brief_id, completed_at) VALUES (?, ?, ?, ?)",
            ("user.legacy", CASH_LAB, "brief.legacy", iso),
        )
        conn.execute(
            "INSERT INTO model_calls (call_id, call_site, model_id, prompt_version, input_tokens, output_tokens, "
            "latency_ms, first_attempt_valid, session_id, created_at) VALUES (?, 'tutor', 'm1', 'v1', 10, 5, 50, 1, ?, ?)",
            ("mcall.legacy", AFTER_CASH, iso),
        )
        conn.execute(
            "INSERT INTO retrieval_calls (call_id, query_text, concept_filters_json, track_filters_json, "
            "max_difficulty, candidate_count, hit_chunk_ids_json, top_score, latency_ms, session_id, "
            "preview_only, created_at) VALUES (?, 'cash', '[]', '[]', 1, 3, '[]', 0.8, 12, ?, 1, ?)",
            ("rcall.legacy", AFTER_CASH, iso),
        )

    upgraded = apply_migrations(pg_db)
    assert upgraded == [
        "010_classroom.sql",
        "011_tutor_usage.sql",
        "012_tutor_usage_extra.sql",
        "013_tutor_turn_claims.sql",
        "014_v4_ecosystem.sql",
    ]
    assert apply_migrations(pg_db) == []

    # Every pre-rebuild row remains intact and readable after 010..013.
    with pg_db.transaction() as conn:
        lp = conn.fetch_one(
            "SELECT widget_states_json, visual_state_json FROM lesson_progress WHERE user_id = ?",
            ("user.legacy",),
        )
        assert lp == {"widget_states_json": '{"w":1}', "visual_state_json": '{"v":2}'}
        lt = conn.fetch_one("SELECT user_message FROM lesson_turns WHERE turn_id = ?", ("lturn.1",))
        assert lt == {"user_message": "Pre-rebuild question"}
        rc = conn.fetch_one("SELECT preview_only FROM retrieval_calls WHERE call_id = ?", ("rcall.legacy",))
        assert rc == {"preview_only": 1}

    with ClassroomRepository(pg_db).visit("user.legacy", AFTER_CASH) as visit:
        rec = visit.load()
        assert AFTER_CASH in rec.completed
        assert rec.opened_before is True

    with pg_db.transaction() as conn:
        lab_rec = LabRepository(pg_db).load(
            user_id="user.legacy", lab_id=CASH_LAB, after_session_id=AFTER_CASH, connection=conn
        )
        assert lab_rec.lesson_finished is True
        assert CASH_LAB in lab_rec.completed_lab_ids
        assert isinstance(lab_rec.session, LabSessionState)
        assert lab_rec.session.visual_state == {"phase1_inputs": {"step": 4}}


def test_pg_upgrade_011_with_seeded_tutor_usage_to_014(pg_db: Database, tmp_path: Path) -> None:
    dir_011 = _copy_migrations_up_to(tmp_path / "m011", "011")
    initial = apply_migrations(pg_db, migrations_dir=dir_011)
    assert len(initial) == 11 and initial[-1] == "011_tutor_usage.sql"

    iso = NOW.isoformat()
    bucket = usage_hour(NOW)
    with pg_db.transaction() as conn:
        conn.execute(
            "INSERT INTO users (user_id, email, created_at, updated_at) VALUES (?, ?, ?, ?)",
            ("user.usage", "usage@example.com", iso, iso),
        )
        conn.execute(
            "INSERT INTO tutor_usage (user_id, hour, asked, careful) VALUES (?, ?, ?, ?)",
            ("user.usage", bucket, 12, 3),
        )

    upgraded = apply_migrations(pg_db)
    assert upgraded == ["012_tutor_usage_extra.sql", "013_tutor_turn_claims.sql", "014_v4_ecosystem.sql"]
    assert apply_migrations(pg_db) == []

    with pg_db.transaction() as conn:
        before = usage_for(conn, "user.usage", NOW)
        assert before == AskedLately(
            this_hour=12, today=12, careful_today=3, extra_today=0, breakdowns_today=0, careful_breakdowns_today=0
        )
        after = record_question(conn, "user.usage", NOW, extra=True)
        assert after == AskedLately(
            this_hour=12, today=12, careful_today=3, extra_today=1, breakdowns_today=0, careful_breakdowns_today=0
        )
        after_brk = record_question(conn, "user.usage", NOW, careful=True, breakdown=True)
        assert after_brk == AskedLately(
            this_hour=13, today=13, careful_today=4, extra_today=1, breakdowns_today=1, careful_breakdowns_today=1
        )


def test_pg_two_independent_workers_concurrent_identical_turn_id(pg_db: Database, tmp_path: Path) -> None:
    apply_migrations(pg_db)
    catalog = load_curriculum()
    seed_baseline_rows(pg_db, catalog.tracks, catalog.concept_graph, catalog=catalog)

    barrier_dir, workers = _spawn_workers(tmp_path, PG_URL)
    try:
        (w1_url, _), (w2_url, _) = workers
        headers = {"x-learner-id": "learner.pg_race"}
        payload = {"step": 1, "kind": "ask", "message": "Is the loan mine?", "client_turn_id": "pg-dup-1"}

        (barrier_dir / "hold").write_text("1", encoding="utf-8")

        async def _run_race() -> tuple[list[tuple[str, dict[str, Any]]], list[tuple[str, dict[str, Any]]]]:
            async with httpx.AsyncClient(timeout=25.0) as client:
                t1 = asyncio.create_task(
                    client.post(f"{w1_url}/api/classroom/{FIRST}/ask", headers=headers, json=payload)
                )
                # Wait deterministically until Worker 1 has acquired the Postgres claim and entered the model port.
                await asyncio.to_thread(_wait_for_calls, barrier_dir, 1)

                # Start Worker 2 with the exact same client_turn_id; wait until it streams ack + status,
                # proving Worker 2 observed Worker 1's active Postgres claim and entered poll mode.
                w2_raw: list[str] = []

                async def _stream_w2() -> str:
                    async with client.stream(
                        "POST", f"{w2_url}/api/classroom/{FIRST}/ask", headers=headers, json=payload
                    ) as resp:
                        assert resp.status_code == 200
                        got_status = False
                        async for chunk in resp.aiter_text():
                            w2_raw.append(chunk)
                            if not got_status and "event: status" in "".join(w2_raw):
                                got_status = True
                                # Worker 2 is now waiting on Postgres claim; verify still only 1 model call, then release.
                                assert len(_read_calls(barrier_dir)) == 1
                                (barrier_dir / "release").write_text("1", encoding="utf-8")
                    return "".join(w2_raw)

                t2 = asyncio.create_task(_stream_w2())
                r1, w2_text = await asyncio.gather(t1, t2)
                assert r1.status_code == 200
                return parse_sse(r1.text), parse_sse(w2_text)

        frames1, frames2 = asyncio.run(asyncio.wait_for(_run_race(), timeout=30.0))
        assert frames1[-1][0] == "final" and frames2[-1][0] == "final"
        assert frames1[-1][1]["turn"] == frames2[-1][1]["turn"]
        assert frames1[-1][1]["turn"]["answer"]["say"] == ["LESSON_REPLY:w1"]

        # Exactly 1 LLM call across both OS worker processes, 1 usage increment, 1 saved turn, 1 completed claim.
        calls = _read_calls(barrier_dir)
        assert len(calls) == 1 and calls[0]["worker"] == "w1"
        with pg_db.transaction() as conn:
            assert usage_for(conn, "learner.pg_race", datetime.now(UTC)) == AskedLately(
                this_hour=1, today=1, careful_today=0, extra_today=0
            )
            turns = conn.fetch_all(
                "SELECT client_turn_id FROM classroom_turns WHERE user_id = ? AND session_id = ?",
                ("learner.pg_race", FIRST),
            )
            assert [r["client_turn_id"] for r in turns] == ["pg-dup-1"]
        claim = read_turn_claim(
            pg_db, user_id="learner.pg_race", stream_scope=f"lesson:{FIRST}", client_turn_id="pg-dup-1"
        )
        assert claim is not None and claim.status == "completed" and claim.turn_json is not None
    finally:
        _stop_workers(workers)


def test_pg_replay_stale_recovery_refund_and_lab_classroom_isolation(pg_db: Database, tmp_path: Path) -> None:
    apply_migrations(pg_db)
    catalog = load_curriculum()
    seed_baseline_rows(pg_db, catalog.tracks, catalog.concept_graph, catalog=catalog)

    learner = "learner.pg_lifecycle"
    record_session_completion(pg_db, user_id=learner, session_id=AFTER_CASH, completion_kind="lesson_completed")
    headers = {"x-learner-id": learner}

    barrier_dir, workers = _spawn_workers(tmp_path, PG_URL)
    try:
        (w1_url, _), (w2_url, _) = workers

        # (a) Completed reply on Worker 1, then replay on Worker 2 -> 1 LLM call, 1 usage count, identical turn.
        body_a = {"step": 1, "kind": "ask", "message": "First question?", "client_turn_id": "pg-replay-1"}
        r1 = httpx.post(f"{w1_url}/api/classroom/{FIRST}/ask", headers=headers, json=body_a, timeout=15.0)
        assert r1.status_code == 200
        f1 = parse_sse(r1.text)
        assert f1[-1][0] == "final"

        r2 = httpx.post(f"{w2_url}/api/classroom/{FIRST}/ask", headers=headers, json=body_a, timeout=15.0)
        assert r2.status_code == 200
        f2 = parse_sse(r2.text)
        assert [name for name, _ in f2] == ["ack", "final"]
        assert f2[-1][1]["turn"] == f1[-1][1]["turn"]
        assert len(_read_calls(barrier_dir)) == 1
        with pg_db.transaction() as conn:
            assert usage_for(conn, learner, datetime.now(UTC)).this_hour == 1

        # (b) Stale claim recovery + dead-worker fencing without double-counting usage.
        now = datetime.now(UTC)
        expired_iso = (now - timedelta(seconds=10)).isoformat()
        with pg_db.transaction() as conn:
            record_question(conn, learner, now)
            conn.execute(
                "INSERT INTO tutor_turn_claims "
                "(user_id, stream_scope, client_turn_id, owner_token, status, turn_json, "
                "counted_hour, counted_kind, claimed_at, expires_at, updated_at) "
                "VALUES (?, ?, ?, 'dead-worker', 'inflight', NULL, ?, 'normal', ?, ?, ?)",
                (learner, f"lesson:{FIRST}", "pg-stale-1", usage_hour(now), expired_iso, expired_iso, expired_iso),
            )
        with pg_db.transaction() as conn:
            assert usage_for(conn, learner, datetime.now(UTC)).this_hour == 2

        body_stale = {"step": 1, "kind": "ask", "message": "Stale recovery?", "client_turn_id": "pg-stale-1"}
        r_stale = httpx.post(f"{w2_url}/api/classroom/{FIRST}/ask", headers=headers, json=body_stale, timeout=15.0)
        assert r_stale.status_code == 200
        assert parse_sse(r_stale.text)[-1][0] == "final"
        assert len(_read_calls(barrier_dir)) == 2
        with pg_db.transaction() as conn:
            # Slot reused: still 2, NOT 3.
            assert usage_for(conn, learner, datetime.now(UTC)).this_hour == 2
        assert (
            complete_turn_claim(
                pg_db,
                user_id=learner,
                stream_scope=f"lesson:{FIRST}",
                client_turn_id="pg-stale-1",
                owner_token="dead-worker",
                turn_json="{}",
                now=datetime.now(UTC),
            )
            is False
        )

        # (c) Failed LLM call releases claim and refunds usage; immediate retry on Worker 2 succeeds with +1 usage.
        (barrier_dir / "fail_next").write_text("1", encoding="utf-8")
        body_fail = {"step": 1, "kind": "ask", "message": "Will fail once?", "client_turn_id": "pg-fail-1"}
        r_fail = httpx.post(f"{w1_url}/api/classroom/{FIRST}/ask", headers=headers, json=body_fail, timeout=15.0)
        assert r_fail.status_code == 200
        assert parse_sse(r_fail.text)[-1][1]["code"] == "tutor_unavailable"
        assert (
            read_turn_claim(pg_db, user_id=learner, stream_scope=f"lesson:{FIRST}", client_turn_id="pg-fail-1") is None
        )
        with pg_db.transaction() as conn:
            assert usage_for(conn, learner, datetime.now(UTC)).this_hour == 2

        r_retry = httpx.post(f"{w2_url}/api/classroom/{FIRST}/ask", headers=headers, json=body_fail, timeout=15.0)
        assert r_retry.status_code == 200
        assert parse_sse(r_retry.text)[-1][0] == "final"
        with pg_db.transaction() as conn:
            assert usage_for(conn, learner, datetime.now(UTC)).this_hour == 3

        # (d) Concurrent Lab (Worker 1) and Classroom (Worker 2) with identical client_turn_id never collide.
        before_count = len(_read_calls(barrier_dir))
        (barrier_dir / "hold").write_text("1", encoding="utf-8")
        release_path = barrier_dir / "release"
        if release_path.exists():
            release_path.unlink()

        lab_payload = {"ticker": "COST", "step": 1, "message": "Costco cash question?", "client_turn_id": "shared-x"}
        room_payload = {"step": 1, "kind": "ask", "message": "Lesson cash question?", "client_turn_id": "shared-x"}

        async def _concurrent_scopes() -> tuple[httpx.Response, httpx.Response]:
            async with httpx.AsyncClient(timeout=25.0) as client:
                t_lab = asyncio.create_task(
                    client.post(f"{w1_url}/api/labs/{CASH_LAB}/ask", headers=headers, json=lab_payload)
                )
                t_room = asyncio.create_task(
                    client.post(f"{w2_url}/api/classroom/{AFTER_CASH}/ask", headers=headers, json=room_payload)
                )
                # Both scopes must independently reach the model concurrently (2 new model calls).
                await asyncio.to_thread(_wait_for_calls, barrier_dir, before_count + 2)
                release_path.write_text("1", encoding="utf-8")
                return await asyncio.gather(t_lab, t_room)

        r_lab, r_room = asyncio.run(asyncio.wait_for(_concurrent_scopes(), timeout=30.0))
        assert r_lab.status_code == 200 and r_room.status_code == 200
        lab_turn = parse_sse(r_lab.text)[-1][1]["turn"]
        room_turn = parse_sse(r_room.text)[-1][1]["turn"]
        assert lab_turn["answer"]["say"] == ["LAB_REPLY:w1"]
        assert room_turn["answer"]["say"] == ["LESSON_REPLY:w2"]

        with pg_db.transaction() as conn:
            scopes = {
                str(r["stream_scope"]): str(r["status"])
                for r in conn.fetch_all(
                    "SELECT stream_scope, status FROM tutor_turn_claims WHERE user_id = ? AND client_turn_id = ?",
                    (learner, "shared-x"),
                )
            }
            assert scopes == {f"lab:{CASH_LAB}:COST": "completed", f"lesson:{AFTER_CASH}": "completed"}
            assert usage_for(conn, learner, datetime.now(UTC)).this_hour == 5
    finally:
        _stop_workers(workers)
