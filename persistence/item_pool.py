"""Relational persistence for the pre-test item_pool table (§8, §10)."""

from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from pydantic import TypeAdapter

from core.domain import FormGroup, Item, ItemId, ItemProvenance, ObjectiveId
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
        """Idempotently upsert baseline seed items while preserving maintainer reviewed/active flags."""
        now_iso = datetime.now(UTC).isoformat()
        written = 0
        with self._db.transaction() as conn:
            existing_rows = {
                str(row["item_id"]): (
                    str(row["item_type"]),
                    str(row["objective_id"]),
                    str(row["concept_ids_json"]),
                    str(row["payload_json"]),
                    bool(int(row["reviewed"])),
                    bool(int(row["active"])),
                )
                for row in conn.fetch_all(
                    "SELECT item_id, item_type, objective_id, concept_ids_json, payload_json, reviewed, active "
                    "FROM item_pool"
                )
            }
            for item in items:
                existing = existing_rows.get(item.item_id)
                if existing is None:
                    conn.execute(
                        "INSERT INTO item_pool (item_id, item_type, objective_id, concept_ids_json, "
                        "payload_json, reviewed, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        _item_params(item, now_iso),
                    )
                    existing_rows[item.item_id] = (
                        item.item_type,
                        item.objective_id,
                        json.dumps(item.concept_ids),
                        item.model_dump_json(),
                        item.reviewed,
                        item.active,
                    )
                    written += 1
                    continue

                old_type, old_obj, old_concepts, old_payload, old_reviewed, old_active = existing
                merged = item.model_copy(update={"reviewed": old_reviewed, "active": old_active})
                new_concepts = json.dumps(merged.concept_ids)
                new_payload = merged.model_dump_json()
                if (
                    old_type == merged.item_type
                    and old_obj == merged.objective_id
                    and old_concepts == new_concepts
                    and old_payload == new_payload
                ):
                    continue
                conn.execute(
                    "UPDATE item_pool SET item_type = ?, objective_id = ?, concept_ids_json = ?, "
                    "payload_json = ?, updated_at = ? WHERE item_id = ?",
                    (merged.item_type, merged.objective_id, new_concepts, new_payload, now_iso, merged.item_id),
                )
                existing_rows[item.item_id] = (
                    merged.item_type,
                    merged.objective_id,
                    new_concepts,
                    new_payload,
                    old_reviewed,
                    old_active,
                )
                written += 1
        return written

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
        provenance: ItemProvenance | None = None,
        form_group: FormGroup | None = None,
        exhibit_ready: bool | None = None,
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
        items = [_row_to_item(row) for row in rows]
        if provenance is not None:
            items = [it for it in items if it.provenance == provenance]
        if form_group is not None:
            items = [it for it in items if it.form_group == form_group]
        if exhibit_ready is not None:
            items = [it for it in items if it.exhibit_ready is exhibit_ready]
        return items
