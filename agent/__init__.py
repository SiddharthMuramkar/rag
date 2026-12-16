"""Structured Pydantic AI tutor agent, adaptive decomposition, and lesson orchestration (§5)."""

from agent.decomposition import (
    DecompositionDecision,
    advance_decomposition,
    build_decomposition_check,
    build_reassembly_statement,
    evaluate_check_answer,
    is_confusion_signal,
    select_widget_for_concept,
)
from agent.ports import (
    CallSite,
    MasteryStorePort,
    ModelExecutionError,
    ModelPort,
    ModelRoutingConfig,
    ModelRunResult,
    ModelSiteConfig,
)
from agent.service import LessonState, SessionLockedError, TutorLessonService, UnknownSessionError
from agent.tutor import (
    PROMPT_VERSION,
    TutorDeps,
    TutorTurnExecution,
    load_tutor_prompt,
    run_tutor_turn,
    tutor_agent,
)

__all__ = [
    "CallSite",
    "DecompositionDecision",
    "LessonState",
    "MasteryStorePort",
    "ModelExecutionError",
    "ModelPort",
    "ModelRoutingConfig",
    "ModelRunResult",
    "ModelSiteConfig",
    "PROMPT_VERSION",
    "SessionLockedError",
    "TutorDeps",
    "TutorLessonService",
    "TutorTurnExecution",
    "UnknownSessionError",
    "advance_decomposition",
    "build_decomposition_check",
    "build_reassembly_statement",
    "evaluate_check_answer",
    "is_confusion_signal",
    "load_tutor_prompt",
    "run_tutor_turn",
    "select_widget_for_concept",
    "tutor_agent",
]
