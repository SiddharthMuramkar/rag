"""Read-only view of the corpus for the web app: canonical module labels, slugs, asset URLs, facet
counts from ``prepared/`` and a safe lookup of ``assets/`` PNGs.
"""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import quote

from ragbot.a2ui_contract import BFF_ASSET_PREFIX
from ragbot.filters import MODULE_MAP, SOURCE_KINDS, resolve_module

# Friendly label for each canonical module slug. Keys are exactly MODULE_MAP's keys.
MODULE_LABELS: dict[str, str] = {
    "accounting": "Accounting 101",
    "statistics": "Statistics 101",
    "foundations-of-finance": "Foundations of Finance",
    "corporate-finance-online": "Corporate Finance (Online)",
    "valuation-online": "Valuation (Online)",
    "investment-philosophies": "Investment Philosophies",
    "corporate-life-cycle": "The Corporate Life Cycle",
    "corporate-finance-mba-2025": "Corporate Finance MBA 2025",
    "corporate-finance-ug-2016": "Corporate Finance UG 2016",
    "valuation-mba-2025": "Valuation MBA 2025",
    "valuation-ug-2025": "Valuation UG 2025",
    "corporate-finance-exec-2016": "Corporate Finance Exec 2016",
    "standalone-videos": "Standalone Videos",
}

_ASSETS_PREFIX = "assets/"


def canonical_module(raw: str) -> str:
    """The canonical slug for a canonical or raw module name. An unknown name is returned unchanged."""
    try:
        return resolve_module(raw)
    except ValueError:
        return raw


def module_label(slug_or_raw: str) -> str:
    """The friendly label for a module given as a slug or a raw name. Unknown input is returned unchanged."""
    return MODULE_LABELS.get(canonical_module(slug_or_raw), slug_or_raw)


def asset_url(image_path: str) -> str:
    """The BFF URL for an image path. One leading ``assets/`` is stripped; each segment is percent-encoded."""
    path = image_path[len(_ASSETS_PREFIX) :] if image_path.startswith(_ASSETS_PREFIX) else image_path
    return BFF_ASSET_PREFIX + "/".join(quote(segment, safe="") for segment in path.split("/"))


@dataclass(frozen=True)
class ModuleFacet:
    """One canonical module's Chunk counts. ``raw_modules`` are the ``module`` values its Chunks and
    manifest rows carry (``MODULE_MAP``). A module with no Chunks still has a facet, with zeros."""

    slug: str
    label: str
    slide_chunks: int
    transcript_chunks: int
    image_chunks: int
    raw_modules: tuple[str, ...]

    @property
    def total_chunks(self) -> int:
        return self.slide_chunks + self.transcript_chunks + self.image_chunks


@dataclass(frozen=True)
class CorpusIndex:
    """Read-only facets for the corpus: one ModuleFacet per canonical module, in ``MODULE_MAP`` order."""

    modules: tuple[ModuleFacet, ...]
    source_kinds: tuple[str, ...] = SOURCE_KINDS

    @property
    def total_chunks(self) -> int:
        return sum(module.total_chunks for module in self.modules)


def load_corpus_index(corpus_root: Path) -> CorpusIndex:
    """Count Chunks per canonical module under ``corpus_root``. Nothing is written.

    Slide Chunks are the rows of ``prepared/chunks.jsonl`` (raw ``source_kind`` ``slides``); transcript
    Chunks are the rows of ``prepared/transcripts/chunks.jsonl``. A row counts under its ``module``
    only. A row whose module is not in ``MODULE_MAP`` is not counted. Image chunks are the ``*.png``
    files under each ``image_dir`` of ``prepared/manifest.jsonl`` that exists under ``corpus_root``.
    A missing file or directory counts as empty. Each file is read one line at a time.
    """
    slides = _count_by_module(corpus_root / "prepared" / "chunks.jsonl")
    transcripts = _count_by_module(corpus_root / "prepared" / "transcripts" / "chunks.jsonl")
    images = _image_counts(corpus_root)
    return CorpusIndex(
        modules=tuple(
            ModuleFacet(
                slug=slug,
                label=MODULE_LABELS[slug],
                slide_chunks=slides[slug],
                transcript_chunks=transcripts[slug],
                image_chunks=images[slug],
                raw_modules=MODULE_MAP[slug],
            )
            for slug in MODULE_MAP
        ),
        source_kinds=SOURCE_KINDS,
    )


def resolve_asset_path(corpus_root: Path, asset_path: str) -> Path | None:
    """The file to serve for ``asset_path``, given relative to ``corpus_root/assets``, or None.

    None when the path is empty or holds a NUL byte; when it does not resolve to a file inside
    ``corpus_root/assets`` (``..``, an absolute path, or a symlink that points out); when its suffix
    is not a lowercase ``.png``; or when no regular file exists at that path.
    """
    if not asset_path or "\x00" in asset_path:
        return None
    assets_root = (corpus_root / "assets").resolve()
    try:
        candidate = (corpus_root / "assets" / asset_path).resolve(strict=True)
    except (OSError, RuntimeError, ValueError):
        return None
    if not candidate.is_relative_to(assets_root) or candidate.suffix != ".png" or not candidate.is_file():
        return None
    return candidate


def _read_jsonl(path: Path) -> Iterator[dict[str, Any]]:
    """Each JSON object in ``path``, read one line at a time. A missing file yields nothing."""
    if not path.is_file():
        return
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            if line.strip():
                record = json.loads(line)
                if isinstance(record, dict):
                    yield record


def _module_slug(record: Mapping[str, Any]) -> str | None:
    """The canonical slug of a row's ``module``, or None when that is not a MODULE_MAP module."""
    module = record.get("module")
    if not isinstance(module, str):
        return None
    slug = canonical_module(module)
    return slug if slug in MODULE_MAP else None


def _count_by_module(path: Path) -> Counter[str]:
    counts: Counter[str] = Counter()
    for record in _read_jsonl(path):
        slug = _module_slug(record)
        if slug is not None:
            counts[slug] += 1
    return counts


def _image_counts(corpus_root: Path) -> Counter[str]:
    """PNG files on disk under each manifest ``image_dir``, per canonical module. A directory counts once."""
    counts: Counter[str] = Counter()
    counted_dirs: set[str] = set()
    for row in _read_jsonl(corpus_root / "prepared" / "manifest.jsonl"):
        slug = _module_slug(row)
        image_dir = row.get("image_dir")
        if slug is None or not isinstance(image_dir, str) or not image_dir or image_dir in counted_dirs:
            continue
        counted_dirs.add(image_dir)
        folder = corpus_root / image_dir
        if folder.is_dir():
            counts[slug] += sum(1 for path in folder.glob("*.png") if path.is_file())
    return counts
