"""Contracts for the hands-on and side-by-side lesson pictures, plus the Scene that wraps every kind."""

from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from core.domain.scene import (
    BarsView,
    BridgeView,
    CurveView,
    DotsView,
    FlowView,
    HillView,
    PeopleView,
    ScatterView,
    TimelineView,
    TowersView,
    Zone,
)
from core.domain.scene_controls import (
    Formula,
    Label,
    SayRule,
    SceneControl,
    SceneName,
    SceneValue,
    Template,
    Tone,
    _Model,
)


class SortBucket(_Model):
    """One place a card can go."""

    id: SceneName
    label: Label
    hint: Template | None = None
    tone: Tone = "blue"


class SortCard(_Model):
    """One card to place, with the reason it belongs where it does."""

    text: Template
    bucket: SceneName
    why: Template


class SortView(_Model):
    """Tap a card, then tap where it belongs; every placement explains itself."""

    kind: Literal["sort"] = "sort"
    buckets: list[SortBucket] = Field(min_length=2, max_length=4)
    cards: list[SortCard] = Field(min_length=3, max_length=8)


class CompareCard(_Model):
    """One option in a side-by-side comparison."""

    title: Template
    big: Template | None = None
    lines: list[Template] = Field(default_factory=list, max_length=4)
    tone: Tone = "blue"
    icon: str | None = Field(default=None, max_length=20)
    win: Formula | None = None


class CardsView(_Model):
    """Two to four options side by side; the winning one lights up."""

    kind: Literal["cards"] = "cards"
    cards: list[CompareCard] = Field(min_length=2, max_length=4)


class Twig(_Model):
    """One final outcome of a branch."""

    label: Template
    chance: Formula
    value: Formula
    tone: Tone = "slate"


class Branch(_Model):
    """One fork in the road; it either ends in a value or splits again."""

    label: Template
    chance: Formula | None = None
    value: Formula | None = None
    tone: Tone = "slate"
    twigs: list[Twig] = Field(default_factory=list, max_length=3)


class TreeView(_Model):
    """A decision or chance tree that ends in one weighted-average number."""

    kind: Literal["tree"] = "tree"
    root: Template
    branches: list[Branch] = Field(min_length=2, max_length=3)
    fmt: str = "$"


class GaugeMark(_Model):
    """A labelled tick on a gauge."""

    value: Formula
    label: Template


class GaugeView(_Model):
    """A needle on a line that runs through named zones."""

    kind: Literal["gauge"] = "gauge"
    value: Formula
    label: Template
    lo: Formula
    hi: Formula
    fmt: str = "n"
    zones: list[Zone] = Field(min_length=1, max_length=5)
    marks: list[GaugeMark] = Field(default_factory=list, max_length=4)


class ReceiptLine(_Model):
    """One line on the receipt."""

    label: Template
    value: Formula
    role: Literal["plus", "minus", "total", "sub"] = "plus"
    term: Label | None = None


class ReceiptView(_Model):
    """An itemised receipt that adds up to one answer."""

    kind: Literal["receipt"] = "receipt"
    heading: Template
    lines: list[ReceiptLine] = Field(min_length=2, max_length=9)
    fmt: str = "$"


class MapPoint(_Model):
    """One thing placed on a two-way map; x and y run from 0 to 1."""

    label: Template
    x: Formula
    y: Formula
    tone: Tone = "blue"


class MapAxis(_Model):
    """One direction on a two-way map."""

    label: Label
    low: Label
    high: Label


class MapView(_Model):
    """A two-by-two map with named corners."""

    kind: Literal["map"] = "map"
    x: MapAxis
    y: MapAxis
    corners: list[Label] = Field(default_factory=list, max_length=4)
    points: list[MapPoint] = Field(min_length=1, max_length=8)


SceneView = Annotated[
    BarsView
    | BridgeView
    | TowersView
    | CurveView
    | TimelineView
    | ScatterView
    | HillView
    | DotsView
    | PeopleView
    | FlowView
    | SortView
    | CardsView
    | TreeView
    | GaugeView
    | ReceiptView
    | MapView,
    Field(discriminator="kind"),
]


class SceneTask(_Model):
    """One thing to try in the picture, and the condition that tells us it happened."""

    text: str = Field(min_length=1, max_length=96)
    done: Formula


class Scene(_Model):
    """One complete lesson picture: a title, at most two controls, formulas, a view and a live takeaway."""

    title: Label
    controls: list[SceneControl] = Field(default_factory=list, max_length=2)
    values: list[SceneValue] = Field(default_factory=list, max_length=16)
    view: SceneView
    say: list[SayRule] = Field(min_length=1, max_length=6)
    task: SceneTask | None = None

    @model_validator(mode="after")
    def _check_names(self) -> Self:
        names = [c.id for c in self.controls] + [v.id for v in self.values]
        if len(set(names)) != len(names):
            raise ValueError("picture control and value names must be unique")
        if self.task is not None and not self.controls:
            raise ValueError("something to try needs a control to try it with")
        if self.say[-1].when is not None:
            raise ValueError("the last takeaway must have no condition, so something is always shown")
        for control in self.controls:
            if control.type == "slider" and not control.min <= control.start <= control.max:
                raise ValueError(f"slider {control.id!r} starts outside its range")
            if control.type == "pick" and control.start not in [o.value for o in control.options]:
                raise ValueError(f"pick {control.id!r} starts on an unknown option")
        if isinstance(self.view, SortView):
            buckets = {b.id for b in self.view.buckets}
            if any(card.bucket not in buckets for card in self.view.cards):
                raise ValueError("every card must belong to a listed bucket")
        if isinstance(self.view, CurveView) and self.view.drag is not None:
            if self.view.drag not in [c.id for c in self.controls if c.type == "slider"]:
                raise ValueError("a draggable dot needs a slider with the same name")
        return self
