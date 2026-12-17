"""A2UI composition: the sources surface, the refusal card, the LLM widgets surface with its fallback, and the
action handler. Chunks and answers are built directly; the model is a fake client, or the real OpenAI client
over httpx.MockTransport (the LithosAI wire). No live API is called."""

import asyncio
import json
from types import SimpleNamespace

import httpx
import openai
import pytest
from pydantic_ai.messages import ModelMessage, ModelResponse
from pydantic_ai.models.function import AgentInfo, FunctionModel

from ragbot.a2ui_composer import (
    _check_comparison_table,
    _check_concept_breakdown_map,
    _check_no_experiment_text,
    _check_valuation_presets,
    acompose_widgets_surface,
    build_refusal_surface,
    build_sources_surface,
    compose_widgets_surface,
    handle_a2ui_action,
    parse_widget_messages,
    validate_messages,
    widgets_surface_messages,
)
from ragbot.a2ui_contract import (
    ACTION_NAMES,
    CUSTOM_CATALOG_ID,
    PROTOCOL_VERSION,
    SOURCES_SURFACE_ID,
    WIDGETS_SURFACE_ID,
)
from ragbot.ai import agents as ai_agents
from ragbot.ai.schemas import WidgetSurfaceOutput
from ragbot.answer import REFUSAL, Answer, ImageRef, RetrievedChunk
from ragbot.config import LITHOSAI_BASE_URL, Settings
from ragbot.corpus_index import asset_url
from ragbot.filters import MODULE_MAP

SLIDE_ID = "02-Statistics-101/slides/Session2A.md#0001"
TRANSCRIPT_ID = "transcripts/03_statistics/fEEcFFGxh7k#0008"
OTHER_SLIDE_ID = "01-Accounting-101/postclass/session2Asoln.md#0000"
IMAGE_PATH = "assets/02-Statistics-101/slides/Session2A_assets/Session2A.pdf-0003-01.png"
QUESTION = "What is survivor bias?"


# --- builders and helpers --------------------------------------------------------------


def slide(text="Survivor bias: did you start with all listed companies?") -> RetrievedChunk:
    return RetrievedChunk(
        id=SLIDE_ID,
        text=text,
        source_kind="slide",
        module="02-Statistics-101",
        source="Session2A.md",
        doc_type="slides",
        session="Session 2A",
        file="Session2A.md",
        source_url="https://example.test/Session2A.pdf",
        page_start=1,
        page_end=2,
        heading="Survivor bias",
    )


def transcript() -> RetrievedChunk:
    return RetrievedChunk(
        id=TRANSCRIPT_ID,
        text="Survivorship bias means the companies that failed drop out of the data.",
        source_kind="transcript",
        module="03_statistics",
        source="fEEcFFGxh7k",
        title="Lecture 8",
        video_id="fEEcFFGxh7k",
        channel="NYU Stern",
        duration="00:54:10",
        source_url="https://www.youtube.com/watch?v=fEEcFFGxh7k",
        chunk_no=8,
        chunk_count=40,
        courses="Statistics 101, Valuation (Online)",
    )


def other_slide() -> RetrievedChunk:
    return RetrievedChunk(
        id=OTHER_SLIDE_ID,
        text="Navistar has the highest COGS relative to revenue.",
        source_kind="slide",
        module="01-Accounting-101",
        page_start=4,
        heading="COGS",
    )


def image() -> RetrievedChunk:
    return RetrievedChunk(
        id=IMAGE_PATH,
        text="Slide diagram: three bars labelled Alpha, Beta and Gamma. Beta is marked as delisted.",
        source_kind="image",
        module="02-Statistics-101",
        image_path=IMAGE_PATH,
        source="Session2A.md",
        source_url="https://example.test/Session2A.pdf",
        page=3,
    )


def answer(chunks, *, text="Survivor bias is the error of studying only the survivors.", images=()) -> Answer:
    return Answer(text=text, images=list(images), chunks=list(chunks), model="test-model")


def components_of(messages):
    [update] = [m["updateComponents"] for m in messages if "updateComponents" in m]
    return update["components"]


def names_of(messages) -> list[str]:
    return [component["component"] for component in components_of(messages)]


def surface_of(messages) -> str:
    [create] = [m["createSurface"] for m in messages if "createSurface" in m]
    return create["surfaceId"]


class FakeLLM:
    """Records each create() call; returns one reply, or raises the configured error."""

    def __init__(self, *, content=None, finish_reason="stop", error=None):
        self.content = content
        self.finish_reason = finish_reason
        self.error = error
        self.calls: list[dict] = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        if self.error is not None:
            raise self.error
        choice = SimpleNamespace(finish_reason=self.finish_reason, message=SimpleNamespace(content=self.content))
        return SimpleNamespace(choices=[choice], usage=None)


def widget_reply(*components, surface_id=WIDGETS_SURFACE_ID) -> str:
    """A model reply: createSurface, then updateComponents with the given components."""
    return json.dumps(
        [
            {"version": PROTOCOL_VERSION, "createSurface": {"surfaceId": surface_id, "catalogId": CUSTOM_CATALOG_ID}},
            {
                "version": PROTOCOL_VERSION,
                "updateComponents": {"surfaceId": surface_id, "components": list(components)},
            },
        ]
    )


def wacc_calculator(**overrides) -> dict:
    component = {
        "id": "root",
        "component": "ValuationCalculator",
        "preset": "wacc",
        "title": "WACC from the course example",
        "subtitle": "Cost of capital, as the excerpts give it",
        "formulaLatex": "WACC = (1-D)\\,k_e + D\\,k_d(1-t)",
        "inputs": [
            {
                "key": "riskFreeRate",
                "label": "Risk-free rate",
                "value": 4.0,
                "min": 0,
                "max": 10,
                "step": 0.1,
                "unit": "%",
                "description": "Treasury yield",
            },
            {
                "key": "beta",
                "label": "Beta",
                "value": 1.2,
                "min": 0,
                "max": 3,
                "step": 0.05,
                "unit": "",
                "description": "Levered beta",
            },
            {
                "key": "equityRiskPremium",
                "label": "Equity risk premium",
                "value": 5.5,
                "min": 0,
                "max": 10,
                "step": 0.1,
                "unit": "%",
                "description": "ERP",
            },
            {
                "key": "preTaxCostOfDebt",
                "label": "Pre-tax cost of debt",
                "value": 6.0,
                "min": 0,
                "max": 15,
                "step": 0.1,
                "unit": "%",
                "description": "Yield on debt",
            },
            {
                "key": "taxRate",
                "label": "Tax rate",
                "value": 25.0,
                "min": 0,
                "max": 50,
                "step": 0.5,
                "unit": "%",
                "description": "Marginal tax rate",
            },
            {
                "key": "debtRatio",
                "label": "Debt ratio",
                "value": 30.0,
                "min": 0,
                "max": 100,
                "step": 1,
                "unit": "%",
                "description": "D/(D+E)",
            },
        ],
        "outputs": [
            {"key": "ke", "label": "Cost of equity", "formulaKey": "costOfEquity", "unit": "%", "highlight": False},
            {
                "key": "kd",
                "label": "After-tax cost of debt",
                "formulaKey": "afterTaxCostOfDebt",
                "unit": "%",
                "highlight": False,
            },
            {"key": "wacc", "label": "WACC", "formulaKey": "wacc", "unit": "%", "highlight": True},
        ],
        "assumptionsNote": "Inputs as stated in the excerpts.",
        "sourceChunkIds": [SLIDE_ID],
    }
    component.update(overrides)
    return component


def panel_items(messages) -> list[dict]:
    [panel] = components_of(messages)
    assert panel["component"] == "ExcerptComparisonPanel"
    return panel["items"]


def widgets(
    llm, *, chunks, used=(1,), question=QUESTION, text="Survivor bias is the error of studying only the survivors."
):
    return widgets_surface_messages(
        llm=llm, model="test-model", question=question, answer=answer(chunks, text=text), used_indices=list(used)
    )


# --- (a) sources surface ---------------------------------------------------------------


def test_sources_surface_validates_under_strict_for_mixed_chunks():
    messages = build_sources_surface(answer([slide(), transcript(), other_slide()]), [2, 1])

    validate_messages(messages)
    assert surface_of(messages) == SOURCES_SURFACE_ID


def test_used_chunks_come_first_in_used_order_then_the_rest_in_rank_order():
    messages = build_sources_surface(answer([slide(), transcript(), other_slide()]), [2, 1])

    root, *cards = components_of(messages)
    assert root["children"] == ["card_2", "card_1", "card_3"]
    assert [card["chunkId"] for card in cards] == [TRANSCRIPT_ID, SLIDE_ID, OTHER_SLIDE_ID]


def test_only_slide_cards_carry_used_by_answer_and_the_used_ones_say_true():
    messages = build_sources_surface(answer([slide(), transcript(), other_slide()]), [1])

    by_id = {c["chunkId"]: c for c in components_of(messages) if c["component"] == "SourceCitationCard"}
    assert by_id[SLIDE_ID]["usedByAnswer"] is True
    assert by_id[OTHER_SLIDE_ID]["usedByAnswer"] is False


def test_transcript_chunks_become_lecture_cards_with_courses_as_a_list():
    messages = build_sources_surface(answer([transcript()]), [1])

    [card] = [c for c in components_of(messages) if c["component"] == "LectureVideoCard"]
    assert card["videoId"] == "fEEcFFGxh7k"
    assert card["courses"] == ["Statistics 101", "Valuation (Online)"]
    assert card["module"] == "statistics"
    assert card["moduleLabel"] == "Statistics 101"
    assert card["chunkNo"] == 8
    validate_messages(messages)


def test_slide_excerpt_preview_is_280_characters_with_whitespace_collapsed():
    long_text = "word  \n\t" * 200
    messages = build_sources_surface(answer([slide(text=long_text)]), [1])

    [card] = [c for c in components_of(messages) if c["component"] == "SourceCitationCard"]
    assert len(card["excerptPreview"]) == 280
    assert "  " not in card["excerptPreview"]
    assert "\n" not in card["excerptPreview"]
    validate_messages(messages)


def test_zero_chunks_gives_the_empty_state_text_and_still_validates():
    messages = build_sources_surface(answer([]), [])

    validate_messages(messages)
    assert surface_of(messages) == SOURCES_SURFACE_ID
    texts = [c["text"] for c in components_of(messages) if c["component"] == "Text"]
    assert texts == ["No evidence was retrieved for this question."]


def test_out_of_range_and_repeated_used_numbers_are_ignored():
    messages = build_sources_surface(answer([slide(), transcript()]), [0, 9, 2, 2, 1])

    root, *cards = components_of(messages)
    assert root["children"] == ["card_2", "card_1"]
    validate_messages(messages)


# --- (h) images ------------------------------------------------------------------------


def test_a_used_image_chunk_gets_a_slide_deck_with_the_bff_asset_url():
    messages = build_sources_surface(
        answer([slide(), image()], images=[ImageRef(id=IMAGE_PATH, served_path=IMAGE_PATH)]), [2]
    )

    [deck] = [c for c in components_of(messages) if c["component"] == "SlideDeckViewer"]
    assert deck["chunkId"] == IMAGE_PATH
    assert deck["imagePath"] == IMAGE_PATH
    assert deck["assetUrl"] == asset_url(IMAGE_PATH)
    assert deck["assetUrl"].startswith("/api/rag/api/assets/02-Statistics-101/")
    assert deck["page"] == 3
    assert deck["sourceId"] == "Session2A.md"
    assert deck["imageDescription"].startswith("Slide diagram")
    validate_messages(messages)


def test_an_image_listed_in_answer_images_gets_a_slide_deck_even_when_not_in_used_numbers():
    messages = build_sources_surface(answer([image()], images=[ImageRef(id=IMAGE_PATH, served_path=IMAGE_PATH)]), [])

    assert "SlideDeckViewer" in names_of(messages)
    validate_messages(messages)


def test_an_image_the_answer_did_not_use_and_not_listed_gets_no_deck():
    messages = build_sources_surface(answer([slide(), image()]), [1])

    assert "SlideDeckViewer" not in names_of(messages)
    [card] = [c for c in components_of(messages) if c.get("chunkId") == IMAGE_PATH]
    assert card["component"] == "SourceCitationCard"
    assert card["sourceKind"] == "image"
    assert card["usedByAnswer"] is False
    validate_messages(messages)


def test_no_slide_deck_for_a_refusal_even_when_images_are_listed():
    refused = Answer(text=REFUSAL, images=[ImageRef(id=IMAGE_PATH, served_path=IMAGE_PATH)], chunks=[slide(), image()])

    messages = build_sources_surface(refused, [1, 2])

    assert "SlideDeckViewer" not in names_of(messages)
    validate_messages(messages)


def test_an_image_chunk_with_no_image_path_never_gets_a_deck():
    no_path = RetrievedChunk(id="x#1", text="A diagram", source_kind="image", module="02-Statistics-101")

    messages = build_sources_surface(answer([no_path]), [1])

    assert "SlideDeckViewer" not in names_of(messages)
    validate_messages(messages)


# --- (b) refusal -----------------------------------------------------------------------


def test_refusal_surface_validates_and_has_card_text_and_buttons():
    llm = FakeLLM(content="should never be read")

    messages = widgets(llm, chunks=[slide()], text=REFUSAL)

    validate_messages(messages)
    assert surface_of(messages) == WIDGETS_SURFACE_ID
    names = names_of(messages)
    assert "Card" in names and "Text" in names and "Button" in names
    assert llm.calls == []


def test_refusal_never_emits_a_slide_viewer_or_a_valuation_calculator():
    llm = FakeLLM(content=widget_reply(wacc_calculator()))

    messages = widgets(llm, chunks=[slide(), image()], used=(1, 2), text=REFUSAL)

    names = names_of(messages)
    assert "SlideDeckViewer" not in names
    assert "ValuationCalculator" not in names
    assert llm.calls == []


def test_refusal_buttons_dispatch_apply_module_filter_with_module_and_question():
    messages = build_refusal_surface(answer([slide()], text=REFUSAL), QUESTION)

    buttons = [c for c in components_of(messages) if c["component"] == "Button"]
    assert 1 <= len(buttons) <= 4
    for button in buttons:
        event = button["action"]["event"]
        assert event["name"] == "apply_module_filter"
        assert set(event["context"]) == {"module", "question"}
        assert event["context"]["module"] in MODULE_MAP
        assert event["context"]["question"] == QUESTION
        child = next(c for c in components_of(messages) if c["id"] == button["child"])
        assert child["component"] == "Text"
    validate_messages(messages)


def test_refusal_suggestions_rank_by_word_overlap_then_module_order():
    messages = build_refusal_surface(answer([], text=REFUSAL), "Survivor bias in statistics")

    modules = [c["action"]["event"]["context"]["module"] for c in components_of(messages) if c["component"] == "Button"]
    assert modules == ["statistics", "accounting", "foundations-of-finance", "corporate-finance-online"]


def test_refusal_suggestions_with_no_overlap_are_the_first_four_modules():
    messages = build_refusal_surface(answer([], text=REFUSAL), "zzz qqq")

    modules = [c["action"]["event"]["context"]["module"] for c in components_of(messages) if c["component"] == "Button"]
    assert modules == list(MODULE_MAP)[:4]


def test_compose_on_a_refusal_also_gives_the_refusal_card_and_never_calls_the_model():
    llm = FakeLLM(content=widget_reply(wacc_calculator()))

    messages = compose_widgets_surface(
        llm=llm, model="test-model", question=QUESTION, answer=answer([slide()], text=REFUSAL), used_indices=[1]
    )

    assert "Button" in names_of(messages)
    assert llm.calls == []


# --- (c) a valid model composition -----------------------------------------------------


def test_a_valid_wacc_calculator_from_the_model_validates_on_the_widgets_surface():
    llm = FakeLLM(content=widget_reply(wacc_calculator()))

    messages = widgets(llm, chunks=[slide(), transcript()], used=(1,))

    validate_messages(messages)
    assert surface_of(messages) == WIDGETS_SURFACE_ID
    [calc] = components_of(messages)
    assert calc["component"] == "ValuationCalculator"
    assert calc["preset"] == "wacc"
    assert {i["key"] for i in calc["inputs"]} == {
        "riskFreeRate",
        "beta",
        "equityRiskPremium",
        "preTaxCostOfDebt",
        "taxRate",
        "debtRatio",
    }


def test_the_model_cannot_change_the_widgets_surface_id():
    llm = FakeLLM(content=widget_reply(wacc_calculator(), surface_id="some-other-surface"))

    messages = widgets(llm, chunks=[slide()])

    assert surface_of(messages) == WIDGETS_SURFACE_ID
    validate_messages(messages)


def test_a_code_fenced_or_tagged_or_wrapped_reply_is_accepted():
    body = widget_reply(wacc_calculator())
    wrapped = json.dumps({"messages": json.loads(body)})
    for content in (f"```json\n{body}\n```", f"<a2ui-json>{body}</a2ui-json>", wrapped):
        messages = widgets(FakeLLM(content=content), chunks=[slide()])

        assert names_of(messages) == ["ValuationCalculator"]


def test_the_call_asks_for_8192_output_tokens_and_disables_thinking():
    llm = FakeLLM(content=widget_reply(wacc_calculator()))

    widgets(llm, chunks=[slide()])

    [call] = llm.calls
    assert call["model"] == "test-model"
    assert call["max_tokens"] == 8192
    assert call["extra_body"] == {"thinking": {"type": "disabled"}}
    system = call["messages"][0]["content"]
    assert CUSTOM_CATALOG_ID in system
    assert "createSurface" in system
    assert "SourceCitationCard" in system
    assert "Output only a JSON array" in system
    for forbidden in (
        "<a2ui-json>",
        "@path",
        "dataModel",
        "formatString",
        "TextField",
        '"const":"LessonAssessmentCard"',
    ):
        assert forbidden not in system


def test_the_prompt_carries_excerpts_with_chunk_id_source_kind_and_module_label_used_first():
    llm = FakeLLM(content=widget_reply(wacc_calculator()))

    widgets(llm, chunks=[slide(), transcript(), other_slide()], used=(3, 1))

    user = llm.calls[0]["messages"][1]["content"]
    first = user.index(f'<excerpt n="1" chunk_id="{OTHER_SLIDE_ID}"')
    second = user.index(f'<excerpt n="2" chunk_id="{SLIDE_ID}"')
    third = user.index(f'<excerpt n="3" chunk_id="{TRANSCRIPT_ID}"')
    assert first < second < third
    assert 'source_kind="slide" module="Accounting 101"' in user
    assert 'source_kind="transcript" module="Statistics 101"' in user


def test_the_real_openai_client_over_httpx_mock_transport_is_parsed_and_validated():
    seen: list[dict] = []
    reply = widget_reply(wacc_calculator())

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "id": "chatcmpl-test",
                "object": "chat.completion",
                "created": 0,
                "model": "test-model",
                "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": reply}}],
            },
        )

    client = openai.OpenAI(
        api_key="li-test",
        base_url=LITHOSAI_BASE_URL,
        max_retries=0,
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )

    messages = widgets(client, chunks=[slide()])

    assert names_of(messages) == ["ValuationCalculator"]
    [body] = seen
    assert body["max_tokens"] == 8192
    assert body["thinking"] == {"type": "disabled"}


# --- (d) prose and garbage give the excerpt panel --------------------------------------


@pytest.mark.parametrize(
    "content",
    [
        "Here is a widget that shows the survivor bias slide for you.",
        "[1, 2,",
        "[]",
        '{"not": "messages"}',
        '[{"version": "1.0", "updateComponents": {"surfaceId": "widgets-surface", "components": []}}]',
    ],
)
def test_prose_or_garbage_gives_the_excerpt_panel_of_the_used_chunks(content):
    messages = widgets(FakeLLM(content=content), chunks=[slide(), transcript(), other_slide()], used=(3, 1))

    validate_messages(messages)
    assert surface_of(messages) == WIDGETS_SURFACE_ID
    assert names_of(messages) == ["ExcerptComparisonPanel"]
    assert [item["chunkId"] for item in panel_items(messages)] == [OTHER_SLIDE_ID, SLIDE_ID]


def test_the_fallback_panel_items_carry_the_contract_fields():
    messages = widgets(FakeLLM(content="prose"), chunks=[slide()], used=(1,))

    [item] = panel_items(messages)
    assert item["sourceKind"] == "slide"
    assert item["label"] == "Survivor bias"
    assert item["excerpt"].startswith("Survivor bias:")
    assert item["sourceUrl"] == "https://example.test/Session2A.pdf"
    assert "Statistics 101" in item["metaSummary"]
    assert "p. 1-2" in item["metaSummary"]


def test_a_truncated_reply_falls_back_to_the_panel():
    messages = widgets(FakeLLM(content=widget_reply(wacc_calculator()), finish_reason="length"), chunks=[slide()])

    assert names_of(messages) == ["ExcerptComparisonPanel"]
    validate_messages(messages)


def test_no_used_chunks_and_a_failed_reply_gives_an_empty_list():
    messages = widgets(FakeLLM(content="prose"), chunks=[slide()], used=())

    assert messages == []


def test_no_chunks_gives_an_empty_list_and_no_model_call():
    llm = FakeLLM(content=widget_reply(wacc_calculator()))

    messages = widgets(llm, chunks=[], used=(), text="An answer with nothing behind it.")

    assert messages == []
    assert llm.calls == []


# --- (e) validation failures give the fallback -----------------------------------------


def test_an_unknown_component_name_gives_the_fallback():
    bogus = {"id": "root", "component": "NotAComponent", "title": "x"}

    messages = widgets(FakeLLM(content=widget_reply(bogus)), chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]
    validate_messages(messages)


def test_a_missing_required_prop_gives_the_fallback():
    calc = wacc_calculator()
    del calc["formulaLatex"]

    messages = widgets(FakeLLM(content=widget_reply(calc)), chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_a_wacc_calculator_with_a_wrong_input_key_gives_the_fallback():
    calc = wacc_calculator()
    calc["inputs"][0]["key"] = "rf"

    messages = widgets(FakeLLM(content=widget_reply(calc)), chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_a_formula_key_outside_the_preset_gives_the_fallback():
    calc = wacc_calculator()
    calc["outputs"][0]["formulaKey"] = "irr"

    messages = widgets(FakeLLM(content=widget_reply(calc)), chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_a_reply_with_no_root_component_gives_the_fallback():
    orphan = wacc_calculator(id="not_root")

    messages = widgets(FakeLLM(content=widget_reply(orphan)), chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_validate_messages_raises_value_error_with_the_sdk_text_for_a_bad_message():
    bad = [{"version": PROTOCOL_VERSION, "updateComponents": {"surfaceId": "x", "components": []}}]

    with pytest.raises(ValueError):
        validate_messages(bad)


def test_the_fallback_itself_validates_for_every_used_chunk_kind():
    chunks = [slide(), transcript(), image(), other_slide()]

    messages = widgets(FakeLLM(content="prose"), chunks=chunks, used=(1, 2, 3, 4))

    validate_messages(messages)
    assert [item["sourceKind"] for item in panel_items(messages)] == ["slide", "transcript", "image", "slide"]


# --- (f) a raising model gives the fallback, no exception ------------------------------


def test_an_llm_that_raises_gives_the_fallback_and_no_exception():
    messages = widgets(FakeLLM(error=RuntimeError("upstream is down")), chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]
    validate_messages(messages)


def test_a_connection_error_from_the_real_client_gives_the_fallback():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route", request=request)

    client = openai.OpenAI(
        api_key="li-test",
        base_url=LITHOSAI_BASE_URL,
        max_retries=0,
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )

    messages = widgets(client, chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_a_server_error_from_the_real_client_gives_the_fallback():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": {"message": "boom", "code": "internal"}})

    client = openai.OpenAI(
        api_key="li-test",
        base_url=LITHOSAI_BASE_URL,
        max_retries=0,
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )

    messages = widgets(client, chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_the_compose_span_records_the_outcome(capfire):
    widgets(FakeLLM(content=widget_reply(wacc_calculator())), chunks=[slide()], used=(1,))
    widgets(FakeLLM(content="prose"), chunks=[slide()], used=(1,))
    widgets(FakeLLM(content="unused"), chunks=[slide()], used=())
    widgets(FakeLLM(content="unused"), chunks=[slide()], text=REFUSAL)

    spans = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    outcomes = [span["attributes"]["outcome"] for span in spans if span["name"] == "compose_widgets"]
    assert outcomes == ["composed", "fallback", "empty", "refusal"]


# --- (h) model output: non-JSON numbers, grounding, quiz and slide checks -------------


def quiz_card(**overrides) -> dict:
    card = {
        "id": "root",
        "component": "ConceptQuizCard",
        "question": "What does survivor bias overstate?",
        "topicLabel": "Sampling",
        "difficulty": "applied",
        "options": [
            {"id": "a", "label": "A", "text": "Average returns"},
            {"id": "b", "label": "B", "text": "Volatility"},
        ],
        "correctOptionId": "a",
        "explanation": "Delisted firms are missing from the sample.",
        "sourceChunkId": SLIDE_ID,
        "sourceUrl": "https://example.test/Session2A.pdf",
    }
    card.update(overrides)
    return card


def slide_deck_widget(asset_url_value: str) -> dict:
    """A SlideDeckViewer as the sources surface builds it, made the root with the given assetUrl."""
    answer_with_image = answer([image()], images=[ImageRef(id=IMAGE_PATH, served_path=IMAGE_PATH)])
    [deck] = [
        c for c in components_of(build_sources_surface(answer_with_image, [1])) if c["component"] == "SlideDeckViewer"
    ]
    return {**deck, "id": "root", "assetUrl": asset_url_value}


@pytest.mark.parametrize("value", [float("inf"), float("-inf"), float("nan")], ids=["Infinity", "-Infinity", "NaN"])
def test_a_non_json_number_inside_a_valuation_input_gives_the_fallback(value):
    calc = wacc_calculator()
    calc["inputs"][0]["value"] = value
    content = widget_reply(calc)

    messages = widgets(FakeLLM(content=content), chunks=[slide()], used=(1,))

    assert any(token in content for token in ("Infinity", "NaN"))
    assert names_of(messages) == ["ExcerptComparisonPanel"]
    validate_messages(messages)


@pytest.mark.parametrize("constant", ["NaN", "Infinity", "-Infinity"])
def test_parse_rejects_nan_and_infinities(constant):
    with pytest.raises(ValueError):
        parse_widget_messages(f'[{{"version": "1.0", "x": {constant}}}]')


def test_a_source_chunk_ids_naming_a_hallucinated_id_gives_the_fallback():
    calc = wacc_calculator(sourceChunkIds=["HALLUCINATED_ID"])

    messages = widgets(FakeLLM(content=widget_reply(calc)), chunks=[slide(), transcript()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_a_source_chunk_id_naming_a_real_excerpt_passes_grounding():
    calc = wacc_calculator(sourceChunkIds=[TRANSCRIPT_ID])

    messages = widgets(FakeLLM(content=widget_reply(calc)), chunks=[slide(), transcript()], used=(1,))

    assert names_of(messages) == ["ValuationCalculator"]


def test_a_single_source_chunk_id_naming_an_unknown_chunk_gives_the_fallback():
    messages = widgets(
        FakeLLM(content=widget_reply(quiz_card(sourceChunkId="HALLUCINATED_ID"))), chunks=[slide()], used=(1,)
    )

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_a_chunk_id_outside_the_excerpts_given_this_turn_gives_the_fallback():
    # Only slide() is an excerpt this turn; the transcript's real ID is not among them.
    calc = wacc_calculator(sourceChunkIds=[TRANSCRIPT_ID])

    messages = widgets(FakeLLM(content=widget_reply(calc)), chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_a_valid_quiz_card_from_the_model_passes():
    messages = widgets(FakeLLM(content=widget_reply(quiz_card())), chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ConceptQuizCard"]
    validate_messages(messages)


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param(
            {"options": [{"id": "a", "label": "A", "text": "Average returns"}], "correctOptionId": "a"}, id="one-option"
        ),
        pytest.param({"options": [], "correctOptionId": "a"}, id="no-options"),
        pytest.param({"correctOptionId": "z"}, id="correct-id-not-an-option"),
        pytest.param({"topicLabel": "   "}, id="blank-topic-label"),
        pytest.param({"topicLabel": ""}, id="empty-topic-label"),
    ],
)
def test_a_quiz_card_that_cannot_be_graded_or_named_gives_the_fallback(overrides):
    messages = widgets(FakeLLM(content=widget_reply(quiz_card(**overrides))), chunks=[slide()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_a_slide_deck_with_an_off_origin_asset_url_gives_the_fallback():
    deck = slide_deck_widget("https://evil.example/api/rag/api/assets/Session2A.png")

    messages = widgets(FakeLLM(content=widget_reply(deck)), chunks=[image()], used=(1,))

    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_a_slide_deck_with_a_bff_asset_url_passes():
    deck = slide_deck_widget(asset_url(IMAGE_PATH))

    messages = widgets(FakeLLM(content=widget_reply(deck)), chunks=[image()], used=(1,))

    assert names_of(messages) == ["SlideDeckViewer"]
    validate_messages(messages)


# --- (g) client actions ----------------------------------------------------------------


def envelope(name, context, *, surface_id="widgets-surface", **extra) -> dict:
    action = {
        "name": name,
        "surfaceId": surface_id,
        "sourceComponentId": "btn_0",
        "timestamp": "2026-12-09T10:00:00Z",
        "context": context,
    }
    return {"version": PROTOCOL_VERSION, "action": {**action, **extra}}


def test_ask_scenario_followup_states_the_scenario_and_asks_to_explain_it():
    result = handle_a2ui_action(
        envelope(
            "ask_scenario_followup",
            {
                "preset": "wacc",
                "title": "WACC from the course example",
                "inputs": {"riskFreeRate": 4.0, "beta": 1.2},
                "outputs": {"wacc": 7.9},
            },
        )
    )

    text = result["follow_up_question"]
    assert "WACC from the course example (wacc)" in text
    assert "riskFreeRate = 4.0" in text
    assert "beta = 1.2" in text
    assert "wacc = 7.9" in text
    assert text.endswith("Answer only from the course material.")
    assert result["filter"] is None
    assert result["messages"] == []


def test_explain_quiz_item_returns_the_contract_sentence():
    result = handle_a2ui_action(
        envelope(
            "explain_quiz_item",
            {"chunkId": SLIDE_ID, "question": "What is survivor bias?", "topicLabel": "Survivor bias"},
        )
    )

    assert result == {
        "messages": [],
        "follow_up_question": "Explain further: What is survivor bias? (topic: Survivor bias). Answer only from the course material.",
        "filter": None,
    }


def test_inspect_chunk_has_no_follow_up_and_no_filter():
    result = handle_a2ui_action(envelope("inspect_chunk", {"chunkId": SLIDE_ID}))

    assert result == {"messages": [], "follow_up_question": None, "filter": None}


def test_apply_module_filter_returns_the_filter_and_the_question_as_follow_up():
    result = handle_a2ui_action(envelope("apply_module_filter", {"module": "statistics", "question": QUESTION}))

    assert result == {"messages": [], "follow_up_question": QUESTION, "filter": {"module": "statistics"}}


def test_apply_module_filter_without_a_question_has_no_follow_up():
    result = handle_a2ui_action(envelope("apply_module_filter", {"module": "statistics"}))

    assert result["follow_up_question"] is None
    assert result["filter"] == {"module": "statistics"}


def test_apply_module_filter_canonicalises_a_raw_module_name():
    result = handle_a2ui_action(envelope("apply_module_filter", {"module": "03_statistics"}))

    assert result["filter"] == {"module": "statistics"}


def test_apply_module_filter_accepts_a_unified_course_and_refuses_an_unknown_module():
    result = handle_a2ui_action(envelope("apply_module_filter", {"module": "valuation"}))

    assert result["filter"] == {"module": "valuation"}  # one of the seven courses: its four corpus modules
    with pytest.raises(ValueError, match="unknown module 'nope'"):
        handle_a2ui_action(envelope("apply_module_filter", {"module": "nope"}))


def test_every_action_name_has_a_handler():
    lesson_id, step_id = "cf-04-cost-of-debt-and-wacc", "cf-04-cost-of-debt-and-wacc--s3"
    contexts = {
        "ask_scenario_followup": {"preset": "wacc", "title": "t", "inputs": {}, "outputs": {}},
        "explain_quiz_item": {"chunkId": SLIDE_ID, "question": "q", "topicLabel": "topic"},
        "inspect_chunk": {"chunkId": SLIDE_ID},
        "apply_module_filter": {"module": "accounting"},
        "report_widget_interaction": {
            "lessonId": lesson_id,
            "stepId": step_id,
            "widget": "ValuationCalculator",
            "interactionType": "slider_change",
            "summary": "I moved the debt ratio to 45% and WACC fell to 7.82%.",
            "inputs": {"debtRatio": 45.0},
            "outputs": {"wacc": 7.82},
        },
        "advance_lesson_step": {"lessonId": lesson_id, "stepId": step_id},
        "start_lesson_assessment": {"lessonId": lesson_id},
        "submit_lesson_assessment": {
            "lessonId": lesson_id,
            "assessmentId": f"{lesson_id}-0123456789ab",
            "answers": [{"questionId": "q1", "selectedOptionId": "a"}],
        },
        "remediate_concept": {"lessonId": lesson_id, "stepId": step_id},
        "request_simpler_widget": {"lessonId": lesson_id, "stepId": step_id},
    }
    chat_actions = {"ask_scenario_followup", "explain_quiz_item", "inspect_chunk", "apply_module_filter"}
    assert set(contexts) == set(ACTION_NAMES)
    for name in ACTION_NAMES:
        result = handle_a2ui_action(envelope(name, contexts[name]))
        keys = {"messages", "follow_up_question", "filter"}
        assert set(result) == (keys if name in chat_actions else keys | {"course_action"})


def test_an_unknown_action_name_raises_value_error():
    with pytest.raises(ValueError):
        handle_a2ui_action(envelope("delete_everything", {}))


@pytest.mark.parametrize("version", ["v1.0", "0.9", None, 1.0])
def test_a_wrong_version_raises_value_error(version):
    bad = envelope("inspect_chunk", {"chunkId": SLIDE_ID})
    bad["version"] = version

    with pytest.raises(ValueError):
        handle_a2ui_action(bad)


def test_a_missing_surface_id_raises_value_error():
    bad = envelope("inspect_chunk", {"chunkId": SLIDE_ID}, surface_id="")

    with pytest.raises(ValueError):
        handle_a2ui_action(bad)


def test_an_action_with_no_timestamp_is_still_read_by_hand():
    partial = {
        "version": PROTOCOL_VERSION,
        "action": {"name": "inspect_chunk", "surfaceId": "widgets-surface", "context": {"chunkId": SLIDE_ID}},
    }

    assert handle_a2ui_action(partial) == {"messages": [], "follow_up_question": None, "filter": None}


def test_an_unknown_module_in_apply_module_filter_raises_value_error():
    with pytest.raises(ValueError):
        handle_a2ui_action(envelope("apply_module_filter", {"module": "astrology"}))


def test_a_missing_context_field_raises_value_error():
    with pytest.raises(ValueError):
        handle_a2ui_action(envelope("explain_quiz_item", {"chunkId": SLIDE_ID, "question": "q"}))


# --- (i) semantic validators: slider bounds, comparison tables, concept maps -----------


def comparison_table(**overrides) -> dict:
    table = {
        "id": "root",
        "component": "FinancialComparisonTable",
        "title": "Cash vs. Accrual Timing",
        "subtitle": "When revenue and expenses show up under each lens.",
        "columns": [
            {"key": "event", "label": "Business event", "align": "left", "unit": ""},
            {"key": "cash", "label": "Cash basis", "align": "right", "unit": "$"},
            {"key": "accrual", "label": "Accrual basis", "align": "right", "unit": "$"},
        ],
        "rows": [
            {"event": "Credit sale delivered", "cash": 0, "accrual": 100},
            {"event": "Customer pays next quarter", "cash": 100, "accrual": 0},
        ],
        "highlightColumn": "accrual",
        "footnote": "Illustrative example matching course timing rules.",
        "sourceChunkIds": [SLIDE_ID],
    }
    table.update(overrides)
    return table


def valid_concept_map(**overrides) -> dict:
    component = {
        "id": "root",
        "component": "ConceptBreakdownMap",
        "title": "How Cost of Capital Blends",
        "centralConcept": "Weighted average funding cost",
        "plainEnglishAnalogy": (
            "Like financing a bakery with half savings and half bank debt, the hurdle rate blends both expectations."
        ),
        "nodes": [
            {
                "id": "equity",
                "label": "Cost of equity",
                "role": "input",
                "plainExplanation": "Return owners require for bearing residual business risk.",
            },
            {
                "id": "debt",
                "label": "After-tax debt cost",
                "role": "driver",
                "plainExplanation": "Lenders' interest rate reduced by the tax shield on interest.",
            },
            {
                "id": "wacc",
                "label": "Blended hurdle rate",
                "role": "output",
                "plainExplanation": "Minimum return projects must earn to create value.",
            },
            {
                "id": "book",
                "label": "Book value weights",
                "role": "pitfall",
                "plainExplanation": "Using historical balance-sheet numbers instead of market values misprices funding.",
            },
        ],
        "edges": [
            {"from": "equity", "to": "wacc", "relationship": "sets owner share"},
            {"from": "debt", "to": "wacc", "relationship": "lowers blended cost"},
            {"from": "book", "to": "wacc", "relationship": "distorts"},
        ],
        "tryThisPrompt": "Compare what happens when debt rises versus when equity expectations climb.",
        "sourceChunkId": SLIDE_ID,
    }
    component.update(overrides)
    return component


@pytest.mark.parametrize(
    ("mutator", "match"),
    [
        pytest.param(lambda inp: inp.update({"value": -1.0}), "must lie within", id="value-below-min"),
        pytest.param(lambda inp: inp.update({"value": 15.0}), "must lie within", id="value-above-max"),
        pytest.param(lambda inp: inp.update({"min": 8.0, "max": 2.0}), "must lie within", id="min-above-max"),
        pytest.param(lambda inp: inp.update({"step": 0}), "step must be above 0", id="zero-step"),
        pytest.param(lambda inp: inp.update({"step": -0.5}), "step must be above 0", id="negative-step"),
    ],
)
def test_valuation_calculator_slider_bounds_are_enforced(mutator, match):
    calc = wacc_calculator()
    mutator(calc["inputs"][0])
    parsed = json.loads(widget_reply(calc))

    with pytest.raises(ValueError, match=match):
        _check_valuation_presets(parsed)

    messages = widgets(FakeLLM(content=widget_reply(calc)), chunks=[slide()], used=(1,))
    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_custom_calculator_preset_enforces_slider_bounds_and_allows_valid_inputs():
    custom = wacc_calculator(
        preset="custom",
        inputs=[
            {
                "key": "margin",
                "label": "Operating margin",
                "value": 12.0,
                "min": 0,
                "max": 40,
                "step": 0.5,
                "unit": "%",
                "description": "EBIT divided by sales.",
            }
        ],
        outputs=[{"key": "ebit", "label": "EBIT", "formulaKey": "ebit", "unit": "$M", "highlight": True}],
    )
    assert names_of(widgets(FakeLLM(content=widget_reply(custom)), chunks=[slide()], used=(1,))) == [
        "ValuationCalculator"
    ]

    bad_custom = json.loads(json.dumps(custom))
    bad_custom["inputs"][0]["value"] = 50.0
    assert names_of(widgets(FakeLLM(content=widget_reply(bad_custom)), chunks=[slide()], used=(1,))) == [
        "ExcerptComparisonPanel"
    ]


def test_comparison_table_validates_valid_table_and_empty_highlight():
    for highlight in ("accrual", ""):
        table = comparison_table(highlightColumn=highlight)
        messages = widgets(FakeLLM(content=widget_reply(table)), chunks=[slide()], used=(1,))
        assert names_of(messages) == ["FinancialComparisonTable"]
        validate_messages(messages)


@pytest.mark.parametrize(
    ("overrides", "match"),
    [
        pytest.param(
            {"columns": [{"key": "event", "label": "Event", "align": "left", "unit": ""}]},
            "at least 2 columns",
            id="too-few-columns",
        ),
        pytest.param(
            {"rows": [{"event": "Only row", "cash": 0, "accrual": 100}]},
            "at least 2 rows",
            id="too-few-rows",
        ),
        pytest.param(
            {
                "columns": [
                    {"key": "dup", "label": "Col A", "align": "left", "unit": ""},
                    {"key": "dup", "label": "Col B", "align": "right", "unit": ""},
                ]
            },
            "column keys must be unique",
            id="duplicate-column-keys",
        ),
        pytest.param(
            {
                "columns": [
                    {"key": "a", "label": "Metric", "align": "left", "unit": ""},
                    {"key": "b", "label": "metric", "align": "right", "unit": ""},
                ]
            },
            "column labels must be unique",
            id="duplicate-column-labels",
        ),
        pytest.param({"highlightColumn": "missing_col"}, "highlightColumn", id="invalid-highlight"),
        pytest.param(
            {"rows": [{"event": "A", "cash": 1}, {"unrelated": "nope"}]},
            "does not match any column key",
            id="unmatched-row",
        ),
        pytest.param(
            {
                "columns": [
                    {"key": "event", "label": "Event", "align": "diagonal", "unit": ""},
                    {"key": "cash", "label": "Cash", "align": "right", "unit": "$"},
                ]
            },
            "invalid align",
            id="invalid-align",
        ),
    ],
)
def test_comparison_table_rejects_malformed_tables(overrides, match):
    table = comparison_table(**overrides)
    with pytest.raises(ValueError, match=match):
        _check_comparison_table(table)

    messages = widgets(FakeLLM(content=widget_reply(table)), chunks=[slide()], used=(1,))
    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_concept_breakdown_map_accepts_valid_full_and_partial_dicts():
    full = valid_concept_map()
    _check_concept_breakdown_map(full, guided_experiment="Contrast debt costs against owner return expectations.")
    messages = widgets(FakeLLM(content=widget_reply(full)), chunks=[slide()], used=(1,))
    assert names_of(messages) == ["ConceptBreakdownMap"]

    # Partial dict omitting title/centralConcept/plainEnglishAnalogy (unit-test compatibility).
    partial = {
        "component": "ConceptBreakdownMap",
        "nodes": [
            {"id": "a", "label": "Inputs", "role": "input", "plainExplanation": "Starting assumptions."},
            {"id": "b", "label": "Drivers", "role": "driver", "plainExplanation": "Key levers."},
            {"id": "c", "label": "Outcome", "role": "output", "plainExplanation": "Resulting value."},
        ],
        "edges": [
            {"from": "a", "to": "b", "relationship": "feeds"},
            {"from": "b", "to": "c", "relationship": "shapes"},
        ],
    }
    _check_concept_breakdown_map(partial)


@pytest.mark.parametrize(
    ("overrides", "match"),
    [
        pytest.param({"title": "   "}, "title must not be blank", id="blank-title"),
        pytest.param({"title": "Breaking down WACC"}, "Breaking down", id="breaking-down-title"),
        pytest.param({"centralConcept": "How Cost of Capital Blends"}, "must not be identical", id="duplicate-title"),
        pytest.param({"plainEnglishAnalogy": "x" * 241}, "exceeds 240 characters", id="long-analogy"),
        pytest.param(
            {
                "nodes": [
                    {
                        "id": "equity",
                        "label": "One two three four five six",
                        "role": "input",
                        "plainExplanation": "Short.",
                    },
                    {"id": "wacc", "label": "WACC", "role": "output", "plainExplanation": "Short."},
                    {"id": "debt", "label": "Debt", "role": "driver", "plainExplanation": "Short."},
                ],
                "edges": [
                    {"from": "equity", "to": "wacc", "relationship": "sets"},
                    {"from": "debt", "to": "wacc", "relationship": "lowers"},
                ],
            },
            "at most 5 words",
            id="long-node-label",
        ),
        pytest.param(
            {
                "nodes": [
                    {"id": "equity", "label": "Equity", "role": "input", "plainExplanation": "a" * 221},
                    {"id": "wacc", "label": "WACC", "role": "output", "plainExplanation": "Short."},
                    {"id": "debt", "label": "Debt", "role": "driver", "plainExplanation": "Short."},
                ],
                "edges": [
                    {"from": "equity", "to": "wacc", "relationship": "sets"},
                    {"from": "debt", "to": "wacc", "relationship": "lowers"},
                ],
            },
            "exceeds 220 characters",
            id="long-explanation",
        ),
        pytest.param(
            {
                "edges": [
                    {"from": "equity", "to": "wacc", "relationship": "sets owner share"},
                    {"from": "equity", "to": "wacc", "relationship": "sets again"},
                    {"from": "debt", "to": "wacc", "relationship": "lowers"},
                    {"from": "book", "to": "wacc", "relationship": "distorts"},
                ]
            },
            "duplicate edge",
            id="duplicate-edge",
        ),
        pytest.param(
            {
                "edges": [
                    {"from": "equity", "to": "wacc", "relationship": "sets owner share"},
                    {"from": "debt", "to": "wacc", "relationship": "lowers blended cost"},
                ]
            },
            "orphan node",
            id="orphan-node",
        ),
        pytest.param(
            {
                "edges": [
                    {"from": "equity", "to": "wacc", "relationship": "sets owner share"},
                    {"from": "debt", "to": "wacc", "relationship": "lowers blended cost"},
                    {"from": "book", "to": "wacc", "relationship": "creates"},
                ]
            },
            "positive verb",
            id="pitfall-positive-verb",
        ),
        pytest.param(
            {
                "edges": [
                    {"from": "equity", "to": "wacc", "relationship": "sets one two three four five"},
                    {"from": "debt", "to": "wacc", "relationship": "lowers"},
                    {"from": "book", "to": "wacc", "relationship": "distorts"},
                ]
            },
            "at most 5 words and 36 characters",
            id="long-edge-label",
        ),
        pytest.param(
            {"plainEnglishAnalogy": "Think of this ConceptBreakdownMap widget like a recipe."},
            "internal jargon",
            id="jargon-in-analogy",
        ),
        pytest.param(
            {"tryThisPrompt": "Click the PITFALL node and follow its arrow."},
            "internal jargon",
            id="jargon-in-prompt",
        ),
    ],
)
def test_concept_breakdown_map_rejects_semantic_defects(overrides, match):
    bad = valid_concept_map(**overrides)
    with pytest.raises(ValueError, match=match):
        _check_concept_breakdown_map(bad)

    messages = widgets(FakeLLM(content=widget_reply(bad)), chunks=[slide()], used=(1,))
    assert names_of(messages) == ["ExcerptComparisonPanel"]


def test_check_no_experiment_text_rejects_experiment_note_and_text_wrappers():
    wrapped = json.loads(
        widget_reply(
            {"id": "root", "component": "Column", "children": ["experiment_note", "w1"]},
            {"id": "experiment_note", "component": "Text", "text": "Try this experiment: change debt."},
            wacc_calculator(id="w1"),
        )
    )
    with pytest.raises(ValueError, match="experiment_note"):
        _check_no_experiment_text(wrapped)

    text_wrapper = json.loads(
        widget_reply(
            {"id": "root", "component": "Column", "children": ["intro", "w1"]},
            {"id": "intro", "component": "Text", "text": "Explore this calculator below."},
            wacc_calculator(id="w1"),
        )
    )
    with pytest.raises(ValueError, match="standalone Text component"):
        _check_no_experiment_text(text_wrapper)

    # Refusal card (no custom widget) is never rejected.
    _check_no_experiment_text(build_refusal_surface(answer([slide()], text=REFUSAL), QUESTION))


# --- (j) unified agent composition (sync & async with model_override) ------------------


def _scripted_widget_model(surface: list[dict]) -> FunctionModel:
    def _respond(_messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        from ragbot.ai.offline_models import respond

        return respond(info, {"messages": surface, "widget_names": ["ValuationCalculator"]})

    return FunctionModel(_respond, model_name="scripted-widget-model")


def test_compose_widgets_surface_uses_model_override_without_legacy_llm(capfire):
    surface = json.loads(widget_reply(wacc_calculator()))
    override = _scripted_widget_model(surface)

    messages = compose_widgets_surface(
        question=QUESTION,
        answer=answer([slide()]),
        used_indices=[1],
        settings=Settings(offline=True),
        model_override=override,
    )

    assert names_of(messages) == ["ValuationCalculator"]
    validate_messages(messages)
    spans = [
        s for s in capfire.exporter.exported_spans_as_dict(parse_json_attributes=True) if s["name"] == "compose_widgets"
    ]
    assert spans[-1]["attributes"]["outcome"] == "composed"
    assert spans[-1]["attributes"]["model"] == "scripted-widget-model"


def test_widgets_surface_messages_forwards_model_override():
    surface = json.loads(widget_reply(wacc_calculator()))
    override = _scripted_widget_model(surface)

    messages = widgets_surface_messages(
        question=QUESTION,
        answer=answer([slide()]),
        used_indices=[1],
        settings=Settings(offline=True),
        model_override=override,
    )

    assert names_of(messages) == ["ValuationCalculator"]


def test_acompose_widgets_surface_runs_async_with_model_override_and_fallback(capfire):
    surface = json.loads(widget_reply(wacc_calculator()))
    override = _scripted_widget_model(surface)

    composed = asyncio.run(
        acompose_widgets_surface(
            question=QUESTION,
            answer=answer([slide()]),
            used_indices=[1],
            settings=Settings(offline=True),
            model_override=override,
        )
    )
    assert names_of(composed) == ["ValuationCalculator"]
    validate_messages(composed)

    refusal = asyncio.run(
        acompose_widgets_surface(
            question=QUESTION,
            answer=answer([slide()], text=REFUSAL),
            used_indices=[1],
            settings=Settings(offline=True),
        )
    )
    assert "Button" in names_of(refusal)

    empty = asyncio.run(
        acompose_widgets_surface(
            question=QUESTION,
            answer=answer([]),
            used_indices=[],
            settings=Settings(offline=True),
        )
    )
    assert empty == []

    def _fail(_messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        raise RuntimeError("boom")

    fallback = asyncio.run(
        acompose_widgets_surface(
            question=QUESTION,
            answer=answer([slide()]),
            used_indices=[1],
            settings=Settings(offline=True),
            model_override=FunctionModel(_fail, model_name="failing-model"),
        )
    )
    assert names_of(fallback) == ["ExcerptComparisonPanel"]

    spans = [
        s for s in capfire.exporter.exported_spans_as_dict(parse_json_attributes=True) if s["name"] == "compose_widgets"
    ]
    assert [s["attributes"]["outcome"] for s in spans[-4:]] == ["composed", "refusal", "empty", "fallback"]


def test_acompose_widgets_surface_prefers_arun_widget_composition_when_present(monkeypatch):
    surface = json.loads(widget_reply(wacc_calculator()))
    seen: list[tuple[str, object]] = []

    async def fake_arun(deps, *, model=None):
        seen.append((deps.question, model))
        return WidgetSurfaceOutput(messages=surface, widget_names=["ValuationCalculator"])

    monkeypatch.setattr(ai_agents, "arun_widget_composition", fake_arun, raising=False)
    override = _scripted_widget_model(surface)

    messages = asyncio.run(
        acompose_widgets_surface(
            question=QUESTION,
            answer=answer([slide()]),
            used_indices=[1],
            settings=Settings(offline=True),
            model_override=override,
        )
    )

    assert names_of(messages) == ["ValuationCalculator"]
    assert seen == [(QUESTION, override)]


def test_acompose_widgets_surface_preserves_legacy_llm_client_for_tests():
    messages = asyncio.run(
        acompose_widgets_surface(
            llm=FakeLLM(content=widget_reply(wacc_calculator())),
            model="test-model",
            question=QUESTION,
            answer=answer([slide()]),
            used_indices=[1],
        )
    )

    assert names_of(messages) == ["ValuationCalculator"]
    validate_messages(messages)
