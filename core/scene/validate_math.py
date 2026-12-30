"""Layer 4 deterministic math, responsiveness, grounding, Law 5, and progressive acronym validation."""

from __future__ import annotations

import math
import re
from collections.abc import Sequence

from core.domain.scene import BarsView, BridgeView, TimelineView, TowersView
from core.domain.scene_cards import CardsView, ReceiptView, Scene
from core.scene.expr import Value
from core.scene.functions import round_half_up
from core.scene.state import reader, scene_scope, scene_takeaway
from core.scene.text import fill_template
from core.scene.validate import ValidationIssue, iter_positions

QUANTITATIVE_VIEWS = frozenset({"bars", "bridge", "towers", "receipt", "timeline"})
SMALL_ALLOWED_NUMBERS = frozenset({0.0, 1.0, 2.0, 10.0, 100.0})
PERMANENTLY_BANNED_ABBREVIATIONS = frozenset(
    {"YoY", "bp", "bps", "PP&E", "10-K", "IS", "BS", "KO", "NFLX"}
    | {"COST", "CMG", "PG", "MSFT", "LLY", "NVDA", "XOM", "DAL"}
)
_FY_RE, _HOLE_RE, _QUOTED_RE = re.compile(r"^FY\d*$"), re.compile(r"\{[^}]*\}"), re.compile(r'"([^"]*)"')
_YEAR_RE = re.compile(r"\b(?:19|20)\d\d\b")
_NUMBER_RE = re.compile(r"\$?\d+(?:,\d{3})*(?:\.\d+)?(?:%| ?(?i:trillion|billion|million|thousand)\b|[TBMKk]\b)?")
_ABBREV_RE = re.compile(
    r"\b(?:EBIT(?:DA)?|WACC|FCFF|FCFE|FCF|OCF|CF|CAPEX|CapEx|D&A|TV|YoY|COGS|SG&A|"
    r"PP&E|R&D|ROIC|ROE|ROCE|EPS|P/E|PE|PEG|PBV|EV|NPV|IRR|APV|EVA|ERP|CAPM|DCF|"
    r"GARP|IPO|ETF|M&A|CFO|CFI|CFF|NCWC|ICR|SBC|NOPAT|DTL|DTA|AR|AP|Ke|Kd|"
    r"SEC|GAAP|IFRS|bps?|FY\d*|10-K|IS|BS|KO|NFLX|COST|CMG|PG|MSFT|LLY|NVDA|XOM|DAL)\b"
)
_SCALES = {"trillion": 1e12, "t": 1e12, "billion": 1e9, "b": 1e9, "million": 1e6, "m": 1e6, "thousand": 1e3, "k": 1e3}


def _printed_units(value: float, fmt: str) -> int:
    """Convert value into exact integer printed units matching core.scene.text.format_value."""
    f = fmt[1:] if fmt.startswith("+") else fmt
    if f in ("$m", "$ms"):
        return int(round_half_up(value / 1e6, 0))
    if f in ("$b", "$bs"):
        return int(round_half_up(round_half_up(value / 1e9, 1) * 10.0, 0))
    if f.startswith("%"):
        d = int(f[1:] or 0)
        return int(round_half_up(round_half_up(value * 100.0, d) * (10**d), 0))
    if f in ("$big", "$bigs", "yr", "s"):
        return int(round_half_up(value, 0))
    d = int(f[1:] or 1) if f.startswith("x") else (int(f[1:] or 0) if f[:1] in ("$", "n") else 0)
    return int(round_half_up(round_half_up(value, d) * (10**d), 0))


def _uninterpolated_view_texts(scene: Scene) -> list[str]:
    out = [scene.title, *(c.label for c in scene.controls)]
    out.extend(opt.label for c in scene.controls if c.type == "pick" for opt in c.options)
    v = scene.view
    if isinstance(v, BarsView):
        return [*out, *(item.label for item in v.items)]
    if isinstance(v, BridgeView):
        return [*out, v.start.label, *(m.label for m in v.moves), v.end_label]
    if isinstance(v, TowersView):
        return [*out, *(s for t in v.towers for s in (t.label, *(p.label for p in t.parts)))]
    if isinstance(v, ReceiptView):
        return [*out, v.heading, *(line.label for line in v.lines)]
    if isinstance(v, CardsView):
        return [*out, *(s for c in v.cards for s in (c.title, *([c.big] if c.big else []), *c.lines))]
    return [*out, v.total_label] if isinstance(v, TimelineView) and v.total_label else out


def _num(val: Value) -> float:
    return float(val) if isinstance(val, (int, float)) else 0.0


def _eval_view_state(scene: Scene, pos: dict[str, float | bool | str]) -> tuple[list[float], list[str]]:
    scope = scene_scope(scene, pos)
    read, v = reader(scope), scene.view
    texts = [scene_takeaway(scene, scope), *(fill_template(t, read) for t in _uninterpolated_view_texts(scene))]
    if isinstance(v, BarsView):
        return [_num(read(item.value)) for item in v.items], texts
    if isinstance(v, BridgeView):
        return [_num(read(s.value)) for s in (v.start, *v.moves)], texts
    if isinstance(v, TowersView):
        return [_num(read(p.value)) for t in v.towers for p in t.parts], texts
    if isinstance(v, ReceiptView):
        return [_num(read(line.value)) for line in v.lines], texts
    if isinstance(v, TimelineView):
        last = int(round_half_up(_num(read(v.count)), 0))
        rate = _num(read(v.rate)) if v.rate is not None else None
        nums = [
            _num(read(v.value, i=float(k))) / ((1.0 + rate) ** k if rate is not None else 1.0)
            for k in range(v.first, last + 1)
        ]
        return nums, texts
    return [], texts


def _strip_holes(text: str) -> str:
    return _HOLE_RE.sub(lambda m: " ".join(_QUOTED_RE.findall(m.group())), text)


def _parse_tokens(text: str) -> list[tuple[str, list[float]]]:
    out: list[tuple[str, list[float]]] = []
    for match in _NUMBER_RE.finditer(_YEAR_RE.sub("", text)):
        raw = match.group().strip()
        cleaned = raw.lstrip("$").replace(",", "").strip()
        if cleaned.endswith("%"):
            num = float(cleaned[:-1])
            out.append((raw, [num, num / 100.0]))
            continue
        parts = cleaned.split()
        suffix = (
            parts[1].lower() if len(parts) == 2 else (cleaned[-1].lower() if cleaned[-1:].lower() in _SCALES else "")
        )
        num_str = parts[0] if len(parts) == 2 else (cleaned[:-1] if suffix else cleaned)
        try:
            base = float(num_str)
        except ValueError:
            continue
        out.append((raw, [base, base * _SCALES[suffix]] if suffix in _SCALES else [base]))
    return out


def _matches_grounded(candidates: list[float], pool: list[float]) -> bool:
    return any(
        c in SMALL_ALLOWED_NUMBERS or any(abs(c - g) <= max(1e-6, 1e-3 * max(abs(c), abs(g))) for g in pool)
        for c in candidates
    )


def _check_rounding_reconciliation(
    scene: Scene, positions: list[dict[str, float | bool | str]], issues: list[ValidationIssue]
) -> None:
    view = scene.view
    if isinstance(view, ReceiptView):
        for pos in positions:
            read, running = reader(scene_scope(scene, pos)), 0
            for line in view.lines:
                units = _printed_units(_num(read(line.value)), view.fmt)
                if line.role == "plus":
                    running += units
                elif line.role == "minus":
                    running -= units
                elif units != running:
                    issues.append(ValidationIssue("receipt_rounding", f"receipt {line.label!r} printed != running sum"))
                    return
    elif isinstance(view, TowersView) and view.balance and len(view.towers) == 2:
        for pos in positions:
            read = reader(scene_scope(scene, pos))
            left = sum(_printed_units(_num(read(p.value)), view.fmt) for p in view.towers[0].parts)
            right = sum(_printed_units(_num(read(p.value)), view.fmt) for p in view.towers[1].parts)
            if left != right:
                issues.append(ValidationIssue("towers_rounding", "balanced towers printed totals do not match"))
                return


def validate_breakdown_math(
    scene: Scene,
    *,
    say_paragraphs: Sequence[str] = (),
    allowed_abbreviations: frozenset[str] = frozenset(),
    grounding_texts: Sequence[str] | None = None,
    worked_numbers: Sequence[float] = (),
) -> list[ValidationIssue]:
    """Layer 4: enforce responsiveness, dynamic takeaway, §6.5 rounding, grounding, Law 5, and acronyms."""
    issues: list[ValidationIssue] = []
    positions = iter_positions(scene)

    if scene.view.kind in QUANTITATIVE_VIEWS:
        if len(scene.controls) != 1:
            issues.append(ValidationIssue("quantitative_control", f"{scene.view.kind} view requires exactly 1 control"))
        elif len(positions) >= 2:
            states = [_eval_view_state(scene, pos) for pos in positions]
            base_nums, base_texts = states[0]
            if not any(
                len(ns) != len(base_nums) or any(abs(a - b) > 1e-9 for a, b in zip(ns, base_nums, strict=True))
                for ns, _ in states[1:]
            ):
                issues.append(ValidationIssue("dead_control_math", "moving control does not change any view number"))
            if not any(ts != base_texts for _, ts in states[1:]):
                issues.append(ValidationIssue("dead_control_text", "moving control does not change labels/takeaway"))

    if len(scene.controls) == 1 and not any("{" in rule.text for rule in scene.say):
        issues.append(ValidationIssue("static_takeaway", "controlled breakdown must interpolate {...} in say"))

    _check_rounding_reconciliation(scene, positions, issues)

    if grounding_texts is not None:
        pool = [abs(v) for text in grounding_texts for _, vals in _parse_tokens(text) for v in vals]
        for num in worked_numbers:
            if math.isfinite(num):
                a = abs(float(num))
                pool.extend([a, a * 100.0, a / 100.0])
        for text in (*say_paragraphs, *(r.text for r in scene.say), *_uninterpolated_view_texts(scene)):
            for raw, vals in _parse_tokens(_strip_holes(text)):
                if not _matches_grounded([abs(v) for v in vals], pool):
                    issues.append(ValidationIssue("ungrounded_number", f"ungrounded literal {raw!r} in {text!r}"))

    for idx, para in enumerate(say_paragraphs):
        if len(found := _NUMBER_RE.findall(_YEAR_RE.sub("", para))) > 3:
            issues.append(ValidationIssue("law5_paragraph", f"say[{idx}] has {len(found)} numbers (max 3)"))
    for pos in positions:
        rendered = scene_takeaway(scene, scene_scope(scene, pos))
        if len(found := _NUMBER_RE.findall(_YEAR_RE.sub("", rendered))) > 3:
            issues.append(ValidationIssue("law5_takeaway", f"rendered takeaway has {len(found)} numbers (max 3)"))
            break

    allowed = {s for s in allowed_abbreviations if s not in PERMANENTLY_BANNED_ABBREVIATIONS and not _FY_RE.match(s)}
    seen_bad: set[str] = set()
    for text in (
        *say_paragraphs,
        *(_strip_holes(r.text) for r in scene.say),
        *map(_strip_holes, _uninterpolated_view_texts(scene)),
    ):
        for match in _ABBREV_RE.finditer(text):
            if (tok := match.group()) not in allowed and tok not in seen_bad:
                seen_bad.add(tok)
                issues.append(ValidationIssue("untaught_abbreviation", f"abbreviation {tok!r} is not allowed here"))
    return issues
