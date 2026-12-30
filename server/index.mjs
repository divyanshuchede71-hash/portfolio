import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createPortfolioServer } from "./app.mjs";

const rootDir = resolve(import.meta.dirname, "..");
const envFile = resolve(rootDir, ".env");

if (existsSync(envFile) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envFile);
}

const port = Number.parseInt(process.env.PORT || "3000", 10);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("Invalid PORT. Use a number between 1 and 65535.");
  process.exit(1);
}

const host = process.env.HOST || "127.0.0.1";
const dbPath = resolve(rootDir, process.env.DATABASE_PATH || "data/portfolio.db");
const adminToken = process.env.ADMIN_TOKEN || "";
const trustProxy = ["1", "true", "yes"].includes(
  String(process.env.TRUST_PROXY || "").trim().toLowerCase()
);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (adminToken && adminToken.length < 24) {
  console.warn(
    "Warning: ADMIN_TOKEN is shorter than 24 characters. Use a long random value in production."
  );
}

let app;
try {
  app = createPortfolioServer({
    rootDir,
    dbPath,
    adminToken,
    allowedOrigins,
    trustProxy,
  });
  await app.listen(port, host);
} catch (error) {
  if (app) await app.close().catch(() => {});
  console.error(`Failed to start server: ${error.message}`);
  process.exit(1);
}

console.log(`Portfolio server running at http://${host}:${port}`);
console.log(`Database: ${dbPath}`);
console.log(
  adminToken
    ? "Admin API: enabled at GET /api/messages"
    : "Admin API: disabled (set ADMIN_TOKEN to enable)"
);
if (allowedOrigins.length) {
  console.log(`Allowed CORS origins: ${allowedOrigins.join(", ")}`);
}

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received — closing server...`);
  try {
    await app.close();
    process.exit(0);
  } catch (error) {
    console.error(`Error during shutdown: ${error.message}`);
    process.exit(1);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
