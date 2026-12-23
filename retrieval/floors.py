"""Relevance floors, calibrated separately for each ranking backend because their scores mean different things.

A hit below the relevance floor is dropped. A best hit below the widen floor makes the cascade look
beyond the current lesson.

- Hash vectors with the lexical reranker: `retrieval.cli eval --sweep-floor`, memory adapters.
- Pinecone reranker: `retrieval.cli eval --live --sweep-floor` (eval/tier2_calibration.json).
- Local index: 0.255 lies in the gap between the best out-of-course case of `retrieval.cli eval` (0.253) and the
  weakest real one (0.274). When in doubt it lets a passage through: the tutor can ignore one that does not fit,
  while an empty answer helps nobody. Both numbers move a little when lessons are rewritten, because a lesson's own
  words help to find it.
"""

from __future__ import annotations

DEFAULT_RELEVANCE_FLOOR = 0.12
DEFAULT_CASCADE_WIDEN_FLOOR = 0.16
NEURAL_RELEVANCE_FLOOR = 0.15
NEURAL_CASCADE_WIDEN_FLOOR = 0.35
LOCAL_RELEVANCE_FLOOR = 0.255
LOCAL_CASCADE_WIDEN_FLOOR = 0.36

LOCAL_MODEL_ID = "local:everyday-words"


def default_floors(reranker_model_id: str) -> tuple[float, float]:
    """Return (relevance floor, widen floor) for the backend that produced the scores."""
    if reranker_model_id == LOCAL_MODEL_ID:
        return LOCAL_RELEVANCE_FLOOR, LOCAL_CASCADE_WIDEN_FLOOR
    if reranker_model_id.startswith("pinecone:"):
        return NEURAL_RELEVANCE_FLOOR, NEURAL_CASCADE_WIDEN_FLOOR
    return DEFAULT_RELEVANCE_FLOOR, DEFAULT_CASCADE_WIDEN_FLOOR
