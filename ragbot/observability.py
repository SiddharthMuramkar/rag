"""Logfire tracing for ``ask()`` and ``ingest()``.

- ``configure_logfire`` runs once, in the CLI entry point, before any span is opened.
  With no Logfire credential in the environment it sets ``send_to_logfire=False``,
  so nothing leaves the machine. With a credential it sets ``send_to_logfire=True``
  and the SDK reads the credential from the environment itself. Console output is
  off, so ``ragbot ask`` prints the answer and nothing else.
"""

from __future__ import annotations

import logfire

from ragbot.config import Settings


def configure_logfire(settings: Settings) -> None:
    logfire.configure(
        send_to_logfire=settings.logfire_token_present,
        console=False,
        service_name="ragbot",
    )
