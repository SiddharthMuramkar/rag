"""Number formats and sentence templates for lesson pictures. Mirrored in web/src/lib/scene/text.ts."""

from __future__ import annotations

import re
from collections.abc import Callable

from core.scene.expr import FormulaError, Value, finite
from core.scene.functions import round_half_up

_HOLE = re.compile(r"\{([^{}|]+)(?:\|([^{}]+))?\}")
_WORDS = ((1e12, " trillion"), (1e9, " billion"), (1e6, " million"))
_LETTERS = ((1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "K"))
# One unit for a whole column of amounts, so what's printed adds up: what it counts in, its decimals and its name.
_FIXED = {
    "$m": (1e6, 0, " million"),
    "$ms": (1e6, 0, "M"),
    "$b": (1e9, 1, " billion"),
    "$bs": (1e9, 1, "B"),
}


def _digits(suffix: str, default: int, fmt: str) -> int:
    if not suffix:
        return default
    if not suffix.isascii() or not suffix.isdigit():
        raise FormulaError(f"Unknown number format {fmt!r}")
    d = int(suffix)
    if d > 6:
        raise FormulaError(f"Format precision must be between 0 and 6, got {fmt!r}")
    return d


def _group(x: float, digits: int) -> str:
    return f"{abs(round_half_up(x, digits)):,.{digits}f}"


def _scaled(x: float, units: tuple[tuple[float, str], ...]) -> str:
    size = abs(x)
    for scale, unit in units:
        if round_half_up(size, 0) >= scale:
            scaled = size / scale
            return _group(scaled, 1 if round_half_up(scaled, 1) < 100 else 0).removesuffix(".0") + unit
    return _group(size, 0)


def format_value(value: Value, fmt: str = "n") -> str:
    """Render one value the way a person would write it."""
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        raise FormulaError("Cannot print a list of numbers")
    plus = fmt.startswith("+")
    f = fmt[1:] if plus else fmt
    x = finite(float(value))
    if f == "s":
        return _group(x, 0)
    if f == "yr":
        shown = round_half_up(x, 0)
        years = _group(x, 0)
        body = f"{years} year" if years == "1" else f"{years} years"
    elif f.startswith("%"):
        digits = _digits(f[1:], 0, fmt)
        body, shown = _group(x * 100, digits) + "%", round_half_up(x * 100, digits)
    elif f in ("$big", "$bigs"):  # "$9 billion" where people read, "$9B" where a picture is tight
        body, shown = "$" + _scaled(x, _WORDS if f == "$big" else _LETTERS), round_half_up(x, 0)
    elif f in _FIXED:
        scale, digits, unit = _FIXED[f]
        shown = round_half_up(x / scale, digits)
        body = "$" + _group(x / scale, digits) + unit if shown else "$0"
    elif f.startswith("$"):
        digits = _digits(f[1:], 0, fmt)
        body, shown = "$" + _group(x, digits), round_half_up(x, digits)
    elif f.startswith("x"):
        digits = _digits(f[1:], 1, fmt)
        body, shown = _group(x, digits) + "×", round_half_up(x, digits)
    elif f.startswith("n"):
        digits = _digits(f[1:], 0, fmt)
        body, shown = _group(x, digits), round_half_up(x, digits)
    else:
        raise FormulaError(f"Unknown number format {fmt!r}")
    if shown < 0:
        return "−" + body
    return "+" + body if plus and shown > 0 else body


def fill_template(template: str, value_of: Callable[[str], Value]) -> str:
    """Replace every {formula|format} in a sentence with its current value."""
    return _HOLE.sub(lambda m: format_value(value_of(m.group(1).strip()), (m.group(2) or "n").strip()), template)
