import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createMessageStore } from "../server/db.mjs";

const rootDir = resolve(import.meta.dirname, "..");
const envFile = resolve(rootDir, ".env");

if (existsSync(envFile) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envFile);
}

const dbPath = resolve(rootDir, process.env.DATABASE_PATH || "data/portfolio.db");

if (!existsSync(dbPath)) {
  console.error(`No database found at ${dbPath}`);
  console.error("Start the server and receive a message first.");
  process.exit(1);
}

const limitArgIndex = process.argv.indexOf("--limit");
let limit = 20;
if (limitArgIndex !== -1 && process.argv[limitArgIndex + 1]) {
  const parsed = Number.parseInt(process.argv[limitArgIndex + 1], 10);
  if (Number.isFinite(parsed) && parsed > 0) limit = Math.min(parsed, 100);
}

const store = createMessageStore(dbPath);

try {
  const total = store.countMessages();
  const messages = store.listMessages(limit);

  console.log(`Messages: ${messages.length} shown of ${total} total (newest first)\n`);

  if (messages.length === 0) {
    console.log("No messages yet.");
  }

  for (const msg of messages) {
    console.log(
      `#${msg.id} · ${msg.created_at} · status: ${msg.status}\nFrom: ${msg.name} <${msg.email}>\nSubject: ${msg.subject}\n\n${msg.message}\n${"-".repeat(64)}\n`
    );
  }
} finally {
  store.close();
}
