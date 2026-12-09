"""Helpers in ragbot.corpus_index: module labels, canonical slugs, and BFF asset URLs. Pure functions, no I/O."""

import pytest

from ragbot.corpus_index import MODULE_LABELS, asset_url, canonical_module, module_label
from ragbot.filters import MODULE_MAP

EXPECTED_LABELS = {
    "accounting": "Accounting 101",
    "statistics": "Statistics 101",
    "foundations-of-finance": "Foundations of Finance",
    "corporate-finance-online": "Corporate Finance (Online)",
    "valuation-online": "Valuation (Online)",
    "investment-philosophies": "Investment Philosophies",
    "corporate-life-cycle": "Corporate Life Cycle",
    "corporate-finance-mba-2025": "Corporate Finance MBA 2025",
    "corporate-finance-ug-2016": "Corporate Finance UG 2016",
    "valuation-mba-2025": "Valuation MBA 2025",
    "valuation-ug-2025": "Valuation UG 2025",
    "corporate-finance-exec-2016": "Corporate Finance Exec 2016",
    "standalone-videos": "Standalone Videos",
}


def test_module_labels_keys_are_exactly_the_module_map_keys():
    assert set(MODULE_LABELS) == set(MODULE_MAP)


def test_there_are_thirteen_canonical_modules():
    assert len(MODULE_LABELS) == 13


@pytest.mark.parametrize(("slug", "label"), sorted(EXPECTED_LABELS.items()))
def test_module_label_for_each_slug(slug, label):
    assert module_label(slug) == label


def test_module_label_resolves_a_raw_slide_name():
    assert module_label("01-Accounting-101") == "Accounting 101"


def test_module_label_resolves_a_raw_transcript_name():
    assert module_label("02_accounting") == "Accounting 101"


def test_module_label_passes_an_unknown_raw_name_through():
    assert module_label("99-Not-A-Course") == "99-Not-A-Course"


def test_canonical_module_maps_both_raw_names_of_accounting_to_its_slug():
    assert canonical_module("01-Accounting-101") == "accounting"
    assert canonical_module("02_accounting") == "accounting"


def test_canonical_module_keeps_a_canonical_slug():
    assert canonical_module("accounting") == "accounting"


def test_canonical_module_returns_an_unknown_name_unchanged():
    assert canonical_module("99-Not-A-Course") == "99-Not-A-Course"


def test_asset_url_strips_one_leading_assets_prefix():
    assert asset_url("assets/03-X/slides/a.png") == "/api/rag/api/assets/03-X/slides/a.png"


def test_asset_url_encodes_spaces_as_percent_twenty():
    assert asset_url("assets/03-X/slides/a b.png") == "/api/rag/api/assets/03-X/slides/a%20b.png"


def test_asset_url_encodes_each_segment_without_touching_the_separators():
    url = asset_url("assets/03-Foundations-of-Finance/slides/session10_assets/session10.pdf-0010-03.png")
    assert url == (
        "/api/rag/api/assets/03-Foundations-of-Finance/slides/session10_assets/session10.pdf-0010-03.png"
    )


def test_asset_url_percent_encodes_reserved_characters_inside_a_segment():
    assert asset_url("assets/a?b/c#d.png") == "/api/rag/api/assets/a%3Fb/c%23d.png"


def test_asset_url_without_assets_prefix_keeps_the_whole_path():
    assert asset_url("03-X/slides/a.png") == "/api/rag/api/assets/03-X/slides/a.png"


def test_asset_url_strips_only_one_leading_assets_segment():
    assert asset_url("assets/assets/a.png") == "/api/rag/api/assets/assets/a.png"
