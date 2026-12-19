"""Maintainer inspection endpoints under /api/dev — retrieval playground, widgets gallery & logs (§6.2, §7.4, §11)."""

from typing import Annotated

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from core.dag import ConceptGraph
from core.domain import (
    BeatId,
    ConceptId,
    Hit,
    Query,
    RetrievalCallRecord,
    SessionId,
    SourceKind,
    Track,
    TrackId,
    Widget,
    WidgetMount,
)
from core.loader import CurriculumCatalog
from persistence.seed import DEV_WIDGETS_BEAT_ID, DEV_WIDGETS_SESSION_ID
from retrieval.cascade import CascadeTier
from retrieval.query_rewrite import RewriteTier
from retrieval.service import RetrievalService
from widgets.registry import get_fixture_mounts, list_widget_specs

router = APIRouter(prefix="/api/dev", tags=["dev"])


class DevRetrievalConceptOption(BaseModel):
    """Selectable concept filter option exposed to the /dev/retrieval playground."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    name: str
    track_id: TrackId
    difficulty: Annotated[int, Field(ge=1, le=5)]


class DevRetrievalSessionOption(BaseModel):
    """Selectable lesson/session filter option exposed to the /dev/retrieval playground."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    title: str
    track_id: TrackId


class DevRetrievalMetaResponse(BaseModel):
    """Index status, active adapter IDs, hybrid/cascade config, and selectable filters for /dev/retrieval."""

    model_config = ConfigDict(extra="forbid")

    indexed_chunks: int = Field(ge=0)
    vector_store: str
    embeddings: str
    sparse_embeddings: str | None = None
    hybrid_enabled: bool = False
    reranker: str
    llm_rewriter: str | None = None
    cascade_widen_floor: float = Field(default=0.35, ge=0.0, le=1.0)
    source_kinds: list[SourceKind]
    concepts: list[DevRetrievalConceptOption]
    sessions: list[DevRetrievalSessionOption] = Field(default_factory=list)
    tracks: list[Track]


class DevRetrievalSearchRequest(BaseModel):
    """Payload posted by the /dev/retrieval playground to test scoped or preview-only hybrid retrieval."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1)
    concepts: list[ConceptId] = Field(default_factory=list)
    session_ids: list[SessionId] | None = None
    tracks: list[TrackId] | None = None
    widen_tracks: list[TrackId] | None = None
    preview_only: bool = False
    max_difficulty: Annotated[int, Field(ge=1, le=5)] | None = None
    k: Annotated[int, Field(ge=1, le=50)] = 5
    source_kinds: list[SourceKind] | None = None
    min_score: Annotated[float, Field(ge=0.0, le=1.0)] | None = None

    @field_validator("text")
    @classmethod
    def validate_text_non_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Search text must contain at least one non-whitespace character")
        return stripped

    @model_validator(mode="after")
    def validate_scope_unless_preview(self) -> "DevRetrievalSearchRequest":
        if not self.preview_only and not self.concepts and not self.session_ids and not self.tracks:
            raise ValueError("Specify at least one concept, session, or track filter unless preview_only=True.")
        return self


class DevRetrievalSearchResponse(BaseModel):
    """Full diagnostic retrieval response showing hybrid/cascade tier, rewrites, scores, hits, and logged call."""

    model_config = ConfigDict(extra="forbid")

    query: Query
    rewritten_query: str | None = None
    rewrite_tier: RewriteTier = "none"
    cascade_tier: CascadeTier = "direct"
    hybrid_used: bool = False
    llm_rewrite_used: bool = False
    llm_rewrite_ms: int = Field(default=0, ge=0)
    top_recall_score: float | None = None
    top_rerank_score: float | None = None
    candidate_count: int = Field(ge=0)
    filtered_below_floor: int = Field(ge=0)
    relevance_floor: float = Field(ge=0.0)
    hits: list[Hit]
    call_record: RetrievalCallRecord


class DevRetrievalLogsResponse(BaseModel):
    """Recent retrieval_calls rows returned to the /dev/retrieval inspector."""

    model_config = ConfigDict(extra="forbid")

    calls: list[RetrievalCallRecord]


class DevWidgetGalleryItem(BaseModel):
    """One registered widget paired with its canonical real-data fixture mount for /dev/widgets."""

    model_config = ConfigDict(extra="forbid")

    spec: Widget
    concept_ids: list[ConceptId]
    fixture_mount: WidgetMount


class DevWidgetsFixturesResponse(BaseModel):
    """All registered widgets and canonical mounts rendered on /dev/widgets."""

    model_config = ConfigDict(extra="forbid")

    default_session_id: SessionId
    default_beat_id: BeatId
    widgets: list[DevWidgetGalleryItem]


@router.get("/retrieval/meta", response_model=DevRetrievalMetaResponse)
def get_retrieval_meta(request: Request) -> DevRetrievalMetaResponse:
    """Return index chunk count, active hybrid/reranker adapter names, sessions, tracks, and DAG concepts."""
    service: RetrievalService = request.app.state.retrieval
    graph: ConceptGraph = request.app.state.concept_graph
    tracks: list[Track] = request.app.state.tracks
    catalog: CurriculumCatalog | None = getattr(request.app.state, "catalog", None)
    concepts = [
        DevRetrievalConceptOption(
            concept_id=c.concept_id,
            name=c.name,
            track_id=c.track_id,
            difficulty=c.difficulty,
        )
        for c in graph.all_concepts()
    ]
    sessions = [
        DevRetrievalSessionOption(
            session_id=s.session_id,
            title=s.title,
            track_id=s.track_id,
        )
        for s in (catalog.sessions if catalog is not None else ())
    ]
    llm_id: str | None = None
    if service.llm_rewriter is not None:
        llm_id = getattr(service.llm_rewriter, "model_id", "custom-llm-rewriter")
    return DevRetrievalMetaResponse(
        indexed_chunks=service.count_chunks(),
        vector_store=service.store.store_id,
        embeddings=service.embeddings.model_id,
        sparse_embeddings=service.sparse_embeddings.model_id if service.sparse_embeddings else None,
        hybrid_enabled=service.hybrid_enabled,
        reranker=service.reranker.model_id,
        llm_rewriter=llm_id,
        cascade_widen_floor=service.cascade_widen_floor,
        source_kinds=["slide", "lecture", "sheet", "post", "lab_guide"],
        concepts=concepts,
        sessions=sessions,
        tracks=tracks,
    )


@router.post("/retrieval/search", response_model=DevRetrievalSearchResponse)
def post_retrieval_search(
    body: DevRetrievalSearchRequest,
    request: Request,
) -> DevRetrievalSearchResponse:
    """Run a scoped or preview-only hybrid search, log it to retrieval_calls, and return the full trace."""
    service: RetrievalService = request.app.state.retrieval
    query = Query(
        text=body.text,
        concepts=body.concepts,
        session_ids=body.session_ids,
        tracks=body.tracks,
        max_difficulty=body.max_difficulty,
        k=body.k,
        source_kinds=body.source_kinds,
        preview_only=body.preview_only,
    )
    trace = service.search_with_trace(
        query,
        min_score=body.min_score,
        widen_tracks=body.widen_tracks,
    )
    return DevRetrievalSearchResponse(
        query=trace.query,
        rewritten_query=trace.rewritten_query,
        rewrite_tier=trace.rewrite_tier,
        cascade_tier=trace.cascade_tier,
        hybrid_used=trace.hybrid_used,
        llm_rewrite_used=trace.llm_rewrite_used,
        llm_rewrite_ms=trace.llm_rewrite_ms,
        top_recall_score=trace.top_recall_score,
        top_rerank_score=trace.top_rerank_score,
        candidate_count=trace.candidate_count,
        filtered_below_floor=trace.filtered_below_floor,
        relevance_floor=trace.relevance_floor,
        hits=trace.hits,
        call_record=trace.call_record,
    )


@router.get("/retrieval/logs", response_model=DevRetrievalLogsResponse)
def get_retrieval_logs(request: Request, limit: int = 25) -> DevRetrievalLogsResponse:
    """Return recent retrieval_calls rows recorded in the relational database."""
    service: RetrievalService = request.app.state.retrieval
    return DevRetrievalLogsResponse(calls=service.recent_calls(limit=limit))


@router.get("/widgets/fixtures", response_model=DevWidgetsFixturesResponse)
def get_dev_widgets_fixtures() -> DevWidgetsFixturesResponse:
    """Return every registered widget with its validated real-data fixture mount for /dev/widgets."""
    specs = list_widget_specs()
    mounts = get_fixture_mounts()
    items = [
        DevWidgetGalleryItem(
            spec=spec.to_catalog_entry(),
            concept_ids=list(spec.concept_ids),
            fixture_mount=mount,
        )
        for spec, mount in zip(specs, mounts, strict=True)
    ]
    return DevWidgetsFixturesResponse(
        default_session_id=DEV_WIDGETS_SESSION_ID,
        default_beat_id=DEV_WIDGETS_BEAT_ID,
        widgets=items,
    )
