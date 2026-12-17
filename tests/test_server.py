"""The FastAPI bridge: health, facets, assets, the SSE chat stream, the action endpoint, and `ragbot serve`.

The RAG pipeline is a fake passed to ``create_app(pipeline=...)``, and the widget composer's LLM client is a
fake passed as ``llm_factory``. So no test reaches Pinecone or LithosAI. The composer, DTOs and corpus index
are the real code.
"""

import base64
import json
import logging
from dataclasses import dataclass, field
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from urllib.parse import quote

import pytest
import uvicorn
from fastapi import FastAPI
from fastapi.testclient import TestClient

from ragbot import cli
from ragbot.a2ui_composer import validate_messages
from ragbot.a2ui_contract import SOURCES_SURFACE_ID, WIDGETS_SURFACE_ID
from ragbot.answer import (
    PROMPT_VERSION,
    REFUSAL,
    Answer,
    AnswerTrace,
    AskError,
    ImageRef,
    IndexNotReadyError,
    ProviderUnavailableError,
    RerankError,
    RetrievedChunk,
    Turn,
    Usage,
)
from ragbot.config import INDEX_NAME, NAMESPACE, VERCEL_DEFAULT_MODEL, MissingKeyError, Settings
from ragbot.server import MISSING_KEY_MESSAGE, create_app

PC_KEY = "pc-test-key-value"
LI_KEY = "li-test-key-value"
SETTINGS = Settings(pinecone_api_key=PC_KEY, lithosai_api_key=LI_KEY)
IMAGE_PATH = "assets/02-Statistics-101/slides/Session2A_assets/Session2A.pdf-0003-01.png"
# A 1x1 PNG. The bytes only need to be a real PNG for the asset tests.
PNG_BYTES = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)
SLIDE = RetrievedChunk(
    id="01-Accounting-101/postclass/session2Asoln.md#0000",
    text="Navistar has the highest COGS relative to revenue.",
    source_kind="slide",
    module="01-Accounting-101",
    source="01-Accounting-101/postclass/session2Asoln.md",
    doc_type="soln",
    file="session2Asoln.md",
    source_url="https://example.com/session2A.pdf",
    page_start=1,
    page_end=2,
    heading="COGS",
)
TRANSCRIPT = RetrievedChunk(
    id="transcripts/03_statistics/fEEcFFGxh7k#0008",
    text="If you build the sample from companies still around, you create survivor bias.",
    source_kind="transcript",
    module="03_statistics",
    source="fEEcFFGxh7k",
    title="Survivor bias",
    video_id="fEEcFFGxh7k",
    channel="NYU Stern",
    duration="12m",
    chunk_no=8,
    chunk_count=20,
    courses="Statistics 101, Valuation UG 2025",
)
IMAGE = RetrievedChunk(
    id=IMAGE_PATH,
    text="Slide diagram: three bars, Beta marked as delisted.",
    source_kind="image",
    module="02-Statistics-101",
    image_path=IMAGE_PATH,
    source="02-Statistics-101/slides/Session2A.md",
    page=3,
)


def answer_trace(*, used=(2, 3), chunks=(SLIDE, TRANSCRIPT, IMAGE), images=(IMAGE,)) -> AnswerTrace:
    answer = Answer(
        text="Survivor bias happens when the sample only keeps companies that still exist.",
        images=[ImageRef(id=chunk.id, served_path=chunk.image_path) for chunk in images],
        prompt_version=PROMPT_VERSION,
        model=SETTINGS.answer_model,
        chunks=list(chunks),
    )
    usage = Usage(input_tokens=1200, cached_input_tokens=100, output_tokens=340, reasoning_tokens=300, cost_usd=0.00027)
    return AnswerTrace(answer=answer, used_indices=tuple(used), usage=usage, search_query="survivor bias")


def refusal_trace(*, chunks=(IMAGE,)) -> AnswerTrace:
    answer = Answer(text=REFUSAL, prompt_version=PROMPT_VERSION, model=SETTINGS.answer_model, chunks=list(chunks))
    return AnswerTrace(answer=answer, used_indices=(), usage=Usage(), search_query="off topic")


@dataclass
class FakePipeline:
    """Stands in for ``ask_with_metadata``. It reports each phase in order, then raises or returns."""

    trace: AnswerTrace | None = None
    error: BaseException | None = None
    phases: tuple[str, ...] = ("retrieving", "reranking", "generating")
    calls: list = field(default_factory=list)

    def __call__(self, question, session_filters=None, *, settings=None, history=(), on_phase=None):
        self.calls.append(
            SimpleNamespace(question=question, filters=session_filters, history=tuple(history), settings=settings)
        )
        for phase in self.phases:
            on_phase(phase)
        if self.error is not None:
            raise self.error
        return self.trace


class FakeLLM:
    """Stands in for the OpenAI-compatible client the widget composer calls. Every call is recorded."""

    def __init__(self, reply: str = "this is not JSON"):
        self.calls: list[dict[str, Any]] = []
        self._reply = reply
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        message = SimpleNamespace(content=self._reply)
        return SimpleNamespace(choices=[SimpleNamespace(finish_reason="stop", message=message)])


def make_client(tmp_path: Path, *, pipeline=None, llm=None, settings=SETTINGS, corpus_root=None) -> TestClient:
    app = create_app(
        settings,
        corpus_root if corpus_root is not None else tmp_path / "corpus",
        pipeline=pipeline if pipeline is not None else FakePipeline(trace=answer_trace()),
        llm_factory=lambda _settings: llm if llm is not None else FakeLLM(),
    )
    return TestClient(app)


def sse_frames(text: str) -> list[tuple[str, Any]]:
    """Parse ``event: <name>`` / ``data: <json>`` frames separated by blank lines."""
    frames = []
    for block in text.split("\n\n"):
        if not block:
            continue
        lines = block.split("\n")
        assert len(lines) == 2, f"a frame is two lines, got {lines!r}"
        assert lines[0].startswith("event: ")
        assert lines[1].startswith("data: ")
        frames.append((lines[0][len("event: ") :], json.loads(lines[1][len("data: ") :])))
    return frames


def chat(client: TestClient, question: str = "Why is survivor bias a problem?", **extra) -> Any:
    return client.post("/api/chat/stream", json={"question": question, **extra})


def component_names(messages: list[dict]) -> list[str]:
    return [
        component["component"]
        for message in messages
        for operation in message.values()
        if isinstance(operation, dict)
        for component in operation.get("components", [])
    ]


def write_jsonl(path: Path, records: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(record) + "\n" for record in records), encoding="utf-8")


def write_corpus(root: Path) -> Path:
    """Two slide Chunks and one image for accounting, one transcript Chunk for statistics, one PNG."""
    write_jsonl(
        root / "prepared" / "chunks.jsonl",
        [
            {"module": "01-Accounting-101", "text": "a"},
            {"module": "01-Accounting-101", "text": "b"},
        ],
    )
    write_jsonl(root / "prepared" / "transcripts" / "chunks.jsonl", [{"module": "03_statistics", "text": "t"}])
    image_dir = "assets/01-Accounting-101/postclass/session2Atest_assets"
    (root / image_dir).mkdir(parents=True)
    (root / image_dir / "page-1.png").write_bytes(PNG_BYTES)
    write_jsonl(root / "prepared" / "manifest.jsonl", [{"module": "01-Accounting-101", "image_dir": image_dir}])
    return root


# ---------------------------------------------------------------------------------------------------
# Health and settings
# ---------------------------------------------------------------------------------------------------


def test_health_has_the_contract_shape_and_no_key_values(tmp_path):
    response = make_client(tmp_path).get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "index_name": INDEX_NAME,
        "namespace": NAMESPACE,
        "answer_model": SETTINGS.answer_model,
        "prompt_version": PROMPT_VERSION,
        "keys_configured": {"pinecone": True, "lithosai": True, "vercel": False},
        "mode": "live",
        "provider": "lithosai",
    }
    assert PC_KEY not in response.text
    assert LI_KEY not in response.text


def test_health_reports_absent_keys_as_false(tmp_path):
    body = make_client(tmp_path, settings=Settings()).get("/health").json()

    assert body["keys_configured"] == {"pinecone": False, "lithosai": False, "vercel": False}
    assert body["provider"] == "lithosai"


def test_health_reports_vercel_provider_tutor_model_and_offline_mode(tmp_path):
    vercel_key = "vg-secret-health-token"
    vercel_settings = Settings.from_env(
        {
            "PINECONE_API_KEY": PC_KEY,
            "AI_GATEWAY_API_KEY": vercel_key,
            "RAGBOT_TUTOR_MODEL": "google/gemini-2.5-flash",
        }
    )
    response = make_client(tmp_path, settings=vercel_settings).get("/health")
    assert response.status_code == 200
    assert response.json()["keys_configured"] == {"pinecone": True, "lithosai": False, "vercel": True}
    assert response.json()["provider"] == "vercel"
    assert response.json()["mode"] == "live"
    assert response.json()["answer_model"] == "google/gemini-2.5-flash"
    assert vercel_key not in response.text

    default_vercel = Settings.from_env({"PINECONE_API_KEY": PC_KEY, "AI_GATEWAY_API_KEY": vercel_key})
    assert make_client(tmp_path, settings=default_vercel).get("/health").json()["answer_model"] == VERCEL_DEFAULT_MODEL

    offline = make_client(tmp_path, settings=Settings(offline=True)).get("/health").json()
    assert offline["mode"] == "offline" and offline["provider"] == "offline"
    assert offline["keys_configured"] == {"pinecone": False, "lithosai": False, "vercel": False}
    assert "AI_GATEWAY_API_KEY" in MISSING_KEY_MESSAGE and "LITHOSAI_API_KEY" in MISSING_KEY_MESSAGE


def test_create_app_without_settings_reads_the_environment(tmp_path, monkeypatch):
    monkeypatch.setenv("PINECONE_API_KEY", "pc-env-key-value")
    monkeypatch.delenv("LITHOSAI_API_KEY", raising=False)
    client = TestClient(create_app(None, tmp_path))

    response = client.get("/health")

    assert response.json()["keys_configured"] == {"pinecone": True, "lithosai": False, "vercel": False}
    assert "pc-env-key-value" not in response.text


# ---------------------------------------------------------------------------------------------------
# Facets and assets
# ---------------------------------------------------------------------------------------------------


def test_facets_list_every_canonical_module_with_counts(tmp_path):
    client = make_client(tmp_path, corpus_root=write_corpus(tmp_path / "corpus"))

    body = client.get("/api/corpus/facets").json()

    assert body["source_kinds"] == ["slide", "transcript", "image"]
    assert len(body["modules"]) == 13
    modules = {module["slug"]: module for module in body["modules"]}
    assert modules["accounting"] == {
        "slug": "accounting",
        "label": "Accounting 101",
        "slide_chunks": 2,
        "transcript_chunks": 0,
        "image_chunks": 1,
        "total_chunks": 3,
        "raw_modules": ["01-Accounting-101", "02_accounting"],
    }
    assert modules["statistics"]["transcript_chunks"] == 1
    assert modules["standalone-videos"]["total_chunks"] == 0


def test_asset_returns_the_png_bytes_with_image_png_type(tmp_path):
    client = make_client(tmp_path, corpus_root=write_corpus(tmp_path / "corpus"))

    response = client.get("/api/assets/01-Accounting-101/postclass/session2Atest_assets/page-1.png")

    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content == PNG_BYTES


def test_missing_asset_is_404(tmp_path):
    client = make_client(tmp_path, corpus_root=write_corpus(tmp_path / "corpus"))

    assert client.get("/api/assets/01-Accounting-101/postclass/session2Atest_assets/gone.png").status_code == 404


TRAVERSAL_PATHS = {
    # Percent-encoded so the URL keeps its dot segments; the server decodes it to "../../outside.png".
    "dot-dot": lambda outside: "%2e%2e%2f%2e%2e%2foutside.png",
    # The absolute path of a real PNG outside assets/, sent as one encoded segment.
    "absolute": lambda outside: quote(str(outside), safe=""),
    # A NUL byte after a real file name.
    "nul-byte": lambda outside: "01-Accounting-101/postclass/session2Atest_assets/page-1.png%00",
}


@pytest.mark.parametrize("make_path", TRAVERSAL_PATHS.values(), ids=TRAVERSAL_PATHS.keys())
def test_asset_path_traversal_is_refused_even_when_the_target_exists(tmp_path, make_path):
    corpus = write_corpus(tmp_path / "corpus")
    outside = tmp_path / "outside.png"  # a real PNG in the tmp dir, outside the corpus assets/
    outside.write_bytes(PNG_BYTES)
    client = make_client(tmp_path, corpus_root=corpus)

    response = client.get(f"/api/assets/{make_path(outside)}")

    assert outside.is_file()
    assert response.status_code == 404


# ---------------------------------------------------------------------------------------------------
# Chat stream: success and refusal
# ---------------------------------------------------------------------------------------------------


def test_success_streams_the_frames_in_contract_order(tmp_path):
    pipeline = FakePipeline(trace=answer_trace())
    response = chat(make_client(tmp_path, pipeline=pipeline))

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["cache-control"] == "no-cache, no-transform"
    frames = sse_frames(response.text)
    assert [name for name, _ in frames] == [
        "phase",
        "phase",
        "phase",
        "answer",
        "sources",
        "a2ui",
        "phase",
        "a2ui",
        "done",
    ]
    assert [data["phase"] for name, data in frames if name == "phase"] == [
        "retrieving",
        "reranking",
        "generating",
        "composing_ui",
    ]
    assert [data["surfaceId"] for name, data in frames if name == "a2ui"] == [
        SOURCES_SURFACE_ID,
        WIDGETS_SURFACE_ID,
    ]
    assert frames[-1] == ("done", {})
    assert pipeline.calls[0].question == "Why is survivor bias a problem?"
    assert pipeline.calls[0].filters is None
    assert pipeline.calls[0].settings is SETTINGS


def test_success_payloads_carry_the_answer_sources_and_validated_surfaces(tmp_path):
    frames = sse_frames(chat(make_client(tmp_path, pipeline=FakePipeline(trace=answer_trace()))).text)
    answer, sources = frames[3][1], frames[4][1]

    assert answer == {
        "text": "Survivor bias happens when the sample only keeps companies that still exist.",
        "refusal": False,
        "model": SETTINGS.answer_model,
        "prompt_version": PROMPT_VERSION,
        "used_indices": [2, 3],
        "usage": {
            "input_tokens": 1200,
            "cached_input_tokens": 100,
            "output_tokens": 340,
            "reasoning_tokens": 300,
            "cost_usd": 0.00027,
        },
    }
    assert sources["used_indices"] == [2, 3]
    assert [chunk["rank"] for chunk in sources["chunks"]] == [1, 2, 3]
    assert [chunk["used_by_answer"] for chunk in sources["chunks"]] == [False, True, True]
    assert sources["chunks"][1]["source_kind"] == "transcript"
    assert sources["chunks"][1]["courses"] == ["Statistics 101", "Valuation UG 2025"]
    assert sources["chunks"][0]["asset_url"] is None
    assert sources["chunks"][2]["asset_url"] == (
        "/api/rag/api/assets/02-Statistics-101/slides/Session2A_assets/Session2A.pdf-0003-01.png"
    )
    assert sources["images"] == [
        {
            "id": IMAGE_PATH,
            "served_path": IMAGE_PATH,
            "asset_url": "/api/rag/api/assets/02-Statistics-101/slides/Session2A_assets/Session2A.pdf-0003-01.png",
        }
    ]
    # Both surfaces are valid A2UI v1.0 under the SDK's strict validation.
    validate_messages(frames[5][1]["messages"])
    validate_messages(frames[7][1]["messages"])
    # The model reply was not JSON, so the widgets surface is the excerpt panel of the used Chunks.
    assert component_names(frames[7][1]["messages"]) == ["ExcerptComparisonPanel"]


def test_refusal_still_emits_the_widgets_card_with_no_images_and_no_llm_call(tmp_path):
    llm = FakeLLM()
    pipeline = FakePipeline(trace=refusal_trace())
    frames = sse_frames(chat(make_client(tmp_path, pipeline=pipeline, llm=llm), "What is the GDP of Peru?").text)

    assert [name for name, _ in frames] == [
        "phase",
        "phase",
        "phase",
        "answer",
        "sources",
        "a2ui",
        "phase",
        "a2ui",
        "done",
    ]
    assert frames[3][1]["refusal"] is True
    assert frames[3][1]["used_indices"] == []
    assert frames[4][1]["used_indices"] == []
    assert frames[4][1]["images"] == []
    assert "SlideDeckViewer" not in json.dumps(frames[5][1]["messages"])
    widgets = frames[7][1]["messages"]
    assert frames[7][1]["surfaceId"] == WIDGETS_SURFACE_ID
    assert {"Card", "Text", "Button"} <= set(component_names(widgets))
    validate_messages(widgets)
    assert llm.calls == []


def test_refusal_before_reranking_still_emits_both_surfaces(tmp_path):
    pipeline = FakePipeline(trace=refusal_trace(chunks=()), phases=("retrieving",))
    frames = sse_frames(chat(make_client(tmp_path, pipeline=pipeline)).text)

    assert [name for name, _ in frames] == ["phase", "answer", "sources", "a2ui", "phase", "a2ui", "done"]
    assert frames[2][1]["chunks"] == []
    assert "Card" in component_names(frames[5][1]["messages"])


# ---------------------------------------------------------------------------------------------------
# Chat stream: errors
# ---------------------------------------------------------------------------------------------------


ERROR_CASES = [
    (
        IndexNotReadyError("Pinecone index 'ragbot-course' has no Chunks. Run `ragbot ingest` first."),
        "index_not_ready",
        False,
    ),
    (RerankError("Pinecone rerank failed (503). Retry later."), "rerank_failed", True),
    (ProviderUnavailableError("Pinecone is unavailable. Retry later."), "provider_unavailable", True),
    (MissingKeyError("Missing LITHOSAI_API_KEY. Set it in .env."), "missing_key", False),
    (AskError("LithosAI credit or quota is used up."), "ask_error", False),
]


@pytest.mark.parametrize(("error", "kind", "retryable"), ERROR_CASES, ids=[case[1] for case in ERROR_CASES])
def test_each_typed_error_maps_to_its_kind_and_retryable_flag(tmp_path, error, kind, retryable):
    frames = sse_frames(chat(make_client(tmp_path, pipeline=FakePipeline(error=error))).text)

    assert [name for name, _ in frames] == ["phase", "phase", "phase", "error", "done"]
    expected_message = MISSING_KEY_MESSAGE if kind == "missing_key" else str(error)
    assert frames[3][1] == {"kind": kind, "message": expected_message, "retryable": retryable}


def test_a_missing_key_error_never_shows_an_absolute_path_to_the_client(tmp_path):
    env_file = tmp_path / ".env"
    error = MissingKeyError(f"Missing PINECONE_API_KEY. Set it in {env_file} or the environment, then re-run.")

    response = chat(make_client(tmp_path, pipeline=FakePipeline(error=error)))

    frames = sse_frames(response.text)
    assert frames[-2] == (
        "error",
        {"kind": "missing_key", "message": MISSING_KEY_MESSAGE, "retryable": False},
    )
    assert str(env_file) not in response.text
    assert str(tmp_path) not in response.text


def test_an_unexpected_error_is_generic_to_the_client_and_logged_in_full(tmp_path, caplog):
    pipeline = FakePipeline(error=RuntimeError("socket closed, token=abc123"))

    with caplog.at_level(logging.ERROR, logger="ragbot.server"):
        response = chat(make_client(tmp_path, pipeline=pipeline))

    frames = sse_frames(response.text)
    assert frames[-2] == (
        "error",
        {"kind": "internal", "message": "Unexpected error. Check the server log.", "retryable": True},
    )
    assert frames[-1] == ("done", {})
    assert "abc123" not in response.text
    assert any(record.exc_info and "abc123" in str(record.exc_info[1]) for record in caplog.records)


def test_a_failing_widget_llm_falls_back_to_the_panel_and_the_stream_completes(tmp_path):
    class BrokenLLM:
        def __init__(self):
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._boom))

        def _boom(self, **_kwargs):
            raise RuntimeError("LLM exploded")

    frames = sse_frames(chat(make_client(tmp_path, llm=BrokenLLM())).text)

    # The composer never raises: on a client failure it falls back to the excerpt panel, so no error event.
    assert [name for name, _ in frames[-2:]] == ["a2ui", "done"]
    assert component_names(frames[-2][1]["messages"]) == ["ExcerptComparisonPanel"]
    assert not [frame for frame in frames if frame[0] == "error"]


# ---------------------------------------------------------------------------------------------------
# Chat stream: request validation
# ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("question", ["", "   ", "\n\t "])
def test_blank_question_is_422_before_the_pipeline_runs(tmp_path, question):
    pipeline = FakePipeline(trace=answer_trace())

    response = chat(make_client(tmp_path, pipeline=pipeline), question)

    assert response.status_code == 422
    assert pipeline.calls == []


def test_question_longer_than_2000_characters_is_422(tmp_path):
    pipeline = FakePipeline(trace=answer_trace())

    assert chat(make_client(tmp_path, pipeline=pipeline), "x" * 2001).status_code == 422
    assert pipeline.calls == []


def test_question_of_exactly_2000_characters_is_accepted(tmp_path):
    assert chat(make_client(tmp_path), "x" * 2000).status_code == 200


@pytest.mark.parametrize(
    "filters",
    [
        {"module": "not-a-module"},
        {"module": "01-Accounting-101"},  # a raw module name, not a canonical slug
        {"source_kind": "video"},
        {"module": "statistics", "source_kind": "text"},
    ],
)
def test_invalid_module_or_source_kind_is_422_before_the_pipeline_runs(tmp_path, filters):
    pipeline = FakePipeline(trace=answer_trace())

    response = chat(make_client(tmp_path, pipeline=pipeline), session_filters=filters)

    assert response.status_code == 422
    assert pipeline.calls == []


def test_canonical_module_and_source_kind_reach_the_pipeline_as_raw_module_names(tmp_path):
    pipeline = FakePipeline(trace=answer_trace())

    response = chat(
        make_client(tmp_path, pipeline=pipeline),
        session_filters={"module": "statistics", "source_kind": "slide"},
    )

    assert response.status_code == 200
    assert pipeline.calls[0].filters == {"module": ("02-Statistics-101", "03_statistics"), "source_kind": "slide"}


def test_history_is_trimmed_to_the_last_six_turns(tmp_path):
    pipeline = FakePipeline(trace=answer_trace())
    history = [{"question": f"q{i}", "answer": f"a{i}"} for i in range(8)]

    chat(make_client(tmp_path, pipeline=pipeline), history=history)

    assert pipeline.calls[0].history == tuple(Turn(question=f"q{i}", answer=f"a{i}") for i in range(2, 8))


HISTORY_OVER_A_BOUND = [
    pytest.param([{"question": "x" * 2001, "answer": "a"}], id="question-2001-chars"),
    pytest.param([{"question": "q", "answer": "a" * 20001}], id="answer-20001-chars"),
    pytest.param([{"question": f"q{i}", "answer": f"a{i}"} for i in range(51)], id="51-items"),
]


@pytest.mark.parametrize("history", HISTORY_OVER_A_BOUND)
def test_history_over_a_bound_is_422_before_the_pipeline_runs(tmp_path, history):
    pipeline = FakePipeline(trace=answer_trace())

    response = chat(make_client(tmp_path, pipeline=pipeline), history=history)

    assert response.status_code == 422
    assert pipeline.calls == []


def test_history_at_each_bound_is_accepted_and_still_trimmed_to_six(tmp_path):
    pipeline = FakePipeline(trace=answer_trace())
    history = [{"question": "x" * 2000, "answer": "a" * 20000} for _ in range(50)]

    response = chat(make_client(tmp_path, pipeline=pipeline), history=history)

    assert response.status_code == 200
    assert len(pipeline.calls[0].history) == 6


def test_client_capabilities_are_accepted_and_ignored(tmp_path):
    response = chat(make_client(tmp_path), client_capabilities={"charts": True, "anything": [1, 2]})

    assert response.status_code == 200


# ---------------------------------------------------------------------------------------------------
# A2UI action endpoint
# ---------------------------------------------------------------------------------------------------


def action_envelope(name: str = "apply_module_filter", context: dict | None = None) -> dict:
    return {
        "version": "1.0",
        "action": {
            "name": name,
            "surfaceId": WIDGETS_SURFACE_ID,
            "sourceComponentId": "btn_0",
            "timestamp": "2026-12-09T10:00:00Z",
            "context": context
            if context is not None
            else {"module": "statistics", "question": "What is survivor bias?"},
        },
    }


def test_action_endpoint_returns_the_handler_result_with_200(tmp_path):
    response = make_client(tmp_path).post("/api/a2ui/action", json=action_envelope())

    assert response.status_code == 200
    assert response.json() == {
        "messages": [],
        "follow_up_question": "What is survivor bias?",
        "filter": {"module": "statistics"},
    }


@pytest.mark.parametrize(
    "envelope",
    [
        action_envelope(name="delete_everything"),
        {**action_envelope(), "version": "v1.0"},
        action_envelope(context={"module": "not-a-module"}),
    ],
    ids=["unknown-action", "wrong-version", "unknown-module"],
)
def test_action_endpoint_returns_422_for_a_bad_envelope(tmp_path, envelope):
    assert make_client(tmp_path).post("/api/a2ui/action", json=envelope).status_code == 422


# ---------------------------------------------------------------------------------------------------
# `ragbot serve`
# ---------------------------------------------------------------------------------------------------


def test_serve_runs_uvicorn_on_loopback_port_8000_by_default(monkeypatch):
    calls: list[tuple[tuple, dict]] = []
    monkeypatch.setattr(cli, "load_env_file", lambda *args, **kwargs: None)
    monkeypatch.setattr(uvicorn, "run", lambda *args, **kwargs: calls.append((args, kwargs)))

    cli.main(["serve"])

    ((args, kwargs),) = calls
    assert isinstance(args[0], FastAPI)
    assert kwargs == {"host": "127.0.0.1", "port": 8000}


def test_serve_reload_hands_uvicorn_the_factory_import_string(monkeypatch):
    calls: list[tuple[tuple, dict]] = []
    monkeypatch.setattr(cli, "load_env_file", lambda *args, **kwargs: None)
    monkeypatch.setattr(uvicorn, "run", lambda *args, **kwargs: calls.append((args, kwargs)))

    cli.main(["serve", "--reload", "--port", "9001"])

    ((args, kwargs),) = calls
    assert args == ("ragbot.server:app_from_env",)
    assert kwargs == {"host": "127.0.0.1", "port": 9001, "reload": True, "factory": True}
