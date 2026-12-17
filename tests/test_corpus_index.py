"""Corpus facets and asset lookup: Chunk counts from prepared/, PNG counts from assets/, and the path
rules that decide which PNG the web app may serve.

Every corpus here is synthetic and written under tmp_path. The one test that reads the real corpus
only reads it.
"""

import json
import os
from pathlib import Path

import pytest

from ragbot.config import REPO_ROOT
from ragbot.corpus_index import MODULE_LABELS, CorpusIndex, ModuleFacet, load_corpus_index, resolve_asset_path
from ragbot.filters import MODULE_MAP, SOURCE_KINDS
from tests.conftest import slide_record, transcript_record, write_jsonl

PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"not a real picture; the lookup never decodes it"


def facet(index: CorpusIndex, slug: str) -> ModuleFacet:
    return next(module for module in index.modules if module.slug == slug)


def manifest_row(module: str, image_dir: str | None) -> dict:
    return {"doc_id": f"{module}/session.md", "module": module, "doc_type": "soln", "image_dir": image_dir}


def write_png(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(PNG_BYTES)


# --- counts: prepared/ chunk files -------------------------------------------------------


def test_slide_and_transcript_chunks_count_under_their_module_from_their_own_file(make_corpus):
    root = make_corpus(
        slides=[
            slide_record(1),  # 01-Accounting-101 -> accounting
            slide_record(2),  # 01-Accounting-101 -> accounting
            {**slide_record(3), "module": "03-Foundations-of-Finance"},
        ],
        transcripts=[
            transcript_record(1),  # 01_foundations_of_finance -> foundations-of-finance
            {**transcript_record(2), "module": "02_accounting"},  # -> accounting
        ],
    )

    index = load_corpus_index(root)

    accounting = facet(index, "accounting")
    assert (accounting.slide_chunks, accounting.transcript_chunks, accounting.image_chunks) == (2, 1, 0)
    foundations = facet(index, "foundations-of-finance")
    assert (foundations.slide_chunks, foundations.transcript_chunks, foundations.image_chunks) == (1, 1, 0)
    assert index.total_chunks == 5


def test_a_row_may_name_its_module_by_canonical_slug_and_still_counts(make_corpus):
    root = make_corpus(slides=[{**slide_record(1), "module": "statistics"}])

    assert facet(load_corpus_index(root), "statistics").slide_chunks == 1


def test_rows_for_a_module_outside_module_map_are_not_counted(make_corpus):
    root = make_corpus(
        slides=[{**slide_record(1), "module": "99-Not-A-Course"}],
        transcripts=[{**transcript_record(1), "module": "99_not_a_course"}],
    )

    index = load_corpus_index(root)

    assert index.total_chunks == 0
    assert len(index.modules) == 13


def test_blank_lines_in_a_chunk_file_are_skipped(tmp_path):
    path = tmp_path / "prepared" / "chunks.jsonl"
    path.parent.mkdir(parents=True)
    path.write_text(
        json.dumps(slide_record(1)) + "\n\n   \n" + json.dumps(slide_record(2)) + "\n",
        encoding="utf-8",
    )

    assert facet(load_corpus_index(tmp_path), "accounting").slide_chunks == 2


def test_every_canonical_module_is_listed_in_module_map_order_with_label_and_raw_names(make_corpus):
    index = load_corpus_index(make_corpus(slides=[slide_record(1)]))

    assert [module.slug for module in index.modules] == list(MODULE_MAP)
    assert len(index.modules) == 13
    for module in index.modules:
        assert module.label == MODULE_LABELS[module.slug]
        assert module.raw_modules == MODULE_MAP[module.slug]


def test_zero_chunk_modules_are_still_listed_with_zero_counts(make_corpus):
    index = load_corpus_index(make_corpus(slides=[slide_record(1)]))

    untouched = facet(index, "valuation-mba-2025")
    assert (untouched.slide_chunks, untouched.transcript_chunks, untouched.image_chunks) == (0, 0, 0)
    assert untouched.total_chunks == 0
    assert untouched.label == "Valuation MBA 2025"


def test_a_corpus_with_no_prepared_files_lists_every_module_at_zero(tmp_path):
    index = load_corpus_index(tmp_path)

    assert len(index.modules) == 13
    assert index.total_chunks == 0


def test_source_kinds_are_the_filter_source_kinds(make_corpus):
    index = load_corpus_index(make_corpus())

    assert index.source_kinds == SOURCE_KINDS == ("slide", "transcript", "image")


def test_a_module_facet_total_is_slide_plus_transcript_plus_image(make_corpus):
    root = make_corpus(slides=[slide_record(1), slide_record(2)], transcripts=[transcript_record(1)])
    write_png(root / "assets" / "01-Accounting-101" / "postclass" / "pages_assets" / "p.png")
    write_jsonl(
        root / "prepared" / "manifest.jsonl",
        [manifest_row("01-Accounting-101", "assets/01-Accounting-101/postclass/pages_assets")],
    )

    accounting = facet(load_corpus_index(root), "accounting")

    assert (
        accounting.total_chunks == accounting.slide_chunks + accounting.transcript_chunks + accounting.image_chunks == 3
    )


# --- counts: image chunks are PNGs on disk under manifest image_dirs --------------------


def test_image_chunks_are_the_pngs_on_disk_under_each_manifest_image_dir(make_corpus):
    root = make_corpus()
    accounting_dir = "assets/01-Accounting-101/postclass/session2Atest_assets"
    statistics_dir = "assets/02-Statistics-101/slides/Session2A_assets"
    write_png(root / accounting_dir / "page-1.png")
    write_png(root / accounting_dir / "page-2.png")
    (root / accounting_dir / "notes.txt").write_text("not a PNG", encoding="utf-8")
    write_png(root / statistics_dir / "page-1.png")
    write_png(root / "assets" / "99-Stray" / "loose.png")  # on disk, but no manifest row points at it
    write_jsonl(
        root / "prepared" / "manifest.jsonl",
        [
            manifest_row("01-Accounting-101", accounting_dir),
            manifest_row("02-Statistics-101", statistics_dir),
            manifest_row("01-Accounting-101", None),  # no images for this document
        ],
    )

    index = load_corpus_index(root)

    assert facet(index, "accounting").image_chunks == 2
    assert facet(index, "statistics").image_chunks == 1
    assert index.total_chunks == 3


def test_an_image_dir_listed_twice_is_counted_once(make_corpus):
    root = make_corpus()
    image_dir = "assets/01-Accounting-101/postclass/twice_assets"
    write_png(root / image_dir / "page-1.png")
    write_jsonl(
        root / "prepared" / "manifest.jsonl",
        [manifest_row("01-Accounting-101", image_dir), manifest_row("01-Accounting-101", image_dir)],
    )

    assert facet(load_corpus_index(root), "accounting").image_chunks == 1


def test_a_manifest_image_dir_missing_on_disk_gives_image_chunks_zero(make_corpus):
    root = make_corpus(slides=[slide_record(1)])
    write_jsonl(
        root / "prepared" / "manifest.jsonl",
        [manifest_row("01-Accounting-101", "assets/01-Accounting-101/postclass/gone_assets")],
    )

    accounting = facet(load_corpus_index(root), "accounting")

    assert accounting.image_chunks == 0
    assert accounting.slide_chunks == 1


def test_no_assets_directory_at_all_gives_image_chunks_zero_everywhere(make_corpus):
    root = make_corpus(slides=[slide_record(1)])
    write_jsonl(
        root / "prepared" / "manifest.jsonl",
        [manifest_row("01-Accounting-101", "assets/01-Accounting-101/postclass/session_assets")],
    )

    index = load_corpus_index(root)

    assert all(module.image_chunks == 0 for module in index.modules)
    assert index.total_chunks == 1


# --- asset paths: what the web app may serve ---------------------------------------------


@pytest.fixture
def corpus(tmp_path) -> Path:
    root = tmp_path / "corpus"
    write_png(root / "assets" / "02-Statistics-101" / "slides" / "x.png")
    (root / "assets" / "a.txt").write_text("not an image", encoding="utf-8")
    (root / "assets" / "02-Statistics-101" / "slides" / "folder.png").mkdir()
    write_png(root / "outside.png")  # next to assets/, not inside it
    return root


def test_a_valid_png_under_assets_resolves_to_its_path(corpus):
    resolved = resolve_asset_path(corpus, "02-Statistics-101/slides/x.png")

    assert isinstance(resolved, Path)
    assert resolved == (corpus / "assets" / "02-Statistics-101" / "slides" / "x.png").resolve()


@pytest.mark.parametrize(
    "asset_path",
    [
        "../outside.png",
        "../../outside.png",
        "/etc/passwd",
        "a.txt",
        "missing.png",
        "",
        "02-Statistics-101/slides/x.png\x00.txt",
        "02-Statistics-101/slides/folder.png",
        "02-Statistics-101/slides/x.PNG",
    ],
)
def test_paths_that_escape_assets_or_are_not_servable_pngs_resolve_to_none(corpus, asset_path):
    assert resolve_asset_path(corpus, asset_path) is None


def test_a_symlink_inside_assets_that_points_to_a_file_outside_resolves_to_none(corpus):
    os.symlink(corpus / "outside.png", corpus / "assets" / "escape.png")

    assert resolve_asset_path(corpus, "escape.png") is None


def test_a_symlinked_directory_inside_assets_that_points_outside_resolves_to_none(corpus, tmp_path):
    outside_dir = tmp_path / "elsewhere"
    write_png(outside_dir / "secret.png")
    os.symlink(outside_dir, corpus / "assets" / "linked")

    assert resolve_asset_path(corpus, "linked/secret.png") is None


# --- the real corpus, read only -----------------------------------------------------------


@pytest.mark.skipif(not (REPO_ROOT / "prepared" / "chunks.jsonl").is_file(), reason="prepared/ is not in this checkout")
def test_the_real_corpus_has_4499_slide_and_6004_transcript_chunks_in_13_modules():
    index = load_corpus_index(REPO_ROOT)

    assert sum(module.slide_chunks for module in index.modules) == 4499
    assert sum(module.transcript_chunks for module in index.modules) == 6004
    assert len(index.modules) == 13
