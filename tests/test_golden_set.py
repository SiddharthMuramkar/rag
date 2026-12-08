"""Checks for eval/golden_set.json, the golden question set for the eval harness."""

import json
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
GOLDEN_SET_PATH = REPO_ROOT / "eval" / "golden_set.json"
CHUNK_FILES = [
    REPO_ROOT / "prepared" / "chunks.jsonl",
    REPO_ROOT / "prepared" / "transcripts" / "chunks.jsonl",
]
REQUIRED_FIELDS = {
    "id": str,
    "question": str,
    "expected_chunk_ids": list,
    "out_of_corpus": bool,
    "kind": str,
    "notes": str,
}
KINDS = {"slide", "transcript", "image"}


@pytest.fixture(scope="module")
def golden_set():
    with GOLDEN_SET_PATH.open(encoding="utf-8") as fh:
        return json.load(fh)


@pytest.fixture(scope="module")
def chunk_ids():
    ids = set()
    for path in CHUNK_FILES:
        with path.open(encoding="utf-8") as fh:
            for line in fh:
                if line.strip():
                    ids.add(json.loads(line)["id"])
    return ids


def test_file_loads_as_json_list(golden_set):
    assert isinstance(golden_set, list)


def test_has_exactly_20_questions(golden_set):
    assert len(golden_set) == 20


def test_items_have_required_fields(golden_set):
    for item in golden_set:
        for field, expected_type in REQUIRED_FIELDS.items():
            assert field in item, f"{item.get('id')} missing {field}"
            assert isinstance(item[field], expected_type), f"{item.get('id')}.{field}"
        assert item["kind"] in KINDS, item["id"]


def test_exactly_two_out_of_corpus(golden_set):
    out = [item for item in golden_set if item["out_of_corpus"]]
    assert len(out) == 2
    for item in out:
        assert item["expected_chunk_ids"] == [], item["id"]


def test_kinds_cover_slide_transcript_image(golden_set):
    assert {item["kind"] for item in golden_set} == KINDS


def test_every_expected_chunk_id_exists(golden_set, chunk_ids):
    missing = [
        (item["id"], cid)
        for item in golden_set
        for cid in item["expected_chunk_ids"]
        if cid not in chunk_ids
    ]
    assert missing == []
