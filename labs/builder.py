"""Every practice lab for every company, built once from the filed figures and the words in content/labs."""

from __future__ import annotations

from collections.abc import Callable
from functools import cache

from core.domain import LabId
from labs import cash_lab, lend_lab
from labs.errors import UnknownLabError
from labs.library import get_company
from labs.library_models import Core8CompanyEntry
from labs.practice import Practice

_BUILDERS: dict[LabId, Callable[[Core8CompanyEntry], Practice]] = {
    cash_lab.LAB_ID: cash_lab.build_cash_lab,
    lend_lab.LAB_ID: lend_lab.build_lend_lab,
}
LAB_IDS: tuple[LabId, ...] = tuple(_BUILDERS)


@cache
def build_practice(lab_id: LabId, ticker: str) -> Practice:
    """One lab about one company. Raises UnknownLabError when there is no such lab or company."""
    if lab_id not in _BUILDERS:
        raise UnknownLabError(f"There is no practice lab called {lab_id!r}.")
    try:
        company = get_company(ticker)
    except KeyError as exc:
        raise UnknownLabError(f"The labs don't have a company called {ticker!r}.") from exc
    return _BUILDERS[lab_id](company)
