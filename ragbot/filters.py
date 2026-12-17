"""Session filters for ``ragbot ask``: Source kind and module.

The prepared corpus names a module differently per kind: slides use
``01-Accounting-101``, transcripts use ``02_accounting``. ``MODULE_MAP`` gives each
canonical module (the name the owner types) the raw ``module`` values it has in
either kind. A module filter is then a ``$in`` over raw names, so no re-ingest is
needed and the stored metadata stays as prepared.

The seven unified beginner courses (v2 SPEC 4.1) each search a union of those modules, ``COURSE_CORPUS_MODULES``:
corporate finance and valuation gather every offering of the course (online, MBA, undergraduate, executive, and the
standalone videos for valuation); the other five are their own module. MODULE_MAP stays as it is, so the stored
metadata, Pinecone's filters and ``/api/corpus/facets`` need no change.

Known limit: a transcript's ``module`` is its primary course. Cross-listed videos
also carry a comma-joined ``courses`` string, which metadata filters cannot match,
so a module filter does not return them under their secondary course.
"""

from __future__ import annotations

from typing import Literal, get_args

SourceKind = Literal["slide", "transcript", "image"]  # the GLOSSARY's Source kinds
SOURCE_KINDS: tuple[SourceKind, ...] = get_args(SourceKind)

MODULE_MAP: dict[str, tuple[str, ...]] = {
    "accounting": ("01-Accounting-101", "02_accounting"),
    "statistics": ("02-Statistics-101", "03_statistics"),
    "foundations-of-finance": ("03-Foundations-of-Finance", "01_foundations_of_finance"),
    "corporate-finance-online": ("04-Corporate-Finance-Online", "05_corporate_finance_online"),
    "valuation-online": ("05-Valuation-Online", "06_valuation_online"),
    "investment-philosophies": (
        "06-Investment-Philosophies",
        "07_investment_philosophies_2025",
        "08_investment_philosophies_older",
    ),
    "corporate-life-cycle": ("07-Corporate-Life-Cycle", "04_corporate_life_cycle"),
    "corporate-finance-mba-2025": ("09_corporate_finance_mba_spring_2025",),
    "corporate-finance-ug-2016": ("10_corporate_finance_ug_spring_2016",),
    "valuation-mba-2025": ("11_valuation_mba_spring_2025",),
    "valuation-ug-2025": ("12_valuation_ug_spring_2025",),
    "corporate-finance-exec-2016": ("13_corporate_finance_exec_2016",),
    "standalone-videos": ("14_standalone_videos",),
}

COURSE_CORPUS_MODULES: dict[str, tuple[str, ...]] = {
    "accounting": MODULE_MAP["accounting"],
    "statistics": MODULE_MAP["statistics"],
    "foundations-of-finance": MODULE_MAP["foundations-of-finance"],
    "corporate-finance": (
        *MODULE_MAP["corporate-finance-online"],
        *MODULE_MAP["corporate-finance-mba-2025"],
        *MODULE_MAP["corporate-finance-ug-2016"],
        *MODULE_MAP["corporate-finance-exec-2016"],
    ),
    "valuation": (
        *MODULE_MAP["valuation-online"],
        *MODULE_MAP["valuation-mba-2025"],
        *MODULE_MAP["valuation-ug-2025"],
        *MODULE_MAP["standalone-videos"],
    ),
    "investment-philosophies": MODULE_MAP["investment-philosophies"],
    "corporate-life-cycle": MODULE_MAP["corporate-life-cycle"],
}

_CANONICAL_BY_RAW = {raw: name for name, raws in MODULE_MAP.items() for raw in raws}


def resolve_module(name: str) -> str:
    """Return the canonical module for a canonical or raw module name."""
    if name in MODULE_MAP:
        return name
    if name in _CANONICAL_BY_RAW:
        return _CANONICAL_BY_RAW[name]
    raise ValueError(f"unknown module {name!r}. Choose one of: {', '.join(sorted(MODULE_MAP))}")


def session_filters(
    *, source_kind: SourceKind | None = None, module: str | None = None
) -> dict[str, str | tuple[str, ...]] | None:
    """Build the ``session_filters`` mapping for ``ask``. None when no filter is set.

    ``source_kind`` is an exact value. ``module`` is the tuple of raw module names
    for the canonical module, or for the unified course (COURSE_CORPUS_MODULES; "corporate-finance" and
    "valuation" are courses only), which ``ask`` renders as ``$in``.
    """
    filters: dict[str, str | tuple[str, ...]] = {}
    if source_kind is not None:
        _check_source_kind(source_kind)
        filters["source_kind"] = source_kind
    if module is not None:
        filters["module"] = COURSE_CORPUS_MODULES.get(module) or MODULE_MAP[resolve_module(module)]
    return filters or None


def course_session_filters(
    course_slug: str, *, source_kind: SourceKind | None = None
) -> dict[str, str | tuple[str, ...]]:
    """The session filters of one of the seven unified courses: its modules (COURSE_CORPUS_MODULES), and
    ``source_kind`` when given. Raises ValueError for any other slug or an unknown source kind."""
    if course_slug not in COURSE_CORPUS_MODULES:
        raise ValueError(f"unknown course {course_slug!r}. Choose one of: {', '.join(COURSE_CORPUS_MODULES)}")
    filters: dict[str, str | tuple[str, ...]] = {"module": COURSE_CORPUS_MODULES[course_slug]}
    if source_kind is not None:
        _check_source_kind(source_kind)
        filters["source_kind"] = source_kind
    return filters


def _check_source_kind(source_kind: str) -> None:
    if source_kind not in SOURCE_KINDS:
        raise ValueError(f"unknown source kind {source_kind!r}. Choose one of: {', '.join(SOURCE_KINDS)}")
