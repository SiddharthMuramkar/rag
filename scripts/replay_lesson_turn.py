"""Replay any lesson turn (or the default fictional clinic flow) from the real endpoint in zero-key mode."""

from __future__ import annotations

import argparse
import json
from collections.abc import Mapping, Sequence
from typing import Any

import logfire
from fastapi.testclient import TestClient

from ragbot.config import Settings
from ragbot.course.catalog import find_lesson
from ragbot.course.guided_cases import CLINIC_INVOICE_STEP_ID, guided_case_for
from ragbot.retrieval import RetrievalResult, build_retriever
from ragbot.server import create_app

LESSON_ID = CLINIC_INVOICE_STEP_ID.split("--", 1)[0]
SUPPORTED_ACTIONS = (
    "welcome_lesson",
    "start_step",
    "user_message",
    "widget_interaction",
    "still_confused",
    "advance_step",
    "remediate",
)


def _read_frames(body: str) -> dict[str, list[dict[str, Any]]]:
    frames: dict[str, list[dict[str, Any]]] = {}
    for frame in body.strip().split("\n\n"):
        if not frame.strip():
            continue
        fields = dict(line.split(": ", 1) for line in frame.splitlines() if ": " in line)
        if "event" in fields and "data" in fields:
            frames.setdefault(fields["event"], []).append(json.loads(fields["data"]))
    return frames


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Replay lesson turns against the FastAPI endpoint in deterministic zero-key offline mode.",
    )
    parser.add_argument("--lesson", help="Lesson ID to target (defaults to acc-02-cash-vs-profit or prefix of --step).")
    parser.add_argument(
        "--step", help="Step ID to target (defaults to acc-02-cash-vs-profit--s1 or first step of --lesson)."
    )
    parser.add_argument(
        "--action",
        choices=SUPPORTED_ACTIONS,
        help="Single turn action to replay. Omit with no --message to run the default 2-turn clinic replay.",
    )
    parser.add_argument(
        "--message", help="Learner question text (implies --action user_message unless --action is set)."
    )
    return parser.parse_args(argv)


def _resolve_target(lesson_arg: str | None, step_arg: str | None) -> tuple[str, str]:
    if step_arg:
        lesson_id = lesson_arg or step_arg.split("--", 1)[0]
        return lesson_id, step_arg
    if lesson_arg:
        lesson = find_lesson(lesson_arg)
        if lesson is None:
            raise ValueError(f"Unknown lesson ID: {lesson_arg}")
        return lesson.id, lesson.steps[0].id
    return LESSON_ID, CLINIC_INVOICE_STEP_ID


def _seed_state_for_step(lesson_id: str, step_id: str) -> dict[str, Any]:
    state: dict[str, Any] = {"learner_id": "replay-clinic", "unlock_all_mode": True}
    lesson = find_lesson(lesson_id)
    if lesson is None or lesson.steps[0].id == step_id:
        return state
    seeded_steps: dict[str, Any] = {}
    reached = False
    for step in lesson.steps:
        if step.id == step_id:
            reached = True
            seeded_steps[step.id] = {"status": "active", "visited": True}
        elif not reached:
            seeded_steps[step.id] = {"status": "completed", "visited": True, "interaction_count": 1}
        else:
            seeded_steps[step.id] = {"status": "locked"}
    state["lessons"] = {
        lesson_id: {
            "lesson_id": lesson_id,
            "status": "in_progress",
            "active_step_id": step_id,
            "steps": seeded_steps,
        }
    }
    return state


def main(argv: Sequence[str] | None = None) -> None:
    args = parse_args(argv)
    lesson_id, step_id = _resolve_target(args.lesson, args.step)
    explicit_single = bool(args.action or args.message or args.lesson or args.step)
    action = args.action or ("user_message" if args.message else "start_step")

    logfire.configure(send_to_logfire=False, console=False)
    settings = Settings.from_env({"RAGBOT_OFFLINE": "1"})
    retriever = build_retriever(settings)
    searches: list[dict[str, Any]] = []

    class ReplayRetriever:
        def search(self, query: str, **kwargs: Any) -> RetrievalResult:
            result = retriever.search(query, **kwargs)
            searches.append(
                {"query": query, "filters": kwargs.get("session_filters"), "source_ids": [c.id for c in result.chunks]}
            )
            return result

    def replay(
        client: TestClient,
        turn_action: str,
        state: Mapping[str, Any],
        *,
        emit: bool = True,
        **extra: Any,
    ) -> dict[str, Any]:
        searches.clear()
        payload: dict[str, Any] = {"action": turn_action, "session_state": state, **extra}
        if turn_action != "welcome_lesson":
            payload["step_id"] = step_id
        response = client.post(f"/api/course/lessons/{lesson_id}/turn", json=payload)
        response.raise_for_status()
        frames = _read_frames(response.text)
        if "error" in frames:
            raise RuntimeError(frames["error"][0]["message"])
        lesson_state_frame = frames["lesson_state"][0]
        if not emit:
            return lesson_state_frame["state"]
        answer = frames["answer"][0]
        surface = next((data for data in frames.get("a2ui", []) if data.get("surfaceId") == "widgets-surface"), None)
        components = (
            surface["messages"][1]["updateComponents"]["components"]
            if surface and len(surface.get("messages", [])) > 1 and "updateComponents" in surface["messages"][1]
            else []
        )
        output: dict[str, Any] = {
            "lesson": lesson_id,
            "step": step_id,
            "action": turn_action,
            "provider": "offline",
            "model": answer["model"],
            "searches": searches,
            "sources": [chunk["id"] for chunk in frames.get("sources", [{}])[0].get("chunks", [])],
            "answer": answer["text"],
            "fallback": "reviewed practice example" if answer["model"] == "reviewed-example" else None,
            "visual": components,
        }
        if lesson_state_frame.get("active_detour") is not None:
            output["active_detour"] = lesson_state_frame["active_detour"]
        print(json.dumps(output, ensure_ascii=False, indent=2))
        return lesson_state_frame["state"]

    client = TestClient(create_app(settings=settings, course_retriever=ReplayRetriever()))
    initial_state = _seed_state_for_step(lesson_id, step_id)
    with client:
        if not explicit_single:
            case = guided_case_for(CLINIC_INVOICE_STEP_ID)
            assert case is not None
            state = replay(client, "start_step", initial_state)
            replay(
                client,
                "widget_interaction",
                state,
                widget_interaction={
                    "widget_name": "PredictCheckCard",
                    "interaction_type": "predict_answer",
                    "summary": "Selected the fictional practice answer.",
                    "inputs": {"selected_option_id": f"guided-{case.practice.correct_index}"},
                    "outputs": {},
                },
            )
            return

        state: Mapping[str, Any] = initial_state
        if action not in ("welcome_lesson", "start_step"):
            state = replay(client, "start_step", initial_state, emit=False)

        extra: dict[str, Any] = {}
        if args.message:
            extra["message"] = args.message
        if action == "widget_interaction":
            case = guided_case_for(step_id)
            if case is None:
                raise ValueError(f"Step {step_id} has no guided practice interaction preset.")
            extra["widget_interaction"] = {
                "widget_name": "PredictCheckCard",
                "interaction_type": "predict_answer",
                "summary": "Selected the fictional practice answer.",
                "inputs": {"selected_option_id": f"guided-{case.practice.correct_index}"},
                "outputs": {},
            }
        replay(client, action, state, **extra)


if __name__ == "__main__":
    main()
