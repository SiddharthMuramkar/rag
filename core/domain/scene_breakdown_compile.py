"""Pure server-side compiler turning a validated LeanBreakdown6 BreakdownScene into a canonical Scene."""

from __future__ import annotations

from typing import cast

from core.domain.scene import (
    Bar,
    BarsView,
    BridgeMove,
    BridgeView,
    Part,
    TimelineView,
    Tower,
    TowersView,
)
from core.domain.scene_breakdown import (
    BreakdownBarsView,
    BreakdownBridgeView,
    BreakdownCardsView,
    BreakdownControl,
    BreakdownPick,
    BreakdownReceiptView,
    BreakdownScene,
    BreakdownSlider,
    BreakdownTimelineView,
    BreakdownTowersView,
    BreakdownView,
)
from core.domain.scene_cards import CardsView, CompareCard, ReceiptLine, ReceiptView, Scene, SceneView
from core.domain.scene_controls import (
    PickControl,
    PickOption,
    SayRule,
    SceneControl,
    SceneValue,
    SliderControl,
    SwitchControl,
    Tone,
    ToneRule,
)


def _compile_control(control: BreakdownControl) -> SceneControl:
    if isinstance(control, BreakdownSlider):
        return SliderControl(
            id=control.id,
            label=control.label,
            min=control.min,
            max=control.max,
            step=control.step,
            start=control.start,
            fmt=control.fmt.value,
        )
    if isinstance(control, BreakdownPick):
        return PickControl(
            id=control.id,
            label=control.label,
            options=[PickOption(value=o.value, label=o.label) for o in control.options],
            start=control.start,
        )
    return SwitchControl(id=control.id, label=control.label, start=control.start)


def _compile_view(view: BreakdownView) -> SceneView:
    if isinstance(view, BreakdownBarsView):
        return BarsView(
            items=[Bar(label=i.label, value=i.value, tone=cast(ToneRule, i.tone.value)) for i in view.items],
            fmt=view.fmt.value,
        )
    if isinstance(view, BreakdownBridgeView):
        return BridgeView(
            start=BridgeMove(label=view.start.label, value=view.start.value, tone="blue"),
            moves=[BridgeMove(label=m.label, value=m.value, tone="auto") for m in view.moves],
            end_label=view.end_label,
            fmt=view.fmt.value,
        )
    if isinstance(view, BreakdownTowersView):
        return TowersView(
            towers=[
                Tower(
                    label=t.label,
                    parts=[Part(label=p.label, value=p.value, tone=cast(Tone, p.tone.value)) for p in t.parts],
                )
                for t in view.towers
            ],
            fmt=view.fmt.value,
            show_total=True,
            balance=view.balance,
        )
    if isinstance(view, BreakdownReceiptView):
        return ReceiptView(
            heading=view.heading,
            lines=[ReceiptLine(label=ln.label, value=ln.value, role=ln.role) for ln in view.lines],
            fmt=view.fmt.value,
        )
    if isinstance(view, BreakdownCardsView):
        return CardsView(
            cards=[
                CompareCard(
                    title=c.title,
                    big=c.big,
                    lines=list(c.lines),
                    tone=cast(Tone, c.tone.value),
                    win=c.win,
                )
                for c in view.cards
            ]
        )
    assert isinstance(view, BreakdownTimelineView)
    return TimelineView(
        count=view.count,
        first=view.first,
        value=view.value,
        rate=view.rate,
        tone="auto",
        fmt=view.fmt.value,
        unit=view.unit,
        total_label=view.total_label,
    )


def breakdown_to_scene(breakdown: BreakdownScene) -> Scene:
    """Compile a Layer-2-validated BreakdownScene into a canonical Scene (task=None)."""
    return Scene(
        title=breakdown.title,
        controls=[_compile_control(c) for c in breakdown.controls],
        values=[SceneValue(id=v.id, formula=v.formula) for v in breakdown.values],
        view=_compile_view(breakdown.view),
        say=[SayRule(when=r.when, text=r.text) for r in breakdown.say],
        task=None,
    )
