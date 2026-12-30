import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Small SQLite-backed store for contact messages.
 * Uses Node's built-in sqlite module (Node >= 22.13), so there are no
 * native build steps or npm dependencies.
 */
export function createMessageStore(dbPath) {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages (created_at DESC);"
  );

  const insertStatement = db.prepare(`
    INSERT INTO messages (name, email, subject, message)
    VALUES (?, ?, ?, ?)
  `);
  const getStatement = db.prepare(`
    SELECT id, name, email, subject, message, status, created_at
    FROM messages
    WHERE id = ?
  `);
  const listStatement = db.prepare(`
    SELECT id, name, email, subject, message, status, created_at
    FROM messages
    ORDER BY id DESC
    LIMIT ?
  `);
  const countStatement = db.prepare("SELECT COUNT(*) AS count FROM messages");
  const pingStatement = db.prepare("SELECT 1 AS ok");

  return {
    createMessage({ name, email, subject, message }) {
      const result = insertStatement.run(name, email, subject, message);
      return getStatement.get(Number(result.lastInsertRowid));
    },

    listMessages(limit = 20) {
      return listStatement.all(limit);
    },

    countMessages() {
      return Number(countStatement.get().count);
    },

    ping() {
      return Boolean(pingStatement.get().ok);
    },

    close() {
      db.close();
    },
  };
}
