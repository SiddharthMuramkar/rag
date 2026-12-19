"""Loader and catalog validator for authored baseline item_pool seed files (§8.1, §8.2)."""

from __future__ import annotations

import json
from pathlib import Path

from pydantic import TypeAdapter

from core.domain import BeatId, ConceptId, Item, ItemId, ObjectiveId
from core.loader import CurriculumCatalog

DEFAULT_ITEMS_DIR = Path(__file__).resolve().parent.parent / "content" / "items"
_ITEMS_ADAPTER: TypeAdapter[list[Item]] = TypeAdapter(list[Item])


def _validate_item_against_catalog(
    item: Item,
    *,
    objective_to_beats: dict[ObjectiveId, set[BeatId]],
    v2_objectives: set[ObjectiveId],
    known_concepts: set[ConceptId],
) -> None:
    if item.objective_id not in objective_to_beats:
        raise ValueError(f"Item {item.item_id!r} references unknown objective_id {item.objective_id!r}")
    valid_beats = objective_to_beats[item.objective_id]
    is_v2_ladder = item.objective_id in v2_objectives

    for cid in item.concept_ids:
        if cid not in known_concepts:
            raise ValueError(f"Item {item.item_id!r} references unknown concept_id {cid!r}")

    if item.item_type == "multiple_choice":
        for d in item.distractors:
            if d.remediation_concept_id not in known_concepts:
                raise ValueError(
                    f"Item {item.item_id!r} distractor {d.option_id!r} unknown concept {d.remediation_concept_id!r}"
                )
            if not is_v2_ladder and d.remediation_beat_id and d.remediation_beat_id not in valid_beats:
                raise ValueError(
                    f"Item {item.item_id!r} distractor {d.option_id!r} unknown beat {d.remediation_beat_id!r}"
                )
    else:
        if item.remediation_concept_id not in known_concepts:
            raise ValueError(
                f"Item {item.item_id!r} references unknown remediation_concept_id {item.remediation_concept_id!r}"
            )
        beat_id = getattr(item, "remediation_beat_id", None)
        if not is_v2_ladder and beat_id and beat_id not in valid_beats:
            raise ValueError(f"Item {item.item_id!r} references unknown remediation_beat_id {beat_id!r}")


def load_seed_items(
    catalog: CurriculumCatalog,
    items_dir: Path | None = None,
) -> list[Item]:
    """Read and validate all baseline assessment items under content/items/*.json against CurriculumCatalog."""
    directory = items_dir or DEFAULT_ITEMS_DIR
    if not directory.is_dir():
        return []

    known_concepts = {c.concept_id for c in catalog.concept_graph.all_concepts()}
    objective_to_beats: dict[ObjectiveId, set[BeatId]] = {}
    v2_objectives: set[ObjectiveId] = set()
    for session in catalog.sessions:
        lesson = catalog.get_lesson(session.session_id)
        # v2_ladder lessons replace legacy beats with rungs and remediate by concept_id; keep frozen beat IDs valid.
        beat_ids = {b.beat_id for b in lesson.beats}
        for obj in catalog.get_objectives(session.session_id):
            objective_to_beats[obj.objective_id] = beat_ids
            if lesson.pedagogy_version == "v2_ladder":
                v2_objectives.add(obj.objective_id)

    seen_ids: set[ItemId] = set()
    loaded: list[Item] = []
    for path in sorted(directory.glob("*.json")):
        raw = json.loads(path.read_text(encoding="utf-8"))
        raw_items = raw["items"] if isinstance(raw, dict) and "items" in raw else raw
        parsed = _ITEMS_ADAPTER.validate_python(raw_items)
        for item in parsed:
            if item.item_id in seen_ids:
                raise ValueError(f"Duplicate item_id {item.item_id!r} in {path.name}")
            _validate_item_against_catalog(
                item,
                objective_to_beats=objective_to_beats,
                v2_objectives=v2_objectives,
                known_concepts=known_concepts,
            )
            seen_ids.add(item.item_id)
            loaded.append(item)
    return loaded
