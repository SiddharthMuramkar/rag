"""The formula engine and the pictures built on it: right numbers, and never a crash on a strange position."""

import math

import pytest
from pydantic import ValidationError

from core.domain.scene_cards import Scene
from core.scene.expr import MAX_EACH_TOTAL_OPS, MAX_PARSE_DEPTH, FormulaError, evaluate, parse_formula
from core.scene.functions import FUNCTIONS, round_half_up
from core.scene.state import clean_controls, describe_scene, reader, scene_scope, scene_takeaway, task_done
from core.scene.text import format_value


def value(formula: str, **scope: object) -> object:
    return evaluate(parse_formula(formula), scope, FUNCTIONS)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("formula", "expected"),
    [
        ("1+2*3", 7),
        ("(1+2)*3", 9),
        ("-2^2", -4),
        ("2^3^2", 512),
        ("25%", 0.25),
        ("200*5%", 10),
        ("if(2>1,10,20)", 10),
        ("1<2 and not 3<2", 1),
        ('pick("b","a",1,"b",2)', 2),
        ("sum(each(i,1,4,i*i))", 30),
        ("round(2.5)", 3),
        ("clamp(12,0,10)", 10),
        ("pv(110,10%,1)", 100),
        ("annuity(100,10%,2)", 100 / 1.1 + 100 / 1.21),
        ("perp(90,9%,0)", 1000),
        ("npv(10%,[-100,110])", 0),
        ("irr([-100,121])", 0.21),
        ("ncdf(0)", 0.5),
        ("median([3,1,2])", 2),
    ],
)
def test_formulas_give_the_right_number(formula: str, expected: float) -> None:
    result = value(formula)
    assert isinstance(result, float | int | bool)
    assert math.isclose(float(result), expected, rel_tol=1e-9, abs_tol=1e-6)


@pytest.mark.parametrize("formula", ["1+", "nothing+1", "2 2", "each(i,1,100000,i)", "(1", "open('x')", "a.b"])
def test_a_broken_formula_is_refused(formula: str) -> None:
    with pytest.raises(FormulaError):
        value(formula)


@pytest.mark.parametrize(
    ("number", "fmt", "text"),
    [
        (12500, "$", "$12,500"),
        (-1234.5, "$", "−$1,235"),
        (4.25, "$2", "$4.25"),
        (9_170_000_000, "$big", "$9.2 billion"),
        (9_170_000_000, "$bigs", "$9.2B"),
        (999_999.7, "$big", "$1 million"),
        (1_188_000_000, "$m", "$1,188 million"),
        (-96_000_000, "$ms", "−$96M"),
        (303_000_000_000, "$b", "$303.0 billion"),
        (9_170_000_000, "$bs", "$9.2B"),
        (0, "$b", "$0"),
        (0.084, "%", "8%"),
        (0.084, "%1", "8.4%"),
        (0.05, "+%", "+5%"),
        (-0.0001, "%", "0%"),
        (1, "yr", "1 year"),
        (5, "yr", "5 years"),
        (2.5, "x", "2.5×"),
        (1200, "n", "1,200"),
    ],
)
def test_numbers_read_the_way_people_write_them(number: float, fmt: str, text: str) -> None:
    assert format_value(number, fmt) == text


def picture(**changes: object) -> Scene:
    raw: dict[str, object] = {
        "title": "What the scanner costs a year",
        "controls": [
            {"type": "slider", "id": "years", "label": "Years it lasts", "min": 1, "max": 10, "step": 1, "start": 5},
            {"type": "switch", "id": "sold", "label": "Sell it at the end"},
        ],
        "values": [{"id": "cost", "formula": "(15000-3000*sold)/years"}],
        "view": {
            "kind": "bars",
            "items": [{"label": "A year", "value": "cost"}, {"label": "All at once", "value": "15000"}],
        },
        "say": [{"when": "cost<2000", "text": "Under $2,000 a year."}, {"text": "It costs {cost|$} a year."}],
        "task": {"text": "Get it below $2,000 a year.", "done": "cost<2000"},
    }
    return Scene.model_validate({**raw, **changes})


@pytest.mark.parametrize(
    ("sent", "years", "sold"),
    [
        ({}, 5, 0),
        ({"years": 99}, 10, 0),
        ({"years": -4}, 1, 0),
        ({"years": 6.4, "sold": True}, 6, 1),
        ({"years": float("nan")}, 5, 0),
        ({"years": "ten", "sold": "yes", "door": 3}, 5, 0),
    ],
)
def test_any_position_from_a_client_becomes_a_legal_one(sent: dict[str, object], years: float, sold: float) -> None:
    assert clean_controls(picture(), sent) == {"years": years, "sold": sold}


def test_the_line_under_the_picture_and_the_goal_follow_the_control() -> None:
    scene = picture()
    start, far = scene_scope(scene), scene_scope(scene, {"years": 8})
    assert scene_takeaway(scene, start) == "It costs $3,000 a year."
    assert not task_done(scene, start)
    assert scene_takeaway(scene, far) == "Under $2,000 a year."
    assert task_done(scene, far)
    assert reader(far)("cost") == 1875


def test_a_slider_with_chosen_stops_only_lands_on_them() -> None:
    stops = {"type": "slider", "id": "years", "label": "Years", "min": 1, "max": 40, "step": 1, "start": 5}
    scene = picture(controls=[{**stops, "stops": [1, 5, 20, 40]}], values=[{"id": "cost", "formula": "years"}])
    assert [clean_controls(scene, {"years": x})["years"] for x in (0, 2.9, 3, 12.5, 31, 500)] == [1, 1, 1, 5, 40, 40]
    with pytest.raises(ValidationError, match="must begin, end and start on one of its stops"):
        picture(controls=[{**stops, "stops": [2, 5, 40]}])


def test_bar_headings_must_cover_every_bar() -> None:
    bars = [{"label": "Umbrellas", "value": "1"}, {"label": "Ice cream", "value": "2"}]
    ok = {"kind": "bars", "items": bars, "groups": [{"label": "If it rains", "count": 2}]}
    assert picture(view=ok).view.kind == "bars"
    with pytest.raises(ValidationError, match="cover every bar"):
        picture(view={**ok, "groups": [{"label": "If it rains", "count": 1}]})


def test_only_two_towers_can_balance_and_only_when_asked() -> None:
    tower = {"label": "What it owns", "parts": [{"label": "Building", "value": "100"}]}
    assert not picture(view={"kind": "towers", "towers": [tower, tower]}).view.balance  # type: ignore[union-attr]
    assert picture(view={"kind": "towers", "towers": [tower, tower], "balance": True}).view.balance  # type: ignore[union-attr]
    for count in (1, 3):
        with pytest.raises(ValidationError, match="exactly two towers"):
            picture(view={"kind": "towers", "towers": [tower] * count, "balance": True})


def test_a_dot_has_its_lines_color_unless_it_gets_its_own() -> None:
    axis = {"label": "Price", "lo": "0", "hi": "10"}
    curve = {"kind": "curve", "x": axis, "y": axis, "lines": [{"label": "Profit", "y": "x"}]}
    dots = [{"x": "2", "label": "You"}, {"x": "4", "label": "Too dear", "tone": "red"}]
    assert [d.tone for d in picture(view={**curve, "dots": dots}).view.dots] == [None, "red"]  # type: ignore[union-attr]


# --- Layer 1 Scene Engine Hardening (SPEC-v4 §6.3, Rules 1-8, 10, 12) ---


def test_rule1_and_rule2_function_guards_and_complex_safety() -> None:
    # 1 + rate <= 0 -> 0.0 across all discounting/compounding functions
    for formula in (
        "pv(100, -1, 1)",
        "pv(100, -1.5, 2)",
        "fv(100, -1, 2)",
        "fv(100, -2, 3)",
        "annuity(100, -1, 5)",
        "annuity(100, -1.2, 5)",
        "growing(100, 0.02, -1, 5)",
        "growing(100, 0.02, -1.5, 5)",
        "npv(-1, [-100, 110])",
        "npv(-1.5, [-100, 110])",
    ):
        assert value(formula) == 0.0
    # Overflow / ZeroDivision -> 0.0
    assert value("fv(100, 10, 1000)") == 0.0
    assert value("1 / 0") == 0.0
    # Rule 2: complex-number leak guarded
    assert value("growing(100, -2, 1, 0.5)") == 0.0
    assert value("(-2) ^ 0.5") == 0.0
    # Rule 1: bad arity / bad types raise FormulaError, never raw TypeError/ValueError
    for broken in ("pv(100)", 'abs("text")', "sum(123)", "pick()", "if(1, 2)"):
        with pytest.raises(FormulaError):
            value(broken)


def test_rule3_round_half_up_overflow_and_digits_clamp() -> None:
    assert round_half_up(1e305, 6) == 0.0
    assert round_half_up(float("inf"), 2) == 0.0
    assert round_half_up(float("nan"), 2) == 0.0
    assert round_half_up(12.34, float("inf")) == 0.0
    assert round_half_up(1.23456789, 100) == 1.234568
    assert round_half_up(12_345_678.0, -20) == 12_000_000.0
    assert value("round(1e305, 6)") == 0.0
    assert value("round(-0.0001, 2)") == 0.0


def test_rule4_irr_degenerate_and_one_sided_flows() -> None:
    for formula in ("irr([])", "irr([0])", "irr([10, 20])", "irr([-10, -20])", "irr([0, 0, 0])"):
        assert value(formula) == 0.0
    assert math.isclose(float(value("irr([-100, 121])")), 0.21, abs_tol=1e-6)  # type: ignore[arg-type]


def test_rule5_min_and_max_empty_raise_formula_error() -> None:
    for formula in ("min([])", "max([])", "min()", "max()", "min([], [])"):
        with pytest.raises(FormulaError, match="at least one number"):
            value(formula)
    assert value("min([3, 1], 2)") == 1.0
    assert value("max([3, 1], 5)") == 5.0


def test_rule6_parse_depth_limit() -> None:
    ok_parens = "(" * MAX_PARSE_DEPTH + "1" + ")" * MAX_PARSE_DEPTH
    assert value(ok_parens) == 1.0
    too_deep = "(" * (MAX_PARSE_DEPTH + 1) + "1" + ")" * (MAX_PARSE_DEPTH + 1)
    with pytest.raises(FormulaError, match="nesting"):
        parse_formula(too_deep)
    too_deep_unary = "-" * (MAX_PARSE_DEPTH + 1) + "1"
    with pytest.raises(FormulaError, match="nesting"):
        parse_formula(too_deep_unary)


def test_rule7_nested_each_total_ops_budget() -> None:
    assert MAX_EACH_TOTAL_OPS == 8000
    # 90 + 90*91/2 = 4185 ops (matches real lesson 6_09) passes
    assert value("sum(each(i, 1, 90, sum(each(j, 1, i, 1))))") == 90 * 91 / 2
    # 100 * 100 = 10,000 > 8,000 ops blocked
    with pytest.raises(FormulaError, match="iterations"):
        value("each(i, 1, 100, sum(each(j, 1, 100, 1)))")


def test_rule8_and_rule12_format_precision_and_signed_years() -> None:
    # Rule 8: decimal precision 0..6 passes; out-of-range or garbage raises FormulaError
    assert format_value(1.234567, "$6") == "$1.234567"
    assert format_value(0.123456, "%6") == "12.345600%"
    for bad in ("$7", "$101", "$-1", "%7", "n7", "x7", "$abc", "%1.5"):
        with pytest.raises(FormulaError):
            format_value(12.34, bad)
    # Rule 12: signed yr formatting
    assert format_value(-5, "yr") == "−5 years"
    assert format_value(5, "+yr") == "+5 years"
    assert format_value(-1, "yr") == "−1 year"
    assert format_value(0, "yr") == "0 years"
    assert format_value(0, "+yr") == "0 years"
    assert format_value(1, "+yr") == "+1 year"


def test_rule10_timeline_describe_handles_rate_at_or_below_minus_one() -> None:
    scene = Scene.model_validate(
        {
            "title": "Cash over time",
            "controls": [
                {"type": "slider", "id": "r", "label": "Rate", "min": -2, "max": 0.2, "step": 0.5, "start": -1}
            ],
            "values": [],
            "view": {"kind": "timeline", "count": "3", "first": 1, "value": "100", "rate": "r", "fmt": "$"},
            "say": [{"text": "Rate is {r|%}"}],
        }
    )
    text_at_neg1 = describe_scene(scene, {"r": -1.0})
    text_below_neg1 = describe_scene(scene, {"r": -1.5})
    assert "worth today: $0 each" in text_at_neg1
    assert "worth today: $0 each" in text_below_neg1
    assert "nan" not in text_below_neg1.lower()
    assert "inf" not in text_below_neg1.lower()
