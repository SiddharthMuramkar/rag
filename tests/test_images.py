"""Slide images: discovery, the description cache, and the LithosAI describe call.

The vision model is faked at the OpenAI SDK boundary: a client whose
``chat.completions.create`` returns canned completions or raises canned errors.
"""

import base64
import hashlib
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
    assert image.doc_id == "01-Accounting-101/postclass/session2Atest.md"
    assert image.module == "01-Accounting-101"
    assert image.doc_type == "test"
    assert image.page == 3
    assert image.sha256 == hashlib.sha256(data).hexdigest()


# --- Description cache ---------------------------------------------------------------


def test_cache_entry_survives_a_new_process_and_is_keyed_by_content_hash(tmp_path):
    path = tmp_path / "cache" / "descriptions.jsonl"
    DescriptionCache(path).put("abc123", "A bar chart.")

    reloaded = DescriptionCache(path)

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

    assert DescriptionCache(path).get("abc123") is None


def test_cache_skips_a_truncated_line_and_keeps_the_good_ones(tmp_path):
    path = tmp_path / "descriptions.jsonl"
    DescriptionCache(path).put("abc123", "Kept.")
    with path.open("a", encoding="utf-8") as fh:
        fh.write('{"sha256": "zzz", "model": ')  # a write cut short

    reloaded = DescriptionCache(path)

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


def completion(content, finish_reason="stop", reasoning=None):
    message = SimpleNamespace(content=content, reasoning_content=reasoning)
    return SimpleNamespace(choices=[SimpleNamespace(message=message, finish_reason=finish_reason)])


def status_error(status: int) -> openai.APIStatusError:
    request = httpx.Request("POST", "https://api.lithosai.cloud/v1/chat/completions")
    return openai.APIStatusError("upstream said no", response=httpx.Response(status, request=request), body=None)


def test_describe_sends_the_png_as_a_base64_data_url_to_the_model():
    client = fake_client(completion("A line chart."))

    describe_image(client, b"PNGDATA")

    (call,) = client.chat.completions.calls
    assert call["model"] == "deepseek-ai/DeepSeek-V4.1-Flash"
    image_part = call["messages"][0]["content"][1]
    assert image_part == {
        "type": "image_url",
        "image_url": {"url": "data:image/png;base64," + base64.b64encode(b"PNGDATA").decode("ascii")},
    }


def test_describe_returns_message_content_and_never_the_reasoning():
    client = fake_client(completion("A line chart.", reasoning="Let me think about the axes..."))

    assert describe_image(client, b"PNG") == "A line chart."


def test_describe_with_empty_content_is_a_failed_description_not_the_reasoning():
    client = fake_client(completion("   ", reasoning="The chart shows sales."))

    with pytest.raises(DescriptionError, match="empty"):
        describe_image(client, b"PNG")


def test_truncated_description_raises_the_token_budget_and_retries():
    client = fake_client(completion(None, finish_reason="length"), completion("Full description."))

    assert describe_image(client, b"PNG") == "Full description."
    budgets = [call["max_tokens"] for call in client.chat.completions.calls]
    assert budgets[0] < budgets[1], "a cut-off answer is retried with more room, never accepted"


def test_truncation_even_at_the_largest_budget_is_a_failure_not_a_partial_description():
    client = fake_client(completion(None, finish_reason="length"), completion(None, finish_reason="length"))

    with pytest.raises(DescriptionError, match="truncated"):
        describe_image(client, b"PNG")


@pytest.mark.parametrize("status", [401, 402, 403, 404])
def test_account_or_model_refusal_stops_the_run(status):
    client = fake_client(status_error(status))

    with pytest.raises(VisionAccessError):
        describe_image(client, b"PNG")


@pytest.mark.parametrize("status", [400, 429, 500])
def test_per_image_api_error_is_a_failed_description(status):
    client = fake_client(status_error(status))

    with pytest.raises(DescriptionError):
        describe_image(client, b"PNG")


def test_connection_error_is_a_failed_description():
    request = httpx.Request("POST", "https://api.lithosai.cloud/v1/chat/completions")
    client = fake_client(openai.APIConnectionError(request=request))

    with pytest.raises(DescriptionError):
        describe_image(client, b"PNG")
