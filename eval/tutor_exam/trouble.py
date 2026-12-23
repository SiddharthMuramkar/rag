"""Says in plain words why a provider refused a call. Only its error number is used, so no key can ever slip out."""

from __future__ import annotations

import re

_REFUSED_THE_KEY = "it refused the key"
_MEANINGS = {
    400: "it couldn't read the request",
    401: _REFUSED_THE_KEY,
    402: "the account has no credit left",
    403: "the key isn't allowed to use this model",
    404: "it doesn't have this model",
    408: "it took too long",
    429: "too many requests at once, or no credit left",
}


def explain(error: str) -> str:
    """The provider's own reason, or nothing when it gave no number."""
    status = _status(error)
    if status is None:
        return ""
    meaning = _MEANINGS.get(status, "it's having trouble of its own" if status >= 500 else "it said no")
    return f"The provider answered with error {status}: {meaning}."


def cost_nothing(error: str) -> bool:
    """Whether a call was turned away at the door. Anything that got further may have been charged for."""
    status = _status(error)
    return status is not None and 400 <= status < 500 and status != 408


def name_the_key(says: str, key: str | None) -> str:
    """Add which key to look at, by its name, when a key was refused."""
    return f"{says} Check {key}." if key and _REFUSED_THE_KEY in says else says


def _status(error: str) -> int | None:
    found = re.search(r"\bstatus_code: (\d{3})\b", error)
    return int(found[1]) if found else None
