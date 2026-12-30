import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { timingSafeEqual } from "node:crypto";
import { createMessageStore } from "./db.mjs";

const MAX_BODY_BYTES = 16 * 1024;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_SUBJECTS = new Set([
  "Internship opportunity",
  "Research collaboration",
  "Project inquiry",
  "Hackathon or team",
  "General hello",
]);

const PUBLIC_FILES = new Set([
  "/index.html",
  "/about.html",
  "/services.html",
  "/projects.html",
  "/contactme.html",
  "/robots.txt",
  "/sitemap.xml",
]);

const PUBLIC_DIRS = ["/css/", "/js/", "/photos/", "/assets/"];

const MIME_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".txt", "text/plain; charset=utf-8"],
  [".xml", "application/xml; charset=utf-8"],
  [".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
]);

const BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Resource-Policy": "same-origin",
};

const HTML_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data:",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "script-src 'self'",
  "connect-src 'self'",
].join("; ");

function applyBaseHeaders(res) {
  for (const [name, value] of Object.entries(BASE_HEADERS)) {
    res.setHeader(name, value);
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  applyBaseHeaders(res);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", Buffer.byteLength(body));
  for (const [name, value] of Object.entries(extraHeaders)) {
    res.setHeader(name, value);
  }
  res.writeHead(status);
  res.end(body);
}

function sendText(res, status, text, extraHeaders = {}) {
  const body = Buffer.from(text, "utf8");
  applyBaseHeaders(res);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", String(body.length));
  for (const [name, value] of Object.entries(extraHeaders)) {
    res.setHeader(name, value);
  }
  res.writeHead(status);
  res.end(body);
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolvePromise, rejectPromise) => {
    let total = 0;
    let tooLarge = false;
    const chunks = [];

    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });

    req.on("end", () => {
      if (tooLarge) {
        rejectPromise(Object.assign(new Error("Payload too large"), { code: "TOO_LARGE" }));
        return;
      }

      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        rejectPromise(Object.assign(new Error("Empty body"), { code: "INVALID_JSON" }));
        return;
      }

      try {
        resolvePromise(JSON.parse(raw));
      } catch {
        rejectPromise(Object.assign(new Error("Invalid JSON"), { code: "INVALID_JSON" }));
      }
    });

    req.on("error", rejectPromise);
  });
}

export function createRateLimiter({ windowMs, max }) {
  const buckets = new Map();

  return {
    check(key, now = Date.now()) {
      if (buckets.size > 1000) {
        for (const [bucketKey, bucket] of buckets) {
          if (now >= bucket.resetAt) buckets.delete(bucketKey);
        }
      }

      let bucket = buckets.get(key);
      if (!bucket || now >= bucket.resetAt) {
        bucket = { count: 0, resetAt: now + windowMs };
        buckets.set(key, bucket);
      }

      if (bucket.count >= max) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        };
      }

      bucket.count += 1;
      return { allowed: true, remaining: max - bucket.count };
    },
  };
}

function asString(value) {
  return typeof value === "string" ? value : "";
}

function validateContact(payload) {
  const errors = {};

  const name = asString(payload.name).trim().replace(/\s+/g, " ");
  if (!name) {
    errors.name = "Please enter your name.";
  } else if (name.length < 2) {
    errors.name = "Name must be at least 2 characters.";
  } else if (name.length > 80) {
    errors.name = "Name must be 80 characters or fewer.";
  }

  const email = asString(payload.email).trim();
  if (!email) {
    errors.email = "Please enter your email address.";
  } else if (email.length > 254) {
    errors.email = "Email address must be 254 characters or fewer.";
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = "Please enter a valid email address.";
  }

  const subject = asString(payload.subject).trim();
  if (!subject) {
    errors.subject = "Please choose a topic.";
  } else if (!ALLOWED_SUBJECTS.has(subject)) {
    errors.subject = "Please choose a valid topic.";
  }

  const message = asString(payload.message).replace(/\u0000/g, "").trim();
  if (!message) {
    errors.message = "Please write a message.";
  } else if (message.length < 10) {
    errors.message = "Message must be at least 10 characters.";
  } else if (message.length > 2000) {
    errors.message = "Message must be 2000 characters or fewer.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    value: { name, email, subject, message },
  };
}

function getClientIp(req, trustProxy) {
  if (trustProxy) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.trim()) {
      return forwarded.split(",")[0].trim();
    }
  }
  return req.socket.remoteAddress || "unknown";
}

function isAuthorized(req, adminToken) {
  const header = req.headers.authorization;
  if (typeof header !== "string" || !header.startsWith("Bearer ")) {
    return false;
  }
  const provided = Buffer.from(header.slice("Bearer ".length), "utf8");
  const expected = Buffer.from(adminToken, "utf8");
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

/**
 * Create the portfolio HTTP server.
 *
 * Options:
 *   rootDir        - directory containing the static portfolio files
 *   dbPath         - SQLite database path (or ":memory:")
 *   adminToken     - bearer token for GET /api/messages; empty disables admin API
 *   allowedOrigins - additional browser origins allowed by CORS
 *   trustProxy     - use the first X-Forwarded-For address for rate limiting
 *   rateLimit      - { windowMs, max } for POST /api/contact per IP
 */
export function createPortfolioServer(options = {}) {
  const rootDir = resolve(options.rootDir || resolve(import.meta.dirname, ".."));
  const dbPath = options.dbPath || resolve(rootDir, "data/portfolio.db");
  const adminToken = String(options.adminToken || "");
  const trustProxy = Boolean(options.trustProxy);
  const rateLimit = {
    windowMs: options.rateLimit?.windowMs ?? 15 * 60 * 1000,
    max: options.rateLimit?.max ?? 5,
  };
  const allowedOrigins = new Set(
    (options.allowedOrigins || []).map((origin) => String(origin).trim()).filter(Boolean)
  );

  const store = createMessageStore(dbPath);
  const limiter = createRateLimiter(rateLimit);
  const rootPrefix = rootDir.endsWith(sep) ? rootDir : rootDir + sep;

  function applyCors(req, res) {
    const origin = req.headers.origin;
    if (!origin) return true;

    const host = req.headers.host || "";
    const sameOrigin = origin === `http://${host}` || origin === `https://${host}`;

    if (sameOrigin || allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      return true;
    }
    return false;
  }

  async function serveStatic(req, res, url) {
    const method = req.method || "GET";
    if (method !== "GET" && method !== "HEAD") {
      sendText(res, 405, "Method not allowed.", { Allow: "GET, HEAD" });
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      sendText(res, 400, "Bad request.");
      return;
    }

    if (pathname === "/") pathname = "/index.html";

    const segments = pathname.split("/");
    const hasUnsafeSegment = segments.some(
      (segment) => segment === ".." || segment.startsWith(".")
    );
    if (
      pathname.includes("\0") ||
      pathname.includes("\\") ||
      hasUnsafeSegment
    ) {
      sendText(res, 404, "Not found.");
      return;
    }

    const isAllowed =
      PUBLIC_FILES.has(pathname) ||
      PUBLIC_DIRS.some((prefix) => pathname.startsWith(prefix));
    if (!isAllowed) {
      sendText(res, 404, "Not found.");
      return;
    }

    const filePath = resolve(rootDir, "." + pathname);
    if (!filePath.startsWith(rootPrefix)) {
      sendText(res, 404, "Not found.");
      return;
    }

    let fileInfo;
    try {
      fileInfo = await stat(filePath);
    } catch {
      sendText(res, 404, "Not found.");
      return;
    }
    if (!fileInfo.isFile()) {
      sendText(res, 404, "Not found.");
      return;
    }

    const ext = extname(pathname).toLowerCase();
    const contentType = MIME_TYPES.get(ext) || "application/octet-stream";
    const etag = `W/"${fileInfo.size.toString(16)}-${Math.floor(fileInfo.mtimeMs).toString(16)}"`;

    applyBaseHeaders(res);
    res.setHeader("ETag", etag);
    res.setHeader(
      "Cache-Control",
      ext === ".html"
        ? "no-cache"
        : ext === ".css" || ext === ".js"
          ? "public, max-age=300"
          : "public, max-age=86400"
    );
    if (ext === ".html") {
      res.setHeader("Content-Security-Policy", HTML_CSP);
    }

    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304);
      res.end();
      return;
    }

    let data;
    try {
      data = await readFile(filePath);
    } catch {
      sendText(res, 500, "Unable to read file.");
      return;
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(data.length));
    res.writeHead(200);
    if (method === "HEAD") {
      res.end();
      return;
    }
    res.end(data);
  }

  async function handleContact(req, res, method) {
    if (method !== "POST") {
      sendJson(
        res,
        405,
        { ok: false, message: "Use POST for this endpoint." },
        { Allow: "POST, OPTIONS" }
      );
      return;
    }

    const contentType = String(req.headers["content-type"] || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      sendJson(res, 415, {
        ok: false,
        message: "Content-Type must be application/json.",
      });
      return;
    }

    let payload;
    try {
      payload = await readJsonBody(req, MAX_BODY_BYTES);
    } catch (error) {
      if (error.code === "TOO_LARGE") {
        sendJson(res, 413, {
          ok: false,
          message: "Message is too large. Please keep it under 2000 characters.",
        });
      } else {
        sendJson(res, 400, {
          ok: false,
          message: "Request body must be valid JSON.",
        });
      }
      return;
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      sendJson(res, 400, {
        ok: false,
        message: "Request body must be a JSON object.",
      });
      return;
    }

    const limit = limiter.check(getClientIp(req, trustProxy));
    if (!limit.allowed) {
      sendJson(
        res,
        429,
        {
          ok: false,
          message:
            "Too many messages sent from this connection. Please try again in a little while.",
        },
        { "Retry-After": String(limit.retryAfterSeconds) }
      );
      return;
    }

    // Honeypot field: silently accept without storing.
    if (asString(payload.website).trim().length > 0) {
      sendJson(res, 201, {
        ok: true,
        message: "Thanks! Your message has been received.",
      });
      return;
    }

    const validation = validateContact(payload);
    if (!validation.valid) {
      sendJson(res, 422, {
        ok: false,
        message: "Please fix the highlighted fields and try again.",
        errors: validation.errors,
      });
      return;
    }

    let saved;
    try {
      saved = store.createMessage(validation.value);
    } catch (error) {
      console.error("[server] Failed to store contact message:", error);
      sendJson(res, 500, {
        ok: false,
        message: "Your message could not be saved right now. Please try again later.",
      });
      return;
    }

    sendJson(res, 201, {
      ok: true,
      message: "Thanks! Your message has been received.",
      id: Number(saved.id),
    });
  }

  function handleListMessages(req, res, method, url) {
    if (method !== "GET") {
      sendJson(
        res,
        405,
        { ok: false, message: "Use GET for this endpoint." },
        { Allow: "GET, OPTIONS" }
      );
      return;
    }

    if (!adminToken) {
      sendJson(res, 503, {
        ok: false,
        message: "Admin API is disabled. Set ADMIN_TOKEN on the server to enable it.",
      });
      return;
    }

    if (!isAuthorized(req, adminToken)) {
      sendJson(
        res,
        401,
        { ok: false, message: "Unauthorized." },
        { "WWW-Authenticate": "Bearer" }
      );
      return;
    }

    const rawLimit = Number.parseInt(url.searchParams.get("limit") || "20", 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(100, Math.max(1, rawLimit))
      : 20;

    try {
      const messages = store.listMessages(limit);
      sendJson(res, 200, {
        ok: true,
        total: store.countMessages(),
        limit,
        messages,
      });
    } catch (error) {
      console.error("[server] Failed to read contact messages:", error);
      sendJson(res, 500, {
        ok: false,
        message: "Unable to read messages right now.",
      });
    }
  }

  async function handleApi(req, res, method, url) {
    const originAllowed = applyCors(req, res);
    if (!originAllowed) {
      sendJson(res, 403, { ok: false, message: "Origin not allowed." });
      return;
    }

    if (method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Max-Age", "600");
      applyBaseHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    if (url.pathname === "/api/health") {
      if (method !== "GET") {
        sendJson(
          res,
          405,
          { ok: false, message: "Use GET for this endpoint." },
          { Allow: "GET, OPTIONS" }
        );
        return;
      }
      try {
        store.ping();
        sendJson(res, 200, { ok: true, status: "ok", database: "connected" });
      } catch (error) {
        console.error("[server] Database health check failed:", error);
        sendJson(res, 503, { ok: false, status: "error", database: "unavailable" });
      }
      return;
    }

    if (url.pathname === "/api/contact") {
      await handleContact(req, res, method);
      return;
    }

    if (url.pathname === "/api/messages") {
      handleListMessages(req, res, method, url);
      return;
    }

    sendJson(res, 404, { ok: false, message: "API route not found." });
  }

  const server = http.createServer((req, res) => {
    let url;
    try {
      url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    } catch {
      sendText(res, 400, "Bad request.");
      return;
    }

    const requestPromise = url.pathname.startsWith("/api/")
      ? handleApi(req, res, req.method || "GET", url)
      : serveStatic(req, res, url);

    requestPromise.catch((error) => {
      console.error("[server] Unhandled request error:", error);
      if (!res.headersSent) {
        sendJson(res, 500, {
          ok: false,
          message: "Unexpected server error. Please try again later.",
        });
      } else {
        res.end();
      }
    });
  });

  function listen(port, host = "127.0.0.1") {
    return new Promise((resolvePromise, rejectPromise) => {
      const onError = (error) => {
        server.off("listening", onListening);
        rejectPromise(error);
      };
      const onListening = () => {
        server.off("error", onError);
        resolvePromise(server.address());
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(port, host);
    });
  }

  async function close() {
    await new Promise((resolvePromise) => {
      if (!server.listening) {
        resolvePromise();
        return;
      }
      server.close(() => resolvePromise());
      if (typeof server.closeIdleConnections === "function") {
        server.closeIdleConnections();
      }
    });
    store.close();
  }

  return { server, store, listen, close };
}
