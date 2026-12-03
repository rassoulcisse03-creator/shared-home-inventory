# Shared Home Inventory

A small web app that lets one family keep a shared list of what is stored at home (fridge, wardrobe, cupboard). It works on a PC and on a smartphone. It is a classroom prototype for KIC Advanced Information Network, not a production service.

The requirements are in [SPECIFICATION.md](SPECIFICATION.md) (v1.1, approved).

## Features

| ID | Feature | Status |
|---|---|---|
| F01 | Email/password sign-in and sign-out, no public sign-up | Done |
| F02 | Add an item (name, quantity, place, expiry date, note) | Done |
| F03 | List all items, sorted by place then name, with filters and Refresh | Done |
| F04 | Edit any item | Done |
| F05 | Delete an item after confirmation | Done |
| F06 | Expiry colours (optional) | Not started |
| F07 | Shopping list (optional) | Not started |
| F08 | AI recipe idea (optional) | Not started |

## Technology

- Frontend: HTML, CSS and browser JavaScript, with no framework.
- Backend: Node.js (LTS, version 20 or later) and Express 5.
- Supabase Auth and PostgreSQL with Row Level Security. The server uses only the publishable key, never a service-role key.
- Hosting: one Render Web Service serves both the frontend and the API.

```
Browser ──HTTPS──> Render (Express) ──user's token──> Supabase PostgreSQL (RLS)
   └──sign-in──> Supabase Auth
```

The browser signs in with Supabase Auth and sends the access token to the API as a Bearer token. The server checks the token with Supabase Auth, then queries the database as that user, so RLS applies. The database itself records who created or changed each item; the browser never sends a user ID.

## Project structure

```
server.js                     start-up: listens on 0.0.0.0:$PORT
src/config.js                 reads environment variables
src/app.js                    Express app, security headers, routes, error handler
src/auth.js                   checks the Bearer token (requireAuth)
src/supabase.js               Supabase client for each request (publishable key + user token)
src/validation.js             input rules (same rules as the SQL CHECK constraints)
src/routes/config.js          GET /api/config
src/routes/items.js           /api/items endpoints
public/                       index.html, styles.css, app.js
supabase/migrations/          SQL migrations to run in Supabase
test/                         automated tests (node --test)
```

## Run locally

You need Node.js 20 or later and a Supabase project that is already set up. Setting one up takes about 10 minutes; see steps 1–4 of [DEPLOYMENT.md](DEPLOYMENT.md).

```bash
npm install
cp .env.example .env      # then fill in SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY
npm start                 # open http://localhost:3000
npm test                  # automated tests, no Supabase needed
```

## API

All endpoints except `/api/config` need `Authorization: Bearer <access token>`.

| Method | Path | Result |
|---|---|---|
| GET | `/api/config` | Public Supabase URL, publishable key, and whether AI is available |
| GET | `/api/items?place=fridge` | `{ currentUser: { label }, items: [...] }`; `place` is optional |
| POST | `/api/items` | 201 `{ item }` |
| PUT | `/api/items/:id` | 200 `{ item }` |
| DELETE | `/api/items/:id` | 204 |

Item body: `{ "name": "Milk", "quantity": 2, "place": "fridge", "expiry_date": "2026-12-10", "note": "" }`.

Errors return `{ "error": "message" }`; validation errors also include `fields`. Status codes: 400 (invalid input), 401 (not signed in or session expired), 404 (no such item), 500 (server error, no details given), 503 (Supabase Auth unreachable).

Items are returned with `created_by_label` and `updated_by_label` (from the `profiles` table) instead of user IDs or emails.

## Security notes

- RLS: signed-in users share every item; anonymous users have no access. Only `name, quantity, place, expiry_date, note` can be written. The author fields are set by database triggers.
- Secrets live only in `.env` (ignored by Git) and in Render environment variables. `.env.example` contains placeholders only.
- Item text is displayed with `textContent`, and a Content-Security-Policy allows only same-origin scripts and styles.
- Known limit (spec §8): any family member can edit or delete any item. Use test data only.

## Documentation

- [SPECIFICATION.md](SPECIFICATION.md): approved requirements
- [DEPLOYMENT.md](DEPLOYMENT.md): Supabase, local and Render setup
- [TEST_REPORT.md](TEST_REPORT.md): test steps and actual results
- USER_GUIDE.md: to be added after testing
