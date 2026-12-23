"""Lets a package offer its public names without importing every module behind them (PEP 562)."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from importlib import import_module
from typing import Any


def lazy_exports(
    package: str, namespace: dict[str, Any], names_by_module: Mapping[str, str]
) -> tuple[Callable[[str], Any], list[str]]:
    """Return a module `__getattr__` and `__all__` that import each name from its module on first use.

    `from labs import get_company` keeps working, while `import labs.errors` no longer loads the
    lab tutor and the AI libraries with it. Names are listed per module, separated by spaces.
    """
    origins = {name: module for module, names in names_by_module.items() for name in names.split()}

    def resolve(name: str) -> Any:
        if name not in origins:
            raise AttributeError(f"module {package!r} has no attribute {name!r}")
        value = getattr(import_module(origins[name]), name)
        namespace[name] = value
        return value

    return resolve, sorted(origins)
