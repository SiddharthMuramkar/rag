"""Saved Widgets CRUD and copy API (`/api/saved-widgets`) with zero AI or retrieval imports."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from api.identity import resolve_user_id
from core.domain.ids import SavedWidgetId, SessionId, TrackId
from core.domain.saved_widgets import (
    CopySavedWidgetRequest,
    DeleteSavedWidgetResponse,
    SavedWidget,
    SavedWidgetListResponse,
    SavedWidgetSourceKind,
    SaveWidgetRequest,
    SaveWidgetResponse,
    UpdateSavedWidgetRequest,
)
from core.domain.scene_cards import Scene
from core.lessons import LessonLibrary
from core.scene.snapshot import compute_state_fingerprint, compute_widget_snapshot
from persistence.saved_widgets_repo import SavedWidgetLimitError, SavedWidgetRepository

router = APIRouter(prefix="/api/saved-widgets", tags=["saved-widgets"], dependencies=[Depends(resolve_user_id)])
saved_widgets_router = router


def _repo(request: Request) -> SavedWidgetRepository:
    repo: SavedWidgetRepository = request.app.state.saved_widgets_repo
    return repo


def _lessons(request: Request) -> LessonLibrary:
    lessons: LessonLibrary = request.app.state.lessons
    return lessons


def _not_found(code: str, message: str) -> HTTPException:
    return HTTPException(status_code=404, detail={"code": code, "message": message})


def _limit_error(exc: SavedWidgetLimitError) -> HTTPException:
    return HTTPException(status_code=409, detail={"code": "limit_reached", "message": str(exc)})


def _resolve_scene(user_id: str, body: SaveWidgetRequest, lessons: LessonLibrary, repo: SavedWidgetRepository) -> Scene:
    if body.source_kind == "lesson_widget":
        if body.lesson_id not in lessons:
            raise _not_found("lesson_not_found", "Lesson widget not found.")
        try:
            return lessons.step(body.lesson_id, body.step_index).scene
        except (IndexError, KeyError) as exc:
            raise _not_found("lesson_not_found", "Lesson widget not found.") from exc
    if not body.turn_id:
        raise _not_found("breakdown_not_found", "Breakdown widget not found.")
    scene = repo.load_owned_breakdown_scene(user_id, body.lesson_id, body.step_index, body.turn_id)
    if scene is None:
        raise _not_found("breakdown_not_found", "Breakdown widget not found.")
    return scene


@router.get("", response_model=SavedWidgetListResponse)
def list_saved_widgets(
    request: Request,
    lesson_id: SessionId | None = None,
    track_id: TrackId | None = None,
    source_kind: SavedWidgetSourceKind | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> SavedWidgetListResponse:
    """List lightweight Saved Widget summaries for the authenticated learner."""
    return _repo(request).list_for_user(
        resolve_user_id(request),
        lesson_id=lesson_id,
        track_id=track_id,
        source_kind=source_kind,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=SaveWidgetResponse, status_code=201)
def create_saved_widget(body: SaveWidgetRequest, request: Request, response: Response) -> SaveWidgetResponse:
    """Save a Lesson Widget or owned Tutor Breakdown snapshot, recomputing outputs server-side."""
    user_id, repo = resolve_user_id(request), _repo(request)
    scene = _resolve_scene(user_id, body, _lessons(request), repo)
    positions, outputs = compute_widget_snapshot(scene, body.control_positions)
    fingerprint = compute_state_fingerprint(body.source_kind, body.lesson_id, body.step_index, body.turn_id, positions)
    try:
        widget, deduped = repo.create_or_dedupe(
            user_id=user_id,
            client_save_id=body.client_save_id,
            source_kind=body.source_kind,
            lesson_id=body.lesson_id,
            step_index=body.step_index,
            turn_id=body.turn_id,
            scene=scene,
            control_positions=positions,
            computed_outputs=outputs,
            state_fingerprint=fingerprint,
            title=body.title,
            note=body.note,
        )
    except SavedWidgetLimitError as exc:
        raise _limit_error(exc) from exc
    response.status_code = 200 if deduped else 201
    return SaveWidgetResponse(widget=widget, deduped=deduped)


@router.get("/{saved_widget_id}", response_model=SavedWidget)
def get_saved_widget(saved_widget_id: SavedWidgetId, request: Request) -> SavedWidget:
    """Return one full Saved Widget snapshot owned by the authenticated learner."""
    widget = _repo(request).get_for_user(resolve_user_id(request), saved_widget_id)
    if widget is None:
        raise _not_found("not_found", "Saved widget not found.")
    return widget


@router.patch("/{saved_widget_id}", response_model=SavedWidget)
def update_saved_widget(
    saved_widget_id: SavedWidgetId, body: UpdateSavedWidgetRequest, request: Request
) -> SavedWidget:
    """Update title, note, or control positions on an owned Saved Widget."""
    widget = _repo(request).update_for_user(
        resolve_user_id(request),
        saved_widget_id,
        title=body.title,
        note=body.note,
        clear_note=body.clear_note,
        control_positions=body.control_positions,
    )
    if widget is None:
        raise _not_found("not_found", "Saved widget not found.")
    return widget


@router.post("/{saved_widget_id}/copy", response_model=SaveWidgetResponse, status_code=201)
def copy_saved_widget(
    saved_widget_id: SavedWidgetId, body: CopySavedWidgetRequest, request: Request, response: Response
) -> SaveWidgetResponse:
    """Duplicate an owned Saved Widget with state_fingerprint=NULL so tweaked copies never collide."""
    try:
        result = _repo(request).copy_for_user(
            resolve_user_id(request),
            saved_widget_id,
            client_save_id=body.client_save_id,
            title=body.title,
            note=body.note,
            control_positions=body.control_positions,
        )
    except SavedWidgetLimitError as exc:
        raise _limit_error(exc) from exc
    if result is None:
        raise _not_found("not_found", "Saved widget not found.")
    widget, deduped = result
    response.status_code = 200 if deduped else 201
    return SaveWidgetResponse(widget=widget, deduped=deduped)


@router.delete("/{saved_widget_id}", response_model=DeleteSavedWidgetResponse)
def delete_saved_widget(saved_widget_id: SavedWidgetId, request: Request) -> DeleteSavedWidgetResponse:
    """Remove an owned Saved Widget."""
    if not _repo(request).delete_for_user(resolve_user_id(request), saved_widget_id):
        raise _not_found("not_found", "Saved widget not found.")
    return DeleteSavedWidgetResponse(deleted=True, saved_widget_id=saved_widget_id)
