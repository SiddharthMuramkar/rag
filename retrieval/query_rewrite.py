"""Data-driven plain-English lexicon query rewriter (< 2 ms) + conditional LLM expansion helper (§7.4)."""

from __future__ import annotations

import math
import re
import time
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FuturesTimeoutError
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ConceptId
from retrieval.lexicon_index import (
    _dedupe_new_terms,
    _LexiconEntry,
    _load_lexicon_index,
    _normalize_text,
    _Snippet,
    _to_snippet,
)

RewriteTier = Literal["none", "lexicon", "llm"]
_TOKEN_RE = re.compile(r"[a-z0-9&]+")


class QueryRewriteResult(BaseModel):
    """Result of expanding everyday learner wording into retrieval terms."""

    model_config = ConfigDict(extra="forbid")
    raw_query: str
    rewritten_query: str
    expansions: list[str] = Field(default_factory=list)
    used_llm: bool = False
    rewrite_tier: RewriteTier = "none"


def _score_entry(
    entry: _LexiconEntry, q_snip: _Snippet, padded: str, idf: dict[str, float]
) -> tuple[float, int, float, int, set[str]]:
    ph = sum(1 for phrase in entry.exact_phrases if f" {phrase} " in padded)
    best_score, best_matches, best_weight = 0.0, 0, 0.0
    entry_matched: set[str] = set()
    for snip in entry.snippets:
        matched = q_snip.stems & snip.stems
        if not matched:
            continue
        entry_matched.update(matched)
        weight = sum(idf.get(s, 1.0) for s in matched)
        cand = (weight + 1.4 * len(q_snip.bigrams & snip.bigrams)) / math.sqrt(max(10.0, float(len(snip.stems))) / 14.0)
        if cand > best_score:
            best_score, best_matches, best_weight = cand, len(matched), weight
    return (
        best_score + 0.85 * sum((idf.get(s, 1.0) for s in entry_matched), 0.0) + 3.0 * ph,
        best_matches,
        best_weight,
        ph,
        entry_matched,
    )


def _query_is_already_technical(
    raw_tokens: set[str],
    q_stems: frozenset[str],
    padded: str,
    entries: Sequence[_LexiconEntry],
    idf: dict[str, float],
) -> bool:
    for entry in entries:
        if any(f" {p} " in padded for p in entry.tech_phrases) or bool(entry.abbreviations & raw_tokens):
            return True
        if sum(1 for s in (entry.anchor_stems & q_stems) if idf.get(s, 0.0) >= 3.0) >= 2:
            return True
    return False


def _interleave_expansions(entries: Sequence[_LexiconEntry]) -> list[str]:
    return (
        [e.head_phrases[0] for e in entries if e.head_phrases]
        + [p for e in entries for p in e.head_phrases[1:]]
        + [p for e in entries for p in e.detail_phrases]
    )


def _match_lexicon(norm_query: str, *, concepts: Sequence[ConceptId] = ()) -> list[str]:
    index, q_snip = _load_lexicon_index(_TOKEN_RE.findall), _to_snippet(norm_query, _TOKEN_RE.findall)
    if not q_snip.stems:
        return []
    raw_tokens, padded = set(_TOKEN_RE.findall(norm_query)), f" {norm_query} "

    if concepts:
        scoped = [index.by_concept[cid] for cid in concepts if cid in index.by_concept]
        if scoped and _query_is_already_technical(raw_tokens, q_snip.stems, padded, scoped, index.idf):
            return []
        scoped_scored = [
            (score, entry)
            for entry in scoped
            for score, _, _, ph, matched in (_score_entry(entry, q_snip, padded, index.idf),)
            if ph >= 1 or (matched and max(index.idf.get(s, 0.0) for s in matched) >= 1.8)
        ]
        if scoped_scored:
            scoped_scored.sort(key=lambda item: (-item[0], item[1].entry_id))
            top = scoped_scored[0][0]
            return _interleave_expansions([e for s, e in scoped_scored[:2] if s >= top * 0.65])

    scored: list[tuple[float, _LexiconEntry]] = []
    for entry in index.entries:
        score, best_matches, best_weight, ph, matched = _score_entry(entry, q_snip, padded, index.idf)
        if not matched and ph == 0:
            continue
        anchor_hit = q_snip.stems & entry.anchor_stems
        single_anchor = len(anchor_hit) == 1 and index.idf.get(next(iter(anchor_hit)), 0.0) >= 4.1
        total_matched_weight = sum(index.idf.get(s, 1.0) for s in matched)
        if (
            ph >= 1
            or (best_matches >= 2 and best_weight >= 4.4)
            or (len(matched) >= 2 and total_matched_weight >= 5.0)
            or single_anchor
        ):
            scored.append((score, entry))
    if not scored:
        return []
    scored.sort(key=lambda item: (-item[0], item[1].entry_id))
    top_score = scored[0][0]
    if _query_is_already_technical(raw_tokens, q_snip.stems, padded, [scored[0][1]], index.idf):
        return []
    return _interleave_expansions([entry for score, entry in scored[:4] if score >= top_score * 0.60])


def _invoke_llm_with_timeout(
    raw: str, llm_rewriter: Callable[[str], str | None], *, timeout_s: float
) -> tuple[str | None, int]:
    t0, pool = time.perf_counter(), ThreadPoolExecutor(max_workers=1)
    future = pool.submit(llm_rewriter, raw)
    try:
        llm_terms = future.result(timeout=timeout_s)
        ms = max(0, int((time.perf_counter() - t0) * 1000))
        return (llm_terms.strip(), ms) if isinstance(llm_terms, str) and llm_terms.strip() else (None, ms)
    except (FuturesTimeoutError, Exception):
        future.cancel()
        return None, max(0, int((time.perf_counter() - t0) * 1000))
    finally:
        pool.shutdown(wait=False, cancel_futures=True)


def expand_query_with_llm(
    query: str,
    *,
    llm_rewriter: Callable[[str], str | None],
    base_result: QueryRewriteResult | None = None,
    timeout_s: float = 0.6,
) -> tuple[QueryRewriteResult, int]:
    """Conditionally run the LLM query expander (e.g., on below-floor miss or preview tangent)."""
    raw = query.strip()
    fallback = base_result or QueryRewriteResult(raw_query=raw, rewritten_query=raw)
    if not raw:
        return fallback, 0
    llm_terms, elapsed_ms = _invoke_llm_with_timeout(raw, llm_rewriter, timeout_s=timeout_s)
    added = (
        _dedupe_new_terms(
            _normalize_text(fallback.rewritten_query), [llm_terms], tokenize=_TOKEN_RE.findall, max_terms=10
        )
        if llm_terms
        else []
    )
    if not added:
        return fallback, elapsed_ms
    res = QueryRewriteResult(
        raw_query=raw,
        rewritten_query=f"{fallback.rewritten_query} {' '.join(added)}",
        expansions=[*fallback.expansions, *added],
        used_llm=True,
        rewrite_tier="llm",
    )
    return res, elapsed_ms


def rewrite_learner_query(
    query: str,
    *,
    concepts: Sequence[ConceptId] = (),
    llm_rewriter: Callable[[str], str | None] | None = None,
    timeout_s: float = 0.6,
) -> QueryRewriteResult:
    """Expand everyday learner phrasing via deterministic plain-English lexicon (and optional LLM fallback)."""
    raw = query.strip()
    if not raw:
        return QueryRewriteResult(raw_query=raw, rewritten_query=raw)
    norm = _normalize_text(raw)
    matched_phrases = _match_lexicon(norm, concepts=concepts)
    used_llm = False
    rewrite_tier: Literal["none", "lexicon", "llm"] = "lexicon" if matched_phrases else "none"
    if llm_rewriter is not None and not matched_phrases:
        llm_terms, _ = _invoke_llm_with_timeout(raw, llm_rewriter, timeout_s=timeout_s)
        if llm_terms:
            matched_phrases.append(llm_terms)
            used_llm, rewrite_tier = True, "llm"
    new_terms = _dedupe_new_terms(norm, matched_phrases, tokenize=_TOKEN_RE.findall)
    if not new_terms:
        return QueryRewriteResult(raw_query=raw, rewritten_query=raw)
    return QueryRewriteResult(
        raw_query=raw,
        rewritten_query=f"{raw} {' '.join(new_terms)}",
        expansions=new_terms,
        used_llm=used_llm,
        rewrite_tier=rewrite_tier,
    )
