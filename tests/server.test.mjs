import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createPortfolioServer, createRateLimiter } from "../server/app.mjs";
import { createMessageStore } from "../server/db.mjs";

const rootDir = resolve(import.meta.dirname, "..");
const ADMIN_TOKEN = "test-admin-token-0123456789abcdef";

async function startServer(overrides = {}) {
  const app = createPortfolioServer({
    rootDir,
    dbPath: ":memory:",
    adminToken: ADMIN_TOKEN,
    ...overrides,
  });
  const address = await app.listen(0, "127.0.0.1");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { app, baseUrl };
}

function validMessage(overrides = {}) {
  return {
    name: "Recruiter Person",
    email: "recruiter@example.com",
    subject: "Internship opportunity",
    message: "Hi Divyanshu, we would love to talk about a summer internship.",
    website: "",
    ...overrides,
  };
}

async function postContact(baseUrl, payload, headers = {}) {
  return fetch(`${baseUrl}/api/contact`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

test("serves public pages, assets and security headers", async (t) => {
  const { app, baseUrl } = await startServer();
  t.after(() => app.close());

  const home = await fetch(`${baseUrl}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get("content-type"), /^text\/html/);
  assert.match(home.headers.get("content-security-policy"), /default-src 'self'/);
  assert.equal(home.headers.get("x-content-type-options"), "nosniff");
  assert.equal(home.headers.get("x-frame-options"), "DENY");
  const html = await home.text();
  assert.match(html, /Divyanshu Chede/);
  assert.match(html, /Open to Work/);

  const page = await fetch(`${baseUrl}/contactme.html`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /id="contact-form"/);

  const css = await fetch(`${baseUrl}/css/style.css`);
  assert.equal(css.status, 200);
  assert.match(css.headers.get("content-type"), /^text\/css/);

  const js = await fetch(`${baseUrl}/js/main.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get("content-type"), /^text\/javascript/);

  const avatar = await fetch(`${baseUrl}/photos/hiwithlap.png`);
  assert.equal(avatar.status, 200);
  assert.equal(avatar.headers.get("content-type"), "image/png");

  const resume = await fetch(`${baseUrl}/assets/Divyanshu_Chede_Resume.docx`);
  assert.equal(resume.status, 200);
  assert.match(resume.headers.get("content-type"), /wordprocessingml\.document/);

  const head = await fetch(`${baseUrl}/index.html`, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");

  const etag = home.headers.get("etag");
  assert.ok(etag);
  const cached = await fetch(`${baseUrl}/`, { headers: { "If-None-Match": etag } });
  assert.equal(cached.status, 304);
});

test("does not expose repository internals or allow traversal", async (t) => {
  const { app, baseUrl } = await startServer();
  t.after(() => app.close());

  const blockedPaths = [
    "/package.json",
    "/README.md",
    "/server/app.mjs",
    "/tests/server.test.mjs",
    "/.env",
    "/.env.example",
    "/.git/config",
    "/data/portfolio.db",
    "/scripts/messages.mjs",
    "/Dockerfile",
    "/%2e%2e%2fpackage.json",
    "/css/%2e%2e/server/app.mjs",
  ];

  for (const path of blockedPaths) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 404, `${path} should be blocked`);
  }

  const postStatic = await fetch(`${baseUrl}/index.html`, { method: "POST" });
  assert.equal(postStatic.status, 405);
  assert.equal(postStatic.headers.get("allow"), "GET, HEAD");
});

test("health endpoint reports database connectivity", async (t) => {
  const { app, baseUrl } = await startServer();
  t.after(() => app.close());

  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {
    ok: true,
    status: "ok",
    database: "connected",
  });

  const wrongMethod = await fetch(`${baseUrl}/api/health`, { method: "POST" });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "GET, OPTIONS");

  const missing = await fetch(`${baseUrl}/api/nope`);
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).ok, false);
});

test("stores valid contact messages and lists them via admin API", async (t) => {
  const { app, baseUrl } = await startServer();
  t.after(() => app.close());

  const first = await postContact(
    baseUrl,
    validMessage({ name: "  Ada   Lovelace ", email: " ada@example.com " })
  );
  assert.equal(first.status, 201);
  const firstBody = await first.json();
  assert.equal(firstBody.ok, true);
  assert.equal(typeof firstBody.id, "number");

  const second = await postContact(
    baseUrl,
    validMessage({
      name: "Second Person",
      email: "second@example.com",
      subject: "Research collaboration",
      message: "Would you like to collaborate on an applied AI research project?",
    })
  );
  assert.equal(second.status, 201);

  assert.equal(app.store.countMessages(), 2);

  const unauthorized = await fetch(`${baseUrl}/api/messages`);
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get("www-authenticate"), "Bearer");

  const wrongToken = await fetch(`${baseUrl}/api/messages`, {
    headers: { Authorization: "Bearer wrong-token" },
  });
  assert.equal(wrongToken.status, 401);

  const list = await fetch(`${baseUrl}/api/messages?limit=1`, {
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
  });
  assert.equal(list.status, 200);
  const body = await list.json();
  assert.equal(body.ok, true);
  assert.equal(body.total, 2);
  assert.equal(body.limit, 1);
  assert.equal(body.messages.length, 1);
  assert.equal(body.messages[0].name, "Second Person");
  assert.equal(body.messages[0].status, "new");

  const all = await fetch(`${baseUrl}/api/messages?limit=500`, {
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
  });
  const allBody = await all.json();
  assert.equal(allBody.limit, 100);
  assert.equal(allBody.messages.length, 2);
  assert.equal(allBody.messages[1].name, "Ada Lovelace");
  assert.equal(allBody.messages[1].email, "ada@example.com");
  assert.equal(allBody.messages[1].subject, "Internship opportunity");

  const wrongMethod = await fetch(`${baseUrl}/api/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
  });
  assert.equal(wrongMethod.status, 405);
});

test("disables admin API when ADMIN_TOKEN is not configured", async (t) => {
  const { app, baseUrl } = await startServer({ adminToken: "" });
  t.after(() => app.close());

  const response = await fetch(`${baseUrl}/api/messages`, {
    headers: { Authorization: "Bearer anything" },
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).ok, false);
});

test("rejects invalid contact submissions without storing them", async (t) => {
  const { app, baseUrl } = await startServer({ rateLimit: { windowMs: 60000, max: 100 } });
  t.after(() => app.close());

  const empty = await postContact(baseUrl, {});
  assert.equal(empty.status, 422);
  const emptyBody = await empty.json();
  assert.equal(emptyBody.ok, false);
  assert.deepEqual(Object.keys(emptyBody.errors).sort(), [
    "email",
    "message",
    "name",
    "subject",
  ]);

  const invalid = await postContact(
    baseUrl,
    validMessage({
      name: "A",
      email: "not-an-email",
      subject: "Something else",
      message: "too short",
    })
  );
  assert.equal(invalid.status, 422);
  const invalidBody = await invalid.json();
  assert.match(invalidBody.errors.name, /at least 2/);
  assert.match(invalidBody.errors.email, /valid email/);
  assert.match(invalidBody.errors.subject, /valid topic/);
  assert.match(invalidBody.errors.message, /at least 10/);

  const longMessage = await postContact(
    baseUrl,
    validMessage({ message: "x".repeat(2001) })
  );
  assert.equal(longMessage.status, 422);
  assert.match((await longMessage.json()).errors.message, /2000 characters or fewer/);

  assert.equal(app.store.countMessages(), 0);

  const wrongType = await fetch(`${baseUrl}/api/contact`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify(validMessage()),
  });
  assert.equal(wrongType.status, 415);

  const malformed = await postContact(baseUrl, "{not json");
  assert.equal(malformed.status, 400);

  const arrayBody = await postContact(baseUrl, "[]");
  assert.equal(arrayBody.status, 400);

  const oversized = await postContact(
    baseUrl,
    validMessage({ message: "x".repeat(17 * 1024) })
  );
  assert.equal(oversized.status, 413);

  const wrongMethod = await fetch(`${baseUrl}/api/contact`);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "POST, OPTIONS");
  assert.equal(app.store.countMessages(), 0);
});

test("honeypot submissions are accepted but silently discarded", async (t) => {
  const { app, baseUrl } = await startServer();
  t.after(() => app.close());

  const response = await postContact(baseUrl, validMessage({ website: "https://spam.test" }));
  assert.equal(response.status, 201);
  assert.equal((await response.json()).ok, true);
  assert.equal(app.store.countMessages(), 0);
});

test("rate limits contact submissions per client", async (t) => {
  const { app, baseUrl } = await startServer({
    rateLimit: { windowMs: 60000, max: 2 },
  });
  t.after(() => app.close());

  const first = await postContact(baseUrl, validMessage());
  assert.equal(first.status, 201);
  const second = await postContact(baseUrl, validMessage({ name: "Second Sender" }));
  assert.equal(second.status, 201);

  const third = await postContact(baseUrl, validMessage({ name: "Third Sender" }));
  assert.equal(third.status, 429);
  const body = await third.json();
  assert.equal(body.ok, false);
  assert.match(body.message, /Too many messages/);
  assert.ok(Number(third.headers.get("retry-after")) > 0);
  assert.equal(app.store.countMessages(), 2);
});

test("rate limiter resets after its window and supports trusted proxies", async () => {
  const limiter = createRateLimiter({ windowMs: 1000, max: 2 });
  assert.equal(limiter.check("ip", 0).allowed, true);
  assert.equal(limiter.check("ip", 100).allowed, true);
  assert.equal(limiter.check("ip", 200).allowed, false);
  assert.equal(limiter.check("ip", 1201).allowed, true);

  const { app, baseUrl } = await startServer({
    trustProxy: true,
    rateLimit: { windowMs: 60000, max: 1 },
  });
  try {
    const first = await postContact(baseUrl, validMessage(), {
      "X-Forwarded-For": "203.0.113.1, 10.0.0.1",
    });
    assert.equal(first.status, 201);

    const sameClient = await postContact(baseUrl, validMessage(), {
      "X-Forwarded-For": "203.0.113.1, 10.0.0.2",
    });
    assert.equal(sameClient.status, 429);

    const otherClient = await postContact(baseUrl, validMessage(), {
      "X-Forwarded-For": "203.0.113.2",
    });
    assert.equal(otherClient.status, 201);
  } finally {
    await app.close();
  }
});

test("handles CORS for configured origins only", async (t) => {
  const { app, baseUrl } = await startServer({
    allowedOrigins: ["https://divyanshuchede71-hash.github.io"],
  });
  t.after(() => app.close());

  const preflight = await fetch(`${baseUrl}/api/contact`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://divyanshuchede71-hash.github.io",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("access-control-allow-origin"),
    "https://divyanshuchede71-hash.github.io"
  );
  assert.match(preflight.headers.get("access-control-allow-methods"), /POST/);
  assert.match(preflight.headers.get("access-control-allow-headers"), /Content-Type/);
  assert.equal(preflight.headers.get("vary"), "Origin");

  const allowedPost = await postContact(baseUrl, validMessage(), {
    Origin: "https://divyanshuchede71-hash.github.io",
  });
  assert.equal(allowedPost.status, 201);
  assert.equal(
    allowedPost.headers.get("access-control-allow-origin"),
    "https://divyanshuchede71-hash.github.io"
  );

  const sameOriginPost = await postContact(baseUrl, validMessage(), {
    Origin: baseUrl,
  });
  assert.equal(sameOriginPost.status, 201);
  assert.equal(sameOriginPost.headers.get("access-control-allow-origin"), baseUrl);

  const blocked = await postContact(baseUrl, validMessage(), {
    Origin: "https://evil.example",
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
});

test("persists messages in SQLite across server restarts", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "portfolio-test-"));
  const dbPath = join(directory, "portfolio.db");
  t.after(() => rm(directory, { recursive: true, force: true }));

  const firstServer = await startServer({ dbPath, adminToken: "" });
  const response = await postContact(
    firstServer.baseUrl,
    validMessage({ name: "Persistent Person" })
  );
  assert.equal(response.status, 201);
  await firstServer.app.close();

  const store = createMessageStore(dbPath);
  try {
    assert.equal(store.countMessages(), 1);
    assert.equal(store.listMessages(5)[0].name, "Persistent Person");
  } finally {
    store.close();
  }

  const secondServer = await startServer({ dbPath });
  try {
    const list = await fetch(`${secondServer.baseUrl}/api/messages`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    });
    assert.equal(list.status, 200);
    const body = await list.json();
    assert.equal(body.total, 1);
    assert.equal(body.messages[0].name, "Persistent Person");
  } finally {
    await secondServer.app.close();
  }
});
