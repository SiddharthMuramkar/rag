"""Declarative contracts for the drawn lesson pictures: blocks, charts, crowds and flows."""

from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from core.domain.scene_controls import Formula, Label, SceneName, Template, Tone, ToneRule, _Model


class Bar(_Model):
    """One labelled bar."""

    label: Template
    value: Formula
    tone: ToneRule = "blue"
    note: Template | None = None


class RefLine(_Model):
    """A reference line drawn across bars or a curve."""

    value: Formula
    label: Template


class BarGroup(_Model):
    """A heading shared by a few neighbouring bars, such as "If it rains"."""

    label: Template
    count: int = Field(ge=1, le=6)


class BarsView(_Model):
    """Side-by-side bars for comparing a few amounts."""

    kind: Literal["bars"] = "bars"
    items: list[Bar] = Field(min_length=2, max_length=12)
    fmt: str = "$"
    line: RefLine | None = None
    groups: list[BarGroup] = Field(default_factory=list, max_length=4)

    @model_validator(mode="after")
    def _check_groups(self) -> Self:
        if self.groups and sum(g.count for g in self.groups) != len(self.items):
            raise ValueError("bar groups must cover every bar exactly once")
        return self


class BridgeMove(_Model):
    """One step up or down on the way from the first amount to the last. `auto` is green for up and red for down."""

    label: Template
    value: Formula
    tone: ToneRule = "auto"


class BridgeView(_Model):
    """A walk from a starting amount to an ending amount: where did the money go?"""

    kind: Literal["bridge"] = "bridge"
    start: BridgeMove
    moves: list[BridgeMove] = Field(min_length=1, max_length=7)
    end_label: Label
    fmt: str = "$"


class Part(_Model):
    """One block inside a tower."""

    label: Template
    value: Formula
    tone: Tone = "blue"


class Tower(_Model):
    """A stack of blocks under one heading."""

    label: Template
    parts: list[Part] = Field(min_length=1, max_length=5)


class TowersView(_Model):
    """One to four stacks of blocks drawn to the same scale."""

    kind: Literal["towers"] = "towers"
    towers: list[Tower] = Field(min_length=1, max_length=4)
    fmt: str = "$"
    show_total: bool = True
    balance: bool = Field(
        default=False,
        description="Two views of the same money, such as what a business has and who paid for it: draws an equals sign.",
    )

    @model_validator(mode="after")
    def _check_balance(self) -> Self:
        if self.balance and len(self.towers) != 2:
            raise ValueError("a balance has exactly two towers")
        return self


class Axis(_Model):
    """One axis of a chart."""

    label: Label
    lo: Formula
    hi: Formula
    fmt: str = "n"


class CurveLine(_Model):
    """One line, written as a formula of x."""

    label: Template
    y: Formula
    tone: Tone = "blue"
    dashed: bool = False
    fill: bool = False


class CurveDot(_Model):
    """A highlighted point riding on one of the lines, in that line's colour unless it has its own."""

    x: Formula
    line: int = Field(default=0, ge=0, le=3)
    label: Template
    tone: Tone | None = None


class Zone(_Model):
    """A shaded stretch of an axis, usually with a name."""

    lo: Formula
    hi: Formula
    label: Annotated[str, Field(max_length=60)] = ""
    tone: Tone = "slate"


class CurveView(_Model):
    """Smooth lines over a horizontal axis with an optional draggable dot."""

    kind: Literal["curve"] = "curve"
    x: Axis
    y: Axis
    lines: list[CurveLine] = Field(min_length=1, max_length=4)
    dots: list[CurveDot] = Field(default_factory=list, max_length=4)
    zones: list[Zone] = Field(default_factory=list, max_length=5)
    line: RefLine | None = None
    drag: SceneName | None = None


class TimelineView(_Model):
    """Money arriving or leaving over time; with a rate, faded tops show what waiting costs."""

    kind: Literal["timeline"] = "timeline"
    count: Formula
    first: int = Field(default=1, ge=0, le=1)
    value: Formula
    rate: Formula | None = None
    tone: ToneRule = "auto"
    fmt: str = "$"
    unit: Label = "Year"
    total_label: Label | None = None


class Spot(_Model):
    """One plotted point."""

    x: Formula
    y: Formula
    label: Template | None = None
    tone: Tone = "blue"


class Cloud(_Model):
    """Many points generated from a formula of i."""

    count: int = Field(ge=3, le=200)
    x: Formula
    y: Formula


class FitLine(_Model):
    """A straight line through a scatter."""

    slope: Formula
    base: Formula
    label: Template | None = None
    misses: bool = Field(default=False, description="Draw how far each dot is from the line.")


class ScatterView(_Model):
    """Dots on two axes, with an optional straight line through them."""

    kind: Literal["scatter"] = "scatter"
    x: Axis
    y: Axis
    spots: list[Spot] = Field(default_factory=list, max_length=24)
    cloud: Cloud | None = None
    fit: FitLine | None = None


class Hill(_Model):
    """One bell curve."""

    mean: Formula
    sd: Formula
    label: Template | None = None
    tone: Tone = "blue"


class HillView(_Model):
    """Bell curves showing where outcomes bunch up, with an optional shaded stretch."""

    kind: Literal["hill"] = "hill"
    axis: Axis
    hills: list[Hill] = Field(min_length=1, max_length=3)
    shade: Zone | None = None
    marks: list[RefLine] = Field(default_factory=list, max_length=4)


class DotsView(_Model):
    """Each dot is one possible outcome, stacked where it lands."""

    kind: Literal["dots"] = "dots"
    count: int = Field(ge=10, le=200)
    value: Formula
    axis: Axis
    split: Formula
    low_label: Template
    high_label: Template
    low_tone: Tone = "red"
    high_tone: Tone = "green"


class PeopleGroup(_Model):
    """A coloured share of the crowd."""

    label: Template
    count: Formula
    tone: Tone = "blue"


class PeopleView(_Model):
    """A crowd of 100 (or fewer) with some of them coloured in."""

    kind: Literal["people"] = "people"
    total: int = Field(default=100, ge=5, le=200)
    groups: list[PeopleGroup] = Field(min_length=1, max_length=4)
    icon: Literal["person", "coin", "shop", "dot"] = "person"


class FlowNode(_Model):
    """Someone or something money passes through."""

    id: SceneName
    label: Label
    icon: str = Field(min_length=1, max_length=20)
    big: Template | None = None
    tone: Tone = "slate"


class FlowArrow(_Model):
    """Money or something else moving between two nodes."""

    start: SceneName
    end: SceneName
    label: Template
    tone: Tone = "green"
    on: Formula | None = None


class FlowView(_Model):
    """Who gives what to whom."""

    kind: Literal["flow"] = "flow"
    nodes: list[FlowNode] = Field(min_length=2, max_length=5)
    arrows: list[FlowArrow] = Field(min_length=1, max_length=7)
