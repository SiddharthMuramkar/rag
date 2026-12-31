"""Works out what a lesson picture is showing right now, and says it in words the tutor can read."""

from __future__ import annotations

from collections.abc import Callable, Mapping

from core.domain.scene import TimelineView
from core.domain.scene_cards import Scene
from core.scene.expr import Value, evaluate, finite, parse_formula
from core.scene.functions import FUNCTIONS, round_half_up
from core.scene.text import fill_template, format_value


def clean_controls(scene: Scene, raw: Mapping[str, object] | None = None) -> dict[str, Value]:
    """Return one legal position per control: unknown names are dropped, numbers are clamped and snapped."""
    given = raw or {}
    out: dict[str, Value] = {}
    for control in scene.controls:
        value = given.get(control.id)
        if control.type == "slider":
            number = float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else control.start
            if number != number:  # NaN from a broken client
                number = control.start
            if control.stops:
                out[control.id] = min(control.stops, key=lambda stop: (abs(stop - number), stop))
                continue
            steps = round_half_up((min(max(number, control.min), control.max) - control.min) / control.step)
            out[control.id] = round_half_up(min(control.min + steps * control.step, control.max), 9)
        elif control.type == "switch":
            out[control.id] = float(bool(value)) if isinstance(value, (bool, int, float)) else float(control.start)
        else:
            allowed = [option.value for option in control.options]
            out[control.id] = value if isinstance(value, str) and value in allowed else control.start
    return out


def scene_scope(scene: Scene, raw: Mapping[str, object] | None = None) -> dict[str, Value]:
    """Evaluate every named value in order, starting from the control positions."""
    scope = clean_controls(scene, raw)
    for item in scene.values:
        scope[item.id] = evaluate(parse_formula(item.formula), scope, FUNCTIONS)
    return scope


def reader(scope: Mapping[str, Value]) -> Callable[..., Value]:
    """Build a small `read(formula, **extra)` helper bound to the current values."""

    def read(formula: str, **extra: Value) -> Value:
        return evaluate(parse_formula(formula), {**scope, **extra} if extra else scope, FUNCTIONS)

    return read


def scene_takeaway(scene: Scene, scope: Mapping[str, Value]) -> str:
    """The one sentence under the picture for its current state (bold marks kept)."""
    read = reader(scope)
    for rule in scene.say:
        if rule.when is None or read(rule.when):
            return fill_template(rule.text, read)
    return ""


def task_done(scene: Scene, scope: Mapping[str, Value]) -> bool:
    """True when the learner has done the one thing the picture asks them to try."""
    return scene.task is not None and bool(reader(scope)(scene.task.done))


def _control_lines(scene: Scene, scope: Mapping[str, Value]) -> list[str]:
    lines = []
    for c in scene.controls:
        if c.type == "slider":
            lo, hi, now = (format_value(v, c.fmt) for v in (c.min, c.max, scope[c.id]))
            reach = f"stops at {', '.join(f'{x:g}' for x in c.stops)}" if c.stops else f"can go from {lo} to {hi}"
            lines.append(f'- slider `{c.id}` "{c.label}": now {now} (value {scope[c.id]:g}, {reach})')
        elif c.type == "switch":
            lines.append(f'- switch `{c.id}` "{c.label}": now {"on" if scope[c.id] else "off"}')
        else:
            names = ", ".join(f"{o.value} = {o.label}" for o in c.options)
            lines.append(f'- choice `{c.id}` "{c.label}": now {scope[c.id]} (options: {names})')
    return lines


def _timeline_facts(view: TimelineView, read: Callable[..., Value]) -> list[str]:
    """The bars along the line, as the page draws them: with a rate, each shows what it is worth today."""

    def number(formula: str, **extra: Value) -> float:
        return float(read(formula, **extra))  # type: ignore[arg-type]

    def listed(amounts: list[float]) -> str:
        shown = [format_value(x, view.fmt) for x in amounts]
        if len(set(shown)) == 1:
            return f"{shown[0]} each"
        return (
            ", ".join(shown) if len(shown) <= 6 else f"{', '.join(shown[:3])} and so on, down the line to {shown[-1]}"
        )

    def discount(x: float, r: float, k: int) -> float:
        if 1 + r <= 0:
            return 0.0
        try:
            return finite(x / (1 + r) ** k)
        except (ZeroDivisionError, OverflowError):
            return 0.0

    last = int(min(max(round_half_up(number(view.count)), view.first), 60))
    periods = range(view.first, last + 1)
    full = [number(view.value, i=float(k)) for k in periods]
    rate = number(view.rate) if view.rate else None
    today = full if rate is None else [discount(x, rate, k) for x, k in zip(full, periods, strict=True)]
    facts = [f"{len(full)} bars, one per {view.unit.lower()}: {listed(full)}"]
    if rate is not None:
        facts.append(f"worth today: {listed(today)}")
    return [*facts, f"{view.total_label}: {format_value(sum(today), view.fmt)}"] if view.total_label else facts


def _view_facts(scene: Scene, scope: Mapping[str, Value]) -> list[str]:
    """List the labelled amounts visible in the picture. Kinds without amounts return their labels only."""
    view, read = scene.view, reader(scope)

    def say(text: str) -> str:
        return fill_template(text, read)

    def amount(formula: str, fmt: str) -> str:
        return format_value(read(formula), fmt)

    if view.kind == "bars":
        heads = [f"{say(g.label)}, " for g in view.groups for _ in range(g.count)] or [""] * len(view.items)
        return [f"{h}{say(b.label)}: {amount(b.value, view.fmt)}" for h, b in zip(heads, view.items, strict=True)]
    if view.kind == "bridge":
        steps = [f"{say(m.label)}: {amount(m.value, '+' + view.fmt.removeprefix('+'))}" for m in view.moves]
        return [f"starts at {say(view.start.label)} {amount(view.start.value, view.fmt)}", *steps]
    if view.kind == "towers":
        return [
            f"{say(t.label)}: " + ", ".join(f"{say(p.label)} {amount(p.value, view.fmt)}" for p in t.parts)
            for t in view.towers
        ]
    if view.kind == "curve":
        lines = "lines: " + ", ".join(say(line.label) for line in view.lines)
        return [lines, *[f"dot: {say(d.label)}" for d in view.dots]]
    if view.kind == "timeline":
        return _timeline_facts(view, read)
    if view.kind == "scatter":
        return [f"{view.x.label} against {view.y.label}", *[say(s.label) for s in view.spots if s.label]]
    if view.kind == "hill":
        return [say(h.label) for h in view.hills if h.label] + [say(m.label) for m in view.marks]
    if view.kind == "dots":
        return [f"{view.count} dots, split into: {say(view.low_label)} / {say(view.high_label)}"]
    if view.kind == "people":
        return [f"{say(g.label)}: {amount(g.count, 'n')} of {view.total}" for g in view.groups]
    if view.kind == "flow":
        return [f"{a.start} to {a.end}: {say(a.label)}" for a in view.arrows if a.on is None or read(a.on)]
    if view.kind == "sort":
        return [f"cards to sort: {'; '.join(say(c.text) + ' -> ' + c.bucket for c in view.cards)}"]
    if view.kind == "cards":
        return [" | ".join([say(c.title), *([say(c.big)] if c.big else []), *map(say, c.lines)]) for c in view.cards]
    if view.kind == "tree":
        return [f"{say(b.label)}" + (f": {amount(b.value, view.fmt)}" if b.value else "") for b in view.branches]
    if view.kind == "gauge":
        return [
            f"{say(view.label)}: {amount(view.value, view.fmt)}",
            "zones: " + ", ".join(z.label for z in view.zones if z.label),
        ]
    if view.kind == "receipt":
        return [f"{say(r.label)}: {amount(r.value, view.fmt)}" for r in view.lines]
    return [say(p.label) for p in view.points]


def describe_scene(scene: Scene, raw: Mapping[str, object] | None = None) -> str:
    """Describe the picture exactly as the learner sees it, for the tutor's eyes only."""
    scope = scene_scope(scene, raw)
    parts = [f'Picture: "{scene.title}"', *_view_facts(scene, scope), "Caption: " + scene_takeaway(scene, scope)]
    if scene.task is not None:
        parts.append(f"Asked to try: {scene.task.text} ({'done' if task_done(scene, scope) else 'not yet'})")
    controls = _control_lines(scene, scope)
    return "\n".join([*parts, *(["The learner can change:", *controls] if controls else ["No controls."])])
