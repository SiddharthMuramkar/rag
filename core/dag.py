"""Concept DAG engine: acyclicity, topological sort, unlock gating, frontier walk, and callback checks."""

import heapq
from collections import defaultdict
from collections.abc import Mapping, Sequence

from core.domain import Concept, ConceptEdge, ConceptId, Mastery, MasteryLevel, Objective, Session

MASTERY_RANK: dict[MasteryLevel, int] = {
    "unseen": 0,
    "introduced": 1,
    "working": 2,
    "solid": 3,
}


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

    def prerequisites_of(self, concept_id: ConceptId, *, recursive: bool = True) -> list[ConceptId]:
        self.get(concept_id)
        if not recursive:
            return self.direct_prerequisites(concept_id)
        visited: set[str] = set()
        stack = list(self._prereqs[concept_id])
        while stack:
            curr = stack.pop()
            if curr in visited:
                continue
            visited.add(curr)
            stack.extend(self._prereqs[curr])
        return sorted(visited, key=lambda cid: self._topo_rank[cid])

    def dependents_of(self, concept_id: ConceptId, *, recursive: bool = False) -> list[ConceptId]:
        self.get(concept_id)
        if not recursive:
            return sorted(self._dependents[concept_id], key=lambda cid: self._topo_rank[cid])
        visited: set[str] = set()
        stack = list(self._dependents[concept_id])
        while stack:
            curr = stack.pop()
            if curr in visited:
                continue
            visited.add(curr)
            stack.extend(self._dependents[curr])
        return sorted(visited, key=lambda cid: self._topo_rank[cid])

    def is_session_unlockable(
        self,
        session: Session,
        objectives: Sequence[Objective],
        mastery_by_concept: Mapping[str, Mastery],
    ) -> tuple[bool, list[ConceptId]]:
        """Return (unlockable, missing_prereqs) requiring all external Objective prerequisites >= working."""
        session_obj_ids = set(session.objective_ids)
        session_concepts: set[str] = set()
        for obj in objectives:
            if obj.objective_id in session_obj_ids:
                for cid in obj.concept_ids:
                    self.get(cid)
                    session_concepts.add(cid)

        required_prereqs: set[str] = set()
        for cid in session_concepts:
            for prereq in self.prerequisites_of(cid, recursive=True):
                if prereq not in session_concepts:
                    required_prereqs.add(prereq)

        missing: list[ConceptId] = []
        for prereq in sorted(required_prereqs, key=lambda c: self._topo_rank[c]):
            state = mastery_by_concept.get(prereq)
            level: MasteryLevel = state.level if state is not None else "unseen"
            if MASTERY_RANK[level] < MASTERY_RANK["working"]:
                missing.append(prereq)
        return (len(missing) == 0), missing

    def find_frontier(
        self,
        target_concept_id: ConceptId,
        mastery_by_concept: Mapping[str, Mastery],
    ) -> list[ConceptId]:
        """Walk UP prerequisites to find the deepest unmastered (< working) frontier and return bottom-up path."""
        self.get(target_concept_id)
        needed: set[str] = {target_concept_id}
        stack: list[str] = list(self._prereqs[target_concept_id])
        visited: set[str] = {target_concept_id}

        while stack:
            cid = stack.pop()
            if cid in visited:
                continue
            visited.add(cid)
            state = mastery_by_concept.get(cid)
            level: MasteryLevel = state.level if state is not None else "unseen"
            if MASTERY_RANK[level] < MASTERY_RANK["working"]:
                needed.add(cid)
                stack.extend(self._prereqs[cid])

        return sorted(needed, key=lambda c: self._topo_rank[c])

    @staticmethod
    def _track_rank(track_id: str) -> tuple[int, str]:
        prefix = track_id.removeprefix("track.").split("_", 1)[0]
        return (int(prefix), track_id) if prefix.isdigit() else (999, track_id)

    def validate_session_callbacks(self, sessions: Sequence[Session]) -> list[str]:
        """Enforce §3 weave rule: every session after order 1 declares valid earlier callbacks across all tracks."""
        errors: list[str] = []
        session_pos_by_id = {s.session_id: (self._track_rank(s.track_id), s.order) for s in sessions}
        for session in sessions:
            if session.order > 1 and not session.callbacks:
                errors.append(
                    f"Session {session.session_id} (order {session.order} in {session.track_id}) "
                    "must declare at least one callback concept."
                )
            session_pos = (self._track_rank(session.track_id), session.order)
            for cb in session.callbacks:
                if cb not in self._concepts:
                    errors.append(f"Session {session.session_id} references unknown callback {cb}.")
                    continue
                concept = self._concepts[cb]
                intro_sid = concept.introduced_in_session_id
                if intro_sid and intro_sid in session_pos_by_id:
                    intro_pos = session_pos_by_id[intro_sid]
                    if intro_pos >= session_pos:
                        errors.append(
                            f"Session {session.session_id} forward callback {cb} is introduced in {intro_sid}, "
                            "which is not earlier in the curriculum."
                        )
                elif self._track_rank(concept.track_id) > session_pos[0]:
                    errors.append(
                        f"Session {session.session_id} forward callback {cb} belongs to later track {concept.track_id}."
                    )
        return errors
