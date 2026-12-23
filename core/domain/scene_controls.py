"""What every lesson picture is built from: its colours, its short texts, and the things a learner can move."""

from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

Tone = Literal["blue", "green", "red", "amber", "violet", "slate"]
ToneRule = Literal["blue", "green", "red", "amber", "violet", "slate", "auto"]
SceneName = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,23}$")]
Formula = Annotated[str, Field(min_length=1, max_length=600)]
Template = Annotated[str, Field(min_length=1, max_length=260)]
Label = Annotated[str, Field(min_length=1, max_length=60)]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SliderControl(_Model):
    """A slider the learner drags to change one number in the picture, in even steps or through a few chosen stops."""

    type: Literal["slider"] = "slider"
    id: SceneName
    label: Label
    min: float
    max: float
    step: float = Field(gt=0)
    start: float
    fmt: str = "n"
    stops: list[float] | None = Field(default=None, min_length=2, max_length=24)

    @model_validator(mode="after")
    def _check_stops(self) -> Self:
        if self.stops is not None:
            if sorted(set(self.stops)) != self.stops:
                raise ValueError(f"the stops of slider {self.id!r} must go up")
            if (self.min, self.max) != (self.stops[0], self.stops[-1]) or self.start not in self.stops:
                raise ValueError(f"slider {self.id!r} must begin, end and start on one of its stops")
        return self


class SwitchControl(_Model):
    """An on/off switch that changes the story in the picture."""

    type: Literal["switch"] = "switch"
    id: SceneName
    label: Label
    start: bool = False


class PickOption(_Model):
    """One choice inside a pick control."""

    value: SceneName
    label: Label


class PickControl(_Model):
    """A short row of named choices, one of which is always selected."""

    type: Literal["pick"] = "pick"
    id: SceneName
    label: Label
    options: list[PickOption] = Field(min_length=2, max_length=6)
    start: SceneName


SceneControl = Annotated[SliderControl | SwitchControl | PickControl, Field(discriminator="type")]


class SceneValue(_Model):
    """A named number (or word) worked out from the controls and any earlier values."""

    id: SceneName
    formula: Formula


class SayRule(_Model):
    """One takeaway sentence; the first rule whose condition holds is shown under the picture."""

    when: Formula | None = None
    text: Template
