"""Layers 2 and 3 deterministic validation for LeanBreakdown6 breakdown widgets."""

from __future__ import annotations

import itertools
import math
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass

from core.domain.scene import BarsView, BridgeView, TimelineView, TowersView
from core.domain.scene_breakdown import BreakdownScene
from core.domain.scene_breakdown_compile import breakdown_to_scene
from core.domain.scene_cards import CardsView, ReceiptView, Scene
from core.domain.scene_controls import SceneControl
from core.scene.expr import FormulaError, Node, Value, parse_formula
from core.scene.functions import round_half_up
from core.scene.state import reader, scene_scope, scene_takeaway
from core.scene.text import fill_template

BREAKDOWN_ALLOWED_FUNCTIONS: frozenset[str] = frozenset(
    {"abs", "min", "max", "round", "floor", "ceil", "sqrt", "clamp", "if", "pick"}
    | {"pv", "fv", "annuity", "growing", "perp", "npv", "sum", "avg", "len"}
)
MAX_AST_NODES, MAX_AST_DEPTH, MAX_SWEEP_STOPS = 40, 6, 50
MAX_ABS_VALUE, MAX_TAKEAWAY_WORDS = 1e14, 24

_NAME_RE = re.compile(r"^[a-z][a-z0-9_]{0,23}$")
_HOLE_RE = re.compile(r"\{([^{}|]+)(?:\|([^{}]+))?\}")
_BAD_RENDER_RE = re.compile(r"\b(?:nan|inf|infinity)\b", re.IGNORECASE)
_FIXED_FMTS = frozenset({"s", "yr", "$big", "$bigs", "$m", "$ms", "$b", "$bs"})
_FMT_RE = re.compile(r"^\+?([$%nx])([0-6])?$")
_RUNTIME_ERRS = (FormulaError, ValueError, TypeError, ArithmeticError, LookupError)


@dataclass(frozen=True)
class ValidationIssue:
    """One deterministic validation failure emitted by Layers 2-4 breakdown checks."""

    code: str
    message: str


def is_valid_fmt(fmt: str) -> bool:
    """Return True when a number format specifier is safe and within 0..6 decimal precision."""
    s = fmt.strip()
    return s.removeprefix("+") in _FIXED_FMTS or bool(_FMT_RE.match(s))


def control_stops(control: SceneControl, *, max_stops: int = MAX_SWEEP_STOPS) -> list[float | bool | str]:
    """Return representative snapped stops for one control (always including min, start, mid, max)."""
    if control.type == "switch":
        return [False, True]
    if control.type == "pick":
        return [o.value for o in control.options]
    if control.stops:
        return list(control.stops[:max_stops])
    total = int(round_half_up((control.max - control.min) / control.step))
    if total <= max_stops - 1:
        indices = list(range(total + 1))
    else:
        start_i = max(0, min(total, int(round_half_up((control.start - control.min) / control.step))))
        pinned = {0, total, total // 2, start_i}
        slots = max(1, max_stops - len(pinned))
        indices = sorted(pinned | {round(k * total / slots) for k in range(slots + 1)})[:max_stops]
        indices[-1] = total if total not in indices else indices[-1]
    return [round_half_up(min(control.min + k * control.step, control.max), 9) for k in indices]


def iter_positions(scene: Scene, *, max_stops: int = MAX_SWEEP_STOPS) -> list[dict[str, float | bool | str]]:
    """Enumerate control positions to sweep during runtime and math verification."""
    if not scene.controls:
        return [{}]
    names = [c.id for c in scene.controls]
    lists = [control_stops(c, max_stops=max_stops) for c in scene.controls]
    return [dict(zip(names, combo, strict=True)) for combo in itertools.islice(itertools.product(*lists), max_stops)]


class _Chk:
    def __init__(self) -> None:
        self.out: list[ValidationIssue] = []

    def need(self, cond: bool, code: str, msg: str) -> None:
        if not cond:
            self.out.append(ValidationIssue(code, msg))

    def text(self, s: str, lo: int, hi: int, lbl: str, *, plain: bool = False, scope: set[str] | None = None) -> None:
        self.need(lo <= len(s.strip()) <= hi, "text_length", f"{lbl} length outside {lo}..{hi}")
        if plain:
            self.need("{" not in s and "}" not in s, "unexpected_braces", f"{lbl} must not contain braces")
            return
        if scope is None:
            return
        if "{" in (rem := _HOLE_RE.sub("", s)) or "}" in rem:
            self.need(False, "bad_template", f"{lbl} has unmatched braces")
            return
        for m in _HOLE_RE.finditer(s):
            self.formula(m.group(1).strip(), scope, f"{lbl} template")
            if m.group(2) is not None:
                self.need(is_valid_fmt(m.group(2)), "bad_fmt", f"{lbl} unsupported format {m.group(2)!r}")

    def ast(self, node: Node, depth: int, allowed: set[str], lbl: str) -> int:
        if depth > MAX_AST_DEPTH:
            self.need(False, "ast_depth", f"{lbl} exceeds max AST depth {MAX_AST_DEPTH}")
            return 1
        op = node[0]
        if op == "name":
            self.need(node[1] in allowed, "unknown_var", f"{lbl} references undeclared variable {node[1]!r}")
            return 1
        if op in ("num", "str"):
            return 1
        if op == "call":
            fn, args = str(node[1]), node[2]
            if fn not in BREAKDOWN_ALLOWED_FUNCTIONS:
                self.need(False, "disallowed_fn", f"{lbl} calls disallowed function {fn!r}")
            elif fn == "pick":
                self.need(len(args) >= 4 and len(args) % 2 == 0, "pick_arity", f"{lbl} pick() needs even arity >= 4")
            elif fn == "if":
                self.need(len(args) == 3, "if_arity", f"{lbl} if() needs 3 arguments")
            return 1 + sum(self.ast(a, depth + 1, allowed, lbl) for a in args)
        children = node[1] if op == "list" else (node[2:] if op == "cmp" else node[1:])
        return 1 + sum(self.ast(ch, depth + 1, allowed, lbl) for ch in children)

    def formula(self, src: str, allowed: set[str], lbl: str, hi: int = 200) -> None:
        self.text(src, 1, hi, lbl)
        if not src.strip():
            return
        try:
            tree = parse_formula(src)
        except FormulaError as exc:
            self.need(False, "formula_syntax", f"{lbl}: {exc}")
            return
        nodes = self.ast(tree, 1, allowed, lbl)
        self.need(nodes <= MAX_AST_NODES, "ast_nodes", f"{lbl} has {nodes} AST nodes (max {MAX_AST_NODES})")

    def pairs(self, items: Iterable[tuple[str, str]], scope: set[str], prefix: str) -> None:
        for i, (lbl, expr) in enumerate(items):
            self.text(lbl, 1, 48, f"{prefix}[{i}].label", scope=scope)
            self.formula(expr, scope, f"{prefix}[{i}].value")

    def num(self, val: Value, lbl: str) -> float | None:
        if not isinstance(val, (int, float)) or isinstance(val, bool) or not math.isfinite(val):
            self.need(False, "non_numeric", f"{lbl} did not evaluate to a finite number")
            return None
        if abs(float(val)) > MAX_ABS_VALUE:
            self.need(False, "value_overflow", f"{lbl} magnitude exceeds {MAX_ABS_VALUE:g}")
            return None
        return float(val)

    def render(self, s: str, lbl: str) -> None:
        self.need("{" not in s and "}" not in s and not _BAD_RENDER_RE.search(s), "bad_render", f"{lbl}: {s!r}")

    def eval_pairs(self, items: Iterable[tuple[str, str, str | None]], read: Callable[..., Value], prefix: str) -> None:
        for lbl, expr, neg_code in items:
            self.render(fill_template(lbl, read), f"{prefix}.label")
            n = self.num(read(expr), f"{prefix}.value")
            if neg_code and n is not None and n < 0.0:
                self.need(False, neg_code, f"{prefix} {lbl!r} must evaluate >= 0")


def validate_breakdown_structure(b: BreakdownScene) -> list[ValidationIssue]:
    """Layer 2: validate counts, trimmed lengths, bounds, IDs, AST complexity, allowlist, and templates."""
    c = _Chk()
    c.text(b.title, 1, 60, "title", plain=True)
    c.need(len(b.controls) <= 1, "too_many_controls", "BreakdownScene allows at most 1 control (Law 4)")
    c.need(len(b.values) <= 8, "too_many_values", "BreakdownScene allows at most 8 derived values")
    c.need(1 <= len(b.say) <= 3, "say_count", "BreakdownScene requires 1..3 say rules")
    seen: set[str] = set()
    for ctrl in b.controls:
        c.need(bool(_NAME_RE.match(ctrl.id)) and ctrl.id not in seen, "bad_id", f"invalid/dup id {ctrl.id!r}")
        seen.add(ctrl.id)
        c.text(ctrl.label, 1, 48, f"control.{ctrl.id}.label", plain=True)
        if ctrl.type == "slider":
            bs = (ctrl.min, ctrl.max, ctrl.step, ctrl.start)
            ok = all(math.isfinite(x) for x in bs) and ctrl.step > 0 and ctrl.min < ctrl.max
            c.need(ok and ctrl.min <= ctrl.start <= ctrl.max, "slider_bounds", f"bad slider bounds {ctrl.id!r}")
        elif ctrl.type == "pick":
            c.need(2 <= len(ctrl.options) <= 4, "pick_options", f"pick {ctrl.id!r} needs 2..4 options")
            opts: set[str] = set()
            for opt in ctrl.options:
                c.need(bool(_NAME_RE.match(opt.value)) and opt.value not in opts, "pick_option_id", opt.value)
                opts.add(opt.value)
                c.text(opt.label, 1, 36, f"pick.{ctrl.id}.{opt.value}", plain=True)
            c.need(ctrl.start in opts, "pick_start", f"pick {ctrl.id!r} start {ctrl.start!r} not in options")
    for val in b.values:
        c.need(bool(_NAME_RE.match(val.id)) and val.id not in seen, "bad_id", f"invalid/dup id {val.id!r}")
        c.formula(val.formula, set(seen), f"value.{val.id}")
        seen.add(val.id)
    v = b.view
    if v.kind == "bars":
        c.need(2 <= len(v.items) <= 6, "count_bounds", "bars.items must have 2..6 bars")
        c.pairs(((x.label, x.value) for x in v.items), seen, "bars")
    elif v.kind == "bridge":
        c.need(1 <= len(v.moves) <= 5, "count_bounds", "bridge.moves must have 1..5 moves")
        c.pairs(((s.label, s.value) for s in (v.start, *v.moves)), seen, "bridge")
        c.text(v.end_label, 1, 48, "bridge.end_label", scope=seen)
    elif v.kind == "towers":
        c.need(1 <= len(v.towers) <= 3, "count_bounds", "towers must have 1..3 towers")
        c.need(not v.balance or len(v.towers) == 2, "balance_count", "balanced towers must have exactly 2 towers")
        for ti, tower in enumerate(v.towers):
            c.text(tower.label, 1, 48, f"towers[{ti}].label", scope=seen)
            c.need(1 <= len(tower.parts) <= 4, "count_bounds", f"towers[{ti}].parts must have 1..4 parts")
            c.pairs(((p.label, p.value) for p in tower.parts), seen, f"towers[{ti}].parts")
    elif v.kind == "receipt":
        c.text(v.heading, 1, 48, "receipt.heading", scope=seen)
        c.need(2 <= len(v.lines) <= 6, "count_bounds", "receipt.lines must have 2..6 lines")
        totals = [i for i, line in enumerate(v.lines) if line.role == "total"]
        c.need(len(totals) <= 1 and (not totals or totals[0] == len(v.lines) - 1), "receipt_total", "total last")
        c.pairs(((x.label, x.value) for x in v.lines), seen, "receipt.lines")
    elif v.kind == "cards":
        c.need(2 <= len(v.cards) <= 3, "count_bounds", "cards must have 2..3 cards")
        for ci, card in enumerate(v.cards):
            c.text(card.title, 1, 36, f"cards[{ci}].title", scope=seen)
            c.need(len(card.lines) <= 3, "count_bounds", f"cards[{ci}].lines allows at most 3 lines")
            c.need(bool((card.big and card.big.strip()) or any(x.strip() for x in card.lines)), "blank_card", "blank")
            for txt in (*([card.big] if card.big is not None else []), *card.lines):
                c.text(txt, 1, 48, f"cards[{ci}].text", scope=seen)
            if card.win is not None:
                c.formula(card.win, seen, f"cards[{ci}].win")
    else:
        c.formula(v.count, seen, "timeline.count")
        c.formula(v.value, seen | {"i"}, "timeline.value")
        if v.rate is not None:
            c.formula(v.rate, seen, "timeline.rate")
        c.text(v.unit, 1, 24, "timeline.unit", plain=True)
        if v.total_label is not None:
            c.text(v.total_label, 1, 48, "timeline.total_label", scope=seen)
    for i, rule in enumerate(b.say):
        if rule.when is not None:
            c.formula(rule.when, seen, f"say[{i}].when", hi=160)
        c.text(rule.text, 1, 180, f"say[{i}].text", scope=seen)
    c.need(not b.say or b.say[-1].when is None, "say_fallback", "final say rule must have when=None")
    return c.out


def validate_breakdown_runtime(scene: Scene) -> list[ValidationIssue]:
    """Layer 3: sweep <= 50 control stops verifying finite numbers, view invariants, and clean renders."""
    c, v = _Chk(), scene.view
    c.render(scene.title, "title")
    for pos in iter_positions(scene):
        try:
            scope = scene_scope(scene, pos)
            for name, val in scope.items():
                if isinstance(val, (int, float)):
                    c.num(val, f"scope.{name}")
            read = reader(scope)
            if isinstance(v, BarsView):
                c.eval_pairs(((x.label, x.value, None) for x in v.items), read, "bars")
            elif isinstance(v, BridgeView):
                c.eval_pairs(((s.label, s.value, None) for s in (v.start, *v.moves)), read, "bridge")
                c.render(fill_template(v.end_label, read), "bridge.end")
            elif isinstance(v, TowersView):
                for t in v.towers:
                    c.render(fill_template(t.label, read), "towers.label")
                    c.eval_pairs(((p.label, p.value, "negative_tower_part") for p in t.parts), read, "towers.part")
            elif isinstance(v, ReceiptView):
                c.render(fill_template(v.heading, read), "receipt.heading")
                pairs = ((x.label, x.value, "negative_minus_line" if x.role == "minus" else None) for x in v.lines)
                c.eval_pairs(pairs, read, "receipt")
            elif isinstance(v, CardsView):
                for card in v.cards:
                    for txt in (card.title, *([card.big] if card.big else []), *card.lines):
                        c.render(fill_template(txt, read), "cards.text")
                    if card.win:
                        read(card.win)
            elif isinstance(v, TimelineView):
                if (cnt := c.num(read(v.count), "timeline.count")) is not None:
                    last = int(round_half_up(cnt, 0))
                    c.need(1 <= last - v.first + 1 <= 12, "timeline_bars", "timeline bar count outside 1..12")
                    if 1 <= last - v.first + 1 <= 12:
                        rate = c.num(read(v.rate), "timeline.rate") if v.rate is not None else None
                        c.need(rate is None or 0.0 <= rate <= 2.0, "timeline_rate", f"timeline rate {rate}")
                        for k in range(v.first, last + 1):
                            c.num(read(v.value, i=float(k)), f"timeline.value[{k}]")
                if v.total_label:
                    c.render(fill_template(v.total_label, read), "timeline.total_label")
            takeaway = scene_takeaway(scene, scope)
            c.render(takeaway, "takeaway")
            c.need(1 <= len(takeaway.replace("**", "").split()) <= MAX_TAKEAWAY_WORDS, "takeaway_words", "words")
        except _RUNTIME_ERRS as exc:
            c.need(False, "runtime_eval", f"runtime error at {pos}: {exc}")
        if c.out:
            break
    return c.out


def validate_breakdown(b: BreakdownScene) -> tuple[Scene | None, list[ValidationIssue]]:
    """Run Layer 2 structure checks, compile to Scene, and run Layer 3 runtime sweep."""
    if struct_issues := validate_breakdown_structure(b):
        return None, struct_issues
    try:
        scene = breakdown_to_scene(b)
    except ValueError as exc:
        return None, [ValidationIssue("compile", str(exc))]
    runtime_issues = validate_breakdown_runtime(scene)
    return (None, runtime_issues) if runtime_issues else (scene, [])
