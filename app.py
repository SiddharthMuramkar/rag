"""Vercel and local uvicorn entrypoint for the Diversified FastAPI backend.

``vercel.json`` points the backend service at ``app:app``.
"""

import os

# Logfire's Pydantic plugin records nothing unless asked to, but it loads all of Logfire with the first model class.
os.environ.setdefault("PYDANTIC_DISABLE_PLUGINS", "logfire-plugin")

from api.app import create_app  # noqa: E402

app = create_app()
