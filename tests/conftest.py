"""Shared fixtures: a tiny synthetic corpus and a fake Pinecone client.

The fake sits at the Pinecone SDK boundary (an external service), so unit
tests never touch the network.
"""

import json
from pathlib import Path

import pytest


def slide_record(i: int, text: str | None = None) -> dict:
    return {
        "source_kind": "slides",
        "id": f"01-Accounting-101/postclass/session{i}.md#0000",
        "text": text if text is not None else f"slide body {i}",
        "module": "01-Accounting-101",
        "doc_type": "soln",
        "file": f"session{i}.md",
        "source_url": f"https://example.com/session{i}.pdf",
        "page_start": 1,
        "page_end": 2,
        "heading": f"Heading {i}",
    }


def transcript_record(i: int, text: str | None = None, courses=None) -> dict:
    record = {
        "id": f"transcripts/01_foundations_of_finance/vid{i}#0000",
        "text": text if text is not None else f"transcript body {i}",
        "source_kind": "transcript",
        "module": "01_foundations_of_finance",
        "doc_type": "session",
        "index": "01",
        "title": f"Session {i}",
        "video_id": f"vid{i}",
        "source_url": f"https://example.com/watch?v=vid{i}",
        "channel": "Example",
        "duration": "1m 0s",
        "file": "01_intro.md",
        "chunk_no": 0,
        "chunk_count": 1,
    }
    if courses is not None:
        record["courses"] = courses
    return record


def write_jsonl(path: Path, records: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for record in records:
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")


@pytest.fixture
def make_corpus(tmp_path):
    """Write a corpus root with the two prepared chunk files and return its path."""

    def _make(slides=(), transcripts=(), root: Path | None = None) -> Path:
        base = root or tmp_path / "corpus"
        write_jsonl(base / "prepared" / "chunks.jsonl", list(slides))
        write_jsonl(base / "prepared" / "transcripts" / "chunks.jsonl", list(transcripts))
        return base

    return _make


class FakeIndexes:
    def __init__(self, existing: bool, owner: "FakePinecone"):
        self._owner = owner
        self._exists = existing

    def exists(self, name):
        return self._exists

    def create(self, **kwargs):
        self._owner.created.append(kwargs)
        self._exists = True
        return kwargs


class FakeDocuments:
    def __init__(self, owner: "FakePinecone"):
        self._owner = owner

    def upsert(self, *, namespace, documents, timeout=None):
        if self._owner.upsert_errors:
            raise self._owner.upsert_errors.pop(0)
        self._owner.upserts.append((namespace, list(documents)))
        return {"upserted_count": len(documents)}


class FakeIndex:
    def __init__(self, owner: "FakePinecone"):
        self.documents = FakeDocuments(owner)


class FakePinecone:
    """Stands in for pinecone.Pinecone. Records every call for assertions."""

    def __init__(self, api_key=None, *, index_exists=True, upsert_errors=None):
        self.api_key = api_key
        self.created: list[dict] = []
        self.upserts: list[tuple[str, list[dict]]] = []
        self.upsert_errors = list(upsert_errors or [])
        self.indexes = FakeIndexes(index_exists, self)
        self._index = FakeIndex(self)

    def index(self, name="", **_):
        return self._index


@pytest.fixture
def fake_pinecone(monkeypatch):
    """Patch ragbot.ingest.Pinecone with a FakePinecone factory and return the instances."""
    instances: list[FakePinecone] = []

    def configure(index_exists=True, upsert_errors=None):
        def factory(api_key=None, **kwargs):
            client = FakePinecone(api_key, index_exists=index_exists, upsert_errors=upsert_errors)
            instances.append(client)
            return client

        monkeypatch.setattr("ragbot.ingest.Pinecone", factory)
        return instances

    return configure
