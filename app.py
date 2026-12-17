"""Vercel and local uvicorn entrypoint for the Diversified FastAPI backend.

``vercel.json`` points the backend service at ``app:app``.
"""

from api.app import create_app

app = create_app()
