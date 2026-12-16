"""Pre-test item pool generator grounded in concept-filtered retrieval (never invoked during an Attempt, §8.2)."""

from __future__ import annotations

from pathlib import Path
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import Agent

from agent.ports import ModelPort
from core.domain import (
    Concept,
    Hit,
    Item,
    ItemId,
    Objective,
    ObjectiveId,
    Query,
    SessionId,
    SourceRef,
)
from core.loader import CurriculumCatalog
from persistence.assessment_repo import AssessmentRepository
from retrieval.ports import RetrievalPort

ITEM_GEN_PROMPT_VERSION = "item_gen_v1"
_PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / f"{ITEM_GEN_PROMPT_VERSION}.md"


def load_item_gen_prompt() -> str:
    """Read the versioned pre-test item generation prompt from disk."""
    return _PROMPT_PATH.read_text(encoding="utf-8").strip()


class ItemGenerationDeps(BaseModel):
    """Typed context supplied to the offline/LLM pre-test item generator (§8.2)."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    objective: Objective
    concepts: list[Concept] = Field(min_length=1)
    hits: list[Hit] = Field(default_factory=list)
    requested_count: int = Field(default=2, ge=1, le=6)
    existing_item_ids: list[ItemId] = Field(default_factory=list)


class GeneratedItemBatch(BaseModel):
    """Structured batch of candidate Items returned by the item_generation model call."""

    model_config = ConfigDict(extra="forbid")

    items: list[Item] = Field(min_length=1)


_ITEM_GEN_AGENT: Agent[ItemGenerationDeps, GeneratedItemBatch] = Agent(
    output_type=GeneratedItemBatch,
    deps_type=ItemGenerationDeps,
    system_prompt=load_item_gen_prompt(),
)


def _hit_to_source_ref(hit: Hit) -> SourceRef:
    chunk = hit.chunk
    return SourceRef(
        chunk_id=chunk.chunk_id,
        source_id=chunk.source_id,
        source_kind=chunk.source_kind,
        locator=chunk.locator,
        title=f"{chunk.source_kind.title()} · {chunk.locator}",
    )


def _format_generation_prompt(deps: ItemGenerationDeps) -> str:
    concept_lines = "\n".join(f"- {c.concept_id} ({c.name}): {c.plain_definition}" for c in deps.concepts)
    excerpt_lines = (
        "\n".join(f"[{h.chunk.locator}] {h.chunk.text[:350]}" for h in deps.hits)
        or "(No corpus chunks returned — ground strictly in the objective and concept definitions.)"
    )
    return (
        f"Session: {deps.session_id}\n"
        f"Objective ({deps.objective.objective_id}, critical={deps.objective.critical}): {deps.objective.description}\n\n"
        f"Target Concepts:\n{concept_lines}\n\n"
        f"Retrieved Curriculum Excerpts:\n{excerpt_lines}\n\n"
        f"Generate {deps.requested_count} new unreviewed assessment items grounded in these excerpts."
    )


class ItemPoolGenerator:
    """Generates schema-validated unreviewed Items into item_pool strictly ahead of any test (§8.2)."""

    def __init__(
        self,
        *,
        catalog: CurriculumCatalog,
        retrieval: RetrievalPort,
        model_port: ModelPort,
        repo: AssessmentRepository,
    ) -> None:
        self._catalog = catalog
        self._retrieval = retrieval
        self._model_port = model_port
        self._repo = repo

    def generate_for_objective(
        self,
        *,
        session_id: SessionId,
        objective_id: ObjectiveId,
        count: int = 2,
    ) -> list[Item]:
        """Retrieve concept-filtered source chunks, generate unreviewed Items, validate, and persist to item_pool."""
        objectives = self._catalog.get_objectives(session_id)
        objective = next((o for o in objectives if o.objective_id == objective_id), None)
        if objective is None:
            raise LookupError(f"Objective {objective_id!r} not found in session {session_id!r}")

        concepts = [self._catalog.concept_graph.get(cid) for cid in objective.concept_ids]
        max_diff = max((c.difficulty for c in concepts), default=3)
        hits = self._retrieval.search(
            Query(
                text=f"{objective.description} {' '.join(c.name for c in concepts)}",
                concepts=list(objective.concept_ids),
                max_difficulty=max_diff,
                k=4,
            )
        )
        existing = self._repo.list_pool_items(objective_ids=[objective_id])
        existing_ids = {it.item_id for it in existing}

        deps = ItemGenerationDeps(
            session_id=session_id,
            objective=objective,
            concepts=concepts,
            hits=hits,
            requested_count=max(1, min(count, 6)),
            existing_item_ids=sorted(existing_ids),
        )
        result = self._model_port.run_structured(
            agent=_ITEM_GEN_AGENT,
            user_prompt=_format_generation_prompt(deps),
            deps=deps,
            call_site="item_generation",
            prompt_version=ITEM_GEN_PROMPT_VERSION,
            session_id=session_id,
        )

        default_refs: list[SourceRef] = [_hit_to_source_ref(h) for h in hits[:2]]
        known_concepts = {c.concept_id for c in self._catalog.concept_graph.all_concepts()}
        persisted: list[Item] = []

        for raw_item in result.output.items:
            item_id = raw_item.item_id
            if item_id in existing_ids:
                item_id = f"item.gen_{uuid4().hex[:10]}"
            existing_ids.add(item_id)

            valid_cids = [cid for cid in raw_item.concept_ids if cid in known_concepts] or list(objective.concept_ids)
            normalized = raw_item.model_copy(
                update={
                    "item_id": item_id,
                    "objective_id": objective.objective_id,
                    "concept_ids": valid_cids,
                    "source_refs": raw_item.source_refs or default_refs,
                    "reviewed": False,
                    "active": True,
                }
            )
            self._repo.upsert_pool_item(normalized)
            persisted.append(normalized)
        return persisted
