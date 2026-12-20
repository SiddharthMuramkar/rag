"""Stage 3 (Enrich): attach concept tags, prerequisites, difficulty, and embedding text (§7.2, §7.3)."""

from collections import defaultdict
from collections.abc import Sequence
from pathlib import Path

from core.dag import ConceptGraph
from core.domain import Chunk, ChunkId, ConceptId
from retrieval.pipeline.models import PipelineDropError, RawSegment, SkippedItem, StageReport
from retrieval.pipeline.tagger import load_manual_overrides, tag_segment, write_concept_tags_artifact

_TRACK_DIFFICULTY_FLOOR: dict[str, int] = {
    "track.1_accounting": 1,
    "track.2_statistics": 1,
    "track.3_foundations": 1,
    "track.4_corporate_finance": 2,
    "track.5_valuation": 3,
    "track.6_investment_philosophies": 3,
    "track.7_corporate_life_cycle": 4,
}


def _compute_difficulty(segment: RawSegment, concept_ids: Sequence[ConceptId], graph: ConceptGraph) -> int:
    concept_diffs = [graph.get(cid).difficulty for cid in concept_ids]
    base = min(concept_diffs)
    # Keep introductory Track 1/3 material accessible to beginners; advanced tracks raise floor gently,
    # unless the segment's primary home-track concept itself has a lower difficulty.
    track_floor = _TRACK_DIFFICULTY_FLOOR.get(segment.track_id, 1)
    if segment.default_concept_ids:
        try:
            primary = graph.get(segment.default_concept_ids[0])
        except KeyError:
            primary = None
        if primary is not None and primary.track_id == segment.track_id:
            track_floor = min(track_floor, primary.difficulty)
    if segment.source_kind == "post":
        base = min(5, base + 1)
    return max(1, min(5, max(base, track_floor)))


def _build_embedding_text(segment: RawSegment, concept_ids: Sequence[ConceptId], graph: ConceptGraph) -> str:
    concept_names = ", ".join(graph.get(cid).name for cid in concept_ids)
    return f"Concepts: {concept_names}\nTitle: {segment.title}\nLocator: {segment.locator}\n\n{segment.text}"


def enrich_segments(
    segments: Sequence[RawSegment],
    graph: ConceptGraph,
    out_dir: Path,
    concept_tags_path: Path,
) -> tuple[list[Chunk], StageReport]:
    """Attach Chunk metadata, write 03_enriched.jsonl, and update reviewable concept_tags.json."""
    manual_add, manual_remove = load_manual_overrides(concept_tags_path)
    chunks: list[Chunk] = []
    skipped: list[SkippedItem] = []
    concept_to_chunks: dict[ConceptId, list[ChunkId]] = defaultdict(list)

    valid_concepts = {c.concept_id for c in graph.all_concepts()}
    for segment in segments:
        concept_ids = tag_segment(segment, graph, manual_add, manual_remove)
        if segment.source_kind in {"slide", "lecture"} and segment.default_concept_ids:
            primary_cid = segment.default_concept_ids[0]
            if (
                primary_cid in valid_concepts
                and primary_cid not in concept_ids
                and segment.chunk_id not in manual_remove.get(primary_cid, set())
            ):
                concept_ids = sorted([*concept_ids, primary_cid])
        if not concept_ids and segment.default_concept_ids:
            fallback = [
                cid
                for cid in segment.default_concept_ids
                if cid in valid_concepts and segment.chunk_id not in manual_remove.get(cid, set())
            ]
            concept_ids = sorted(dict.fromkeys(fallback[:2]))
        if not concept_ids:
            skipped.append(SkippedItem(item_ref=segment.chunk_id, reason="no_matching_dag_concept"))
            continue

        prereq_set: set[ConceptId] = set()
        for cid in concept_ids:
            prereq_set.update(graph.prerequisites_of(cid, recursive=False))
        prereqs = sorted(prereq_set - set(concept_ids))
        difficulty = _compute_difficulty(segment, concept_ids, graph)
        text_for_embedding = _build_embedding_text(segment, concept_ids, graph)

        chunk = Chunk(
            chunk_id=segment.chunk_id,
            source_id=segment.source_id,
            source_kind=segment.source_kind,
            track_id=segment.track_id,
            module_id=segment.module_id,
            session_id=segment.session_id,
            session_ids=list(segment.session_ids),
            concept_ids=concept_ids,
            locator=segment.locator,
            prerequisites=prereqs,
            difficulty=difficulty,
            pedagogical_rung=segment.pedagogical_rung,
            text=segment.text,
            text_for_embedding=text_for_embedding,
        )
        chunks.append(chunk)
        for cid in concept_ids:
            concept_to_chunks[cid].append(chunk.chunk_id)

    if len(chunks) + len(skipped) != len(segments):
        raise PipelineDropError(
            f"Enrich accounting mismatch: in={len(segments)} out={len(chunks)} skipped={len(skipped)}"
        )
    if not chunks:
        raise PipelineDropError("Enrich produced 0 chunks.")

    out_dir.mkdir(parents=True, exist_ok=True)
    artifact = out_dir / "03_enriched.jsonl"
    artifact.write_text("\n".join(c.model_dump_json() for c in chunks) + "\n", encoding="utf-8")

    # Ensure every DAG concept appears as a key in concept_tags.json so gaps are immediately visible.
    full_map: dict[ConceptId, list[ChunkId]] = {
        c.concept_id: concept_to_chunks.get(c.concept_id, []) for c in graph.all_concepts()
    }
    write_concept_tags_artifact(concept_tags_path, full_map, manual_add, manual_remove)

    report = StageReport(
        stage="enrich",
        in_count=len(segments),
        out_count=len(chunks),
        skipped_count=len(skipped),
        skipped=skipped,
        artifact_path=str(artifact),
    )
    (out_dir / "03_enriched.stats.json").write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return chunks, report
