"""Data-driven plain-English lexicon query rewriter (< 2 ms) + conditional LLM expansion helper (§7.4)."""

from __future__ import annotations

import json
import math
import re
import time
from collections import Counter
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FuturesTimeoutError
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ConceptId

RewriteTier = Literal["none", "lexicon", "llm"]

_REPO_ROOT = Path(__file__).resolve().parents[1]
_TOKEN_RE = re.compile(r"[a-z0-9&]+")
_CONTRACTIONS: tuple[tuple[str, str], ...] = (("n't", " not"), ("n’t", " not"), ("'s", " is"), ("’s", " is"))
_IRREGULAR_STEMS: dict[str, str] = {
    "paid": "pay", "owed": "owe", "owes": "owe", "sold": "sell", "spent": "spend",
    "bought": "buy", "grew": "grow", "fell": "fall", "rose": "rise", "went": "go",
    "lost": "lose", "kept": "keep", "made": "make", "assets": "asset",
    "liabilities": "liability", "revenues": "revenue", "expenses": "expense",
    "companies": "company", "businesses": "business", "taxes": "tax", "losses": "loss",
}
_STOPWORDS = frozenset(
    "a about across actually after all also always an and any are as at back bad be because "
    "become been before being between big both but by can cannot close come could count did do does "
    "doing done double down during each either even every few first for from front full get getting give go good got had "
    "has have having her here high his how i if in instead into is it its just keep know last left like "
    "long look low make many me mean might more most much must my need never new next no non nor not "
    "now of off often old on once one only open or other our out over part rather really right same second see seem "
    "several she short should show simply single small so some still such take tell than that the their them then "
    "there these they think third this those though through to too try under until up us use "
    "usually very vs want was we well were what when where whether which while who why "
    "will with would yet you your".split()
)


class QueryRewriteResult(BaseModel):
    """Result of expanding everyday learner wording into retrieval terms."""

    model_config = ConfigDict(extra="forbid")
    raw_query: str
    rewritten_query: str
    expansions: list[str] = Field(default_factory=list)
    used_llm: bool = False
    rewrite_tier: RewriteTier = "none"


@dataclass(frozen=True)
class _Snippet:
    stems: frozenset[str]
    bigrams: frozenset[str]


@dataclass(frozen=True)
class _LexiconEntry:
    entry_id: str
    concept_id: ConceptId | None
    snippets: tuple[_Snippet, ...]
    exact_phrases: tuple[str, ...]
    tech_phrases: tuple[str, ...]
    abbreviations: frozenset[str]
    anchor_stems: frozenset[str]
    head_phrases: tuple[str, ...]
    detail_phrases: tuple[str, ...]


@dataclass(frozen=True)
class _LexiconIndex:
    entries: tuple[_LexiconEntry, ...]
    by_concept: dict[ConceptId, _LexiconEntry]
    idf: dict[str, float]


def _normalize_text(text: str) -> str:
    lowered = text.strip().lower().replace("-", " ")
    for src, dst in _CONTRACTIONS:
        lowered = lowered.replace(src, dst)
    return lowered


def _stem(token: str) -> str:
    if token in _IRREGULAR_STEMS:
        return _IRREGULAR_STEMS[token]
    if len(token) <= 3 or "&" in token:
        return token
    if token.endswith("ies") and len(token) > 4:
        return token[:-3] + "y"
    for suffix, min_len in (("ment", 6), ("ing", 5), ("ed", 4)):
        if token.endswith(suffix) and len(token) > min_len:
            base = token[: -len(suffix)]
            return base[:-1] if len(base) >= 3 and base[-1] == base[-2] else base
    if token.endswith("es") and len(token) > 4 and token[-3] in {"s", "x", "z", "h"}:
        return token[:-2]
    return token[:-1] if token.endswith("s") and not token.endswith("ss") and len(token) > 3 else token


def _to_snippet(text: str) -> _Snippet:
    tokens = _TOKEN_RE.findall(_normalize_text(text))
    stems = [s for tok in tokens if len(tok) >= 2 and tok not in _STOPWORDS if (s := _stem(tok)) not in _STOPWORDS]
    return _Snippet(frozenset(stems), frozenset(f"{a} {b}" for a, b in zip(stems, stems[1:], strict=False)))


def _dedupe_new_terms(raw_norm: str, phrases: Sequence[str], *, max_terms: int = 6) -> list[str]:
    existing, added, seen = set(_TOKEN_RE.findall(raw_norm)), [], set()
    for phrase in phrases:
        for token in _TOKEN_RE.findall(_normalize_text(phrase)):
            if len(token) < 2 or token in _STOPWORDS or token in existing or token in seen:
                continue
            seen.add(token)
            added.append(token)
            if len(added) >= max_terms:
                return added
    return added


def _clean_phrases(items: Sequence[str]) -> tuple[str, ...]:
    return tuple(dict.fromkeys(_normalize_text(p) for p in items if len(_normalize_text(p)) >= 4 and " " in _normalize_text(p)))


def _build_entry(
    entry_id: str, concept_id: ConceptId | None, snippet_texts: Sequence[str], anchor_text: str,
    phrase_candidates: Sequence[str], tech_candidates: Sequence[str], abbreviations: Sequence[str],
    head_phrases: Sequence[str], detail_phrases: Sequence[str],
) -> _LexiconEntry:
    snippets = tuple(s for txt in snippet_texts if txt.strip() and (s := _to_snippet(txt)).stems)
    abbr_set = frozenset(_normalize_text(a) for a in abbreviations if 2 <= len(_normalize_text(a)) <= 6 and " " not in _normalize_text(a))
    return _LexiconEntry(
        entry_id, concept_id, snippets, _clean_phrases(phrase_candidates), _clean_phrases(tech_candidates),
        abbr_set, _to_snippet(anchor_text).stems, tuple(p for p in head_phrases if p), tuple(p for p in detail_phrases if p),
    )


@lru_cache(maxsize=1)
def _load_lexicon_index() -> _LexiconIndex:
    entries, by_concept = [], {}
    def _as_list(raw: object) -> list[str]:
        return [str(x).strip() for x in (raw if isinstance(raw, list) else []) if str(x).strip()]

    glossary_path = _REPO_ROOT / "eval" / "beginner_benchmark" / "glossary.json"
    if glossary_path.is_file():
        for item in json.loads(glossary_path.read_text(encoding="utf-8")).get("terms", []):
            term, defn, aliases = str(item.get("term", "")).strip(), str(item.get("plain_definition", "")).strip(), _as_list(item.get("aliases"))
            entries.append(_build_entry(f"glossary.{item.get('id', term)}", None, [f"{term} {' '.join(aliases)} {defn}"], f"{term} {' '.join(aliases)}", [term, *aliases], [term], aliases, [term], aliases[:2]))
    lex_path = _REPO_ROOT / "content" / "concept_lexicon.json"
    patterns_map = {k: [str(p) for p in v] for k, v in json.loads(lex_path.read_text(encoding="utf-8")).get("concept_patterns", {}).items()} if lex_path.is_file() else {}
    concepts_dir = _REPO_ROOT / "content" / "concepts"
    for path in sorted(concepts_dir.glob("track_*.json")) if concepts_dir.is_dir() else []:
        for c in json.loads(path.read_text(encoding="utf-8")).get("concepts", []):
            cid, name, defn = str(c["concept_id"]), str(c.get("name", "")).strip(), str(c.get("plain_definition", "")).strip()
            abbrs, misc = _as_list(c.get("abbreviations")), _as_list(c.get("misconceptions"))
            pats, slug = patterns_map.get(cid, []), cid.removeprefix("concept.").replace("_", " ")
            entry = _build_entry(cid, cid, [f"{name} {' '.join(abbrs)} {defn}", *misc, " ".join(pats)], f"{name} {' '.join(abbrs)}", [name, *pats], [name], abbrs, [name, slug, *abbrs[:2]], pats[:4])
            entries.append(entry)
            by_concept[cid] = entry
    df: Counter[str] = Counter(stem for e in entries for stem in frozenset().union(*(s.stems for s in e.snippets)))
    total = max(1, len(entries))
    return _LexiconIndex(tuple(entries), by_concept, {s: math.log((total + 1.0) / (f + 1.0)) + 1.0 for s, f in df.items()})


def _score_entry(entry: _LexiconEntry, q_snip: _Snippet, padded: str, idf: dict[str, float]) -> tuple[float, int, float, int, set[str]]:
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
    return best_score + 0.85 * sum((idf.get(s, 1.0) for s in entry_matched), 0.0) + 3.0 * ph, best_matches, best_weight, ph, entry_matched


def _query_is_already_technical(
    raw_tokens: set[str], q_stems: frozenset[str], padded: str, entries: Sequence[_LexiconEntry], idf: dict[str, float],
) -> bool:
    for entry in entries:
        if any(f" {p} " in padded for p in entry.tech_phrases) or bool(entry.abbreviations & raw_tokens):
            return True
        if sum(1 for s in (entry.anchor_stems & q_stems) if idf.get(s, 0.0) >= 3.0) >= 2:
            return True
    return False


def _interleave_expansions(entries: Sequence[_LexiconEntry]) -> list[str]:
    return [e.head_phrases[0] for e in entries if e.head_phrases] + [p for e in entries for p in e.head_phrases[1:]] + [p for e in entries for p in e.detail_phrases]


def _match_lexicon(norm_query: str, *, concepts: Sequence[ConceptId] = ()) -> list[str]:
    index, q_snip = _load_lexicon_index(), _to_snippet(norm_query)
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
        if ph >= 1 or (best_matches >= 2 and best_weight >= 4.4) or (len(matched) >= 2 and total_matched_weight >= 5.0) or single_anchor:
            scored.append((score, entry))
    if not scored:
        return []
    scored.sort(key=lambda item: (-item[0], item[1].entry_id))
    top_score = scored[0][0]
    if _query_is_already_technical(raw_tokens, q_snip.stems, padded, [scored[0][1]], index.idf):
        return []
    return _interleave_expansions([entry for score, entry in scored[:4] if score >= top_score * 0.60])


def _invoke_llm_with_timeout(raw: str, llm_rewriter: Callable[[str], str | None], *, timeout_s: float) -> tuple[str | None, int]:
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
    query: str, *, llm_rewriter: Callable[[str], str | None], base_result: QueryRewriteResult | None = None, timeout_s: float = 0.6,
) -> tuple[QueryRewriteResult, int]:
    """Conditionally run the LLM query expander (e.g., on below-floor miss or preview tangent)."""
    raw = query.strip()
    fallback = base_result or QueryRewriteResult(raw_query=raw, rewritten_query=raw)
    if not raw:
        return fallback, 0
    llm_terms, elapsed_ms = _invoke_llm_with_timeout(raw, llm_rewriter, timeout_s=timeout_s)
    added = _dedupe_new_terms(_normalize_text(fallback.rewritten_query), [llm_terms], max_terms=10) if llm_terms else []
    if not added:
        return fallback, elapsed_ms
    res = QueryRewriteResult(
        raw_query=raw, rewritten_query=f"{fallback.rewritten_query} {' '.join(added)}",
        expansions=[*fallback.expansions, *added], used_llm=True, rewrite_tier="llm",
    )
    return res, elapsed_ms


def rewrite_learner_query(
    query: str, *, concepts: Sequence[ConceptId] = (), llm_rewriter: Callable[[str], str | None] | None = None, timeout_s: float = 0.6,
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
    new_terms = _dedupe_new_terms(norm, matched_phrases)
    if not new_terms:
        return QueryRewriteResult(raw_query=raw, rewritten_query=raw)
    return QueryRewriteResult(
        raw_query=raw, rewritten_query=f"{raw} {' '.join(new_terms)}",
        expansions=new_terms, used_llm=used_llm, rewrite_tier=rewrite_tier,
    )
