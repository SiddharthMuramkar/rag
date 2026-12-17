"""ingest() with slide images: image Chunks, description cache, failures, quota.

Pinecone is faked at the SDK boundary (fake_pinecone fixture). The vision model is
faked by injecting a describer: a plain function from PNG bytes to description text.
"""

import hashlib
from dataclasses import replace

import pytest

from ragbot.config import LITHOSAI_MODEL, Settings
from ragbot.images import DescriptionCache, DescriptionError, VisionAccessError
from ragbot.ingest import IngestOptions, QuotaRefusedError, ingest
from tests.conftest import NO_SLEEP, add_slide_images, slide_record

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}
DOC_ID = "01-Accounting-101/postclass/session2Atest.md"
IMAGE_DIR = "assets/01-Accounting-101/postclass/session2Atest_assets"
SERVED = f"{IMAGE_DIR}/session2Atest.pdf-0003-01.png"


def options(tmp_path, describe, **overrides) -> IngestOptions:
    return IngestOptions(
        settings=Settings.from_env(KEYS),
        sleep=NO_SLEEP,
        describe=describe,
        image_cache_path=tmp_path / "image-descriptions.jsonl",
        **overrides,
    )


def settings_for(answer_model: str) -> Settings:
    return Settings.from_env({**KEYS, "RAGBOT_ANSWER_MODEL": answer_model})


def add_one_slide_image(root, data=b"PNG slide three"):
    add_slide_images(
        root,
        doc_id=DOC_ID,
        module="01-Accounting-101",
        doc_type="test",
        image_dir=IMAGE_DIR,
        pngs={"session2Atest.pdf-0003-01.png": data},
    )


def test_slide_image_is_indexed_as_one_image_chunk_whose_text_is_the_description(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)

    report = ingest(root, options(tmp_path, describe=lambda chunk_id, png: "A bar chart of sales by quarter."))

    stored = clients[0].store["course"][SERVED]
    assert stored["text"] == "A bar chart of sales by quarter."
    assert stored["source_kind"] == "image"
    assert stored["source"] == DOC_ID
    assert stored["image_path"] == SERVED
    assert stored["page"] == 3
    assert report.added == 2  # the slide text chunk and the image chunk


def test_unchanged_image_on_rerun_makes_no_vision_call(make_corpus, fake_pinecone, tmp_path):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    calls: list[bytes] = []

    def describe(chunk_id: str, png: bytes) -> str:
        calls.append(png)
        return "A bar chart of sales by quarter."

    ingest(root, options(tmp_path, describe))
    report = ingest(root, options(tmp_path, describe))

    assert len(calls) == 1, "the second run must hit the description cache"
    assert (report.added, report.updated, report.unchanged) == (0, 0, 2)


def test_byte_identical_images_in_two_decks_are_described_once(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    same = b"identical slide bytes"
    add_one_slide_image(root, data=same)
    other_dir = "assets/01-Accounting-101/postclass/session2Asoln_assets"
    add_slide_images(
        root,
        doc_id="01-Accounting-101/postclass/session2Asoln.md",
        module="01-Accounting-101",
        doc_type="soln",
        image_dir=other_dir,
        pngs={"session2Asoln.pdf-0003-01.png": same},
    )
    calls: list[bytes] = []

    def describe(chunk_id: str, png: bytes) -> str:
        calls.append(png)
        return "One shared description."

    report = ingest(root, options(tmp_path, describe))

    assert len(calls) == 1, "identical bytes are one vision call"
    assert report.images_described == 1 and report.images_from_cache == 1
    store = clients[0].store["course"]
    assert (
        store[SERVED]["text"]
        == store[f"{other_dir}/session2Asoln.pdf-0003-01.png"]["text"]
        == "One shared description."
    )


def test_uncached_images_are_described_by_the_configured_answer_model(
    make_corpus, fake_pinecone, tmp_path, monkeypatch
):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    seen_models: list[str] = []

    def fake_factory(api_key, model):
        seen_models.append(model)
        return lambda chunk_id, png: "Built from settings."

    monkeypatch.setattr("ragbot.ingest.make_describer", fake_factory)
    ingest(
        root,
        IngestOptions(
            settings=settings_for("custom/vision-model"), sleep=NO_SLEEP, image_cache_path=tmp_path / "c.jsonl"
        ),
    )

    assert seen_models == ["custom/vision-model"]


def test_a_description_made_by_one_vision_model_is_not_reused_for_another(make_corpus, fake_pinecone, tmp_path):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    cache_path = tmp_path / "image-descriptions.jsonl"
    first_calls: list[bytes] = []
    second_calls: list[bytes] = []

    ingest(
        root,
        IngestOptions(
            settings=settings_for("model-a"),
            sleep=NO_SLEEP,
            image_cache_path=cache_path,
            describe=lambda chunk_id, png: first_calls.append(png) or "From model A.",
        ),
    )
    report = ingest(
        root,
        IngestOptions(
            settings=settings_for("model-b"),
            sleep=NO_SLEEP,
            image_cache_path=cache_path,
            describe=lambda chunk_id, png: second_calls.append(png) or "From model B.",
        ),
    )

    assert len(first_calls) == 1
    assert len(second_calls) == 1, "a cache entry written under model-a is a miss under model-b"
    assert report.images_described == 1


def test_text_only_corpus_never_builds_a_vision_client(make_corpus, fake_pinecone, tmp_path, monkeypatch):
    fake_pinecone(index_exists=True)

    def boom(api_key, model):
        raise AssertionError("no slide images means no vision client")

    monkeypatch.setattr("ragbot.ingest.make_describer", boom)
    root = make_corpus(slides=[slide_record(1)])

    report = ingest(
        root, IngestOptions(settings=Settings.from_env(KEYS), sleep=NO_SLEEP, image_cache_path=tmp_path / "c.jsonl")
    )

    assert report.added == 1


def test_cached_images_on_rerun_never_build_a_vision_client(make_corpus, fake_pinecone, tmp_path, monkeypatch):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    ingest(root, options(tmp_path, lambda chunk_id, png: "A bar chart."))

    def boom(api_key, model):
        raise AssertionError("every image is cached, so no vision client is needed")

    monkeypatch.setattr("ragbot.ingest.make_describer", boom)
    report = ingest(
        root,
        IngestOptions(
            settings=Settings.from_env(KEYS), sleep=NO_SLEEP, image_cache_path=tmp_path / "image-descriptions.jsonl"
        ),
    )

    assert report.unchanged == 2


def test_uncached_images_use_the_lithosai_describer_built_from_settings(
    make_corpus, fake_pinecone, tmp_path, monkeypatch
):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    seen_keys: list[str] = []

    def fake_factory(api_key, model):
        seen_keys.append(api_key)
        return lambda chunk_id, png: "Built from settings."

    monkeypatch.setattr("ragbot.ingest.make_describer", fake_factory)
    ingest(root, IngestOptions(settings=Settings.from_env(KEYS), sleep=NO_SLEEP, image_cache_path=tmp_path / "c.jsonl"))

    assert seen_keys == ["li-test"]


def test_account_refusal_stops_the_run_before_any_index_write(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)

    def refused(chunk_id: str, png: bytes) -> str:
        raise VisionAccessError("HTTP 402: insufficient credit")

    with pytest.raises(VisionAccessError, match="402"):
        ingest(root, options(tmp_path, refused))
    assert all(c.upserts == [] and c.deletes == [] and c.created == [] for c in clients), (
        "nothing is written when the account refuses the run"
    )


def test_dry_run_makes_no_network_call_and_counts_images_from_the_local_cache(make_corpus, monkeypatch, tmp_path):
    def boom(*args, **kwargs):
        raise AssertionError("a dry run must not construct a Pinecone or vision client")

    monkeypatch.setattr("ragbot.ingest.Pinecone", boom)
    monkeypatch.setattr("ragbot.ingest.make_describer", boom)
    cache_path = tmp_path / "image-descriptions.jsonl"
    DescriptionCache(cache_path, LITHOSAI_MODEL).put(hashlib.sha256(b"cached slide").hexdigest(), "x" * 200)
    root = make_corpus(slides=[slide_record(1, text="a" * 400)])
    add_slide_images(
        root,
        doc_id=DOC_ID,
        module="01-Accounting-101",
        doc_type="test",
        image_dir=IMAGE_DIR,
        pngs={
            "session2Atest.pdf-0001-01.png": b"cached slide",
            "session2Atest.pdf-0002-01.png": b"new slide",
            "session2Atest.pdf-0003-01.png": b"new slide",  # same bytes as page 2
        },
    )

    report = ingest(root, IngestOptions(settings=Settings.from_env(KEYS), dry_run=True, image_cache_path=cache_path))

    assert report.dry_run is True
    assert (report.images, report.images_from_cache, report.images_to_describe) == (3, 1, 1)
    assert report.total_chunks == 2  # the slide text chunk and the one cached image
    assert report.estimated_embed_tokens == 100 + 50, "cached descriptions count; uncached ones are not guessed"


def test_quota_guard_refuses_before_any_vision_call_when_the_planned_images_exceed_the_budget(
    make_corpus, fake_pinecone, tmp_path
):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    ingest(root, options(tmp_path, lambda chunk_id, png: "unused"))  # text chunk only, no images yet

    add_one_slide_image(root)
    calls: list[bytes] = []

    def describe(chunk_id: str, png: bytes) -> str:
        calls.append(png)
        return "y" * 400

    refused = IngestOptions(
        settings=replace(Settings.from_env(KEYS), monthly_embed_token_budget=50),
        sleep=NO_SLEEP,
        describe=describe,
        image_cache_path=tmp_path / "image-descriptions.jsonl",
    )
    with pytest.raises(QuotaRefusedError, match="before any vision call"):
        ingest(root, refused)
    assert calls == [], "the guard refuses before the first vision call"
    assert len(clients[0].upserts) == 1, "the refused run must not upsert the image chunk"


def test_confirm_quota_lets_a_planned_over_budget_run_describe_and_write(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    options_over = IngestOptions(
        settings=replace(Settings.from_env(KEYS), monthly_embed_token_budget=50),
        sleep=NO_SLEEP,
        describe=lambda chunk_id, png: "A bar chart.",
        image_cache_path=tmp_path / "image-descriptions.jsonl",
        confirm_quota=True,
    )

    report = ingest(root, options_over)

    assert report.added == 2
    assert SERVED in clients[0].stored_ids()


def test_exact_guard_refuses_before_any_write_when_real_descriptions_exceed_the_budget(
    make_corpus, fake_pinecone, tmp_path
):
    """The planned figure (250 tokens) passes, but a 2,000-character description is 500 tokens."""
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    run = IngestOptions(
        settings=replace(Settings.from_env(KEYS), monthly_embed_token_budget=300),
        sleep=NO_SLEEP,
        describe=lambda chunk_id, png: "z" * 2000,
        image_cache_path=tmp_path / "image-descriptions.jsonl",
    )

    with pytest.raises(QuotaRefusedError, match="Refusing ingest: estimated"):
        ingest(root, run)
    assert all(c.upserts == [] and c.deletes == [] for c in clients), "the exact check runs before any write"


def test_image_chunk_has_flat_metadata_and_source_kind_image_while_slides_stay_slide(
    make_corpus, fake_pinecone, tmp_path
):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    ingest(root, options(tmp_path, lambda chunk_id, png: "A bar chart."))

    store = clients[0].store["course"]
    image_doc = store[SERVED]
    text_doc = store[slide_record(1)["id"]]
    assert image_doc["source_kind"] == "image"
    assert text_doc["source_kind"] == "slide"
    for key, value in image_doc.items():
        if key == "_id":
            continue
        assert isinstance(value, (str, int, float, bool)), f"{key} is {type(value).__name__}"


def test_failed_description_is_reported_by_id_and_the_run_continues(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_slide_images(
        root,
        doc_id=DOC_ID,
        module="01-Accounting-101",
        doc_type="test",
        image_dir=IMAGE_DIR,
        pngs={"session2Atest.pdf-0003-01.png": b"good", "session2Atest.pdf-0004-01.png": b"bad"},
    )

    def describe(chunk_id: str, png: bytes) -> str:
        if png == b"bad":
            raise DescriptionError("model returned nothing usable")
        return "A bar chart."

    report = ingest(root, options(tmp_path, describe))

    assert report.description_failed_ids == [f"{IMAGE_DIR}/session2Atest.pdf-0004-01.png"]
    assert "model returned nothing usable" in report.first_description_failure
    assert (report.added, report.failed) == (2, 0), "the text chunk and the good image are still written"
    assert set(clients[0].stored_ids()) == {slide_record(1)["id"], f"{IMAGE_DIR}/session2Atest.pdf-0003-01.png"}


def test_failed_description_is_retried_and_written_on_the_next_run(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)

    def broken(chunk_id: str, png: bytes) -> str:
        raise DescriptionError("timeout")

    first = ingest(root, options(tmp_path, broken))
    second = ingest(root, options(tmp_path, lambda chunk_id, png: "A bar chart."))

    assert first.description_failed_ids == [SERVED]
    assert (second.added, second.description_failed_ids) == (1, [])
    assert clients[0].store["course"][SERVED]["text"] == "A bar chart."


def test_failed_description_of_a_changed_image_keeps_its_old_index_state(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root, data=b"version A")
    ingest(root, options(tmp_path, lambda chunk_id, png: "old description"))

    (root / SERVED).write_bytes(b"version B")  # changed, but its description fails
    report = ingest(root, options(tmp_path, broken_describer))

    assert report.description_failed_ids == [SERVED]
    assert report.deleted == 0, "a failed item keeps its old state; it is not deleted as stale"
    assert clients[0].store["course"][SERVED]["text"] == "old description"


def broken_describer(chunk_id: str, png: bytes) -> str:
    raise DescriptionError("timeout")


def test_same_image_listed_by_two_manifest_rows_is_rejected_before_any_index_write(
    make_corpus, fake_pinecone, tmp_path
):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    add_one_slide_image(root)  # a second manifest row for the same image_dir

    with pytest.raises(ValueError, match="duplicate chunk id"):
        ingest(root, options(tmp_path, lambda chunk_id, png: "described"))
    assert clients == [], "the duplicate check runs before any Pinecone client is built"


def test_changed_image_is_re_described_and_only_its_chunk_is_rewritten(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root, data=b"version A")
    ingest(root, options(tmp_path, lambda chunk_id, png: f"described {png.decode()}"))

    (root / SERVED).write_bytes(b"version B")  # same path, new bytes
    report = ingest(root, options(tmp_path, lambda chunk_id, png: f"described {png.decode()}"))

    assert clients[0].store["course"][SERVED]["text"] == "described version B"
    assert (report.added, report.updated, report.unchanged) == (0, 1, 1)
    rewritten = [doc["_id"] for _, docs in clients[0].upserts[1:] for doc in docs]
    assert rewritten == [SERVED]


def test_dry_run_rejects_the_same_duplicate_ids_as_a_real_run(make_corpus, monkeypatch, tmp_path):
    monkeypatch.setattr("ragbot.ingest.Pinecone", lambda *a, **k: pytest.fail("no client on a dry run"))
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    add_one_slide_image(root)  # a second manifest row for the same image_dir

    with pytest.raises(ValueError, match="duplicate chunk id"):
        ingest(
            root, IngestOptions(settings=Settings.from_env(KEYS), dry_run=True, image_cache_path=tmp_path / "c.jsonl")
        )


def test_every_description_failing_still_writes_the_full_text_index(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    slides = [slide_record(1), slide_record(2)]
    root = make_corpus(slides=slides)
    add_one_slide_image(root)

    report = ingest(root, options(tmp_path, broken_describer))

    assert (report.added, report.images_described, report.description_failed_ids) == (2, 0, [SERVED])
    assert set(clients[0].stored_ids()) == {slide["id"] for slide in slides}, "text retrieval is not blocked by images"


# --- Skip mode (--skip-images): no vision call; uncached images are left out and never deleted ---

CACHED_SERVED = f"{IMAGE_DIR}/session2Atest.pdf-0001-01.png"
UNCACHED_SERVED = f"{IMAGE_DIR}/session2Atest.pdf-0002-01.png"


def add_images(root, pngs):
    add_slide_images(
        root,
        doc_id=DOC_ID,
        module="01-Accounting-101",
        doc_type="test",
        image_dir=IMAGE_DIR,
        pngs=pngs,
    )


def seed_cache(tmp_path, png: bytes, text: str) -> None:
    DescriptionCache(tmp_path / "image-descriptions.jsonl", LITHOSAI_MODEL).put(hashlib.sha256(png).hexdigest(), text)


def unused_describe(chunk_id: str, png: bytes) -> str:
    raise AssertionError("skip mode must not describe an image")


@pytest.fixture
def no_vision_client(monkeypatch):
    def boom(api_key, model):
        raise AssertionError("skip mode must not build the vision client")

    monkeypatch.setattr("ragbot.ingest.make_describer", boom)


def test_skip_images_makes_zero_describe_calls(make_corpus, fake_pinecone, tmp_path, no_vision_client):
    fake_pinecone(index_exists=True)
    seed_cache(tmp_path, b"cached slide", "A cached chart.")
    root = make_corpus(slides=[slide_record(1)])
    add_images(root, {"session2Atest.pdf-0001-01.png": b"cached slide", "session2Atest.pdf-0002-01.png": b"uncached"})

    report = ingest(root, options(tmp_path, unused_describe, skip_images=True))

    assert report.images_described == 0 and report.description_failed_ids == []


def test_skip_images_indexes_cached_descriptions_and_leaves_uncached_images_out(
    make_corpus, fake_pinecone, tmp_path, no_vision_client
):
    clients = fake_pinecone(index_exists=True)
    seed_cache(tmp_path, b"cached slide", "A cached chart.")
    root = make_corpus(slides=[slide_record(1)])
    add_images(root, {"session2Atest.pdf-0001-01.png": b"cached slide", "session2Atest.pdf-0002-01.png": b"uncached"})

    report = ingest(root, options(tmp_path, unused_describe, skip_images=True))

    assert clients[0].store["course"][CACHED_SERVED]["text"] == "A cached chart."
    assert UNCACHED_SERVED not in clients[0].stored_ids()
    assert (report.added, report.failed) == (2, 0), "the slide text chunk and the cached image chunk"
    assert (report.images, report.images_from_cache, report.images_skipped, report.images_described) == (2, 1, 1, 0)


def test_skip_images_never_upserts_or_deletes_an_uncached_image_chunk_already_in_the_index(
    make_corpus, fake_pinecone, tmp_path, no_vision_client
):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root, data=b"version A")
    ingest(root, options(tmp_path, lambda chunk_id, png: "old description"))
    (root / SERVED).write_bytes(b"version B")  # changed, so its hash is not in the cache
    upserts_before, deletes_before = len(clients[0].upserts), len(clients[0].deletes)

    report = ingest(root, options(tmp_path, unused_describe, skip_images=True))

    new_upserts = clients[0].upserts[upserts_before:]
    new_deletes = clients[0].deletes[deletes_before:]
    assert all(SERVED not in [doc["_id"] for doc in docs] for _, docs in new_upserts)
    assert all(SERVED not in ids for _, ids in new_deletes)
    assert (report.deleted, report.images_skipped) == (0, 1)
    assert clients[0].store["course"][SERVED]["text"] == "old description", "the old state is kept, not rewritten"


def test_skip_images_span_records_images_skipped(make_corpus, fake_pinecone, tmp_path, no_vision_client, capfire):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_images(root, {"session2Atest.pdf-0002-01.png": b"uncached"})

    ingest(root, options(tmp_path, unused_describe, skip_images=True))

    exported = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    run = next(span for span in exported if span["name"] == "ingest")
    assert run["attributes"]["images_skipped"] == 1


def test_dry_run_with_skip_images_reports_skipped_images_without_a_vision_estimate(make_corpus, monkeypatch, tmp_path):
    def boom(*args, **kwargs):
        raise AssertionError("a dry run must not construct a Pinecone or vision client")

    monkeypatch.setattr("ragbot.ingest.Pinecone", boom)
    monkeypatch.setattr("ragbot.ingest.make_describer", boom)
    cache_path = tmp_path / "image-descriptions.jsonl"
    DescriptionCache(cache_path, LITHOSAI_MODEL).put(hashlib.sha256(b"cached slide").hexdigest(), "x" * 200)
    root = make_corpus(slides=[slide_record(1, text="a" * 400)])
    add_images(
        root,
        {
            "session2Atest.pdf-0001-01.png": b"cached slide",
            "session2Atest.pdf-0002-01.png": b"new slide",
            "session2Atest.pdf-0003-01.png": b"new slide",  # same bytes as page 2
        },
    )

    report = ingest(
        root,
        IngestOptions(settings=Settings.from_env(KEYS), dry_run=True, skip_images=True, image_cache_path=cache_path),
    )

    assert (report.images, report.images_from_cache, report.images_skipped, report.images_to_describe) == (3, 1, 2, 0)
    assert report.total_chunks == 2  # the slide text chunk and the one cached image
    assert report.estimated_embed_tokens == 100 + 50, "skipped images have no vision estimate"

    without_skip = ingest(
        root, IngestOptions(settings=Settings.from_env(KEYS), dry_run=True, image_cache_path=cache_path)
    )
    assert (without_skip.images_skipped, without_skip.images_to_describe) == (0, 1), "no flag: unchanged"
