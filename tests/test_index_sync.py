"""Re-indexing a hosted index must spend embedding tokens only on text that is new or changed, and never clear it."""

from __future__ import annotations

import re
from collections.abc import Iterator, Sequence
from types import SimpleNamespace
from typing import Any

import pytest

from core.domain import Chunk
from retrieval.adapters.factory import RetrievalAdapters
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.adapters.pinecone_store import PineconeEmbeddings, PineconeVectorStore
from retrieval.cli import main as retrieval_main
from retrieval.pipeline.index import index_records
from retrieval.pipeline.sync import TOKENS_WITHOUT_APPROVAL, ApprovalRequired, IndexSync, estimate_tokens
from retrieval.ports import SyncStorePort, VectorRecord


def _chunk(number: int, text: str = "Accrual accounting counts a sale when it happens.", **changes: Any) -> Chunk:
    body = f"{text} Passage {number}."
    fields: dict[str, Any] = {
        "chunk_id": f"chunk.t1_lec_01.s{number:03d}",
        "source_id": "source.t1_lec_01",
        "source_kind": "lecture",
        "track_id": "track.1_accounting",
        "module_id": "module.1_accounting",
        "session_ids": ["session.1_00_preview"],
        "concept_ids": ["concept.accrual_vs_cash"],
        "locator": f"Lecture 1 · {number}:00",
        "difficulty": 1,
        "text": body,
        "text_for_embedding": f"Title: Lecture 1\n\n{body}",
    }
    return Chunk.model_validate(fields | changes)


class FakeIndex:
    """The parts of a Pinecone index that syncing uses, with the SDK's response shapes."""

    def __init__(self) -> None:
        self.rows: dict[str, dict[str, Any]] = {}
        self.writes = 0
        self.deletes: list[dict[str, Any]] = []

    def list(self, *, namespace: str) -> Iterator[Any]:
        assert namespace == "diversified"
        ids = sorted(self.rows)
        for start in range(0, len(ids), 3):
            yield SimpleNamespace(vectors=[SimpleNamespace(id=cid) for cid in ids[start : start + 3]])

    def fetch(self, *, ids: Sequence[str], namespace: str) -> Any:
        found = {cid: SimpleNamespace(sparse_values=None, **self.rows[cid]) for cid in ids if cid in self.rows}
        return SimpleNamespace(vectors=found, namespace=namespace)

    def upsert(self, *, vectors: Sequence[dict[str, Any]], namespace: str) -> None:
        self.writes += len(vectors)
        for vector in vectors:
            self.rows[vector["id"]] = {"values": vector["values"], "metadata": vector["metadata"]}

    def delete(self, **kwargs: Any) -> None:
        self.deletes.append(kwargs)
        assert "delete_all" not in kwargs, "a live index must never be cleared"
        for cid in kwargs["ids"]:
            self.rows.pop(cid, None)

    def describe_index_stats(self) -> dict[str, Any]:
        return {"namespaces": {"diversified": {"vector_count": len(self.rows)}}}


class FakeInference:
    """Hosted embedding that counts what it is asked to embed; the vector depends on the text and the model."""

    def __init__(self) -> None:
        self.embedded: list[str] = []
        self.fail_after: int | None = None

    def embed(self, *, model: str, inputs: Sequence[str], parameters: dict[str, Any]) -> Any:
        if self.fail_after is not None and len(self.embedded) >= self.fail_after:
            raise RuntimeError("[429 RESOURCE_EXHAUSTED] embedding token limit")
        self.embedded.extend(inputs)
        rows = [{"values": [float(len(t)), float(sum(map(ord, model + t)) % 97), 1.0, 0.5]} for t in inputs]
        return {"data": rows}


class Hosted:
    """One fake Pinecone project."""

    def __init__(self) -> None:
        self.index = FakeIndex()
        self.inference = FakeInference()
        self.said: list[str] = []

    @property
    def store(self) -> PineconeVectorStore:
        return PineconeVectorStore(index_name="diversified", index=self.index)

    def embeddings(self, model: str = "llama-text-embed-v2") -> PineconeEmbeddings:
        return PineconeEmbeddings(model=model, dimension=4, client=SimpleNamespace(inference=self.inference))

    def sync(self, model: str = "llama-text-embed-v2") -> IndexSync:
        return IndexSync(self.store, self.embeddings(model), say=self.said.append)

    def run(self, chunks: Sequence[Chunk], model: str = "llama-text-embed-v2", **options: Any) -> list[str]:
        """Sync once and return the texts that were embedded."""
        before = len(self.inference.embedded)
        sync = self.sync(model)
        sync.apply(sync.plan(chunks), **options)
        return self.inference.embedded[before:]


@pytest.fixture
def hosted() -> Hosted:
    return Hosted()


CORPUS = [_chunk(n) for n in range(8)]


def test_an_unchanged_corpus_is_never_embedded_again(hosted: Hosted) -> None:
    assert len(hosted.run(CORPUS)) == 8
    writes = hosted.index.writes
    assert hosted.run(CORPUS) == []
    assert hosted.index.writes == writes
    assert hosted.index.deletes == []


def test_only_changed_and_new_text_is_embedded(hosted: Hosted) -> None:
    hosted.run(CORPUS)
    changed = _chunk(3, "Cash accounting counts a sale when the money arrives.")
    embedded = hosted.run([*CORPUS[:3], changed, *CORPUS[4:], _chunk(99)])
    assert sorted(embedded) == sorted([changed.text_for_embedding, _chunk(99).text_for_embedding])
    assert len(hosted.index.rows) == 9


def test_new_labels_keep_the_vector_and_cost_nothing(hosted: Hosted) -> None:
    hosted.run(CORPUS)
    vector = hosted.index.rows[CORPUS[2].chunk_id]["values"]
    relabelled = CORPUS[2].model_copy(update={"difficulty": 4, "session_ids": ["session.1_02_income_statements"]})
    assert hosted.run([*CORPUS[:2], relabelled, *CORPUS[3:]]) == []
    row = hosted.index.rows[CORPUS[2].chunk_id]
    assert row["metadata"]["difficulty"] == 4
    assert row["values"] == vector
    assert hosted.run([*CORPUS[:2], relabelled, *CORPUS[3:]]) == []


def test_passages_that_left_the_corpus_are_deleted_by_id(hosted: Hosted) -> None:
    hosted.run(CORPUS)
    assert hosted.run(CORPUS[:5]) == []
    assert sorted(hosted.index.rows) == [c.chunk_id for c in CORPUS[:5]]
    assert [set(d) for d in hosted.index.deletes] == [{"ids", "namespace"}]


def test_another_embedding_model_means_embedding_everything(hosted: Hosted) -> None:
    hosted.run(CORPUS)
    assert len(hosted.run(CORPUS, model="another-model")) == 8


def _forget_fingerprints(hosted: Hosted) -> None:
    """Make the index look like the one in production, which was filled before fingerprints existed."""
    for row in hosted.index.rows.values():
        del row["metadata"]["embed_fingerprint"]


def test_the_existing_production_index_is_adopted_after_a_small_sample(hosted: Hosted) -> None:
    hosted.run(CORPUS)
    _forget_fingerprints(hosted)
    plan = hosted.sync().plan(CORPUS)
    assert (len(plan.embed), len(plan.unverified), plan.unchanged) == (0, 8, 0)
    assert plan.tokens == estimate_tokens(CORPUS[:3])
    assert len(hosted.run(CORPUS)) == 3  # only the sample
    assert hosted.run(CORPUS) == []


def test_unmarked_vectors_from_another_model_are_replaced(hosted: Hosted) -> None:
    hosted.run(CORPUS, model="another-model")
    _forget_fingerprints(hosted)
    for row in hosted.index.rows.values():
        row["values"] = [-v for v in row["values"]]
    assert len(hosted.run(CORPUS)) == 3 + 8
    assert any("another embedding model" in line for line in hosted.said)


def test_unreadable_records_are_replaced(hosted: Hosted) -> None:
    hosted.run(CORPUS)
    hosted.index.rows[CORPUS[0].chunk_id]["metadata"]["chunk_json"] = "{broken"
    assert hosted.run(CORPUS) == [CORPUS[0].text_for_embedding]


def test_an_interrupted_run_continues_where_it_stopped(hosted: Hosted, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("retrieval.pipeline.sync._EMBED_BATCH", 2)
    hosted.inference.fail_after = 4
    with pytest.raises(RuntimeError, match="RESOURCE_EXHAUSTED"):
        hosted.run(CORPUS)
    assert len(hosted.index.rows) == 4  # what was paid for is kept
    hosted.inference.fail_after = None
    assert len(hosted.run(CORPUS)) == 4


def test_a_large_run_needs_an_explicit_yes(hosted: Hosted) -> None:
    huge = [_chunk(n, "word " * 40_000) for n in range(5)]
    assert estimate_tokens(huge) > TOKENS_WITHOUT_APPROVAL
    with pytest.raises(ApprovalRequired, match="--yes"):
        hosted.run(huge)
    assert hosted.inference.embedded == []
    assert hosted.index.rows == {}
    assert len(hosted.run(huge, approved=True)) == 5


def test_a_wrong_model_guess_cannot_slip_past_the_limit(hosted: Hosted) -> None:
    """A sample that turns a cheap plan into an expensive one must stop again before spending."""
    huge = [_chunk(n, "word " * 40_000) for n in range(5)]
    hosted.run(huge, approved=True, model="another-model")
    _forget_fingerprints(hosted)
    for row in hosted.index.rows.values():
        row["values"] = [-v for v in row["values"]]
    before = len(hosted.inference.embedded)
    with pytest.raises(ApprovalRequired):
        hosted.run(huge)
    assert len(hosted.inference.embedded) - before <= 3


def test_index_stage_refuses_to_clear_a_hosted_index(hosted: Hosted, tmp_path: Any) -> None:
    assert isinstance(hosted.store, SyncStorePort)
    assert not isinstance(InMemoryVectorStore(), SyncStorePort)
    with pytest.raises(TypeError, match="never cleared"):
        index_records([VectorRecord(chunk=CORPUS[0], vector=[1.0])], hosted.store, tmp_path)


@pytest.fixture
def hosted_cli(hosted: Hosted, monkeypatch: pytest.MonkeyPatch) -> Hosted:
    """Point the command line at the fake project and a small corpus."""
    adapters = RetrievalAdapters(
        embeddings=hosted.embeddings(),
        store=hosted.store,
        reranker=LexicalHybridReranker(),
        vector_store_kind="pinecone",
        embeddings_kind="pinecone",
        reranker_kind="pinecone",
    )
    monkeypatch.setattr("retrieval.cli.build_adapters", lambda **_options: adapters)
    monkeypatch.setattr("retrieval.cli.preview_chunks", lambda _root, _tags: CORPUS)
    monkeypatch.setattr("retrieval.pipeline.runner.prepare_chunks", lambda *_args, **_options: (list(CORPUS), []))
    return hosted


def test_dry_run_prints_the_plan_and_touches_nothing(
    hosted_cli: Hosted, capsys: pytest.CaptureFixture[str], tmp_path: Any
) -> None:
    assert retrieval_main(["ingest", "--dry-run"]) == 0
    printed = capsys.readouterr().out
    assert re.search(r"new or changed text, to embed: +8\b", printed)
    assert f"about {estimate_tokens(CORPUS):,}" in printed
    assert "Dry run: nothing was embedded, written, or deleted." in printed
    assert hosted_cli.inference.embedded == [] and hosted_cli.index.rows == {}

    assert retrieval_main(["ingest", "--out-dir", str(tmp_path)]) == 0
    assert "OK: ingested 8 chunks" in capsys.readouterr().out
    assert len(hosted_cli.inference.embedded) == 8


def test_cli_stops_above_the_limit_unless_told_yes(
    hosted_cli: Hosted, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], tmp_path: Any
) -> None:
    monkeypatch.setattr("retrieval.pipeline.sync.TOKENS_WITHOUT_APPROVAL", 10)
    assert retrieval_main(["ingest", "--out-dir", str(tmp_path)]) == 2
    assert "STOPPED" in capsys.readouterr().err
    assert hosted_cli.inference.embedded == []
    assert retrieval_main(["ingest", "--yes", "--out-dir", str(tmp_path)]) == 0
    assert len(hosted_cli.inference.embedded) == 8
