"""Deterministic Trap Card isolation, Lab syllabus firewall, and filing-ingestion guards."""

from __future__ import annotations

from collections.abc import Sequence

from core.domain import (
    ConceptId,
    LabClientView,
    LabDefinition,
    Query,
    TickerSymbol,
    TrapCard,
)

_FORBIDDEN_VECTOR_SOURCE_TOKENS: tuple[str, ...] = (
    "real_world_lab_library",
    "postclass",
)


def strip_trap_cards_for_client(lab: LabDefinition) -> LabClientView:
    """Return client-safe Lab metadata guaranteed never to serialize server-only Trap Cards."""
    return lab.to_client_view()


def select_phase2_trap_cards(
    lab: LabDefinition,
    *,
    anchor_ticker: TickerSymbol,
    peer_ticker: TickerSymbol,
) -> list[TrapCard]:
    """Select only the Trap Cards matching the active (anchor, peer) company pair for Phase 2 defense."""
    return [
        card
        for card in lab.trap_cards
        if card.ticker == anchor_ticker and (card.peer_ticker is None or card.peer_ticker == peer_ticker)
    ]


def is_concept_allowed_in_lab(lab: LabDefinition, concept_id: ConceptId) -> bool:
    """Return True only when a concept falls inside the Lab's authored syllabus firewall."""
    return concept_id in lab.allowed_concept_ids


def filter_allowed_concepts(lab: LabDefinition, concept_ids: Sequence[ConceptId]) -> list[ConceptId]:
    """Filter a list of concepts to the Lab's allowed syllabus concepts while preserving order."""
    allowed = set(lab.allowed_concept_ids)
    return [cid for cid in concept_ids if cid in allowed]


def build_lab_guide_query(
    lab: LabDefinition,
    *,
    text: str,
    concept_ids: Sequence[ConceptId] | None = None,
    k: int = 4,
) -> Query:
    """Construct a lab_guide retrieval Query strictly bounded to the Lab's allowed syllabus concepts."""
    if concept_ids is None:
        scoped_concepts = list(lab.allowed_concept_ids)
    else:
        allowed = set(lab.allowed_concept_ids)
        disallowed = [cid for cid in concept_ids if cid not in allowed]
        if disallowed:
            raise ValueError(f"Requested concepts outside lab {lab.lab_id} syllabus firewall: {disallowed}")
        scoped_concepts = list(concept_ids) or list(lab.allowed_concept_ids)
    return Query(
        text=text,
        concepts=scoped_concepts,
        tracks=[lab.track_id],
        source_kinds=["lab_guide"],
        k=k,
    )


def assert_not_lab_filing_source(source_path: str) -> None:
    """Block Core-8 Real-World Lab filing libraries and postclass tests from ever entering vector ingestion."""
    lowered = source_path.lower()
    for token in _FORBIDDEN_VECTOR_SOURCE_TOKENS:
        if token in lowered:
            raise ValueError(f"Forbidden vector ingestion source path {source_path!r} (matched {token!r})")
