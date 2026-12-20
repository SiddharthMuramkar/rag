"""FastAPI application factory for Diversified."""

import os
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.ports import PUBLIC_MODEL_ERROR_MESSAGE, ModelExecutionError, ModelPort
from agent.service import TutorLessonService
from api.assessment import router as assessment_router
from api.curriculum import router as curriculum_router
from api.dev import router as dev_router
from api.dev_items import router as dev_items_router
from api.dev_traces import router as dev_traces_router
from api.dev_visuals import router as dev_visuals_router
from api.entitlements import router as entitlements_router
from api.finance import router as finance_router
from api.history import router as history_router
from api.identity import require_maintainer, resolve_user_id
from api.labs import build_lab_service
from api.labs import router as labs_router
from api.lesson import router as lesson_router
from api.lesson_visual_state import router as lesson_visual_state_router
from api.mastery import router as mastery_router
from api.telemetry import configure_telemetry
from api.widgets import router as widgets_router
from assessment.adapters.rubric_grader import ModelRubricGrader
from assessment.generator import ItemPoolGenerator
from assessment.runtime import AssessmentRuntime
from core.loader import load_curriculum
from mastery.service import MasteryService
from persistence.assessment_repo import AssessmentRepository
from persistence.cli import resolve_database_dsn, sync_seed_if_needed
from persistence.db import Database
from persistence.entitlement_repo import EntitlementRepository
from persistence.lab_repo import LabRepository
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from persistence.misconception_repo import MisconceptionRepository
from retrieval.adapters.factory import build_adapters
from retrieval.llm_rewrite import build_llm_rewriter
from retrieval.ports import PUBLIC_RETRIEVAL_ERROR_MESSAGE, RetrievalBackendError
from retrieval.service import RetrievalService


def _ensure_production_database(db: Database) -> None:
    if db.dialect != "postgres":
        raise RuntimeError("Production requires a PostgreSQL DATABASE_URL.")


def create_app(
    database_dsn: str | None = None,
    *,
    retrieval_service: RetrievalService | None = None,
    model_port: ModelPort | None = None,
    index_path: Path | None = None,
) -> FastAPI:
    """Create the Diversified FastAPI app, apply migrations, seed baseline rows, and mount routers."""
    vercel_env = os.getenv("VERCEL_ENV")
    configured_dsn = resolve_database_dsn(database_dsn)
    assert configured_dsn is not None
    db = Database(configured_dsn)
    production = vercel_env == "production"
    allow_offline_prod = os.getenv("DIVERSIFIED_ALLOW_OFFLINE_DEFAULTS", "").strip() == "1"
    skip_startup_seed = os.getenv("DIVERSIFIED_SKIP_STARTUP_SEED", "").strip() == "1"
    if production:
        _ensure_production_database(db)

    catalog = load_curriculum()
    assessment_repo = AssessmentRepository(db)
    if not skip_startup_seed:
        apply_migrations(db)
        sync_seed_if_needed(db, catalog, assessment_repo)

    if retrieval_service is None:
        adapters = build_adapters(index_path=index_path)
        if production and not allow_offline_prod:
            if adapters.vector_store_kind == "memory" or adapters.embeddings_kind == "local":
                raise RuntimeError(
                    "Production refuses to boot with in-memory/local-hash retrieval defaults. "
                    "Configure DIVERSIFIED_VECTOR_STORE and DIVERSIFIED_EMBEDDINGS."
                )
        if vercel_env in {"production", "preview"} and adapters.store.count() == 0:
            raise RuntimeError("The deployed retrieval corpus is missing or empty.")
        retrieval_service = RetrievalService(
            embeddings=adapters.embeddings,
            sparse_embeddings=adapters.sparse_embeddings,
            store=adapters.store,
            reranker=adapters.reranker,
            db=db,
            llm_rewriter=build_llm_rewriter(),
        )

    mastery_repo = MasteryRepository(db)
    mastery_service = MasteryService(catalog=catalog, repo=mastery_repo)
    entitlement_repo = EntitlementRepository(db)
    misconception_repo = MisconceptionRepository(db)
    lab_repo = LabRepository(db)

    active_model_port: ModelPort = model_port or PydanticAIModelAdapter(db=db)
    if production and not allow_offline_prod and isinstance(active_model_port, PydanticAIModelAdapter):
        cfg = active_model_port.config
        if any(site.provider == "offline" for site in cfg.all_sites()):
            raise RuntimeError(
                "Production refuses to boot with offline model defaults. "
                "Configure RAGBOT_PROVIDER=lithosai or explicit provider:model env vars and API keys."
            )
    lesson_service = TutorLessonService(
        db=db,
        catalog=catalog,
        retrieval=retrieval_service,
        model_port=active_model_port,
        mastery_repo=mastery_repo,
    )
    rubric_grader = ModelRubricGrader(active_model_port)
    assessment_runtime = AssessmentRuntime(
        catalog=catalog,
        repo=assessment_repo,
        mastery_repo=mastery_repo,
        rubric_grader=rubric_grader,
    )
    item_generator = ItemPoolGenerator(
        catalog=catalog,
        retrieval=retrieval_service,
        model_port=active_model_port,
        repo=assessment_repo,
    )
    lab_service = build_lab_service(
        db=db,
        retrieval=retrieval_service,
        model_port=active_model_port,
        lab_repo=lab_repo,
        misconception_repo=misconception_repo,
        mastery_repo=mastery_repo,
    )

    app = FastAPI(
        title="Diversified API",
        version="0.1.0",
        description="Finance tutor grounded in Prof. Aswath Damodaran's curriculum.",
    )
    app.state.telemetry_enabled = configure_telemetry(app)
    app.state.db = db
    app.state.catalog = catalog
    app.state.tracks = catalog.tracks
    app.state.concept_graph = catalog.concept_graph
    app.state.retrieval = retrieval_service
    app.state.mastery_repo = mastery_repo
    app.state.mastery_service = mastery_service
    app.state.entitlement_repo = entitlement_repo
    app.state.misconception_repo = misconception_repo
    app.state.lab_repo = lab_repo
    app.state.entitlement_offers = {}
    app.state.assessment_repo = assessment_repo
    app.state.assessment_runtime = assessment_runtime
    app.state.item_generator = item_generator
    app.state.model_port = active_model_port
    app.state.lesson_service = lesson_service
    app.state.lab_service = lab_service

    learner_routers = (
        curriculum_router,
        lesson_router,
        lesson_visual_state_router,
        labs_router,
        assessment_router,
        mastery_router,
        widgets_router,
        finance_router,
        history_router,
        entitlements_router,
    )
    for router in learner_routers:
        app.include_router(router, dependencies=[Depends(resolve_user_id)])
    for router in (dev_router, dev_items_router, dev_traces_router, dev_visuals_router):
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
        return {
            "status": "ok",
            "dialect": db.dialect,
            "tracks": len(app.state.tracks),
            "sessions": len(app.state.catalog.sessions),
            "concepts": len(app.state.concept_graph.all_concepts()),
            "edges": len(app.state.concept_graph.all_edges()),
            "items": len(app.state.assessment_repo.list_pool_items(active=True)),
        }

    return app
