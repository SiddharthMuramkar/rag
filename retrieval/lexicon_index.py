"""Deterministic data-driven plain-English lexicon index and tokenizer for query rewriting (§7.4)."""

from __future__ import annotations

import json
import math
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from core.domain import ConceptId

_REPO_ROOT = Path(__file__).resolve().parents[1]
_CONTRACTIONS: tuple[tuple[str, str], ...] = (("n't", " not"), ("n’t", " not"), ("'s", " is"), ("’s", " is"))
_IRREGULAR_STEMS: dict[str, str] = {
    "paid": "pay",
    "owed": "owe",
    "owes": "owe",
    "sold": "sell",
    "spent": "spend",
    "bought": "buy",
    "grew": "grow",
    "fell": "fall",
    "rose": "rise",
    "went": "go",
    "lost": "lose",
    "kept": "keep",
    "made": "make",
    "assets": "asset",
    "liabilities": "liability",
    "revenues": "revenue",
    "expenses": "expense",
    "companies": "company",
    "businesses": "business",
    "taxes": "tax",
    "losses": "loss",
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


def _to_snippet(text: str, tokenize: Callable[[str], list[str]]) -> _Snippet:
    tokens = tokenize(_normalize_text(text))
    stems = [s for tok in tokens if len(tok) >= 2 and tok not in _STOPWORDS if (s := _stem(tok)) not in _STOPWORDS]
    return _Snippet(frozenset(stems), frozenset(f"{a} {b}" for a, b in zip(stems, stems[1:], strict=False)))


def _dedupe_new_terms(
    raw_norm: str,
    phrases: Sequence[str],
    *,
    tokenize: Callable[[str], list[str]],
    max_terms: int = 6,
) -> list[str]:
    existing, added, seen = set(tokenize(raw_norm)), [], set()
    for phrase in phrases:
        for token in tokenize(_normalize_text(phrase)):
            if len(token) < 2 or token in _STOPWORDS or token in existing or token in seen:
                continue
            seen.add(token)
            added.append(token)
            if len(added) >= max_terms:
                return added
    return added


def _clean_phrases(items: Sequence[str]) -> tuple[str, ...]:
    return tuple(
        dict.fromkeys(_normalize_text(p) for p in items if len(_normalize_text(p)) >= 4 and " " in _normalize_text(p))
    )


def _build_entry(
    entry_id: str,
    concept_id: ConceptId | None,
    snippet_texts: Sequence[str],
    anchor_text: str,
    phrase_candidates: Sequence[str],
    tech_candidates: Sequence[str],
    abbreviations: Sequence[str],
    head_phrases: Sequence[str],
    detail_phrases: Sequence[str],
    tokenize: Callable[[str], list[str]],
) -> _LexiconEntry:
    snippets = tuple(s for txt in snippet_texts if txt.strip() and (s := _to_snippet(txt, tokenize)).stems)
    abbr_set = frozenset(
        _normalize_text(a) for a in abbreviations if 2 <= len(_normalize_text(a)) <= 6 and " " not in _normalize_text(a)
    )
    return _LexiconEntry(
        entry_id,
        concept_id,
        snippets,
        _clean_phrases(phrase_candidates),
        _clean_phrases(tech_candidates),
        abbr_set,
        _to_snippet(anchor_text, tokenize).stems,
        tuple(p for p in head_phrases if p),
        tuple(p for p in detail_phrases if p),
    )


@lru_cache(maxsize=1)
def _load_lexicon_index(tokenize: Callable[[str], list[str]]) -> _LexiconIndex:
    entries, by_concept = [], {}

    def _as_list(raw: object) -> list[str]:
        return [str(x).strip() for x in (raw if isinstance(raw, list) else []) if str(x).strip()]

    glossary_path = _REPO_ROOT / "eval" / "beginner_benchmark" / "glossary.json"
    if glossary_path.is_file():
        for item in json.loads(glossary_path.read_text(encoding="utf-8")).get("terms", []):
            term, defn, aliases = (
                str(item.get("term", "")).strip(),
                str(item.get("plain_definition", "")).strip(),
                _as_list(item.get("aliases")),
            )
            entries.append(
                _build_entry(
                    f"glossary.{item.get('id', term)}",
                    None,
                    [f"{term} {' '.join(aliases)} {defn}"],
                    f"{term} {' '.join(aliases)}",
                    [term, *aliases],
                    [term],
                    aliases,
                    [term],
                    aliases[:2],
                    tokenize,
                )
            )
    lex_path = _REPO_ROOT / "content" / "concept_lexicon.json"
    patterns_map = (
        {
            k: [str(p) for p in v]
            for k, v in json.loads(lex_path.read_text(encoding="utf-8")).get("concept_patterns", {}).items()
        }
        if lex_path.is_file()
        else {}
    )
    concepts_dir = _REPO_ROOT / "content" / "concepts"
    for path in sorted(concepts_dir.glob("track_*.json")) if concepts_dir.is_dir() else []:
        for c in json.loads(path.read_text(encoding="utf-8")).get("concepts", []):
            cid, name, defn = (
                str(c["concept_id"]),
                str(c.get("name", "")).strip(),
                str(c.get("plain_definition", "")).strip(),
            )
            abbrs, misc = _as_list(c.get("abbreviations")), _as_list(c.get("misconceptions"))
            pats, slug = patterns_map.get(cid, []), cid.removeprefix("concept.").replace("_", " ")
            entry = _build_entry(
                cid,
                cid,
                [f"{name} {' '.join(abbrs)} {defn}", *misc, " ".join(pats)],
                f"{name} {' '.join(abbrs)}",
                [name, *pats],
                [name],
                abbrs,
                [name, slug, *abbrs[:2]],
                pats[:4],
                tokenize,
            )
            entries.append(entry)
            by_concept[cid] = entry
    df: Counter[str] = Counter(stem for e in entries for stem in frozenset().union(*(s.stems for s in e.snippets)))
    total = max(1, len(entries))
    return _LexiconIndex(
        tuple(entries), by_concept, {s: math.log((total + 1.0) / (f + 1.0)) + 1.0 for s, f in df.items()}
    )
