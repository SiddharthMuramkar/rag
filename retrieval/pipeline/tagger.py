"""Deterministic concept tagger + reviewable flat concept-to-chunk artifact (§7.3)."""

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from core.dag import ConceptGraph
from core.domain import ChunkId, ConceptId
from retrieval.adapters.local_embeddings import normalize_finance_text
from retrieval.pipeline.models import RawSegment

DEFAULT_LEXICON_PATH = Path(__file__).resolve().parents[2] / "content" / "concept_lexicon.json"


@dataclass(frozen=True)
class ConceptLexicon:
    """Loaded phrase patterns and fallback session priors from content/concept_lexicon.json."""

    concept_patterns: dict[ConceptId, tuple[str, ...]]
    source_priors: tuple[tuple[str, ConceptId], ...]


@lru_cache(maxsize=4)
def load_lexicon(path: Path = DEFAULT_LEXICON_PATH) -> ConceptLexicon:
    """Load the reviewable concept tagging lexicon from JSON."""
    payload = json.loads(path.read_text(encoding="utf-8"))
    patterns = {
        str(cid): tuple(str(p) for p in phrases) for cid, phrases in payload.get("concept_patterns", {}).items()
    }
    priors = tuple((str(pair[0]), str(pair[1])) for pair in payload.get("source_priors", []))
    return ConceptLexicon(concept_patterns=patterns, source_priors=priors)


def load_manual_overrides(tags_path: Path) -> tuple[dict[ConceptId, set[ChunkId]], dict[ConceptId, set[ChunkId]]]:
    """Read human edits (manual_add / manual_remove) from content/concept_tags.json if present."""
    if not tags_path.is_file():
        return {}, {}
    payload = json.loads(tags_path.read_text(encoding="utf-8"))
    add_map: dict[ConceptId, set[ChunkId]] = {
        cid: set(ids) for cid, ids in payload.get("manual_add", {}).items() if isinstance(ids, list)
    }
    rem_map: dict[ConceptId, set[ChunkId]] = {
        cid: set(ids) for cid, ids in payload.get("manual_remove", {}).items() if isinstance(ids, list)
    }
    return add_map, rem_map


def tag_segment(
    segment: RawSegment,
    graph: ConceptGraph,
    manual_add: dict[ConceptId, set[ChunkId]],
    manual_remove: dict[ConceptId, set[ChunkId]],
    *,
    lexicon: ConceptLexicon | None = None,
) -> list[ConceptId]:
    """Deterministically assign ConceptIds to a RawSegment, respecting human overrides."""
    lex = lexicon or load_lexicon()
    valid_ids = {c.concept_id for c in graph.all_concepts()}
    haystack = normalize_finance_text(f"{segment.title}\n{segment.locator}\n{segment.text}")

    scores: list[tuple[int, ConceptId]] = []
    for cid, patterns in lex.concept_patterns.items():
        if cid not in valid_ids:
            continue
        hits = sum(1 for phrase in patterns if phrase in haystack)
        if hits > 0:
            scores.append((hits, cid))

    scores.sort(key=lambda item: (-item[0], item[1]))
    chosen: list[ConceptId] = [cid for _, cid in scores[:4]]

    if not chosen:
        source_key = segment.source_id.lower()
        for prefix, fallback_cid in lex.source_priors:
            if prefix in source_key and fallback_cid in valid_ids:
                chosen.append(fallback_cid)
                break

    for cid, chunk_ids in manual_add.items():
        if cid in valid_ids and segment.chunk_id in chunk_ids and cid not in chosen:
            chosen.append(cid)

    chosen = [cid for cid in chosen if segment.chunk_id not in manual_remove.get(cid, set())]
    return sorted(dict.fromkeys(chosen))


def write_concept_tags_artifact(
    tags_path: Path,
    concept_to_chunks: dict[ConceptId, list[ChunkId]],
    manual_add: dict[ConceptId, set[ChunkId]],
    manual_remove: dict[ConceptId, set[ChunkId]],
) -> None:
    """Persist the human-reviewable flat concept -> chunks mapping to disk (§7.3)."""
    tags_path.parent.mkdir(parents=True, exist_ok=True)
    payload: dict[str, Any] = {
        "version": 1,
        "description": (
            "Human-reviewable concept-to-chunk mapping (§7.3). Add chunk IDs to manual_add or "
            "manual_remove and re-run `uv run python -m retrieval.cli ingest`."
        ),
        "manual_add": {cid: sorted(ids) for cid, ids in sorted(manual_add.items()) if ids},
        "manual_remove": {cid: sorted(ids) for cid, ids in sorted(manual_remove.items()) if ids},
        "concept_to_chunks": {cid: sorted(ids) for cid, ids in sorted(concept_to_chunks.items())},
    }
    tags_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
