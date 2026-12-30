# Divyanshu Chede — Portfolio

Personal portfolio of **Divyanshu Chede**, B.Tech Computer Science and Engineering student at Government College of Engineering, Nagpur (Class of 2029, currently in 4th semester).

Live site (static): https://divyanshuchede71-hash.github.io/portfolio/

The project includes a fully responsive five-page portfolio and a small, zero-dependency Node.js backend that stores contact-form messages in SQLite.

## Highlights

- **Pages:** Home, About, Services, Projects and Contact — consistent design, active navigation, responsive layout and keyboard-friendly interactions.
- **Open to Work:** clear availability messaging across the site, with target roles and direct contact options.
- **Real contact form:** client-side and server-side validation, loading and error states, honeypot spam protection, per-IP rate limiting and SQLite persistence.
- **Projects:** seven real projects — including *Kinetic — Motion Lab*, *UdyogMitra* (Metro-Hackathon), *VYOM+* (Team Phantom), *Equii*, *Professional Web Portfolio*, *Interactive Travel Experience Page* and *Automated Python Logic Suite* — with category filters, GitHub and live links, and accessible status updates.
- **Coding profiles:** GitHub, LinkedIn and LeetCode links across the site, plus a Person JSON-LD block on the homepage.
- **Accessibility & UX:** skip link, semantic landmarks, ARIA state on the mobile menu and form fields, reduced-motion support, scroll progress and back-to-top controls.
- **No build step, no runtime dependencies:** plain HTML/CSS/JS on the front end; Node's built-in `node:sqlite` and `node:http` on the back end.

## Requirements

- **Node.js 22.13 or newer** (tested on Node 24). The backend uses the built-in `node:sqlite` module, so there is no `npm install` step and no native build tooling.

## Quick start

```bash
npm start
```

Open http://127.0.0.1:3000. The server serves the portfolio pages, assets and API from the same origin.

For auto-restart during development:

```bash
npm run dev
```

The SQLite database is created automatically at `data/portfolio.db` on first use. Messages sent through the contact form are stored there.

## Contact form backend

### Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Returns `{ ok: true, status: "ok", database: "connected" }`. |
| `POST` | `/api/contact` | Accepts JSON `{ name, email, subject, message, website }`. Returns `201` on success, `422` with field errors for invalid input, `400`/`413`/`415` for bad requests and `429` with `Retry-After` when rate limited. |
| `GET` | `/api/messages?limit=20` | Admin-only list of stored messages (newest first). Requires `Authorization: Bearer <ADMIN_TOKEN>`. Disabled with `503` when `ADMIN_TOKEN` is empty. |

`website` is a honeypot field. Real users never fill it; submissions that do are accepted with `201` but are not stored.

### Configuration

Copy `.env.example` to `.env` and adjust values as needed:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port. |
| `HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` in containers or most hosted environments. |
| `DATABASE_PATH` | `data/portfolio.db` | SQLite file path relative to the project root. |
| `ADMIN_TOKEN` | empty | Bearer token for `GET /api/messages`. Leave empty to disable the admin endpoint. Use a long random value in production. |
| `ALLOWED_ORIGINS` | empty | Comma-separated browser origins allowed to call the API cross-origin (for example `https://divyanshuchede71-hash.github.io`). |
| `TRUST_PROXY` | `0` | Set to `1` behind a reverse proxy (Render, Railway, Nginx, etc.) so rate limiting uses the client IP from `X-Forwarded-For`. |

Generate a token:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Read stored messages from the command line:

```bash
npm run messages
npm run messages -- --limit 50
```

Or through the API:

```bash
curl -H "Authorization: Bearer $ADMIN_TOKEN" "http://127.0.0.1:3000/api/messages?limit=20"
```

### Security and reliability

- Parameterised SQL statements and a single-table SQLite schema.
- Server-side validation mirrors the form rules: name 2–80 characters, valid email up to 254 characters, fixed subject choices, message 10–2000 characters.
- Request body limit of 16 KB; JSON content type required.
- Per-IP rate limit of 5 messages per 15 minutes (configurable via code/options).
- Static file serving is allowlisted to the public pages and `css/`, `js/`, `photos/`, `assets/` directories. Repository files such as `.env`, `server/`, `tests/`, `package.json`, `data/` and `.git/` are never served.
- Security headers on responses (`Content-Security-Policy` on HTML, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`).
- CORS is restricted to same-origin requests and origins listed in `ALLOWED_ORIGINS`.
- Graceful shutdown on `SIGINT`/`SIGTERM` closes the HTTP server and database cleanly.
- Never commit `.env` or `data/*.db*` — both are ignored by git.

## Deployment

### Option A — one service (recommended)

Deploy this repository as a single Node service using the included `Dockerfile` (Render, Railway, Fly.io, a VPS, etc.):

```bash
docker build -t divyanshu-portfolio .
docker run --rm -p 3000:3000 \
  -e HOST=0.0.0.0 \
  -e ADMIN_TOKEN=replace-with-a-long-token \
  -v "$PWD/data:/app/data" \
  divyanshu-portfolio
```

Set `TRUST_PROXY=1` when the platform terminates TLS in front of the app. The contact form uses a same-origin request by default (`js/config.js` has `apiBaseUrl: ""`), so no frontend changes are needed.

### Option B — GitHub Pages + separate backend

The GitHub Actions workflow (`.github/workflows/static.yml`) deploys only the public static files to GitHub Pages.

To make the contact form work in this split setup:

1. Deploy the backend as a Node service and set `HOST=0.0.0.0`, `TRUST_PROXY=1`, `ADMIN_TOKEN`, a persistent volume for `DATABASE_PATH`, and `ALLOWED_ORIGINS=https://divyanshuchede71-hash.github.io`.
2. Update `js/config.js`:

   ```js
   window.PORTFOLIO_CONFIG = {
     apiBaseUrl: "https://your-portfolio-api.example.com"
   };
   ```

3. Re-deploy the static site. If the backend is unreachable, the form shows a clear error and offers the direct email fallback.

## Localisation / content notes

- The downloadable resume at `assets/Divyanshu_Chede_Resume.docx` matches the current resume content on the site.
- Contact details and social links are defined directly in the HTML pages. Keep them in sync if they change.
- Old unused page-specific stylesheets and the outdated first-year resume were removed. `css/style.css` is the single shared stylesheet.

## Tests

```bash
npm test
```

The test suite uses Node's built-in test runner and spins up real HTTP servers against an in-memory or temporary SQLite database. It covers static serving, traversal protection, security headers, contact validation, honeypot handling, rate limiting, CORS, admin authorisation and persistence across restarts.

## Project structure

```text
.
├── index.html / about.html / services.html / projects.html / contactme.html
├── css/style.css               # Shared design system and page styles
├── js/
│   ├── init.js                 # Adds the js class before paint
│   ├── config.js               # Frontend API base URL
│   └── main.js                 # Navigation, reveal, filters, copy, form, scroll UI
├── photos/                     # Existing portfolio imagery
├── assets/                     # Favicon and downloadable resume
├── server/
│   ├── app.mjs                 # HTTP server, static allowlist, API, validation
│   ├── db.mjs                  # SQLite message store
│   └── index.mjs               # Environment loading and lifecycle
├── scripts/messages.mjs        # CLI to view stored messages
├── tests/server.test.mjs       # Backend and API tests
├── data/                       # SQLite database location (git-ignored files)
├── .env.example
├── Dockerfile / .dockerignore
└── package.json
```
