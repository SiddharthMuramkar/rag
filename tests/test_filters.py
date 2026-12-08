"""Module map and session filters: pure, no network.

The module map is checked against the real prepared corpus (read-only): every
module name in either chunk file must be mapped exactly once, and the map must
not name a module the corpus does not have.
"""

import json
from collections import Counter

import pytest

from ragbot.config import REPO_ROOT
from ragbot.filters import MODULE_MAP, SOURCE_KINDS, resolve_module, session_filters

CHUNK_FILES = ("prepared/chunks.jsonl", "prepared/transcripts/chunks.jsonl")


def corpus_module_names() -> list[str]:
    names: list[str] = []
    for relative in CHUNK_FILES:
        with (REPO_ROOT / relative).open(encoding="utf-8") as fh:
            for line in fh:
                if line.strip():
                    names.append(json.loads(line)["module"])
    return names


def test_every_module_in_the_corpus_is_mapped_exactly_once():
    mapped = [raw for raws in MODULE_MAP.values() for raw in raws]
    duplicated = sorted(name for name, count in Counter(mapped).items() if count > 1)
    assert not duplicated, f"raw module names mapped more than once: {duplicated}"

    corpus = set(corpus_module_names())
    unmapped = sorted(corpus - set(mapped))
    stale = sorted(set(mapped) - corpus)
    assert not unmapped, f"corpus modules with no canonical module: {unmapped}"
    assert not stale, f"mapped modules that are not in the corpus: {stale}"


def test_map_covers_the_seven_slide_and_fourteen_transcript_modules():
    names = corpus_module_names()
    slide_names = {name for name in names if "-" in name}  # e.g. 01-Accounting-101
    transcript_names = {name for name in names if "_" in name}  # e.g. 01_foundations_of_finance
    assert len(slide_names) == 7
    assert len(transcript_names) == 14
    mapped = {raw for raws in MODULE_MAP.values() for raw in raws}
    assert slide_names <= mapped and transcript_names <= mapped


def test_resolve_module_accepts_the_canonical_name():
    assert resolve_module("statistics") == "statistics"


@pytest.mark.parametrize("raw", ["02-Statistics-101", "03_statistics"])
def test_resolve_module_accepts_a_raw_name_from_either_kind(raw):
    assert resolve_module(raw) == "statistics"


def test_resolve_module_rejects_an_unknown_name_and_lists_the_choices():
    with pytest.raises(ValueError) as info:
        resolve_module("no-such-module")
    assert "statistics" in str(info.value)
    assert "accounting" in str(info.value)


def test_no_flags_means_no_session_filters():
    assert session_filters() is None


def test_source_kind_alone_is_an_exact_filter():
    assert session_filters(source_kind="slide") == {"source_kind": "slide"}


@pytest.mark.parametrize("kind", ["slide", "transcript", "image"])
def test_every_glossary_source_kind_is_accepted(kind):
    assert kind in SOURCE_KINDS
    assert session_filters(source_kind=kind) == {"source_kind": kind}


def test_unknown_source_kind_is_rejected():
    with pytest.raises(ValueError, match="source kind"):
        session_filters(source_kind="video")


def test_module_alone_expands_to_every_raw_name_of_that_module():
    assert session_filters(module="investment-philosophies") == {
        "module": ("06-Investment-Philosophies", "07_investment_philosophies_2025", "08_investment_philosophies_older"),
    }


def test_source_kind_and_module_together():
    assert session_filters(source_kind="slide", module="statistics") == {
        "source_kind": "slide",
        "module": ("02-Statistics-101", "03_statistics"),
    }
