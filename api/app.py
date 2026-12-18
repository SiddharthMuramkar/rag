"""FastAPI application factory for Diversified."""

import os
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.ports import ModelExecutionError, ModelPort
from agent.service import TutorLessonService
from api.assessment import router as assessment_router
from api.curriculum import router as curriculum_router
from api.dev import router as dev_router
from api.dev_items import router as dev_items_router
from api.dev_traces import router as dev_traces_router
from api.entitlements import router as entitlements_router
from api.history import router as history_router
from api.identity import require_maintainer, resolve_user_id
from api.lesson import router as lesson_router
from api.mastery import router as mastery_router
from api.widgets import router as widgets_router
from assessment.adapters.rubric_grader import ModelRubricGrader
from assessment.generator import ItemPoolGenerator
from assessment.item_bank import load_seed_items
from assessment.runtime import AssessmentRuntime
from core.loader import load_curriculum
from mastery.service import MasteryService
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Database
from persistence.entitlement_repo import EntitlementRepository
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from persistence.seed import seed_baseline_rows
from retrieval.adapters.factory import build_adapters
from retrieval.service import RetrievalService


def create_app(
    database_dsn: str | None = None,
    *,
    retrieval_service: RetrievalService | None = None,
    model_port: ModelPort | None = None,
    index_path: Path | None = None,
) -> FastAPI:
    """Create the Diversified FastAPI app, apply migrations, seed baseline rows, and mount routers."""
    vercel_env = os.getenv("VERCEL_ENV")
    if vercel_env == "preview":
        configured_dsn = os.getenv("DIVERSIFIED_PREVIEW_DATABASE_URL") or "sqlite:////tmp/diversified-preview.db"
    else:
        configured_dsn = os.getenv("DATABASE_URL") or "sqlite:///data/diversified.db"
    db = Database(database_dsn or configured_dsn)
    production = vercel_env == "production"
    if production and db.dialect != "postgres":
        raise RuntimeError("Production requires a PostgreSQL DATABASE_URL.")
    apply_migrations(db)

    catalog = load_curriculum()
    seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)

    if retrieval_service is None:
        adapters = build_adapters(index_path=index_path)
        if vercel_env in {"production", "preview"} and adapters.store.count() == 0:
            raise RuntimeError("The deployed retrieval corpus is missing or empty.")
        retrieval_service = RetrievalService(
            embeddings=adapters.embeddings,
            store=adapters.store,
            reranker=adapters.reranker,
            db=db,
        )

    mastery_repo = MasteryRepository(db)
    mastery_service = MasteryService(catalog=catalog, repo=mastery_repo)
    entitlement_repo = EntitlementRepository(db)
    assessment_repo = AssessmentRepository(db)
    assessment_repo.seed_item_pool(load_seed_items(catalog))

    active_model_port: ModelPort = model_port or PydanticAIModelAdapter(db=db)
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

    app = FastAPI(
        title="Diversified API",
        version="0.1.0",
        description="Finance tutor grounded in Prof. Aswath Damodaran's curriculum.",
    )
    app.state.db = db
    app.state.catalog = catalog
    app.state.tracks = catalog.tracks
    app.state.concept_graph = catalog.concept_graph
    app.state.retrieval = retrieval_service
    app.state.mastery_repo = mastery_repo
    app.state.mastery_service = mastery_service
    app.state.entitlement_repo = entitlement_repo
    app.state.entitlement_offers = {}
    app.state.assessment_repo = assessment_repo
    app.state.assessment_runtime = assessment_runtime
    app.state.item_generator = item_generator
    app.state.model_port = active_model_port
    app.state.lesson_service = lesson_service

    learner_routers = (
        curriculum_router,
        lesson_router,
        assessment_router,
        mastery_router,
        widgets_router,
        history_router,
        entitlements_router,
    )
    for router in learner_routers:
        app.include_router(router, dependencies=[Depends(resolve_user_id)])
    for router in (dev_router, dev_items_router, dev_traces_router):
        app.include_router(router, dependencies=[Depends(require_maintainer)])

    @app.exception_handler(ModelExecutionError)
    async def handle_model_execution_error(_request: Request, exc: ModelExecutionError) -> JSONResponse:
        return JSONResponse(
            status_code=502,
            content={
                "detail": {
                    "error": "model_execution_failed",
                    "call_id": exc.call_record.call_id,
                    "message": str(exc),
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
