from __future__ import annotations

from ragbot.course.guided_cases import CLINIC_INVOICE_STEP_ID, guided_case_for
from ragbot.course.guided_exercise import guided_surface, reviewed_interaction
from ragbot.course.models import WidgetInteractionEvent


def test_clinic_prediction_and_payments_use_reviewed_arithmetic():
    case = guided_case_for(CLINIC_INVOICE_STEP_ID)
    assert case is not None
    cards = guided_surface([], CLINIC_INVOICE_STEP_ID, tried=False, excerpt_ids=[])
    prediction = cards[1]["updateComponents"]["components"][0]
    answer = prediction["correctOptionId"]
    assert answer == f"guided-{case.practice.correct_index}"
    wrong = next(option["id"] for option in prediction["options"] if option["id"] != answer)
    forged = WidgetInteractionEvent(
        widget_name="PredictCheckCard",
        interaction_type="predict_answer",
        summary="The client claimed this was correct.",
        inputs={"selected_option_id": wrong},
        outputs={"is_correct": 1.0},
    )
    assert reviewed_interaction(CLINIC_INVOICE_STEP_ID, forged).outputs == {"is_correct": 0.0}

    cards = guided_surface([], CLINIC_INVOICE_STEP_ID, tried=True, excerpt_ids=[])
    _, statements, transfer = cards[1]["updateComponents"]["components"]
    assert {section["id"] for section in statements["statements"]} == {"income", "balance", "cash-flow"}
    assert transfer["prompt"] == case.transfer.prompt
    payment = WidgetInteractionEvent(
        widget_name="FinancialStatementViewer",
        interaction_type="statement_what_if",
        summary="The client reported a payment.",
        inputs={"creditSalesUncollected": 0.0},
        outputs={"end_cash": 1.0},
    )
    checked = reviewed_interaction(CLINIC_INVOICE_STEP_ID, payment)
    assert checked.outputs["end_cash"] == 103_000
    assert checked.outputs["net_income"] == 18_000
    assert checked.baseline_outputs["end_cash"] == 83_000


def test_existing_interactive_visual_gets_reviewed_transfer_after_the_check():
    clinic_cards = guided_surface([], CLINIC_INVOICE_STEP_ID, tried=True, excerpt_ids=[])
    statements = clinic_cards[1]["updateComponents"]["components"][1]
    clinic_cards[1]["updateComponents"]["components"] = [{**statements, "id": "root"}]
    step_id = "acc-06-how-statements-connect--s1"
    case = guided_case_for(step_id)
    assert case is not None

    assert guided_surface(clinic_cards, step_id, tried=False, excerpt_ids=[]) == clinic_cards
    resolved = guided_surface(clinic_cards, step_id, tried=True, excerpt_ids=[])
    _, native_activity, transfer = resolved[1]["updateComponents"]["components"]
    assert native_activity["component"] == "FinancialStatementViewer"
    assert transfer["prompt"] == case.transfer.prompt
