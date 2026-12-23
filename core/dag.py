"""The course's ideas and which one needs which. Building it proves there are no circles and nothing points backward."""

import heapq
from collections import defaultdict
from collections.abc import Sequence

from core.domain import Concept, ConceptEdge, ConceptId


class CycleError(ValueError):
    """Raised when ConceptEdge relations form a cycle."""


class BackwardEdgeError(ValueError):
    """Raised when a ConceptEdge points backward from a later Class to an earlier Class."""


class UnknownConceptError(KeyError):
    """Raised when an edge, objective, or query references an undefined concept_id."""


class ConceptGraph:
    """Validated directed acyclic graph of Concepts and prerequisite ConceptEdges."""

    def __init__(self, concepts: Sequence[Concept], edges: Sequence[ConceptEdge]) -> None:
        self._concepts: dict[str, Concept] = {}
        for concept in concepts:
            if concept.concept_id in self._concepts:
                raise ValueError(f"Duplicate concept_id: {concept.concept_id}")
            self._concepts[concept.concept_id] = concept

        self._edges: list[ConceptEdge] = []
        self._prereqs: dict[str, set[str]] = defaultdict(set)
        self._dependents: dict[str, set[str]] = defaultdict(set)
        seen_pairs: set[tuple[str, str]] = set()
        for edge in edges:
            if edge.prerequisite_id not in self._concepts:
                raise UnknownConceptError(f"Unknown prerequisite concept: {edge.prerequisite_id}")
            if edge.dependent_id not in self._concepts:
                raise UnknownConceptError(f"Unknown dependent concept: {edge.dependent_id}")
            pair = (edge.prerequisite_id, edge.dependent_id)
            if pair in seen_pairs:
                raise ValueError(f"Duplicate ConceptEdge: {pair[0]} -> {pair[1]}")
            pre_rank = self._track_rank(self._concepts[edge.prerequisite_id].track_id)[0]
            dep_rank = self._track_rank(self._concepts[edge.dependent_id].track_id)[0]
            if pre_rank != 999 and dep_rank != 999 and pre_rank > dep_rank:
                raise BackwardEdgeError(
                    f"Backward cross-Class edge: {edge.prerequisite_id} "
                    f"({self._concepts[edge.prerequisite_id].track_id}) -> "
                    f"{edge.dependent_id} ({self._concepts[edge.dependent_id].track_id})"
                )
            seen_pairs.add(pair)
            self._edges.append(edge)
            self._prereqs[edge.dependent_id].add(edge.prerequisite_id)
            self._dependents[edge.prerequisite_id].add(edge.dependent_id)

        self._topo_order = self._compute_topological_order()
        self._topo_rank = {cid: idx for idx, cid in enumerate(self._topo_order)}

    def _compute_topological_order(self) -> list[ConceptId]:
        in_degree: dict[str, int] = {cid: len(self._prereqs[cid]) for cid in self._concepts}
        heap: list[tuple[str, str]] = [
            (self._concepts[cid].track_id, cid) for cid, deg in in_degree.items() if deg == 0
        ]
        heapq.heapify(heap)
        order: list[ConceptId] = []
        while heap:
            _, cid = heapq.heappop(heap)
            order.append(cid)
            for dep in sorted(self._dependents[cid]):
                in_degree[dep] -= 1
                if in_degree[dep] == 0:
                    heapq.heappush(heap, (self._concepts[dep].track_id, dep))
        if len(order) != len(self._concepts):
            cyclic = sorted(cid for cid, deg in in_degree.items() if deg > 0)
            raise CycleError(f"Cycle detected involving concepts: {', '.join(cyclic)}")
        return order

    def get(self, concept_id: ConceptId) -> Concept:
        if concept_id not in self._concepts:
            raise UnknownConceptError(f"Unknown concept: {concept_id}")
        return self._concepts[concept_id]

    def __contains__(self, concept_id: str) -> bool:
        return concept_id in self._concepts

    def all_concepts(self) -> list[Concept]:
        return [self._concepts[cid] for cid in self._topo_order]

    def all_edges(self) -> list[ConceptEdge]:
        return list(self._edges)

    def topological_order(self) -> list[ConceptId]:
        return list(self._topo_order)

    def direct_prerequisites(self, concept_id: ConceptId) -> list[ConceptId]:
        self.get(concept_id)
        return sorted(self._prereqs[concept_id], key=lambda cid: self._topo_rank[cid])

    @staticmethod
    def _track_rank(track_id: str) -> tuple[int, str]:
        prefix = track_id.removeprefix("track.").split("_", 1)[0]
        return (int(prefix), track_id) if prefix.isdigit() else (999, track_id)
