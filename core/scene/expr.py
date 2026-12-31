"""Small, safe formula language behind every lesson picture. Its twin for the browser is web/src/lib/scene/expr.ts."""

from __future__ import annotations

import math
import re
from collections.abc import Callable, Mapping
from functools import lru_cache
from typing import Any

Value = float | str | list[float]
Node = tuple[Any, ...]

MAX_EACH_ITEMS = 400
MAX_PARSE_DEPTH = 32
MAX_EACH_TOTAL_OPS = 8000
_TOKEN = re.compile(
    r"\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)(%)?|([A-Za-z_]\w*)|\"([^\"]*)\"|(<=|>=|==|!=|[-+*/^()<>,\[\]]))"
)
_COMPARE = ("<=", ">=", "==", "!=", "<", ">")
_WORDS = ("and", "or", "not")


class FormulaError(ValueError):
    """Raised when a picture formula cannot be read or refers to something that does not exist."""


def _tokens(src: str) -> list[tuple[str, Any]]:
    out: list[tuple[str, Any]] = []
    pos, text = 0, src.rstrip()
    while pos < len(text):
        m = _TOKEN.match(text, pos)
        if m is None:
            raise FormulaError(f"Cannot read formula {src!r} at position {pos}")
        pos = m.end()
        number, percent, name, string, op = m.groups()
        if number is not None:
            out.append(("num", float(number) / 100 if percent else float(number)))
        elif name is not None:
            out.append(("op" if name in _WORDS else "name", name))
        elif string is not None:
            out.append(("str", string))
        else:
            out.append(("op", op))
    return out


class _Parser:
    def __init__(self, src: str) -> None:
        self.src, self.toks, self.i, self.depth = src, _tokens(src), 0, 0

    def _nested(self, fn: Callable[[], Node]) -> Node:
        self.depth += 1
        if self.depth > MAX_PARSE_DEPTH:
            raise FormulaError(f"Formula nesting exceeds {MAX_PARSE_DEPTH} levels")
        try:
            return fn()
        finally:
            self.depth -= 1

    def _group(self) -> Node:
        node = self.either()
        self.expect(")")
        return node

    def peek(self) -> tuple[str, Any]:
        return self.toks[self.i] if self.i < len(self.toks) else ("end", None)

    def take(self, op: str) -> bool:
        if self.peek() == ("op", op):
            self.i += 1
            return True
        return False

    def expect(self, op: str) -> None:
        if not self.take(op):
            raise FormulaError(f"Expected {op!r} in formula {self.src!r}")

    def parse(self) -> Node:
        node = self.either()
        if self.peek()[0] != "end":
            raise FormulaError(f"Unexpected {self.peek()[1]!r} in formula {self.src!r}")
        return node

    def either(self) -> Node:
        node = self.both()
        while self.take("or"):
            node = ("or", node, self.both())
        return node

    def both(self) -> Node:
        node = self.negated()
        while self.take("and"):
            node = ("and", node, self.negated())
        return node

    def negated(self) -> Node:
        return self._nested(lambda: ("not", self.negated())) if self.take("not") else self.compare()

    def compare(self) -> Node:
        left = self.add()
        for op in _COMPARE:
            if self.take(op):
                return ("cmp", op, left, self.add())
        return left

    def add(self) -> Node:
        node = self.mul()
        while True:
            if self.take("+"):
                node = ("+", node, self.mul())
            elif self.take("-"):
                node = ("-", node, self.mul())
            else:
                return node

    def mul(self) -> Node:
        node = self.unary()
        while True:
            if self.take("*"):
                node = ("*", node, self.unary())
            elif self.take("/"):
                node = ("/", node, self.unary())
            else:
                return node

    def unary(self) -> Node:
        return self._nested(lambda: ("neg", self.unary())) if self.take("-") else self.power()

    def power(self) -> Node:
        base = self.atom()
        return self._nested(lambda: ("^", base, self.unary())) if self.take("^") else base

    def args(self, closer: str) -> list[Node]:
        items: list[Node] = []
        if self.take(closer):
            return items
        while True:
            items.append(self.either())
            if self.take(closer):
                return items
            self.expect(",")

    def atom(self) -> Node:
        kind, val = self.peek()
        self.i += 1
        if kind in ("num", "str"):
            return (kind, val)
        if kind == "name":
            return self._nested(lambda: ("call", val, self.args(")"))) if self.take("(") else ("name", val)
        if (kind, val) == ("op", "("):
            return self._nested(self._group)
        if (kind, val) == ("op", "["):
            return self._nested(lambda: ("list", self.args("]")))
        raise FormulaError(f"Unexpected {val!r} in formula {self.src!r}")


@lru_cache(maxsize=8192)
def parse_formula(src: str) -> Node:
    """Parse one formula into a cached syntax tree."""
    return _Parser(src).parse()


def finite(x: float) -> float:
    """Pictures never show infinity or NaN: anything unrepresentable becomes 0."""
    return x if math.isfinite(x) else 0.0


def _num(v: Value) -> float:
    if isinstance(v, (int, float)):
        return float(v)
    raise FormulaError(f"Expected a number, got {v!r}")


def _nums(v: Value) -> list[float]:
    if isinstance(v, list):
        return v
    raise FormulaError(f"Expected a list, got {v!r}")


def _pow(a: float, b: float) -> float:
    try:
        out = a**b
    except (OverflowError, ZeroDivisionError):
        return 0.0
    return finite(out) if isinstance(out, float) else 0.0


def evaluate(node: Node, scope: Mapping[str, Value], functions: Mapping[str, Callable[..., Value]]) -> Value:
    """Evaluate a parsed formula against named values. True is 1 and false is 0."""
    return _eval(node, scope, functions, [0])


def _eval(
    node: Node,
    scope: Mapping[str, Value],
    functions: Mapping[str, Callable[..., Value]],
    budget: list[int],
) -> Value:
    op = node[0]
    if op in ("num", "str"):
        return node[1]
    if op == "name":
        if node[1] not in scope:
            raise FormulaError(f"Unknown name {node[1]!r}")
        return scope[node[1]]
    if op == "list":
        return [_num(_eval(n, scope, functions, budget)) for n in node[1]]
    if op == "call":
        return _call(node[1], node[2], scope, functions, budget)
    if op == "neg":
        return -_num(_eval(node[1], scope, functions, budget))
    if op == "not":
        return 0.0 if _num(_eval(node[1], scope, functions, budget)) else 1.0
    if op == "and":
        return 1.0 if all(_num(_eval(n, scope, functions, budget)) for n in node[1:]) else 0.0
    if op == "or":
        return 1.0 if any(_num(_eval(n, scope, functions, budget)) for n in node[1:]) else 0.0
    if op == "cmp":
        a, b = _eval(node[2], scope, functions, budget), _eval(node[3], scope, functions, budget)
        if isinstance(a, str) or isinstance(b, str):
            return float((a == b) if node[1] == "==" else (a != b))
        x, y = _num(a), _num(b)
        table = {"<": x < y, ">": x > y, "<=": x <= y, ">=": x >= y, "==": x == y, "!=": x != y}
        return float(table[node[1]])
    a_, b_ = _num(_eval(node[1], scope, functions, budget)), _num(_eval(node[2], scope, functions, budget))
    if op == "+":
        return finite(a_ + b_)
    if op == "-":
        return finite(a_ - b_)
    if op == "*":
        return finite(a_ * b_)
    if op == "/":
        return finite(a_ / b_) if b_ else 0.0
    return _pow(a_, b_)


def _call(
    name: str,
    args: list[Node],
    scope: Mapping[str, Value],
    fns: Mapping[str, Callable[..., Value]],
    budget: list[int],
) -> Value:
    if name == "if":
        if len(args) != 3:
            raise FormulaError("if() needs a condition and two results")
        return _eval(args[1] if _num(_eval(args[0], scope, fns, budget)) else args[2], scope, fns, budget)
    if name == "pick":
        if not args:
            raise FormulaError("pick() needs a key and at least one case")
        key = _eval(args[0], scope, fns, budget)
        for k in range(1, len(args) - 1, 2):
            if _eval(args[k], scope, fns, budget) == key:
                return _eval(args[k + 1], scope, fns, budget)
        if len(args) % 2 == 0:
            return _eval(args[-1], scope, fns, budget)
        raise FormulaError(f"pick() has no case for {key!r}")
    if name == "each":
        if len(args) != 4 or args[0][0] != "name":
            raise FormulaError("each(i, from, to, formula) needs a name, two bounds and a formula")
        lo, hi = int(_num(_eval(args[1], scope, fns, budget))), int(_num(_eval(args[2], scope, fns, budget)))
        if hi - lo >= MAX_EACH_ITEMS:
            raise FormulaError(f"each() is limited to {MAX_EACH_ITEMS} items")
        out: list[float] = []
        for i in range(lo, hi + 1):
            budget[0] += 1
            if budget[0] > MAX_EACH_TOTAL_OPS:
                raise FormulaError(f"each() exceeded {MAX_EACH_TOTAL_OPS} total iterations")
            out.append(_num(_eval(args[3], {**scope, args[0][1]: float(i)}, fns, budget)))
        return out
    fn = fns.get(name)
    if fn is None:
        raise FormulaError(f"Unknown function {name!r}")
    try:
        result = fn(*[_eval(a, scope, fns, budget) for a in args])
    except FormulaError:
        raise
    except (ZeroDivisionError, OverflowError):
        return 0.0
    except (TypeError, ValueError, IndexError) as exc:
        raise FormulaError(f"Bad arguments for {name}()") from exc
    if isinstance(result, complex):
        return 0.0
    if isinstance(result, (int, float)) and not isinstance(result, bool):
        return finite(float(result))
    return result
