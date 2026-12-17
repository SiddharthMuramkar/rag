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

import base64
import hashlib
import json
import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import logfire
import openai

from ragbot.llm import lithosai_client

ImageDescriber = Callable[[str, bytes], str]  # (image Chunk ID, PNG bytes) -> description
DESCRIPTION_PROMPT = (
    "Describe this course slide image so that it can be found by search. Include all visible text, "
    "labels, numbers, formulas, table contents, and what any figure shows. Plain text, no markdown."
)
# Thinking is on by default and shares max_tokens with the answer. A cut-off answer
# (finish_reason "length") is retried with the next, larger budget; it is never accepted.
MAX_TOKEN_BUDGETS = (16_384, 65_536)
ACCESS_STATUS_CODES = frozenset({401, 402, 403, 404})  # refusals that stop the whole run
VISION_TIMEOUT_SECONDS = 120.0  # per request; a hung connection fails instead of stalling the run

MANIFEST = "prepared/manifest.jsonl"
PAGE_PATTERNS = (
    re.compile(r"\.pdf-(\d{4})-\d{2}\.png$"),  # <stem>.pdf-PPPP-SS.png
    re.compile(r"-page(\d{4})\.png$"),  # <stem>-pageNNNN.png
)
PROMPT_VERSION = "1"  # bump when the description prompt changes, so cached text is not reused


class DescriptionError(RuntimeError):
    """One image could not be described. Per image: the run records it and continues."""


class VisionAccessError(RuntimeError):
    """LithosAI refused the key, the model, or the account (401, 402, 403, 404). Run level: stop."""


@dataclass(frozen=True)
class SlideImage:
    source_id: str  # the slide Source this image belongs to (the manifest's doc_id)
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
    seen: set[str] = set()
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
            served = f"{image_dir}/{path.name}"
            if served in seen:  # the image ID is the served path; two rows must not claim one PNG
                raise ValueError(f"duplicate chunk id: {served} is listed by more than one manifest row")
            seen.add(served)
            images.append(
                SlideImage(
                    source_id=row["doc_id"],
                    module=row["module"],
                    doc_type=row["doc_type"],
                    served_path=served,
                    path=path,
                    page=_page_number(path.name),
                    sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                )
            )
    return images


class DescriptionCache:
    """Image descriptions keyed by the PNG's sha256 (plus model and prompt version).

    An append-only JSON Lines file: one line per successful description, written
    as soon as it is made, so an interrupted run keeps its progress. A line that
    does not parse (for example a write cut short) is skipped, which means a miss.
    """

    def __init__(self, path: Path, model: str):
        """``model`` is the vision model the descriptions are for. It is part of the cache key."""
        self.path = path
        self._model = model
        self._entries: dict[str, str] = {}
        if path.exists():
            for line in path.read_text(encoding="utf-8").splitlines():
                try:
                    entry = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if not isinstance(entry, dict):
                    continue
                if entry.get("model") == model and entry.get("prompt_version") == PROMPT_VERSION:
                    self._entries[entry["sha256"]] = entry["description"]

    def get(self, sha256: str) -> str | None:
        return self._entries.get(sha256)

    def put(self, sha256: str, description: str) -> None:
        self._entries[sha256] = description
        self.path.parent.mkdir(parents=True, exist_ok=True)
        entry = {
            "sha256": sha256,
            "model": self._model,
            "prompt_version": PROMPT_VERSION,
            "description": description,
        }
        with self.path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry, ensure_ascii=False) + "\n")


def describe_image(client, png: bytes, *, model: str, chunk_id: str) -> str:
    """Ask the vision model ``model`` for a plain-text description of one slide PNG.

    Each request is one ``vision`` span with the image Chunk ID, the model, the budget and the
    token counts. Returns ``message.content`` only. ``reasoning_content`` is never used. Raises
    DescriptionError for a per-image failure and VisionAccessError when LithosAI refuses the key,
    the credit, or the model (the whole run must stop).
    """
    url = "data:image/png;base64," + base64.b64encode(png).decode("ascii")
    for max_tokens in MAX_TOKEN_BUDGETS:
        with logfire.span("vision", chunk_id=chunk_id, model=model, max_tokens=max_tokens) as span:
            response = _vision_request(client, url, model, max_tokens)
            _record_vision_usage(span, response.usage)
        choice = response.choices[0]
        if choice.finish_reason == "length":
            continue
        if choice.finish_reason != "stop":
            raise DescriptionError(f"finish_reason {choice.finish_reason!r}")
        content = (choice.message.content or "").strip()
        if not content:
            raise DescriptionError("empty message content")
        return content
    raise DescriptionError(f"truncated at max_tokens {MAX_TOKEN_BUDGETS[-1]}")


def _vision_request(client, url: str, model: str, max_tokens: int):
    """One chat completion with the image. Maps SDK errors to DescriptionError or VisionAccessError."""
    try:
        return client.chat.completions.create(
            model=model,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": DESCRIPTION_PROMPT},
                        {"type": "image_url", "image_url": {"url": url}},
                    ],
                }
            ],
            max_tokens=max_tokens,
        )
    except openai.APIStatusError as err:
        if err.status_code in ACCESS_STATUS_CODES:
            raise VisionAccessError(f"HTTP {err.status_code}: {err.message}") from err
        raise DescriptionError(f"HTTP {err.status_code}: {err.message}") from err
    except openai.APIError as err:
        raise DescriptionError(str(err)) from err


def _record_vision_usage(span, usage) -> None:
    if usage is None:
        return
    span.set_attributes({"input_tokens": usage.prompt_tokens, "output_tokens": usage.completion_tokens})


def make_describer(api_key: str | None, model: str) -> ImageDescriber:
    """A describer that calls LithosAI's ``model`` through its OpenAI-compatible endpoint.

    Each request has VISION_TIMEOUT_SECONDS. A stalled request fails and the run moves on,
    instead of holding the run for the SDK's 600 s default times its retries.
    """
    client = lithosai_client(api_key, timeout=VISION_TIMEOUT_SECONDS)

    def describe(chunk_id: str, png: bytes) -> str:
        return describe_image(client, png, model=model, chunk_id=chunk_id)

    return describe


def _page_number(file_name: str) -> int | None:
    for pattern in PAGE_PATTERNS:
        match = pattern.search(file_name)
        if match:
            return int(match.group(1))
    return None
