"""Slide images: discovery, the description cache, and the LithosAI describe call.

The vision model is faked at the OpenAI SDK boundary: a client whose
``chat.completions.create`` returns canned completions or raises canned errors.
"""

import base64
import hashlib
import json
from types import SimpleNamespace

import httpx
import openai
import pytest

from ragbot.config import LITHOSAI_MODEL
from ragbot.images import (
    PROMPT_VERSION,
    DescriptionCache,
    DescriptionError,
    VisionAccessError,
    describe_image,
    discover_slide_images,
    make_describer,
)
from tests.conftest import add_slide_images

DIR = "assets/01-Accounting-101/postclass/session2Atest_assets"


# --- Discovery -----------------------------------------------------------------------


def test_manifest_image_becomes_one_slide_image_with_served_path_and_hash(tmp_path):
    data = b"\x89PNG fake slide one"
    add_slide_images(
        tmp_path,
        doc_id="01-Accounting-101/postclass/session2Atest.md",
        module="01-Accounting-101",
        doc_type="test",
        image_dir=DIR,
        pngs={"session2Atest.pdf-0003-01.png": data},
    )

    (image,) = discover_slide_images(tmp_path)

    assert image.served_path == f"{DIR}/session2Atest.pdf-0003-01.png"
    assert image.source_id == "01-Accounting-101/postclass/session2Atest.md"
    assert image.module == "01-Accounting-101"
    assert image.doc_type == "test"
    assert image.page == 3
    assert image.sha256 == hashlib.sha256(data).hexdigest()


# --- Description cache ---------------------------------------------------------------


def test_cache_entry_survives_a_new_process_and_is_keyed_by_content_hash(tmp_path):
    path = tmp_path / "cache" / "descriptions.jsonl"
    DescriptionCache(path, LITHOSAI_MODEL).put("abc123", "A bar chart.")

    reloaded = DescriptionCache(path, LITHOSAI_MODEL)

    assert reloaded.get("abc123") == "A bar chart."
    assert reloaded.get("def456") is None


def test_cache_entry_for_another_model_or_prompt_version_is_a_miss(tmp_path):
    path = tmp_path / "descriptions.jsonl"
    path.write_text(
        '{"sha256": "abc123", "model": "some-other-model", "prompt_version": "%s", "description": "old"}\n'
        '{"sha256": "abc123", "model": "%s", "prompt_version": "0", "description": "stale prompt"}\n'
        % (PROMPT_VERSION, LITHOSAI_MODEL),
        encoding="utf-8",
    )

    assert DescriptionCache(path, LITHOSAI_MODEL).get("abc123") is None


def test_cache_skips_a_truncated_line_and_keeps_the_good_ones(tmp_path):
    path = tmp_path / "descriptions.jsonl"
    DescriptionCache(path, LITHOSAI_MODEL).put("abc123", "Kept.")
    with path.open("a", encoding="utf-8") as fh:
        fh.write('{"sha256": "zzz", "model": ')  # a write cut short

    reloaded = DescriptionCache(path, LITHOSAI_MODEL)

    assert reloaded.get("abc123") == "Kept."
    assert reloaded.get("zzz") is None


# --- The describe call, at the SDK boundary ------------------------------------------


class FakeCompletions:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls: list[dict] = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        item = self.responses.pop(0)
        if isinstance(item, BaseException):
            raise item
        return item


def fake_client(*responses) -> SimpleNamespace:
    return SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions(responses)))


def completion(content, finish_reason="stop", reasoning=None, usage=None):
    message = SimpleNamespace(content=content, reasoning_content=reasoning)
    return SimpleNamespace(choices=[SimpleNamespace(message=message, finish_reason=finish_reason)], usage=usage)


def status_error(status: int) -> openai.APIStatusError:
    request = httpx.Request("POST", "https://api.lithosai.cloud/v1/chat/completions")
    return openai.APIStatusError("upstream said no", response=httpx.Response(status, request=request), body=None)


def test_describe_sends_the_png_as_a_base64_data_url_to_the_model():
    client = fake_client(completion("A line chart."))

    describe_image(client, b"PNGDATA", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID)

    (call,) = client.chat.completions.calls
    assert call["model"] == "deepseek-ai/DeepSeek-V4.1-Flash"
    image_part = call["messages"][0]["content"][1]
    assert image_part == {
        "type": "image_url",
        "image_url": {"url": "data:image/png;base64," + base64.b64encode(b"PNGDATA").decode("ascii")},
    }


def test_describe_returns_message_content_and_never_the_reasoning():
    client = fake_client(completion("A line chart.", reasoning="Let me think about the axes..."))

    assert describe_image(client, b"PNG", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID) == "A line chart."


def test_describe_with_empty_content_is_a_failed_description_not_the_reasoning():
    client = fake_client(completion("   ", reasoning="The chart shows sales."))

    with pytest.raises(DescriptionError, match="empty"):
        describe_image(client, b"PNG", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID)


def test_truncated_description_raises_the_token_budget_and_retries():
    client = fake_client(completion(None, finish_reason="length"), completion("Full description."))

    assert describe_image(client, b"PNG", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID) == "Full description."
    budgets = [call["max_tokens"] for call in client.chat.completions.calls]
    assert budgets[0] < budgets[1], "a cut-off answer is retried with more room, never accepted"


def test_truncation_even_at_the_largest_budget_is_a_failure_not_a_partial_description():
    client = fake_client(completion(None, finish_reason="length"), completion(None, finish_reason="length"))

    with pytest.raises(DescriptionError, match="truncated"):
        describe_image(client, b"PNG", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID)


@pytest.mark.parametrize("status", [401, 402, 403, 404])
def test_account_or_model_refusal_stops_the_run(status):
    client = fake_client(status_error(status))

    with pytest.raises(VisionAccessError):
        describe_image(client, b"PNG", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID)


@pytest.mark.parametrize("status", [400, 429, 500])
def test_per_image_api_error_is_a_failed_description(status):
    client = fake_client(status_error(status))

    with pytest.raises(DescriptionError):
        describe_image(client, b"PNG", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID)


def test_connection_error_is_a_failed_description():
    request = httpx.Request("POST", "https://api.lithosai.cloud/v1/chat/completions")
    client = fake_client(openai.APIConnectionError(request=request))

    with pytest.raises(DescriptionError):
        describe_image(client, b"PNG", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID)


def test_vision_request_names_the_model_it_was_given(monkeypatch):
    """The describer sends the model it is built with, so RAGBOT_ANSWER_MODEL reaches the vision call."""
    requested: list[str] = []
    chat_completion = {
        "id": "chatcmpl-test",
        "object": "chat.completion",
        "created": 0,
        "model": "custom/vision-model",
        "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": "A chart."}}],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        requested.append(json.loads(request.content)["model"])
        return httpx.Response(200, json=chat_completion)

    def make_client(api_key=None, base_url=None, **_):
        return openai.OpenAI(
            api_key=api_key,
            base_url=base_url,
            max_retries=0,
            http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        )

    monkeypatch.setattr("ragbot.images.OpenAI", make_client)
    describe = make_describer("li-test", "custom/vision-model")

    assert describe(CHUNK_ID, b"PNG") == "A chart."
    assert requested == ["custom/vision-model"]


CHUNK_ID = "assets/01-Accounting-101/postclass/session2Atest_assets/session2Atest.pdf-0003-01.png"


def vision_spans(capfire) -> list[dict]:
    spans = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    return [span for span in spans if span["name"] == "vision"]


def test_a_vision_call_is_a_span_with_its_chunk_id_model_and_token_counts(capfire):
    usage = SimpleNamespace(prompt_tokens=900, completion_tokens=120)
    client = fake_client(completion("A line chart.", usage=usage))

    describe_image(client, b"PNG", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID)

    [span] = vision_spans(capfire)
    assert span["attributes"]["chunk_id"] == CHUNK_ID
    assert span["attributes"]["model"] == LITHOSAI_MODEL
    assert span["attributes"]["input_tokens"] == 900
    assert span["attributes"]["output_tokens"] == 120


def test_each_vision_attempt_is_its_own_span_when_a_cut_off_answer_is_retried(capfire):
    client = fake_client(completion(None, finish_reason="length"), completion("Full description."))

    describe_image(client, b"PNG", model=LITHOSAI_MODEL, chunk_id=CHUNK_ID)

    spans = vision_spans(capfire)
    assert len(spans) == 2
    assert [span["attributes"]["max_tokens"] for span in spans] == [16_384, 65_536]


def test_pngs_outside_every_manifest_row_are_not_slide_images(tmp_path):
    add_slide_images(
        tmp_path,
        doc_id="01-Accounting-101/postclass/session2Atest.md",
        module="01-Accounting-101",
        doc_type="test",
        image_dir=DIR,
        pngs={"session2Atest.pdf-0003-01.png": b"in scope"},
    )
    orphan_dir = "assets/05-Valuation-Online/slides/skipped_assets"
    (tmp_path / orphan_dir).mkdir(parents=True)
    (tmp_path / orphan_dir / "skipped.pdf-0001-01.png").write_bytes(b"duplicate of a skipped doc")

    images = discover_slide_images(tmp_path)

    assert [image.served_path for image in images] == [f"{DIR}/session2Atest.pdf-0003-01.png"]


def test_manifest_row_without_image_dir_contributes_no_images(tmp_path):
    manifest = tmp_path / "prepared" / "manifest.jsonl"
    manifest.parent.mkdir(parents=True)
    manifest.write_text(
        '{"doc_id": "01-Accounting-101/postclass/session2Asoln.md", "module": "01-Accounting-101", '
        '"doc_type": "soln", "image_dir": null}\n',
        encoding="utf-8",
    )

    assert discover_slide_images(tmp_path) == []


def test_manifest_image_dir_missing_on_disk_fails_loudly(tmp_path):
    manifest = tmp_path / "prepared" / "manifest.jsonl"
    manifest.parent.mkdir(parents=True)
    manifest.write_text(
        '{"doc_id": "d.md", "module": "m", "doc_type": "slides", "image_dir": "assets/gone_assets"}\n',
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="missing on disk"):
        discover_slide_images(tmp_path)


def test_page_number_comes_from_either_naming_pattern(tmp_path):
    add_slide_images(
        tmp_path,
        doc_id="04-Corporate-Finance-Online/slides/HPAnnual.md",
        module="04-Corporate-Finance-Online",
        doc_type="annual-report",
        image_dir="assets/04-Corporate-Finance-Online/slides/HPAnnual_assets",
        pngs={"HPAnnual-page0002.png": b"a", "session2.pdf-0006-01.png": b"b"},
    )

    pages = {image.served_path.rsplit("/", 1)[1]: image.page for image in discover_slide_images(tmp_path)}

    assert pages == {"HPAnnual-page0002.png": 2, "session2.pdf-0006-01.png": 6}
