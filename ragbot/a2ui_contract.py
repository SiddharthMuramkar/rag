"""Shared A2UI constants: protocol version, catalog identity, surface IDs, action names and the asset prefix.

Single definitions. ``web/src/lib/a2ui/schemas.ts`` mirrors these string values by hand.
"""

from __future__ import annotations

from pathlib import Path

from ragbot.config import REPO_ROOT

PROTOCOL_VERSION = "1.0"
BASIC_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
CUSTOM_CATALOG_ID = "https://ragbot.local/a2ui/v1_0/damodaran_catalog.json"
CATALOG_PATH: Path = REPO_ROOT / "catalog" / "damodaran_catalog.json"

SOURCES_SURFACE_ID = "sources-surface"
WIDGETS_SURFACE_ID = "widgets-surface"

ACTION_NAMES = ("ask_scenario_followup", "explain_quiz_item", "inspect_chunk", "apply_module_filter")

BFF_ASSET_PREFIX = "/api/rag/api/assets/"
