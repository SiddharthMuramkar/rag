"""Vercel entrypoint for the private ``backend`` service: the ragbot FastAPI app.

``vercel.json`` points the backend service at ``app:app``. Vercel loads the
module-level ``app`` below. Settings come from the Vercel project environment.
``app_from_env`` also reads a local ``.env`` when one exists; the deploy never
includes ``.env``, so that only happens in local development.
"""

from ragbot.server import app_from_env

app = app_from_env()
