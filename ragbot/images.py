"""Slide images: which PNGs are in scope and how each one is identified.

Scope is the prepared manifest. Only PNGs inside a manifest row's ``image_dir``
are slide images. PNGs in no manifest row (duplicates of skipped docs, or the
excluded legacy slides) are not described or indexed.

A slide image's ID is its served path, relative to the corpus root (for example
``assets/<module>/<folder>/<stem>_assets/<file>.png``). It comes from the manifest
and the file name, never from the content, so it stays the same when the image
changes. The content hash (sha256 of the PNG bytes) drives the description cache.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

MANIFEST = "prepared/manifest.jsonl"
PAGE_PATTERNS = (
    re.compile(r"\.pdf-(\d{4})-\d{2}\.png$"),  # <stem>.pdf-PPPP-SS.png
    re.compile(r"-page(\d{4})\.png$"),  # <stem>-pageNNNN.png
)


@dataclass(frozen=True)
class SlideImage:
    doc_id: str  # the slide document this image belongs to (the Source)
    module: str
    doc_type: str
    served_path: str  # relative to the corpus root; also the stable image ID
    path: Path  # absolute location on disk
    page: int | None
    sha256: str  # of the PNG bytes


def discover_slide_images(corpus_root: Path) -> list[SlideImage]:
    """Every PNG in a manifest image_dir, in manifest order. Read-only."""
    manifest = corpus_root / MANIFEST
    if not manifest.exists():
        return []
    images: list[SlideImage] = []
    for line in manifest.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        image_dir = row.get("image_dir")
        if not image_dir:
            continue
        folder = corpus_root / image_dir
        if not folder.is_dir():
            raise ValueError(f"manifest image_dir is missing on disk: {image_dir}")
        for path in sorted(folder.glob("*.png")):
            images.append(
                SlideImage(
                    doc_id=row["doc_id"],
                    module=row["module"],
                    doc_type=row["doc_type"],
                    served_path=f"{image_dir}/{path.name}",
                    path=path,
                    page=_page_number(path.name),
                    sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                )
            )
    return images


def _page_number(file_name: str) -> int | None:
    for pattern in PAGE_PATTERNS:
        match = pattern.search(file_name)
        if match:
            return int(match.group(1))
    return None
