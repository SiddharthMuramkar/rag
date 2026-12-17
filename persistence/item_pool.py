"""Relational persistence for the pre-test item_pool table (§8, §10)."""

from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from pydantic import TypeAdapter

from core.domain import Item, ItemId, ObjectiveId
from persistence.db import Database

_ITEM_ADAPTER: TypeAdapter[Item] = TypeAdapter(Item)

_ITEM_UPSERT_SQL = """
INSERT INTO item_pool (
    item_id, item_type, objective_id, concept_ids_json,
    payload_json, reviewed, active, created_at, updated_at
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (item_id) DO UPDATE SET
    item_type = excluded.item_type,
    objective_id = excluded.objective_id,
    concept_ids_json = excluded.concept_ids_json,
    payload_json = excluded.payload_json,
    reviewed = excluded.reviewed,
    active = excluded.active,
    updated_at = excluded.updated_at
"""


def _row_to_item(row: dict[str, Any]) -> Item:
    payload = json.loads(str(row["payload_json"]))
    payload["reviewed"] = bool(int(row["reviewed"]))
    payload["active"] = bool(int(row["active"]))
    return _ITEM_ADAPTER.validate_python(payload)


def _item_params(item: Item, now_iso: str) -> tuple[Any, ...]:
    return (
        item.item_id,
        item.item_type,
        item.objective_id,
        json.dumps(item.concept_ids),
        item.model_dump_json(),
        1 if item.reviewed else 0,
        1 if item.active else 0,
        now_iso,
        now_iso,
    )


class ItemPoolRepository:
    """SQL repository for pre-test assessment items stored in item_pool."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def seed_item_pool(self, items: Sequence[Item]) -> int:
        """Idempotently seed baseline items without clobbering maintainer edits from /dev/items."""
        now_iso = datetime.now(UTC).isoformat()
        inserted = 0
        with self._db.transaction() as conn:
            existing_ids = {str(row["item_id"]) for row in conn.fetch_all("SELECT item_id FROM item_pool")}
            for item in items:
                if item.item_id in existing_ids:
                    continue
                conn.execute(
                    "INSERT INTO item_pool (item_id, item_type, objective_id, concept_ids_json, "
                    "payload_json, reviewed, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    _item_params(item, now_iso),
                )
                existing_ids.add(item.item_id)
                inserted += 1
        return inserted

    def upsert_pool_item(self, item: Item) -> Item:
        """Insert or update an Item inside item_pool (used by generator and /dev/items edits)."""
        now_iso = datetime.now(UTC).isoformat()
        with self._db.transaction() as conn:
            conn.execute(_ITEM_UPSERT_SQL, _item_params(item, now_iso))
        return item

    def get_pool_item(self, item_id: ItemId) -> Item | None:
        with self._db.transaction() as conn:
            row = conn.fetch_one("SELECT payload_json, reviewed, active FROM item_pool WHERE item_id = ?", (item_id,))
        return _row_to_item(row) if row is not None else None

    def list_pool_items(
        self,
        *,
        objective_ids: Sequence[ObjectiveId] | None = None,
        reviewed: bool | None = None,
        active: bool | None = None,
    ) -> list[Item]:
        clauses: list[str] = []
        params: list[Any] = []
        if objective_ids is not None:
            if not objective_ids:
                return []
            clauses.append(f"objective_id IN ({', '.join('?' for _ in objective_ids)})")
            params.extend(objective_ids)
        if reviewed is not None:
            clauses.append("reviewed = ?")
            params.append(1 if reviewed else 0)
        if active is not None:
            clauses.append("active = ?")
            params.append(1 if active else 0)
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT payload_json, reviewed, active FROM item_pool{where} ORDER BY objective_id ASC, item_id ASC"
        with self._db.transaction() as conn:
            rows = conn.fetch_all(sql, params)
        return [_row_to_item(row) for row in rows]
