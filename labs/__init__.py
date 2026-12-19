"""Isolated Real-World Lab runtime ports, Trap Card stripping, and syllabus firewall facade."""

from labs.firewall import (
    assert_not_lab_filing_source,
    build_lab_guide_query,
    filter_allowed_concepts,
    is_concept_allowed_in_lab,
    select_phase2_trap_cards,
    strip_trap_cards_for_client,
)
from labs.ports import LabRepositoryPort, LabRuntimeDeps

__all__ = [
    "LabRepositoryPort",
    "LabRuntimeDeps",
    "assert_not_lab_filing_source",
    "build_lab_guide_query",
    "filter_allowed_concepts",
    "is_concept_allowed_in_lab",
    "select_phase2_trap_cards",
    "strip_trap_cards_for_client",
]
