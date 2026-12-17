"""Deterministic slide-chunk-to-PNG linking (v2 SPEC 4.2).

The slide PNGs live under ``assets/`` (the separate Damodaran-Slides repository), a git-ignored optional mount: present
where it is cloned (a folder or a symlink to one), absent on CI, in a fresh clone and on Vercel. ``SlideImageIndex``
reads ``prepared/manifest.jsonl`` and the PNG file names in each manifest row's ``image_dir`` that exists on disk. A
missing folder is skipped, never an error, so without ``assets/`` the index is empty and every chunk is left as it is.
Only a PNG the asset route serves is linked (``corpus_index.resolve_asset_path``: a ``.png`` file inside
``assets/``), so every linked path loads through ``/api/assets/{path}``. A PNG's page comes from its file name
(``ragbot.images._page_number``); its bytes are read only when a non-empty image-description cache
(``.ragbot-cache/image-descriptions.jsonl``) exists, to look up its cached description by sha256.

A slide chunk links to the PNGs of its document (``chunk.source``, the manifest ``doc_id``) on its pages
(``page_start..page_end``, or ``page``); a chunk none of whose pages has a PNG links to its document's first slides.
``attach_slide_images`` gives each slide chunk without an ``image_path`` its first linked PNG's served path, the path
``/api/assets/{path}`` serves. ``SlideImageIndex.deck_for`` is the deck a SlideDeckViewer pages through (v2 SPEC 8.4):
that first PNG and the slides after it in the same document.
"""

from __future__ import annotations

import functools
import hashlib
import json
import threading
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, replace
from os import PathLike
from pathlib import Path
from typing import Any

import logfire

from ragbot.answer import RetrievedChunk
from ragbot.config import DEFAULT_ANSWER_MODEL, IMAGE_CACHE_PATH, REPO_ROOT
from ragbot.corpus_index import resolve_asset_path
from ragbot.images import MANIFEST, DescriptionCache, _page_number

MAX_SLIDES = 4  # the most PNGs one chunk links to
ASSETS_PREFIX = "assets/"  # every served path starts with it; the asset route serves the rest under assets/
_DEFAULT_IMAGE_CACHE = IMAGE_CACHE_PATH.relative_to(REPO_ROOT)  # .ragbot-cache/image-descriptions.jsonl


@dataclass(frozen=True)
class SlideAsset:
    """One slide PNG on disk. ``served_path`` is relative to the corpus root (``assets/<module>/...png``) and is the
    image's stable id; ``description`` is its cached vision description, or empty. ``sha256`` is the hash of its
    bytes when descriptions were looked up (the cache key), else empty: without a cache no PNG is read."""

    served_path: str
    page: int | None
    doc_id: str
    module: str
    doc_type: str
    description: str = ""
    sha256: str = ""


class SlideImageIndex:
    """The slide PNGs on disk under one corpus root, looked up by document and page (module docstring)."""

    def __init__(self, corpus_root: str | PathLike[str], assets: Sequence[SlideAsset] = ()) -> None:
        self.corpus_root = Path(corpus_root)
        self.assets: tuple[SlideAsset, ...] = tuple(assets)
        self.by_path: dict[str, SlideAsset] = {}
        self.by_doc_page: dict[tuple[str, int], list[SlideAsset]] = {}
        self.by_doc: dict[str, list[SlideAsset]] = {}
        self.by_module: dict[str, list[SlideAsset]] = {}
        for asset in self.assets:
            self.by_path.setdefault(asset.served_path, asset)
            if asset.page is not None:
                self.by_doc_page.setdefault((asset.doc_id, asset.page), []).append(asset)
            self.by_doc.setdefault(asset.doc_id, []).append(asset)
            self.by_module.setdefault(asset.module, []).append(asset)
        for slides in self.by_doc.values():
            slides.sort(key=_page_order)

    def __len__(self) -> int:
        return len(self.assets)

    def __repr__(self) -> str:
        return f"SlideImageIndex(corpus_root={str(self.corpus_root)!r}, assets={len(self.assets)})"

    @classmethod
    def build(
        cls,
        corpus_root: str | PathLike[str] = REPO_ROOT,
        *,
        image_cache_path: str | PathLike[str] | None = None,
        description_model: str = DEFAULT_ANSWER_MODEL,
    ) -> SlideImageIndex:
        """The index of the PNGs on disk under ``corpus_root``. Never raises: an unreadable manifest or cache, or a
        missing ``image_dir``, contributes nothing. ``image_cache_path`` is relative to ``corpus_root`` unless
        absolute (default ``.ragbot-cache/image-descriptions.jsonl``); its descriptions are those of
        ``description_model``, as in ingest."""
        root = Path(corpus_root).expanduser().resolve()
        cache = _description_cache(root, image_cache_path, description_model)
        return cls(root, list(_discover(root, cache)))

    def resolve_for_chunk(self, chunk: RetrievedChunk, *, max_slides: int = MAX_SLIDES) -> tuple[SlideAsset, ...]:
        """At most ``max_slides`` PNGs for ``chunk``, in order: its own ``image_path`` when that file exists, then
        its document's PNGs on its pages, or, when none of its pages has one, its document's first slides."""
        if max_slides < 1:
            return ()
        found: list[SlideAsset] = []
        own = self._own_image(chunk)
        if own is not None:
            found.append(own)
        doc_id = chunk.source or chunk.id.split("#", 1)[0]
        on_pages = [asset for page in _pages(chunk) for asset in self.by_doc_page.get((doc_id, page), ())]
        for asset in on_pages or self.by_doc.get(doc_id, ())[:max_slides]:
            if asset not in found:
                found.append(asset)
        return tuple(found[:max_slides])

    def deck_for(self, chunk: RetrievedChunk, *, size: int = MAX_SLIDES) -> tuple[SlideAsset, ...]:
        """The slides a SlideDeckViewer pages through for ``chunk``: its first linked PNG (``resolve_for_chunk``),
        then the slides after it in its document, in page order, up to ``size``. Empty when no PNG links to it."""
        first = self.resolve_for_chunk(chunk, max_slides=1)
        if not first or size < 1:
            return ()
        lead = first[0]
        later = [asset for asset in self.by_doc.get(lead.doc_id, ()) if _page_order(asset) > _page_order(lead)]
        return (lead, *later[: size - 1])

    def _own_image(self, chunk: RetrievedChunk) -> SlideAsset | None:
        if not chunk.image_path:
            return None
        known = self.by_path.get(chunk.image_path)
        if known is not None:
            return known
        if not _servable(self.corpus_root, chunk.image_path):
            return None  # a missing file, "../x.png", or any path the asset route would not serve
        return SlideAsset(
            served_path=chunk.image_path,
            page=chunk.page if chunk.page is not None else _page_number(Path(chunk.image_path).name),
            doc_id=chunk.source,
            module=chunk.module,
            doc_type=chunk.doc_type,
        )


def attach_slide_images(chunks: Sequence[RetrievedChunk], index: SlideImageIndex) -> tuple[RetrievedChunk, ...]:
    """``chunks`` with ``image_path`` filled on every slide chunk that has none and links to a PNG on disk (its first
    one). Other chunks, and every chunk when no PNG is on disk, are returned as they are."""
    if not index.assets:
        return tuple(chunks)
    linked: list[RetrievedChunk] = []
    for chunk in chunks:
        if chunk.source_kind == "slide" and not chunk.image_path:
            assets = index.resolve_for_chunk(chunk, max_slides=1)
            if assets:
                chunk = replace(chunk, image_path=assets[0].served_path)
        linked.append(chunk)
    return tuple(linked)


_BUILD_LOCK = threading.Lock()


def slide_image_index(
    corpus_root: str | PathLike[str] = REPO_ROOT,
    *,
    image_cache_path: str | PathLike[str] | None = None,
    description_model: str = DEFAULT_ANSWER_MODEL,
) -> SlideImageIndex:
    """The shared ``SlideImageIndex`` of a corpus root, built once (``SlideImageIndex.build``)."""
    root = Path(corpus_root).expanduser().resolve()
    cache = _resolved_cache(root, image_cache_path)
    key = (cache, description_model) if _has_descriptions(cache) else None
    with _BUILD_LOCK:
        return _cached_index(root, key)


def clear_slide_image_cache() -> None:
    """Forget every built index, so the next lookup reads the disk again."""
    _cached_index.cache_clear()


@functools.lru_cache(maxsize=4)
def _cached_index(root: Path, descriptions: tuple[Path, str] | None) -> SlideImageIndex:
    if descriptions is None:
        return SlideImageIndex(root, list(_discover(root, None)))
    cache_path, model = descriptions
    return SlideImageIndex.build(root, image_cache_path=cache_path, description_model=model)


def _resolved_cache(root: Path, image_cache_path: str | PathLike[str] | None) -> Path:
    path = _DEFAULT_IMAGE_CACHE if image_cache_path is None else Path(image_cache_path).expanduser()
    return (root / path).resolve()  # an absolute path stays itself


def _has_descriptions(cache_path: Path) -> bool:
    try:
        return cache_path.is_file() and cache_path.stat().st_size > 0
    except OSError:
        return False


def _description_cache(
    root: Path, image_cache_path: str | PathLike[str] | None, description_model: str
) -> DescriptionCache | None:
    cache_path = _resolved_cache(root, image_cache_path)
    if not _has_descriptions(cache_path):
        return None  # nothing is cached, so no PNG is read or hashed
    try:
        return DescriptionCache(cache_path, description_model)
    except (KeyError, OSError, TypeError, ValueError) as err:
        logfire.warn("Slide image descriptions skipped: {error}", error=f"{type(err).__name__}: {err}")
        return None


def _discover(root: Path, cache: DescriptionCache | None) -> Iterator[SlideAsset]:
    """The PNGs of every manifest row whose ``image_dir`` exists under ``root``, in manifest order, each folder's
    files by name. A served path claimed twice keeps its first row."""
    seen: set[str] = set()
    for row in _manifest_rows(root / MANIFEST):
        image_dir = row.get("image_dir")
        doc_id = row.get("doc_id")
        if not isinstance(image_dir, str) or not image_dir or not isinstance(doc_id, str):
            continue
        folder = root / image_dir
        try:
            files = sorted(folder.glob("*.png")) if folder.is_dir() else []
        except OSError:
            continue
        for path in files:
            served = f"{image_dir}/{path.name}"
            if served in seen or not _servable(root, served):
                continue
            seen.add(served)
            sha256 = _sha256(path) if cache is not None else ""
            yield SlideAsset(
                served_path=served,
                page=_page_number(path.name),
                doc_id=doc_id,
                module=str(row.get("module") or ""),
                doc_type=str(row.get("doc_type") or ""),
                description=(cache.get(sha256) or "") if cache is not None and sha256 else "",
                sha256=sha256,
            )


def _manifest_rows(path: Path) -> Iterator[dict[str, Any]]:
    try:
        lines = path.read_text(encoding="utf-8").splitlines() if path.is_file() else []
    except (OSError, UnicodeDecodeError):
        return
    for line in lines:
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            yield row


def is_served_path(served_path: str) -> bool:
    """Whether ``served_path`` is shaped like a path ``/api/assets/{path}`` serves: ``assets/`` then the path of a
    lowercase ``.png``, with no empty, ``.`` or ``..`` segment, backslash or NUL byte. The disk is not read
    (``_servable`` reads it): this is the check a chunk's ``image_path`` passes before a slide viewer shows it."""
    if not served_path.startswith(ASSETS_PREFIX) or not served_path.endswith(".png"):
        return False
    if "\x00" in served_path or "\\" in served_path:
        return False
    return all(segment not in ("", ".", "..") for segment in served_path.split("/"))


def _servable(root: Path, served_path: str) -> bool:
    """Whether ``/api/assets/{path}`` serves ``served_path`` (``assets/`` plus the path the asset route resolves):
    a ``.png`` file inside ``root/assets``, a symlinked ``assets/`` included (``corpus_index.resolve_asset_path``)."""
    asset_path = served_path.removeprefix(ASSETS_PREFIX)
    return asset_path != served_path and resolve_asset_path(root, asset_path) is not None


def _sha256(path: Path) -> str:
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()
    except OSError:
        return ""


def _pages(chunk: RetrievedChunk) -> range:
    """The pages a chunk covers: ``page_start..page_end``, or its ``page``, or none."""
    start = chunk.page_start if chunk.page_start is not None else chunk.page
    end = chunk.page_end if chunk.page_end is not None else start
    if start is None or end is None or end < start:
        return range(0)
    return range(start, end + 1)


def _page_order(asset: SlideAsset) -> tuple[int, int, str]:
    return (asset.page is None, asset.page or 0, asset.served_path)


__all__ = [
    "ASSETS_PREFIX",
    "MAX_SLIDES",
    "SlideAsset",
    "SlideImageIndex",
    "attach_slide_images",
    "clear_slide_image_cache",
    "is_served_path",
    "slide_image_index",
]
