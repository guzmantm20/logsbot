import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { LogInput, LogRow } from "./types.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  userid TEXT NOT NULL,
  service TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('consult','sell')),
  send TEXT NOT NULL CHECK (send IN ('request','response')),
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now', '-5 hours'))
);

CREATE INDEX IF NOT EXISTS idx_logs_userid ON logs(userid);
CREATE INDEX IF NOT EXISTS idx_logs_service_type ON logs(service, type);
CREATE INDEX IF NOT EXISTS idx_logs_created_at ON logs(created_at);
`;

export interface LogDatabase {
  insert(input: LogInput): number;
  listRange(from: string | null, to: string | null): LogRow[];
  close(): void;
}

function nextDay(date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

export function openDatabase(dbPath: string): LogDatabase {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.exec(SCHEMA);

  // created_at se guarda en hora de Colombia (America/Bogota, UTC-5 fijo).
  const insertStatement = db.prepare(
    "INSERT INTO logs (userid, service, type, send, body, created_at) VALUES (?, ?, ?, ?, ?, datetime('now', '-5 hours'))",
  );

  const selectColumns = "SELECT id, userid, service, type, send, body, created_at FROM logs";
  const orderBy = " ORDER BY created_at ASC, id ASC";
  const fromAndToStatement = db.prepare(
    `${selectColumns} WHERE created_at >= ? AND created_at < ?${orderBy}`,
  );
  const fromStatement = db.prepare(`${selectColumns} WHERE created_at >= ?${orderBy}`);
  const toStatement = db.prepare(`${selectColumns} WHERE created_at < ?${orderBy}`);

  return {
    insert(input: LogInput): number {
      const result = insertStatement.run(input.userid, input.service, input.type, input.send, input.body);
      return Number(result.lastInsertRowid);
    },
    listRange(from: string | null, to: string | null): LogRow[] {
      if (from !== null && to !== null) {
        return fromAndToStatement.all(from, `${nextDay(to)} 00:00:00`) as LogRow[];
      }
      if (from !== null) {
        return fromStatement.all(`${from} 00:00:00`) as LogRow[];
      }
      if (to !== null) {
        return toStatement.all(`${nextDay(to)} 00:00:00`) as LogRow[];
      }
      return [];
    },
    close(): void {
      db.close();
    },
  };
}
