"""Shared fixtures: a tiny synthetic corpus and a fake Pinecone client.

The fake sits at the Pinecone SDK boundary (an external service), so unit
tests never touch the network.
"""

import json
import socket
from pathlib import Path
from types import SimpleNamespace

import httpx
import httpx2
import logfire
import pytest
from pinecone import ApiError, Document
from pydantic_ai import Agent

from ragbot import observability
from ragbot.observability import scrubbing_policy

BLOCKED_LIVE_HOSTS = (
    "api.lithosai.cloud",
    "ai-gateway.vercel.sh",
    ".pinecone.io",
    ".pydantic.dev",
)


def _host_text(host: object) -> str | None:
    """A host name as text. asyncio and anyio resolve names as bytes (b"api.lithosai.cloud")."""
    if isinstance(host, (bytes, bytearray)):
        try:
            return bytes(host).decode("idna")
        except UnicodeError:
            return bytes(host).decode("ascii", "replace")
    return host if isinstance(host, str) else None


def _is_blocked_host(host: object) -> bool:
    text = _host_text(host)
    if not text:
        return False
    lowered = text.lower().strip(".")
    return any(
        lowered == rule.lstrip(".") or (rule.startswith(".") and lowered.endswith(rule)) for rule in BLOCKED_LIVE_HOSTS
    )


@pytest.fixture(autouse=True)
def block_live_apis(request, monkeypatch):
    """Forbid outbound calls to LithosAI, Vercel AI Gateway, Pinecone, or Logfire in non-live tests."""
    if request.node.get_closest_marker("live") is not None:
        return

    # The run mode and provider routing env vars are cleared too: verify.sh and CI export
    # RAGBOT_OFFLINE=1, and tests that build Settings from os.environ must keep clean defaults.
    for env_name in (
        "LITHOSAI_API_KEY",
        "PINECONE_API_KEY",
        "AI_GATEWAY_API_KEY",
        "VERCEL_AI_GATEWAY_API_KEY",
        "VERCEL_OIDC_TOKEN",
        "AI_GATEWAY_BASE_URL",
        "RAGBOT_PROVIDER",
        "RAGBOT_ANSWER_MODEL",
        "RAGBOT_TUTOR_MODEL",
        "RAGBOT_WIDGET_MODEL",
        "RAGBOT_ASSESSMENT_MODEL",
        "RAGBOT_JUDGE_MODEL",
        "RAGBOT_FALLBACK_MODELS",
        "RAGBOT_PARALLEL_WIDGETS",
        "LOGFIRE_TOKEN",
        "LOGFIRE_API_KEY",
        "RAGBOT_OFFLINE",
        "RAGBOT_STATE_DB",
    ):
        monkeypatch.delenv(env_name, raising=False)

    real_create_connection = socket.create_connection
    real_getaddrinfo = socket.getaddrinfo

    def guard_sync(real):
        def guarded_sync(self, req):
            if _is_blocked_host(req.url.host):
                raise RuntimeError(
                    f"Blocked outbound HTTP request to {req.url.host!r} in non-live test. "
                    "Use TestModel/FunctionModel, MockTransport, or LocalCorpusRetriever."
                )
            return real(self, req)

        return guarded_sync

    def guard_async(real):
        async def guarded_async(self, req):
            if _is_blocked_host(req.url.host):
                raise RuntimeError(
                    f"Blocked outbound async HTTP request to {req.url.host!r} in non-live test. "
                    "Use TestModel/FunctionModel, MockTransport, or LocalCorpusRetriever."
                )
            return await real(self, req)

        return guarded_async

    def guarded_create_connection(address, *args, **kwargs):
        host = address[0] if isinstance(address, tuple) and address else None
        if _is_blocked_host(host):
            raise RuntimeError(
                f"Blocked outbound socket connection to {_host_text(host)!r} in non-live test. "
                "Use offline fakes instead of live provider endpoints."
            )
        return real_create_connection(address, *args, **kwargs)

    def guarded_getaddrinfo(host, *args, **kwargs):
        if _is_blocked_host(host):
            raise RuntimeError(
                f"Blocked outbound DNS lookup for {_host_text(host)!r} in non-live test. "
                "Use offline fakes instead of live provider endpoints."
            )
        return real_getaddrinfo(host, *args, **kwargs)

    # httpx serves the legacy clients; httpx2 is the transport of Pydantic AI's OpenAI-compatible models.
    for module in (httpx, httpx2):
        monkeypatch.setattr(module.HTTPTransport, "handle_request", guard_sync(module.HTTPTransport.handle_request))
        monkeypatch.setattr(
            module.AsyncHTTPTransport,
            "handle_async_request",
            guard_async(module.AsyncHTTPTransport.handle_async_request),
        )
    monkeypatch.setattr(socket, "create_connection", guarded_create_connection)
    monkeypatch.setattr(socket, "getaddrinfo", guarded_getaddrinfo)


@pytest.fixture(autouse=True)
def logfire_offline(monkeypatch):
    """Every test runs with Logfire set to send nothing, under ragbot's scrubbing policy.

    ``capfire`` calls ``logfire.configure`` itself, so this also patches that call: any
    configure that does not name its own scrubbing gets the production policy, and
    spans reach the test exporter as production would send them.

    ``configure_logfire`` instruments every Pydantic AI agent for the whole process, so each test
    starts uninstrumented and switches instrumentation off again when it ends: the spans a test sees
    never depend on which tests ran before it.
    """
    real_configure = logfire.configure
    policy = scrubbing_policy()

    def configure_with_policy(**kwargs):
        kwargs.setdefault("scrubbing", policy)
        return real_configure(**kwargs)

    monkeypatch.setattr(logfire, "configure", configure_with_policy)
    monkeypatch.setattr(observability, "_pydantic_ai_instrumented", False)
    configure_with_policy(send_to_logfire=False, console=False)
    yield
    Agent.instrument_all(False)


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


def add_slide_images(root: Path, *, doc_id: str, module: str, doc_type: str, image_dir: str, pngs: dict) -> None:
    """Write PNG bytes under root/image_dir and append the manifest row that points at them."""
    folder = root / image_dir
    folder.mkdir(parents=True, exist_ok=True)
    for name, data in pngs.items():
        (folder / name).write_bytes(data)
    row = {"doc_id": doc_id, "module": module, "doc_type": doc_type, "image_dir": image_dir}
    manifest = root / "prepared" / "manifest.jsonl"
    manifest.parent.mkdir(parents=True, exist_ok=True)
    with manifest.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row) + "\n")


@pytest.fixture
def make_corpus(tmp_path):
    """Write a corpus root with the two prepared chunk files and return its path."""

    def _make(slides=(), transcripts=(), root: Path | None = None) -> Path:
        base = root or tmp_path / "corpus"
        write_jsonl(base / "prepared" / "chunks.jsonl", list(slides))
        write_jsonl(base / "prepared" / "transcripts" / "chunks.jsonl", list(transcripts))
        return base

    return _make


MAX_IDS_PER_REQUEST = 1000  # fetch and delete by ID cap on the real API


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
    """In-memory document store. Shared by every client the fixture hands out."""

    def __init__(self, owner: "FakePinecone"):
        self._owner = owner

    def _space(self, namespace):
        return self._owner.store.setdefault(namespace, {})

    def upsert(self, *, namespace, documents, timeout=None):
        owner = self._owner
        if owner.upsert_errors:
            raise owner.upsert_errors.pop(0)
        rejected = [doc["_id"] for doc in documents if doc["_id"] in owner.reject_ids]
        if rejected:
            raise ApiError(f"document {rejected[0]} rejected", 400)
        owner.upserts.append((namespace, list(documents)))
        space = self._space(namespace)
        for doc in documents:
            space[doc["_id"]] = dict(doc)
        return {"upserted_count": len(documents)}

    def fetch(
        self, *, namespace, ids=None, filter=None, include_fields=None, pagination_token=None, limit=None, timeout=None
    ):
        owner = self._owner
        if owner.read_errors:
            raise owner.read_errors.pop(0)
        ids = list(ids or [])
        if len(ids) > MAX_IDS_PER_REQUEST:
            raise ValueError(f"fetch takes at most {MAX_IDS_PER_REQUEST} ids, got {len(ids)}")
        owner.fetches.append((namespace, ids))
        space = self._space(namespace)
        wanted = None if include_fields is None else set(include_fields) | {"_id"}
        found = {}
        for doc_id in ids:
            if doc_id in space:
                data = {k: v for k, v in space[doc_id].items() if wanted is None or k in wanted}
                found[doc_id] = Document(data)
        return SimpleNamespace(documents=found, namespace=namespace, usage=None, pagination=None)

    def list(self, *, namespace, prefix=None, limit=None, pagination_token=None, timeout=None):
        owner = self._owner
        if owner.read_errors:
            raise owner.read_errors.pop(0)
        owner.lists.append((namespace, prefix))
        ids = sorted(doc_id for doc_id in self._space(namespace) if prefix is None or doc_id.startswith(prefix))
        return [SimpleNamespace(id=doc_id) for doc_id in ids]

    def delete(self, *, namespace, ids=None, filter=None, delete_all=False, timeout=None):
        owner = self._owner
        if owner.delete_errors:
            raise owner.delete_errors.pop(0)
        ids = list(ids or [])
        if len(ids) > MAX_IDS_PER_REQUEST:
            raise ValueError(f"delete takes at most {MAX_IDS_PER_REQUEST} ids, got {len(ids)}")
        owner.deletes.append((namespace, ids))
        space = self._space(namespace)
        for doc_id in ids:
            space.pop(doc_id, None)
        return SimpleNamespace(matched_records=None, response_info=None)


class FakeIndex:
    def __init__(self, owner: "FakePinecone"):
        self.documents = FakeDocuments(owner)


class FakePinecone:
    """Stands in for pinecone.Pinecone. Records every call for assertions.

    One instance is the whole fake backend: the fixture returns the same object
    to every ``Pinecone(...)`` call, so a second ``ingest()`` sees the first
    run's writes, as the real service would.
    """

    def __init__(
        self,
        api_key=None,
        *,
        index_exists=True,
        upsert_errors=None,
        read_errors=None,
        delete_errors=None,
        reject_ids=(),
    ):
        self.api_key = api_key
        self.created: list[dict] = []
        self.upserts: list[tuple[str, list[dict]]] = []
        self.deletes: list[tuple[str, list[str]]] = []
        self.fetches: list[tuple[str, list[str]]] = []
        self.lists: list[tuple[str, str | None]] = []
        self.store: dict[str, dict[str, dict]] = {}
        self.upsert_errors = list(upsert_errors or [])
        self.read_errors = list(read_errors or [])
        self.delete_errors = list(delete_errors or [])
        self.reject_ids = set(reject_ids)  # upserts containing these ids fail with a 400
        self.indexes = FakeIndexes(index_exists, self)
        self._index = FakeIndex(self)

    def index(self, name="", **_):
        return self._index

    def stored_ids(self, namespace="course") -> set[str]:
        return set(self.store.get(namespace, {}))


NO_SLEEP = lambda _seconds: None  # noqa: E731


@pytest.fixture
def fake_pinecone(monkeypatch):
    """Patch ragbot.ingest.Pinecone with one shared fake backend and return the constructions.

    The returned list gets one entry per ``Pinecone(...)`` call, all pointing at
    the same backend, so ``clients[0]`` is the backend and ``len(clients)``
    counts client constructions.
    """
    instances: list[FakePinecone] = []

    def configure(index_exists=True, **backend_options):
        backend = FakePinecone(index_exists=index_exists, **backend_options)

        def factory(api_key=None, **kwargs):
            instances.append(backend)
            return backend

        monkeypatch.setattr("ragbot.ingest.Pinecone", factory)
        return instances

    return configure
