import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { SCHEMA_SQL } from "./sql";
import * as schema from "./schema";

function resolveDbPath(): string {
  const raw = process.env.DATABASE_URL?.trim() || "data/mintwatch.db";
  const file = raw.startsWith("file:") ? raw.slice(5) : raw;
  return path.isAbsolute(file) ? file : path.join(process.cwd(), file);
}

function ensureDedupeIndex(sqlite: { exec(sql: string): unknown }): void {
  const index = "incidents_dedupe_day_uq";
  try {
    sqlite.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS ${index} ON incidents (dedupe_key, (created_at / 86400000));`,
    );
  } catch {
    // One-time repair for databases created before the race fix: exact
    // duplicate key/day rows are redundant, so keep the earliest and retry.
    sqlite.exec(
      `DELETE FROM incidents WHERE rowid NOT IN (SELECT MIN(rowid) FROM incidents GROUP BY dedupe_key, created_at / 86400000);`,
    );
    sqlite.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS ${index} ON incidents (dedupe_key, (created_at / 86400000));`,
    );
  }
}

function open() {
  const file = resolveDbPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(SCHEMA_SQL);
  ensureDedupeIndex(sqlite);
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

type Open = ReturnType<typeof open>;

const globalForDb = globalThis as unknown as { __mintwatchDb?: Open };

export const { sqlite, db } = globalForDb.__mintwatchDb ?? open();
if (process.env.NODE_ENV !== "production") globalForDb.__mintwatchDb = { sqlite, db };

export function ensureSchema(): void {
  sqlite.exec(SCHEMA_SQL);
  ensureDedupeIndex(sqlite);
}

export { schema };
