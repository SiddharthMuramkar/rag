"""V2-M2: the unified 7-course retrieval scopes and the slide-chunk-to-PNG linker (v2 SPEC 4.1, 4.2).

Covers COURSE_CORPUS_MODULES and the course filters (MODULE_MAP's 13 slugs unchanged), the unified post-class lookup
(corporate-finance and valuation), and ``SlideImageIndex``: manifest-to-PNG page linking, multi-page ranges, the
document fallback, vision-cache descriptions, and its wiring into both retrievers. Every PNG, manifest row and cache
entry is synthetic, under ``tmp_path``: ``assets/`` and ``.ragbot-cache/`` are git-ignored optional mounts, absent on
CI, so the tests also prove that an empty index changes nothing.
"""

import hashlib
import json
from dataclasses import replace
from pathlib import Path

import pytest

from ragbot.answer import RetrievedChunk
from ragbot.course.postclass_loader import COURSE_POSTCLASS_MODULES, has_postclass, items_for_course
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP, course_session_filters, session_filters
from ragbot.images import PROMPT_VERSION, DescriptionCache
from ragbot.retrieval.base import module_names
from ragbot.retrieval.local import LocalCorpusRetriever, clear_index_cache
from ragbot.retrieval.pinecone import PineconeRetriever
from ragbot.retrieval.slide_linker import (
    MAX_SLIDES,
    SlideAsset,
    SlideImageIndex,
    attach_slide_images,
    clear_slide_image_cache,
    slide_image_index,
)
from tests.conftest import add_slide_images, slide_record, write_jsonl
from tests.test_answer import (
    SLIDE_ID,
    SLIDE_TEXT,
    TRANSCRIPT_ID,
    TRANSCRIPT_TEXT,
    ranked,
    world,  # noqa: F401  (fixture: fakes Pinecone and LithosAI)
)
from tests.test_answer import settings as live_settings

SEVEN_COURSES = (
    "accounting",
    "statistics",
    "foundations-of-finance",
    "corporate-finance",
    "valuation",
    "investment-philosophies",
    "corporate-life-cycle",
)
MODULE = "05-Valuation-Online"
DOC = f"{MODULE}/slides/session4.md"
IMAGE_DIR = f"assets/{MODULE}/slides/session4_assets"
OTHER_DOC = f"{MODULE}/slides/session5.md"
OTHER_DIR = f"assets/{MODULE}/slides/session5_assets"
MODEL = "vision-test-model"
CACHE = Path(".ragbot-cache") / "image-descriptions.jsonl"  # under the corpus root


def png(page: int, slide: int = 1) -> str:
    return f"session.pdf-{page:04d}-{slide:02d}.png"


def png_bytes(label: str) -> bytes:
    return b"\x89PNG\r\n\x1a\n" + label.encode()


def served(*names: str, folder: str = IMAGE_DIR) -> list[str]:
    return [f"{folder}/{name}" for name in names]


def describe(root: Path, data: bytes, description: str, model: str = MODEL) -> None:
    DescriptionCache(root / CACHE, model).put(hashlib.sha256(data).hexdigest(), description)


@pytest.fixture(autouse=True)
def fresh_caches():
    clear_index_cache()  # forgets the slide PNG indexes too
    yield
    clear_index_cache()


@pytest.fixture
def corpus(tmp_path):
    """A corpus root with two slide documents' PNGs on disk: DOC has pages 1-5 and 7 (two PNGs on page 3), OTHER_DOC
    has page 2 and a PNG whose name carries no page."""
    root = tmp_path / "corpus"
    add_slide_images(
        root,
        doc_id=DOC,
        module=MODULE,
        doc_type="slides",
        image_dir=IMAGE_DIR,
        pngs={png(page): png_bytes(f"p{page}") for page in (5, 1, 3, 2, 4, 7)} | {png(3, 2): png_bytes("p3b")},
    )
    add_slide_images(
        root,
        doc_id=OTHER_DOC,
        module=MODULE,
        doc_type="slides",
        image_dir=OTHER_DIR,
        pngs={"cover.png": png_bytes("cover"), png(2): png_bytes("o2")},
    )
    return root


def slide_chunk(
    page_start=None, page_end=None, *, page=None, source=DOC, image_path="", kind="slide"
) -> RetrievedChunk:
    return RetrievedChunk(
        id=f"{source}#0001",
        text="The cost of capital is a weighted average.",
        source_kind=kind,
        module=MODULE,
        source=source,
        doc_type="slides",
        page_start=page_start,
        page_end=page_end,
        page=page,
        image_path=image_path,
    )


# --- the 7-course retrieval union ------------------------------------------------------------------------------


def test_module_map_keeps_its_13_slugs():
    assert len(MODULE_MAP) == 13
    assert "corporate-finance" not in MODULE_MAP and "valuation" not in MODULE_MAP


def test_the_seven_courses_union_their_modules():
    assert tuple(COURSE_CORPUS_MODULES) == SEVEN_COURSES
    assert COURSE_CORPUS_MODULES["corporate-finance"] == (
        *MODULE_MAP["corporate-finance-online"],
        *MODULE_MAP["corporate-finance-mba-2025"],
        *MODULE_MAP["corporate-finance-ug-2016"],
        *MODULE_MAP["corporate-finance-exec-2016"],
    )
    assert COURSE_CORPUS_MODULES["valuation"] == (
        *MODULE_MAP["valuation-online"],
        *MODULE_MAP["valuation-mba-2025"],
        *MODULE_MAP["valuation-ug-2025"],
        *MODULE_MAP["standalone-videos"],
    )
    for slug in (
        "accounting",
        "statistics",
        "foundations-of-finance",
        "investment-philosophies",
        "corporate-life-cycle",
    ):
        assert COURSE_CORPUS_MODULES[slug] == MODULE_MAP[slug]
    covered = [raw for raws in COURSE_CORPUS_MODULES.values() for raw in raws]
    assert sorted(covered) == sorted(raw for raws in MODULE_MAP.values() for raw in raws)  # each raw module once


def test_course_session_filters_scope_a_course_and_a_kind():
    assert course_session_filters("valuation") == {"module": COURSE_CORPUS_MODULES["valuation"]}
    assert course_session_filters("accounting", source_kind="transcript") == {
        "module": MODULE_MAP["accounting"],
        "source_kind": "transcript",
    }
    with pytest.raises(ValueError, match="unknown course"):
        course_session_filters("valuation-online")
    with pytest.raises(ValueError, match="unknown source kind"):
        course_session_filters("valuation", source_kind="slides")  # type: ignore[arg-type]


def test_session_filters_resolve_the_unified_slugs_and_every_old_one_alike():
    assert session_filters(module="corporate-finance") == {"module": COURSE_CORPUS_MODULES["corporate-finance"]}
    assert session_filters(module="valuation", source_kind="slide") == {
        "source_kind": "slide",
        "module": COURSE_CORPUS_MODULES["valuation"],
    }
    for slug, raws in MODULE_MAP.items():
        assert session_filters(module=slug) == {"module": raws}
    assert session_filters(module="06_valuation_online") == {"module": MODULE_MAP["valuation-online"]}
    with pytest.raises(ValueError, match="unknown module"):
        session_filters(module="not-a-course")


def test_both_retrievers_read_a_course_slug_as_its_modules():
    assert module_names("valuation") == COURSE_CORPUS_MODULES["valuation"]
    assert module_names(["corporate-finance", "valuation-online"]) == (
        *COURSE_CORPUS_MODULES["corporate-finance"],
        *MODULE_MAP["valuation-online"],
    )
    assert module_names("accounting") == MODULE_MAP["accounting"]
    assert module_names("02_accounting") == ("02_accounting",)


def test_a_unified_course_scope_retrieves_from_several_of_its_modules():
    retriever = LocalCorpusRetriever()

    for filters in (course_session_filters("corporate-finance"), {"module": "corporate-finance"}):
        found = retriever.search("cost of capital", session_filters=filters, candidates=100, top_n=50).chunks
        modules = {chunk.module for chunk in found}
        assert modules <= set(COURSE_CORPUS_MODULES["corporate-finance"])
        assert len(modules) >= 2


# --- the unified post-class lookup -----------------------------------------------------------------------------


def keyed(items) -> int:
    return sum(1 for item in items if item.correct_option_id)


def test_the_unified_post_class_scopes():
    assert tuple(COURSE_POSTCLASS_MODULES) == SEVEN_COURSES
    assert COURSE_POSTCLASS_MODULES["corporate-finance"] == ("corporate-finance-online",)
    assert COURSE_POSTCLASS_MODULES["valuation"] == ("valuation-online",)


def test_corporate_finance_and_valuation_resolve_their_keyed_items():
    assert keyed(items_for_course("corporate-finance")) == 152
    assert keyed(items_for_course("valuation")) == 112
    assert items_for_course("valuation") == items_for_course("valuation-online")
    assert items_for_course("corporate-finance", ["3"]) == items_for_course("corporate-finance-online", ["3"])
    assert has_postclass("corporate-finance") and not has_postclass("corporate-life-cycle")


def test_every_old_slug_still_resolves_its_items():
    for slug in MODULE_MAP:
        assert all(item.course_slug == slug for item in items_for_course(slug))
    with pytest.raises(ValueError, match="unknown module"):
        items_for_course("not-a-course")


# --- the slide image index -------------------------------------------------------------------------------------


def test_the_index_reads_the_manifest_and_the_pngs_on_disk(corpus):
    index = SlideImageIndex.build(corpus)

    assert len(index) == 9
    assert [asset.served_path for asset in index.by_doc[DOC]] == served(
        png(1), png(2), png(3), png(3, 2), png(4), png(5), png(7)
    )
    assert [asset.page for asset in index.by_doc[DOC]] == [1, 2, 3, 3, 4, 5, 7]
    assert [asset.served_path for asset in index.by_doc_page[(DOC, 3)]] == served(png(3), png(3, 2))
    assert [asset.served_path for asset in index.by_doc[OTHER_DOC]] == served(png(2), "cover.png", folder=OTHER_DIR)
    assert len(index.by_module[MODULE]) == 9
    assert index.by_doc[DOC][0] == SlideAsset(
        served_path=f"{IMAGE_DIR}/{png(1)}", page=1, doc_id=DOC, module=MODULE, doc_type="slides"
    )


def test_rows_without_a_folder_on_disk_and_bad_lines_are_skipped(corpus):
    with (corpus / "prepared" / "manifest.jsonl").open("a", encoding="utf-8") as fh:
        rows = [
            {"doc_id": "x/session6.md", "module": "x", "doc_type": "slides", "image_dir": "assets/x/session6_assets"},
            {"doc_id": "x/notes.md", "module": "x", "doc_type": "notes", "image_dir": None},
            {"doc_id": "x/again.md", "module": "x", "doc_type": "slides", "image_dir": IMAGE_DIR},  # claims DOC's PNGs
        ]
        fh.write("".join(json.dumps(row) + "\n" for row in rows) + "\n   \nnot json\n[1, 2]\n")

    index = SlideImageIndex.build(corpus)

    assert len(index) == 9
    assert set(index.by_doc) == {DOC, OTHER_DOC}  # a served path keeps its first row


def test_a_symlinked_assets_folder_is_linked(tmp_path):
    clone = tmp_path / "Damodaran-Slides"  # the slides repository, cloned beside the corpus and linked as assets/
    folder = clone / IMAGE_DIR.removeprefix("assets/")
    folder.mkdir(parents=True)
    for page in (1, 2):
        (folder / png(page)).write_bytes(png_bytes(f"p{page}"))
    (clone / "loose").mkdir()
    (clone / "loose" / png(5)).write_bytes(png_bytes("loose"))
    root = tmp_path / "corpus"
    manifest_row = {"doc_id": DOC, "module": MODULE, "doc_type": "slides", "image_dir": IMAGE_DIR}
    write_jsonl(root / "prepared" / "manifest.jsonl", [manifest_row])
    (root / "assets").symlink_to(clone, target_is_directory=True)

    index = SlideImageIndex.build(root)
    linked = index.resolve_for_chunk(slide_chunk(2, 2, image_path=f"assets/loose/{png(5)}"))

    assert [asset.served_path for asset in index.by_doc[DOC]] == served(png(1), png(2))
    assert [asset.served_path for asset in linked] == [f"assets/loose/{png(5)}", *served(png(2))]


def test_only_pngs_the_asset_route_serves_are_linked(corpus, tmp_path):
    outside = tmp_path / "outside.png"
    outside.write_bytes(png_bytes("outside"))
    (corpus / IMAGE_DIR / png(9)).symlink_to(outside)  # a PNG on disk that points out of assets/
    add_slide_images(
        corpus,
        doc_id="x/loose.md",
        module="x",
        doc_type="slides",
        image_dir="slides/loose_assets",  # a folder on disk outside assets/
        pngs={png(1): png_bytes("loose")},
    )

    index = SlideImageIndex.build(corpus)
    own = index.resolve_for_chunk(slide_chunk(page=1, image_path=f"slides/loose_assets/{png(1)}"))

    assert len(index) == 9
    assert (DOC, 9) not in index.by_doc_page and "x/loose.md" not in index.by_doc
    assert [asset.served_path for asset in own] == served(png(1))


def test_an_unreadable_description_cache_leaves_the_pngs_undescribed(corpus, capfire):
    entry = {"model": MODEL, "prompt_version": PROMPT_VERSION, "description": "an entry without its sha256"}
    write_jsonl(corpus / CACHE, [entry])

    index = SlideImageIndex.build(corpus, description_model=MODEL)

    assert len(index) == 9
    assert {(asset.description, asset.sha256) for asset in index.assets} == {("", "")}  # no PNG was hashed
    messages = [span["attributes"].get("logfire.msg", "") for span in capfire.exporter.exported_spans_as_dict()]
    assert any(message.startswith("Slide image descriptions skipped") for message in messages)


def test_a_manifest_that_is_not_utf8_gives_an_empty_index(corpus):
    (corpus / "prepared" / "manifest.jsonl").write_bytes(b"\xff\xfe not UTF-8")

    index = SlideImageIndex.build(corpus)

    assert len(index) == 0
    assert repr(index) == f"SlideImageIndex(corpus_root={str(corpus.resolve())!r}, assets=0)"


def test_a_chunk_links_to_the_pngs_of_its_pages(corpus):
    index = SlideImageIndex.build(corpus)

    assert [a.served_path for a in index.resolve_for_chunk(slide_chunk(2, 3))] == served(png(2), png(3), png(3, 2))
    assert [a.served_path for a in index.resolve_for_chunk(slide_chunk(page=4))] == served(png(4))
    assert [a.served_path for a in index.resolve_for_chunk(slide_chunk(1, 7), max_slides=2)] == served(png(1), png(2))
    assert len(index.resolve_for_chunk(slide_chunk(1, 7))) == MAX_SLIDES == 4
    assert index.resolve_for_chunk(slide_chunk(2, 3), max_slides=0) == ()


def test_a_chunk_without_a_png_on_its_pages_falls_back_to_its_documents_first_slides(corpus):
    index = SlideImageIndex.build(corpus)

    fallback = index.resolve_for_chunk(slide_chunk(6, 6))

    assert [asset.served_path for asset in fallback] == served(png(1), png(2), png(3), png(3, 2))
    assert [asset.page for asset in index.resolve_for_chunk(slide_chunk(), max_slides=2)] == [1, 2]
    assert index.resolve_for_chunk(slide_chunk(1, 2, source="unknown/doc.md")) == ()


def test_a_chunk_without_a_source_uses_its_id(corpus):
    index = SlideImageIndex.build(corpus)
    chunk = replace(slide_chunk(page=5), source="")

    assert [asset.served_path for asset in index.resolve_for_chunk(chunk)] == served(png(5))


def test_a_chunks_own_image_comes_first_when_it_is_on_disk(corpus):
    index = SlideImageIndex.build(corpus)
    own = f"{IMAGE_DIR}/{png(7)}"

    linked = index.resolve_for_chunk(slide_chunk(2, 2, image_path=own))
    missing = index.resolve_for_chunk(slide_chunk(2, 2, image_path=f"{IMAGE_DIR}/gone.png"))
    escaping = index.resolve_for_chunk(slide_chunk(2, 2, image_path="../outside.png"))

    assert [asset.served_path for asset in linked] == [own, *served(png(2))]
    assert [asset.served_path for asset in missing] == served(png(2))
    assert [asset.served_path for asset in escaping] == served(png(2))


def test_an_own_image_outside_the_manifest_is_linked_when_on_disk(corpus):
    loose = "assets/loose/slide.pdf-0009-01.png"
    (corpus / "assets" / "loose").mkdir(parents=True)
    (corpus / loose).write_bytes(png_bytes("loose"))
    index = SlideImageIndex.build(corpus)

    own, *_ = index.resolve_for_chunk(slide_chunk(2, 2, image_path=loose))

    assert (own.served_path, own.page, own.doc_id, own.module) == (loose, 9, DOC, MODULE)


def test_attach_fills_slide_chunks_and_leaves_the_rest(corpus):
    index = SlideImageIndex.build(corpus)
    own = f"{IMAGE_DIR}/{png(7)}"
    chunks = (
        slide_chunk(3, 4),
        slide_chunk(2, 2, image_path=own),
        slide_chunk(2, 2, kind="transcript"),
        slide_chunk(1, 1, source="unknown/doc.md"),
    )

    linked = attach_slide_images(chunks, index)

    assert linked[0] == replace(chunks[0], image_path=f"{IMAGE_DIR}/{png(3)}")
    assert linked[1:] == chunks[1:]
    assert linked[1] is chunks[1]


def test_without_assets_the_index_is_empty_and_changes_nothing(tmp_path, make_corpus):
    root = make_corpus(slides=[slide_record(1)])
    write_jsonl(root / "prepared" / "manifest.jsonl", [{"doc_id": DOC, "module": MODULE, "image_dir": IMAGE_DIR}])
    chunks = (slide_chunk(1, 2), slide_chunk(page=3))

    for empty in (SlideImageIndex.build(root), SlideImageIndex.build(tmp_path / "nowhere"), SlideImageIndex(root)):
        assert len(empty) == 0
        assert empty.resolve_for_chunk(chunks[0]) == ()
        assert attach_slide_images(chunks, empty) == chunks


def test_the_shared_index_is_built_once_per_corpus_root(corpus):
    first = slide_image_index(corpus)

    assert slide_image_index(corpus) is first
    assert slide_image_index(str(corpus)) is first
    clear_slide_image_cache()
    assert slide_image_index(corpus) is not first


def test_png_bytes_are_read_only_when_descriptions_are_cached(corpus, monkeypatch):
    reads: list[str] = []
    real = Path.read_bytes

    def counting(path):
        reads.append(path.name)
        return real(path)

    monkeypatch.setattr(Path, "read_bytes", counting)
    SlideImageIndex.build(corpus)
    assert reads == []

    (corpus / CACHE).parent.mkdir()
    (corpus / CACHE).write_text("\n", encoding="utf-8")  # not empty: every PNG is hashed for its description
    SlideImageIndex.build(corpus, description_model=MODEL)
    assert len(reads) == 9


def test_cached_descriptions_reach_the_assets(corpus):
    describe(corpus, png_bytes("p3"), "A chart of WACC against the debt ratio.")
    describe(corpus, png_bytes("p4"), "Another model's text.", model="other")

    index = SlideImageIndex.build(corpus, description_model=MODEL)

    descriptions = {asset.page: asset.description for asset in index.by_doc[DOC] if asset.description}
    assert descriptions == {3: "A chart of WACC against the debt ratio."}
    assert index.by_doc_page[(DOC, 3)][0].sha256 == hashlib.sha256(png_bytes("p3")).hexdigest()
    shared = slide_image_index(corpus, description_model=MODEL)
    assert shared.by_doc_page[(DOC, 3)][0].description == "A chart of WACC against the debt ratio."


# --- wiring into the retrievers ----------------------------------------------------------------------------------


def slide_row(chunk_id: str, text: str, page_start: int, page_end: int) -> dict:
    return {
        "source_kind": "slides",
        "id": chunk_id,
        "text": text,
        "module": MODULE,
        "doc_type": "slides",
        "file": chunk_id.split("/")[-1].split("#")[0],
        "source_url": "https://example.test/session.pdf",
        "page_start": page_start,
        "page_end": page_end,
        "heading": "The cost of capital",
    }


def test_local_search_attaches_pngs_to_slide_chunks(corpus, make_corpus):
    make_corpus(
        slides=[
            slide_row(f"{DOC}#0001", "The weighted average cost of capital blends equity and debt.", 3, 4),
            slide_row(f"{OTHER_DOC}#0001", "Cost of capital for a private business.", 9, 9),
        ],
        root=corpus,
    )

    found = LocalCorpusRetriever(corpus).search("cost of capital", top_n=2)

    assert {chunk.id: chunk.image_path for chunk in found.chunks} == {
        f"{DOC}#0001": f"{IMAGE_DIR}/{png(3)}",
        f"{OTHER_DOC}#0001": f"{OTHER_DIR}/{png(2)}",
    }
    assert found.reranked_ids == tuple(chunk.id for chunk in found.chunks)


def test_local_search_without_assets_returns_slide_chunks_as_stored(make_corpus):
    root = make_corpus(slides=[slide_row(f"{DOC}#0001", "The cost of capital blends equity and debt.", 3, 4)])
    retriever = LocalCorpusRetriever(root)

    [chunk] = retriever.search("cost of capital", top_n=1).chunks

    assert chunk.image_path == ""
    assert chunk == retriever.get(chunk.id)


def test_cached_descriptions_are_searchable_image_chunks(corpus, make_corpus):
    make_corpus(slides=[slide_row(f"{DOC}#0001", "Unrelated text.", 1, 1)], root=corpus)
    describe(corpus, png_bytes("p3"), "A chart of the optimal debt ratio where WACC bottoms out.")

    retriever = LocalCorpusRetriever(corpus, description_model=MODEL)
    found = retriever.search("optimal debt ratio chart", top_n=3).chunks

    assert retriever.source_kind_counts() == {"slide": 1, "transcript": 0, "image": 1}
    [image] = [chunk for chunk in found if chunk.source_kind == "image"]
    assert (image.id, image.image_path, image.source) == (f"{IMAGE_DIR}/{png(3)}", f"{IMAGE_DIR}/{png(3)}", DOC)
    assert "WACC bottoms out" in image.text


def test_pinecone_search_attaches_pngs_to_slide_chunks(world, tmp_path):
    doc_id = SLIDE_ID.rsplit("#", 1)[0]
    image_dir = "assets/02-Statistics-101/slides/Session2A_assets"
    root = tmp_path / "corpus"
    add_slide_images(
        root,
        doc_id=doc_id,
        module="02-Statistics-101",
        doc_type="slides",
        image_dir=image_dir,
        pngs={png(2): png_bytes("s2"), png(1): png_bytes("s1")},
    )
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID)
    world.sparse = ranked(TRANSCRIPT_ID, SLIDE_ID)
    world.rerank_order = [SLIDE_TEXT, TRANSCRIPT_TEXT]

    linked = PineconeRetriever(live_settings(), corpus_root=root).search("survivor bias", candidates=50, top_n=2)
    bare = PineconeRetriever(live_settings(), corpus_root=tmp_path / "nowhere").search(
        "survivor bias", candidates=50, top_n=2
    )

    # The fake chunks carry no pages: a slide chunk links to its document's first slide.
    assert [(chunk.id, chunk.image_path) for chunk in linked.chunks] == [
        (SLIDE_ID, f"{image_dir}/{png(1)}"),
        (TRANSCRIPT_ID, ""),
    ]
    assert [chunk.image_path for chunk in bare.chunks] == ["", ""]
    assert linked.reranked_ids == bare.reranked_ids == (SLIDE_ID, TRANSCRIPT_ID)


# --- the deck a SlideDeckViewer pages through (v2 SPEC 8.4) ----------------------------------------------------


def test_a_deck_is_the_chunks_slide_then_the_slides_after_it(corpus):
    index = SlideImageIndex.build(corpus)

    assert [a.served_path for a in index.deck_for(slide_chunk(page=2))] == served(png(2), png(3), png(3, 2), png(4))
    assert [a.served_path for a in index.deck_for(slide_chunk(page=2), size=2)] == served(png(2), png(3))
    assert [a.served_path for a in index.deck_for(slide_chunk(page=7))] == served(png(7))  # the last slide
    assert index.deck_for(slide_chunk(page=2), size=0) == ()
    assert index.deck_for(slide_chunk(1, 2, source="unknown/doc.md")) == ()


def test_the_composer_gives_a_slide_card_its_deck_as_bff_urls(corpus, monkeypatch):
    from ragbot import a2ui_composer
    from ragbot.a2ui_contract import BFF_ASSET_PREFIX, WIDGETS_SURFACE_ID
    from ragbot.corpus_index import asset_url

    monkeypatch.setattr(a2ui_composer, "slide_image_index", lambda: SlideImageIndex.build(corpus))
    image = slide_chunk(page=4, image_path=served(png(4))[0], kind="image")

    card = a2ui_composer._slide_deck(1, image)

    assert [slide["imagePath"] for slide in card["slides"]] == served(png(4), png(5), png(7))
    assert all(slide["assetUrl"] == asset_url(slide["imagePath"]) for slide in card["slides"])
    assert all(slide["assetUrl"].startswith(BFF_ASSET_PREFIX) for slide in card["slides"])
    assert [slide["page"] for slide in card["slides"]] == [4, 5, 7]
    messages = a2ui_composer._surface_messages(WIDGETS_SURFACE_ID, [{**card, "id": "root"}])
    a2ui_composer.validate_messages(messages)  # the catalog accepts the deck
    a2ui_composer._check_slide_urls(messages)
    messages[1]["updateComponents"]["components"][0]["slides"][1]["assetUrl"] = "https://elsewhere.test/x.png"
    with pytest.raises(ValueError, match="not a BFF asset URL"):
        a2ui_composer._check_slide_urls(messages)


def test_a_slide_card_without_a_deck_on_disk_has_no_slides(tmp_path, monkeypatch):
    from ragbot import a2ui_composer

    monkeypatch.setattr(a2ui_composer, "slide_image_index", lambda: SlideImageIndex(tmp_path))  # no assets/

    assert "slides" not in a2ui_composer._slide_deck(
        1, slide_chunk(page=4, image_path="assets/x/page-4.png", kind="image")
    )


# --- slide chunks linked to their PNGs feed the SlideDeckViewer (V2-A1) ----------------------------------------

SLIDE_ROWS = (
    (f"{DOC}#0001", "The weighted average cost of capital blends the cost of equity and the cost of debt.", 2, 2),
    (f"{OTHER_DOC}#0001", "A private business has a cost of capital too.", 9, 9),
)


def slide_corpus(make_corpus, root: Path | None = None) -> Path:
    return make_corpus(slides=[slide_row(*row) for row in SLIDE_ROWS], root=root)


def viewer_request(chunks, root: Path | None = None):
    from ragbot.ai.offline_models import WidgetRequest

    return WidgetRequest(
        question="What is the cost of capital?",
        answer="It is a weighted average [1].",
        excerpts=tuple(chunks),
        target_widget="SlideDeckViewer",
        target_preset=None,
        guided_experiment="Page through the slides.",
        corpus_root=root,
    )


def widget_components(messages) -> list[dict]:
    return [
        component for message in messages for component in message.get("updateComponents", {}).get("components", [])
    ]


def test_a_slide_chunk_with_linked_pngs_renders_a_multi_slide_viewer(corpus, make_corpus):
    from ragbot import a2ui_composer
    from ragbot.a2ui_contract import BFF_ASSET_PREFIX
    from ragbot.ai.offline_models import build_widget_surface, plan_widget, shows_evidence

    slide_corpus(make_corpus, corpus)
    chunks = LocalCorpusRetriever(corpus).search("weighted average cost of capital", top_n=2).chunks
    lead = chunks[0]

    assert lead.source_kind == "slide" and lead.image_path == f"{IMAGE_DIR}/{png(2)}"  # linked, still a slide chunk
    assert shows_evidence("SlideDeckViewer", lead)
    assert plan_widget(viewer_request(chunks, corpus)) == ("SlideDeckViewer", None, False)

    for messages, names in (
        build_widget_surface(viewer_request(chunks, corpus)),
        build_widget_surface(viewer_request(chunks), corpus_root=corpus),  # the root as an argument instead
    ):
        assert names == ["SlideDeckViewer"]
        a2ui_composer.validate_messages(messages)
        a2ui_composer._check_slide_urls(messages)
        [viewer] = [item for item in widget_components(messages) if item["component"] == "SlideDeckViewer"]
        assert viewer["chunkId"] == lead.id and viewer["imagePath"] == lead.image_path
        assert viewer["assetUrl"].startswith(BFF_ASSET_PREFIX) and viewer["page"] == 2
        assert [slide["imagePath"] for slide in viewer["slides"]] == served(png(2), png(3), png(3, 2), png(4))
        assert [slide["page"] for slide in viewer["slides"]] == [2, 3, 3, 4]
        assert not [item for item in widget_components(messages) if item["component"] == "ExcerptComparisonPanel"]


def test_the_sources_surface_gives_a_used_slide_chunk_its_deck(corpus, make_corpus):
    from ragbot import a2ui_composer
    from ragbot.answer import Answer

    slide_corpus(make_corpus, corpus)
    chunks = LocalCorpusRetriever(corpus).search("weighted average cost of capital", top_n=2).chunks
    answer = Answer(text="It is a weighted average [1].", chunks=list(chunks), model="test-model")

    messages = a2ui_composer.build_sources_surface(answer, [1], corpus_root=corpus)

    a2ui_composer.validate_messages(messages)
    used, unused = widget_components(messages)[1:]
    assert used["component"] == "SlideDeckViewer" and len(used["slides"]) == MAX_SLIDES
    assert used["page"] == 2 and used["slides"][0]["imagePath"] == used["imagePath"] == chunks[0].image_path
    assert unused["component"] == "SourceCitationCard"  # the answer did not use it: no image
    block = a2ui_composer._excerpt_block([*chunks, slide_chunk(kind="transcript", image_path=chunks[0].image_path)])
    assert block.count("image_path=") == 2 and f'image_path="{chunks[0].image_path}"' in block
    # Under a root that holds other slides the card keeps its own image and takes no foreign deck.
    foreign = replace(chunks[0], image_path=f"assets/{MODULE}/else.png")
    assert "slides" not in a2ui_composer._slide_deck(1, foreign, corpus_root=corpus)


def test_the_same_corpus_without_pngs_falls_back_to_the_excerpt_panel(make_corpus):
    from ragbot import a2ui_composer
    from ragbot.ai.offline_models import build_widget_surface, plan_widget, shows_evidence
    from ragbot.answer import Answer

    root = slide_corpus(make_corpus)  # the same slide chunks, no assets/ folder
    chunks = LocalCorpusRetriever(root).search("weighted average cost of capital", top_n=2).chunks

    assert [chunk.image_path for chunk in chunks] == ["", ""]
    assert not any(shows_evidence("SlideDeckViewer", chunk) for chunk in chunks)
    assert plan_widget(viewer_request(chunks, root)) == ("ExcerptComparisonPanel", None, True)
    messages, names = build_widget_surface(viewer_request(chunks, root))
    a2ui_composer.validate_messages(messages)
    assert names == ["ExcerptComparisonPanel"]
    assert [item["component"] for item in widget_components(messages)] == ["ExcerptComparisonPanel"]
    assert plan_widget(viewer_request((), root)) == ("FormulaBreakdownCard", None, True)  # no excerpt at all
    sources = a2ui_composer.build_sources_surface(
        Answer(text="It is a weighted average [1].", chunks=list(chunks), model="test-model"), [1], corpus_root=root
    )
    a2ui_composer.validate_messages(sources)
    assert {item["component"] for item in widget_components(sources)[1:]} == {"SourceCitationCard"}


@pytest.mark.parametrize(
    ("kind", "path", "expected"),
    [
        ("slide", f"{IMAGE_DIR}/{png(2)}", f"{IMAGE_DIR}/{png(2)}"),
        ("image", f"  {IMAGE_DIR}/{png(2)} ", f"{IMAGE_DIR}/{png(2)}"),
        ("transcript", f"{IMAGE_DIR}/{png(2)}", ""),  # not a kind that carries a slide
        ("slide", "", ""),
        ("slide", "   ", ""),
        ("image", "../outside.png", ""),  # not under assets/
        ("image", "assets/../outside.png", ""),
        ("image", "assets//double.png", ""),
        ("image", "assets/slides/page.jpg", ""),  # the asset route serves PNGs only
        ("image", "assets\\slides\\page.png", ""),
        ("image", "assets/slides/pa\x00ge.png", ""),
    ],
)
def test_only_a_slide_or_image_chunk_with_a_served_png_path_feeds_a_viewer(kind, path, expected):
    from ragbot.a2ui_composer import has_slide_png, slide_png_path
    from ragbot.ai.offline_models import shows_evidence

    chunk = slide_chunk(page=2, image_path=path, kind=kind)

    assert slide_png_path(chunk) == expected
    assert has_slide_png(chunk) is shows_evidence("SlideDeckViewer", chunk) is bool(expected)


def test_a_course_can_feed_a_slide_viewer_only_when_pngs_are_linked_for_its_modules(corpus, tmp_path):
    from ragbot.a2ui_composer import slide_pngs_available
    from ragbot.ai.offline_models import evidence_available

    kinds = {"slide", "transcript"}  # the committed corpus: no image chunk

    assert evidence_available("SlideDeckViewer", kinds, ("valuation-online",), corpus_root=corpus)
    assert evidence_available("SlideDeckViewer", kinds, ("accounting", MODULE), corpus_root=corpus)  # a raw name
    assert evidence_available("SlideDeckViewer", kinds, ("valuation",), corpus_root=corpus)  # the unified course
    assert evidence_available("SlideDeckViewer", kinds, corpus_root=corpus)  # no modules: any module
    assert not evidence_available("SlideDeckViewer", kinds, ("accounting", "statistics"), corpus_root=corpus)
    assert not evidence_available("SlideDeckViewer", kinds, ("valuation-online",), corpus_root=tmp_path)  # no assets/
    assert not evidence_available("SlideDeckViewer", kinds, corpus_root=tmp_path)
    assert evidence_available("SlideDeckViewer", {"image"}, ("accounting",), corpus_root=tmp_path)  # image chunks
    assert evidence_available("LectureVideoCard", kinds) and not evidence_available("LectureVideoCard", {"slide"})
    assert evidence_available("ValuationCalculator", set()) and evidence_available("ExcerptComparisonPanel", set())
    assert slide_pngs_available(("valuation-online",), corpus_root=corpus)
    assert not slide_pngs_available(("statistics",), corpus_root=corpus)
