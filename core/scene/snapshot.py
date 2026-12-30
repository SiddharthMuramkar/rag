"""Deterministic server-side snapshot engine and state fingerprinting for Saved Widgets."""

from __future__ import annotations

import hashlib
import json
import math
from collections.abc import Callable, Mapping

from core.domain import saved_widgets as sw
from core.domain.ids import SessionId
from core.domain.scene_cards import Scene
from core.scene.expr import Value, finite
from core.scene.functions import round_half_up
from core.scene.state import clean_controls, reader, scene_scope, scene_takeaway
from core.scene.text import fill_template, format_value

_RECEIPT_TONES = {"plus": "green", "minus": "red", "total": "blue", "sub": "slate"}


def _clean(text: str, limit: int) -> str:
    s = " ".join(text.replace("**", "").split())
    return s if len(s) <= limit else s[: limit - 1].rstrip() + "…"


def _num(val: Value) -> float:
    return finite(float(val)) if isinstance(val, (int, float)) and not isinstance(val, bool) else 0.0


def _mk(label: str, fmt_text: str, raw: float | None = None, tone: str | None = None) -> sw.SavedWidgetMetric:
    s = float(raw) if raw is not None and math.isfinite(raw) else None
    r, t = (0.0 if s == 0.0 else s), (tone[:20] if tone else None)
    return sw.SavedWidgetMetric(
        label=_clean(label, 80) or "Value", formatted=_clean(fmt_text, 60) or "—", raw=r, tone=t
    )


def _nm(label: str, val: float, fmt: str, tone: str = "blue") -> sw.SavedWidgetMetric:
    t = ("green" if val > 0 else ("red" if val < 0 else "slate")) if tone == "auto" else tone
    return _mk(label, format_value(val, fmt), val, t)


def normalize_saved_positions(
    scene: Scene, raw: Mapping[str, object] | None = None
) -> dict[str, sw.ControlPositionValue]:
    """Normalize raw control positions against a Scene, preserving bool/float/str types."""
    cl, out = clean_controls(scene, raw), dict[str, sw.ControlPositionValue]()
    for c in scene.controls:
        v = cl[c.id]
        out[c.id] = (
            bool(v) if c.type == "switch" else (0.0 if (n := _num(v)) == 0.0 else n) if c.type == "slider" else str(v)
        )
    return out


def compute_state_fingerprint(
    source_kind: sw.SavedWidgetSourceKind,
    lesson_id: SessionId,
    step_index: int,
    turn_id: str | None,
    normalized_positions: Mapping[str, sw.ControlPositionValue],
) -> str:
    """Return canonical SHA-256 hex digest for exact-state dedupe of a saved Widget."""
    p: dict[str, object] = {
        "lesson_id": lesson_id,
        "positions": dict(sorted(normalized_positions.items())),
        "source_kind": source_kind,
        "step_index": int(step_index),
        "turn_id": turn_id,
    }
    return hashlib.sha256(json.dumps(p, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def _pv(amount: float, rate: float, period: int) -> float:
    if period == 0:
        return amount
    if 1.0 + rate <= 0.0:
        return 0.0
    try:
        return finite(amount / ((1.0 + rate) ** period))
    except (OverflowError, ZeroDivisionError):
        return 0.0


def _extract_metrics(
    scene: Scene, scope: Mapping[str, Value], read: Callable[..., Value], say: Callable[[str], str]
) -> list[sw.SavedWidgetMetric]:
    v, res = scene.view, []
    f: Callable[..., float] = lambda expr, **kw: _num(read(expr, **kw))  # noqa: E731

    if v.kind == "bars":
        hs = [f"{say(g.label)} · " for g in v.groups for _ in range(g.count)]
        hs = hs if len(hs) == len(v.items) else [""] * len(v.items)
        return [_nm(f"{h}{say(b.label)}", f(b.value), v.fmt, b.tone) for h, b in zip(hs, v.items, strict=True)][:6]
    if v.kind == "bridge":
        sv, mf, mvs = f(v.start.value), "+" + v.fmt.removeprefix("+"), [f(m.value) for m in v.moves]
        mid = [_nm(say(m.label), x, mf, m.tone) for m, x in zip(v.moves[:4], mvs[:4], strict=True)]
        st = _nm(say(v.start.label), sv, v.fmt, v.start.tone)
        return [st, *mid, _nm(say(v.end_label), finite(sv + sum(mvs)), v.fmt, "auto")]
    if v.kind == "towers":
        if len(v.towers) == 1:
            t, pvs = v.towers[0], [f(p.value) for p in v.towers[0].parts]
            res = [_nm(say(p.label), x, v.fmt, p.tone) for p, x in zip(t.parts[:5], pvs[:5], strict=True)]
            return [*res, _nm(say(t.label), finite(sum(pvs)), v.fmt)] if v.show_total else res
        res = [_nm(say(t.label), finite(sum(f(p.value) for p in t.parts)), v.fmt, t.parts[0].tone) for t in v.towers]
        if v.balance and len(res) < 6:
            res.extend(_nm(say(p.label), f(p.value), v.fmt, p.tone) for t in v.towers for p in t.parts)
        return res[:6]
    if v.kind == "receipt":
        rows = [(ln.role, _nm(say(ln.label), f(ln.value), v.fmt, _RECEIPT_TONES[ln.role])) for ln in v.lines]
        tots = {i for i, (role, _) in enumerate(rows) if role == "total"}
        keep = (
            set(range(len(rows)))
            if len(rows) <= 6
            else tots | set([i for i in range(len(rows)) if i not in tots][: max(0, 6 - len(tots))])
        )
        return [rows[i][1] for i in sorted(keep)][:6]
    if v.kind == "timeline":
        ks = list(range(v.first, int(min(max(round_half_up(f(v.count)), v.first), 60)) + 1))
        full, rate = [f(v.value, i=float(k)) for k in ks], (f(v.rate) if v.rate is not None else None)
        pv = full if rate is None else [_pv(x, rate, k) for x, k in zip(full, ks, strict=True)]
        if len(ks) <= 5:
            res = [_nm(f"{v.unit} {k}", x, v.fmt, v.tone) for k, x in zip(ks, pv, strict=True)]
        else:
            res = [_nm(f"{v.unit} {ks[0]}", pv[0], v.fmt, v.tone), _nm(f"{v.unit} {ks[-1]}", pv[-1], v.fmt, v.tone)]
            if rate is not None:
                res.append(_nm("Rate", rate, "%1", "slate"))
        return [*res, _nm(say(v.total_label) if v.total_label else "Total", finite(sum(pv)), v.fmt, v.tone)][:6]
    if v.kind == "cards":
        for c in v.cards[:6]:
            fb = "Selected" if c.win and read(c.win) else say(c.title)
            res.append(_mk(say(c.title), say(c.big) if c.big else (say(c.lines[0]) if c.lines else fb), None, c.tone))
        return res
    if v.kind == "gauge":
        val = f(v.value)
        z = next((zn for zn in v.zones if f(zn.lo) <= val <= f(zn.hi)), v.zones[-1 if val > f(v.hi) else 0])
        res = [_nm(say(v.label), val, v.fmt, z.tone), *([_mk("Zone", z.label, None, z.tone)] if z.label else [])]
        return [*res, *(_nm(say(m.label), f(m.value), v.fmt, "slate") for m in v.marks)][:6]
    if v.kind == "tree":
        ws = [
            finite(sum(f(t.chance) * f(t.value) for t in b.twigs)) if b.twigs else (f(b.value) if b.value else 0.0)
            for b in v.branches
        ]
        if all(b.chance is not None for b in v.branches):
            res.append(
                _nm(
                    say(v.root),
                    finite(sum(f(b.chance) * w for b, w in zip(v.branches, ws, strict=True) if b.chance)),
                    v.fmt,
                )
            )
        return [*res, *(_nm(say(b.label), w, v.fmt, b.tone) for b, w in zip(v.branches, ws, strict=True))][:6]
    if v.kind == "people":
        return [
            _mk(say(g.label), f"{format_value(x, 'n')} / {v.total}", x, g.tone)
            for g in v.groups[:6]
            for x in [f(g.count)]
        ]
    if v.kind == "dots":
        sp = f(v.split)
        lo_n = sum(1 for k in range(1, v.count + 1) if f(v.value, i=float(k)) < sp)
        m1 = _mk(say(v.low_label), f"{lo_n} / {v.count}", float(lo_n), v.low_tone)
        m2 = _mk(say(v.high_label), f"{v.count - lo_n} / {v.count}", float(v.count - lo_n), v.high_tone)
        return [m1, m2, _nm(v.axis.label, sp, v.axis.fmt, "slate")]
    if v.kind == "curve":
        for d in v.dots:
            ln = v.lines[d.line] if 0 <= d.line < len(v.lines) else v.lines[0]
            res.append(_nm(say(d.label), f(ln.y, x=f(d.x)), v.y.fmt, d.tone or ln.tone))
        if not res:
            x_at = _num(scope[v.drag]) if v.drag and v.drag in scope else finite((f(v.x.lo) + f(v.x.hi)) / 2.0)
            res = [_nm(say(ln.label), f(ln.y, x=x_at), v.y.fmt, ln.tone) for ln in v.lines]
        return [*res, *([_nm(say(v.line.label), f(v.line.value), v.y.fmt, "slate")] if v.line else [])][:6]
    if v.kind == "hill":
        res = [_nm(say(h.label) if h.label else v.axis.label, f(h.mean), v.axis.fmt, h.tone) for h in v.hills]
        res.extend(_nm(say(m.label), f(m.value), v.axis.fmt, "slate") for m in v.marks)
        if v.shade:
            rng = f"{format_value(f(v.shade.lo), v.axis.fmt)} to {format_value(f(v.shade.hi), v.axis.fmt)}"
            res.append(_mk(v.shade.label or "Range", rng, None, v.shade.tone))
        return res[:6]
    if v.kind == "scatter":
        lo, hi = min(f(v.y.lo), f(v.y.hi)) - 1e-6, max(f(v.y.lo), f(v.y.hi)) + 1e-6
        if v.fit:
            res.append(_nm(say(v.fit.label) if v.fit.label else "Slope", f(v.fit.slope), "n2"))
        for s in v.spots:
            if s.label and (lbl := _clean(say(s.label), 80)) and lo <= (sy := f(s.y)) <= hi:
                res.append(_nm(lbl, sy, v.y.fmt, s.tone))
        return [*res, *([_nm("Points", float(v.cloud.count), "n", "slate")] if v.cloud else [])][:6]
    if v.kind == "flow":
        ns = {n.id: n.label for n in v.nodes}
        res = [_mk(n.label, say(n.big), None, n.tone) for n in v.nodes if n.big]
        for ar in v.arrows:
            if ar.on is None or bool(read(ar.on)):
                res.append(
                    _mk(f"{ns.get(ar.start, ar.start)} → {ns.get(ar.end, ar.end)}", say(ar.label), None, ar.tone)
                )
        return res[:6]
    if v.kind == "sort":
        for bk in v.buckets[:6]:
            n = sum(1 for c in v.cards if c.bucket == bk.id)
            res.append(_mk(bk.label, f"{n} {'card' if n == 1 else 'cards'}", float(n), bk.tone))
        return res
    for p in v.points[:6]:
        px, py = f(p.x), f(p.y)
        q = (0 if py >= 0.5 else 2) + (1 if px >= 0.5 else 0)
        fb = f"{v.x.high if px >= 0.5 else v.x.low} · {v.y.high if py >= 0.5 else v.y.low}"
        res.append(_mk(say(p.label), v.corners[q] if q < len(v.corners) else fb, None, p.tone))
    return res


def compute_widget_snapshot(
    scene: Scene, raw: Mapping[str, object] | None = None
) -> tuple[dict[str, sw.ControlPositionValue], sw.SavedWidgetOutputs]:
    """Deterministically normalize control positions and recompute takeaway + <= 6 metrics for any Scene."""
    pos = normalize_saved_positions(scene, raw)
    scope = scene_scope(scene, pos)
    read = reader(scope)
    metrics = _extract_metrics(scene, scope, read, lambda tpl: fill_template(tpl, read))
    if not metrics:
        for c in scene.controls[:6]:
            if c.type == "slider":
                metrics.append(_nm(c.label, _num(scope[c.id]), c.fmt))
            elif c.type == "switch":
                metrics.append(_mk(c.label, "On" if scope[c.id] else "Off", None, "blue"))
            else:
                lbl = next((o.label for o in c.options if o.value == scope[c.id]), str(scope[c.id]))
                metrics.append(_mk(c.label, lbl, None, "blue"))
    return pos, sw.SavedWidgetOutputs(takeaway=_clean(scene_takeaway(scene, scope), 400), metrics=metrics[:6])
