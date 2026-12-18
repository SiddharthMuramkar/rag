/**
 * Wipes learner-scoped rows from the throwaway e2e SQLite database the backend writes to.
 *
 * Learner tables are discovered from the live schema, not hardcoded: every table with a
 * `user_id` column, plus every table that (transitively) references one by foreign key
 * (e.g. `responses` -> `attempts`). Seeded content tables are never touched; if one is ever
 * discovered as learner-scoped, the reset throws instead of deleting it.
 */
import { existsSync } from "node:fs";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";

import { requireEnv } from "./env";

/** Seeded curriculum/content tables (migrations/*.sql + persistence/seed.py). */
export const CONTENT_TABLES: readonly string[] = [
  "schema_migrations",
  "tracks",
  "modules",
  "sessions",
  "concepts",
  "concept_edges",
  "beats",
  "objectives",
  "item_pool",
];

/** Tables the reset must find; their absence means the path is not a migrated e2e database. */
const REQUIRED_LEARNER_TABLES = ["users", "lesson_progress", "session_completions"];

export interface ResetLearnerResult {
  databasePath: string;
  /** Rows deleted per table, in the order the deletes ran (children before parents). */
  deleted: Record<string, number>;
}

function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

function textColumn(row: Record<string, SQLOutputValue>, key: string): string {
  const value = row[key];
  if (typeof value !== "string") throw new Error(`Expected text column "${key}", got ${String(value)}.`);
  return value;
}

function userTables(db: DatabaseSync): string[] {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all();
  return rows.map((row) => textColumn(row, "name"));
}

function parentTables(db: DatabaseSync, table: string): string[] {
  const rows = db.prepare(`PRAGMA foreign_key_list(${quoteIdent(table)})`).all();
  return rows.map((row) => textColumn(row, "table"));
}

function hasUserIdColumn(db: DatabaseSync, table: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${quoteIdent(table)})`).all();
  return rows.some((row) => textColumn(row, "name") === "user_id");
}

/** Learner-scoped tables in a foreign-key-safe delete order (referencing tables first). */
export function learnerTablesInDeleteOrder(db: DatabaseSync): string[] {
  const tables = userTables(db);
  const parents = new Map(tables.map((table) => [table, parentTables(db, table)]));
  const scoped = new Set(tables.filter((table) => hasUserIdColumn(db, table)));
  let grew = true;
  while (grew) {
    grew = false;
    for (const table of tables) {
      if (!scoped.has(table) && (parents.get(table) ?? []).some((parent) => scoped.has(parent))) {
        scoped.add(table);
        grew = true;
      }
    }
  }

  const content = [...scoped].filter((table) => CONTENT_TABLES.includes(table));
  if (content.length > 0) {
    throw new Error(`Refusing to reset: content tables look learner-scoped: ${content.join(", ")}.`);
  }
  const missing = REQUIRED_LEARNER_TABLES.filter((table) => !scoped.has(table));
  if (missing.length > 0) {
    throw new Error(`Not a migrated Diversified database (missing ${missing.join(", ")}).`);
  }

  const order: string[] = [];
  const remaining = new Set(scoped);
  while (remaining.size > 0) {
    const ready = [...remaining].filter(
      (table) =>
        ![...remaining].some(
          (other) => other !== table && (parents.get(other) ?? []).includes(table),
        ),
    );
    if (ready.length === 0) {
      throw new Error(`Foreign-key cycle among learner tables: ${[...remaining].join(", ")}.`);
    }
    ready.sort();
    for (const table of ready) {
      order.push(table);
      remaining.delete(table);
    }
  }
  return order;
}

/**
 * Deletes every learner-scoped row (all learners) from the e2e database. Content stays seeded,
 * so the running backend keeps serving the curriculum; the next request recreates the user row.
 */
export function resetLearner(
  databasePath: string = requireEnv("PLAYWRIGHT_DATABASE_PATH"),
): ResetLearnerResult {
  if (!existsSync(databasePath)) {
    throw new Error(`e2e database not found at ${databasePath}; is the e2e backend running?`);
  }
  const db = new DatabaseSync(databasePath, { timeout: 5_000, enableForeignKeyConstraints: true });
  try {
    const order = learnerTablesInDeleteOrder(db);
    const deleted: Record<string, number> = {};
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const table of order) {
        deleted[table] = Number(db.prepare(`DELETE FROM ${quoteIdent(table)}`).run().changes);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return { databasePath, deleted };
  } finally {
    db.close();
  }
}
