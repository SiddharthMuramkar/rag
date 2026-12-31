"""FastAPI application factory for Diversified. Building the app opens no connection except to the database."""

import logging
import os
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse

from agent.ports import PUBLIC_MODEL_ERROR_MESSAGE, ModelExecutionError, ModelPort
from api.assessment import router as assessment_router
from api.classroom import attach_classroom
from api.curriculum import router as curriculum_router
from api.dev import router as dev_router
from api.dev_traces import router as dev_traces_router
from api.entitlements import router as entitlements_router
from api.formula_vault import router as formula_vault_router
from api.history import router as history_router
from api.identity import require_maintainer, resolve_user_id
from api.labs import router as labs_router
from api.lazy_state import LazyState
from api.mastery import router as mastery_router
from api.retired import router as retired_router
from api.saved_widgets import router as saved_widgets_router
from api.services import choose_model_port, choose_retrieval
from api.telemetry import configure_telemetry
from core.lessons import load_lesson_library
from core.loader import load_curriculum
from labs.service import LabService
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Database
from persistence.entitlement_repo import EntitlementRepository
from persistence.formula_repo import FormulaRepository
from persistence.lab_repo import LabRepository
from persistence.mastery_repo import MasteryRepository
from persistence.misconception_repo import MisconceptionRepository
from persistence.saved_widgets_repo import SavedWidgetRepository
from persistence.startup import prepare_database
from persistence.target import choose_database
from retrieval.adapters.factory import build_adapters
from retrieval.ports import PUBLIC_RETRIEVAL_ERROR_MESSAGE, RetrievalBackendError
from retrieval.service import RetrievalService

_LOGGER = logging.getLogger(__name__)


def _ensure_production_database(db: Database) -> None:
    if db.dialect != "postgres":
        raise RuntimeError("Production requires a PostgreSQL DATABASE_URL.")


def _provide_services(app: FastAPI) -> None:
    """Register the services that are slow to build, so only the first request that needs one pays for it."""
    state = app.state

    def assessment_runtime() -> Any:
        from assessment.runtime import AssessmentRuntime

        return AssessmentRuntime(
            catalog=state.catalog,
            repo=state.assessment_repo,
            mastery_repo=state.mastery_repo,
            lessons=state.lessons,
        )

    state.provide("assessment_runtime", assessment_runtime)


def create_app(
    database_dsn: str | None = None,
    *,
    retrieval_service: RetrievalService | None = None,
    model_port: ModelPort | None = None,
    index_path: Path | None = None,
) -> FastAPI:
    """Create the Diversified FastAPI app, bring its database up to date, and mount routers.

    Search and model providers are wired but not contacted, and the services that need the AI
    libraries are built by the first request that uses them.
    """
    target = choose_database(database_dsn)
    assert target.dsn is not None
    if target.notice:
        _LOGGER.warning("DATABASE: %s", target.notice)
    db = Database(target.dsn)
    if os.getenv("VERCEL_ENV") == "production":
        _ensure_production_database(db)

    catalog = load_curriculum()
    lessons = load_lesson_library()
    if os.getenv("DIVERSIFIED_SKIP_STARTUP_SEED", "").strip() != "1":
        prepare_database(db, catalog)

    if retrieval_service is None:
        retrieval_service = choose_retrieval(build_adapters(index_path=index_path), db, index_path)
    active_model_port: ModelPort = model_port or choose_model_port(db)

    app = FastAPI(
        title="Diversified API",
        version="0.1.0",
        description="Finance tutor grounded in Prof. Aswath Damodaran's curriculum.",
    )
    app.state = LazyState()
    app.state.telemetry_enabled = configure_telemetry(app)
    app.state.db = db
    app.state.catalog = catalog
    app.state.lessons = lessons
    app.state.tracks = catalog.tracks
    app.state.concept_graph = catalog.concept_graph
    app.state.retrieval = retrieval_service
    app.state.mastery_repo = MasteryRepository(db)
    app.state.formula_repo = FormulaRepository(db)
    app.state.entitlement_repo = EntitlementRepository(db)
    app.state.misconception_repo = MisconceptionRepository(db)
    app.state.lab_repo = LabRepository(db)
    app.state.saved_widgets_repo = SavedWidgetRepository(db)
    app.state.entitlement_offers = {}
    app.state.assessment_repo = AssessmentRepository(db)
    app.state.model_port = active_model_port
    _provide_services(app)

    learner_routers = (
        curriculum_router,
        labs_router,
        assessment_router,
        mastery_router,
        formula_vault_router,
        saved_widgets_router,
        history_router,
        entitlements_router,
        retired_router,
    )
    for router in learner_routers:
        app.include_router(router, dependencies=[Depends(resolve_user_id)])
    classroom = attach_classroom(app, lessons=lessons)
    app.state.labs = LabService(
        db=db,
        catalog=catalog,
        classroom=classroom,
        repo=app.state.lab_repo,
        mastery=app.state.mastery_repo,
    )
    for router in (dev_router, dev_traces_router):
        app.include_router(router, dependencies=[Depends(require_maintainer)])

    @app.exception_handler(ModelExecutionError)
    async def handle_model_execution_error(_request: Request, exc: ModelExecutionError) -> JSONResponse:
        return JSONResponse(
            status_code=502,
            content={
                "detail": {
                    "error": "model_execution_failed",
                    "call_id": exc.call_record.call_id,
                    "message": PUBLIC_MODEL_ERROR_MESSAGE,
                }
            },
        )

    @app.exception_handler(RetrievalBackendError)
    async def handle_retrieval_backend_error(_request: Request, _exc: RetrievalBackendError) -> JSONResponse:
        return JSONResponse(
            status_code=503,
            content={
                "detail": {
                    "error": "retrieval_unavailable",
                    "message": PUBLIC_RETRIEVAL_ERROR_MESSAGE,
                }
            },
        )

    @app.get("/health")
    def health() -> dict[str, Any]:
        """Whether the app can serve learners: it has the course, and its database answers. An error means it can't."""
        with db.transaction() as conn:
            conn.fetch_one("SELECT 1 AS answers")
        return {
            "status": "ok",
            "dialect": db.dialect,
            "tracks": len(app.state.tracks),
            "sessions": len(app.state.catalog.sessions),
            "concepts": len(app.state.concept_graph.all_concepts()),
            "edges": len(app.state.concept_graph.all_edges()),
            "lessons": len(app.state.lessons),
        }

    return app
