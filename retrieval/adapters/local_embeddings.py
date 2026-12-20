"""Deterministic offline embedding adapter using finance-aware tokenization and signed feature hashing."""

import hashlib
import math
import re
from collections import Counter
from collections.abc import Sequence

from retrieval.ports import SparseVector

_TOKEN_RE = re.compile(r"[a-z0-9]+")

_STOPWORDS = frozenset(
    "a about after an and any are as at be because been before being but by can could did do does doing done during "
    "for from get got had has have having her here his how if in is it its just me "
    "my of on or our set she should so some still take than that the "
    "their them then there these they this those to too until us very was we were "
    "what when where which while who why will with would you your".split()
)

# Normalize Damodaran-specific spellings and high-signal finance abbreviations.
_CANONICAL_REPLACEMENTS: tuple[tuple[str, str], ...] = (
    ("riskfree", "risk free"),
    ("risk-free", "risk free"),
    ("cashflow", "cash flow"),
    ("cash-flow", "cash flow"),
    ("after-tax", "after tax"),
    ("pre-tax", "pre tax"),
    ("t-bond", "treasury bond"),
    ("t-bill", "treasury bill"),
    ("tbond", "treasury bond"),
    ("tbill", "treasury bill"),
    ("non-cash", "non cash"),
    ("capex", "capital expenditure capex"),
    ("wacc", "wacc weighted average cost capital"),
    ("erp", "erp equity risk premium"),
    ("crp", "crp country risk premium"),
    ("ebitda", "ebitda operating income depreciation amortization"),
    ("roic", "roic return invested capital"),
    ("roe", "roe return equity"),
    ("fcff", "fcff free cash flow firm"),
    ("fcfe", "fcfe free cash flow equity"),
    ("cogs", "cogs cost goods sold"),
    ("r&d", "research development rd"),
    ("d&a", "depreciation amortization"),
)


def normalize_finance_text(text: str) -> str:
    """Lowercase and normalize Damodaran finance terminology before tokenization."""
    cleaned = text.lower()
    for src, dst in _CANONICAL_REPLACEMENTS:
        cleaned = cleaned.replace(src, dst)
    return cleaned


def tokenize_finance_text(text: str) -> list[str]:
    """Return meaningful lowercase tokens for finance text, stripping common stopwords."""
    normalized = normalize_finance_text(text)
    return [tok for tok in _TOKEN_RE.findall(normalized) if len(tok) >= 2 and tok not in _STOPWORDS]


def _hash_bucket(feature: str, dim: int) -> tuple[int, float]:
    digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
    raw = int.from_bytes(digest, "big")
    bucket = raw % dim
    sign = 1.0 if ((raw >> 63) & 1) == 0 else -1.0
    return bucket, sign


class LocalHashEmbeddings:
    """Deterministic zero-network embedding adapter using hashed unigrams, bigrams, and stems."""

    def __init__(self, dimension: int = 384) -> None:
        if dimension < 32:
            raise ValueError("dimension must be at least 32")
        self._dimension = dimension

    @property
    def dimension(self) -> int:
        return self._dimension

    @property
    def model_id(self) -> str:
        return f"local-hash-v1-{self._dimension}"

    def _embed_one(self, text: str) -> list[float]:
        tokens = tokenize_finance_text(text)
        if not tokens:
            return [0.0] * self._dimension

        counts: Counter[str] = Counter()
        for tok in tokens:
            counts[f"u:{tok}"] += 1
            if len(tok) >= 5:
                counts[f"p:{tok[:5]}"] += 1
        for first, second in zip(tokens, tokens[1:], strict=False):
            counts[f"b:{first}_{second}"] += 1

        vec = [0.0] * self._dimension
        for feature, freq in counts.items():
            weight = 1.0 + math.log(freq)
            if feature.startswith("b:"):
                weight *= 1.35
            elif feature.startswith("p:"):
                weight *= 0.45
            bucket, sign = _hash_bucket(feature, self._dimension)
            vec[bucket] += sign * weight

        norm = math.sqrt(sum(v * v for v in vec))
        if norm == 0.0:
            return vec
        return [round(v / norm, 6) for v in vec]

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._embed_one(text) for text in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._embed_one(text)


_SPARSE_HASH_SPACE = 1_000_000_000


def _sparse_index(feature: str) -> int:
    digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
    return 1 + (int.from_bytes(digest, "big") % _SPARSE_HASH_SPACE)


class LocalSparseEmbeddings:
    """Deterministic offline SparseEmbeddingPort using hashed lexical unigrams and bigrams."""

    @property
    def model_id(self) -> str:
        return "local-sparse-v1"

    def _embed_one(self, text: str) -> SparseVector:
        tokens = tokenize_finance_text(text)
        if not tokens:
            return SparseVector()

        counts: Counter[str] = Counter()
        for tok in tokens:
            counts[f"u:{tok}"] += 1
        for first, second in zip(tokens, tokens[1:], strict=False):
            counts[f"b:{first}_{second}"] += 1

        weights_by_idx: dict[int, float] = {}
        for feature, freq in counts.items():
            weight = 1.0 + math.log(freq)
            if feature.startswith("b:"):
                weight *= 1.35
            idx = _sparse_index(feature)
            weights_by_idx[idx] = weights_by_idx.get(idx, 0.0) + weight

        norm = math.sqrt(sum(v * v for v in weights_by_idx.values()))
        if norm == 0.0:
            return SparseVector()
        ordered = sorted(weights_by_idx.items())
        return SparseVector(
            indices=[idx for idx, _ in ordered],
            values=[round(val / norm, 6) for _, val in ordered],
        )

    def embed_sparse_texts(self, texts: Sequence[str]) -> list[SparseVector]:
        return [self._embed_one(text) for text in texts]

    def embed_sparse_query(self, text: str) -> SparseVector:
        return self._embed_one(text)
