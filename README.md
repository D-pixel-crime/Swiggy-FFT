# Mess Mode

**Mess Mode** is a Food For Thought hackathon prototype exploring how hostel students decide when to skip a low-rated mess meal and coordinate shared dinner preferences by hostel block and delivery slot. All restaurant and menu listings are deterministic demo fixtures, and no real food order is placed.

This project is not affiliated with or authorized by Swiggy.

## Tech Stack

- **Next.js App Router** (`16.5.3`)
- **React** (`19.3.1`)
- **TypeScript** (`5.9.3`)
- **Tailwind CSS** (`4.3.5`)
- **PostgreSQL** with `pg` (`8.23.1`)
- **Zod** (`4.6.7`)
- **Plain SQL migrations** (no ORM)

## Implemented Modules

- **Mess Pulse (`/student`):** Weekly meal view, server-validated demo student switcher (`HttpOnly` cookie), 1–5 meal ratings with optional reason/note, duplicate-safe upsert, and aggregate sentiment summary.
- **Dinner Skip Pact (`/student`):** Dinner-only delivery-slot commitments (`19:45` / `20:30`), in-place editing, cancellation/reactivation, immutable batched-row protection, and hostel block summaries.
- **Food Intent & Group Coordination (`/student`):** Persisted restaurant/item preferences linked to dinner Skip Pacts, deterministic anonymized block summaries, and suggested group matches.
- **Discover & Temporary Food Plan (`/discover`, `/discover/[restaurantId]`):** Deterministic demo restaurant search and filtering, categorized menus with dietary markers, and a tab-scoped `sessionStorage` Food Plan with preselection into `/student`.
- **Menu Sync (`/menu-sync`):** Menu image upload (JPG/PNG/WebP, max 5 MB, memory-only), Demo extraction or optional server-side vision extraction, review-before-save editing, and PostgreSQL publishing with rating-reference protection.

**Placeholders (not implemented):**

- **Warden (`/warden`):** Placeholder shell route; Warden-specific operational and analytics functionality is not implemented.
- **MCP Activity (`/mcp-activity`):** Placeholder shell route; external MCP connections are not configured.

## Local Setup

Prerequisites:

- **Node.js 20.9 or newer**
- **npm**
- A reachable **PostgreSQL** database

```bash
# Install dependencies
npm ci

# Create a local environment file
cp .env.example .env

# Configure DATABASE_URL in .env before continuing

# Verify database connectivity
npm run db:check

# Apply database migrations
npm run db:migrate

# Load deterministic demo data
npm run db:seed

# Optional: verify database row counts
npm run db:counts

# Start the development server
npm run dev
```

Open `http://localhost:3000`. The primary student workspace is at `/student`.

`.env` is local configuration and must not be committed.

## Environment Variables

**Required:** `DATABASE_URL`

**Optional:** `DATABASE_SSL`, `DATABASE_SSL_REJECT_UNAUTHORIZED`, `DATABASE_POOL_MAX`, `DATABASE_IDLE_TIMEOUT_MS`, `DATABASE_CONNECTION_TIMEOUT_MS`, `NEXT_PUBLIC_APP_ENV`, `GEMINI_API_KEY`, `GEMINI_VISION_MODEL`, `OPENAI_API_KEY`, `OPENAI_VISION_MODEL`

- No AI API key is required for the normal prototype.
- Without a configured vision provider, Menu Sync uses the clearly labelled **Demo extraction**.
- `GEMINI_API_KEY` and `OPENAI_API_KEY` are optional and must remain server-side.
- No Swiggy MCP, OAuth, callback, account-linking, or ordering credentials are required.
- For database integration tests, `TEST_DATABASE_URL` can optionally point to a disposable database (otherwise `npm run test:db` falls back to `DATABASE_URL`).

## Database Commands

```bash
npm run db:migrate:status
npm run db:migrate
npm run db:seed
npm run db:counts
```

Migrations are ordered and tracked with checksums in `schema_migrations`, and `db:seed` is deterministic and idempotent.

**Demo reset (explicit, destructive to demo-owned rows only — not a routine setup command):**

```bash
npm run db:reset:demo -- --confirm RESET_DEMO_SEED_V1
```

## Development & Verification

```bash
npm run dev
npm run lint
npm run typecheck
npm test
npm run test:db
npm run build
npm run start
```

- `npm test` runs offline tests and does not require PostgreSQL.
- `npm run test:db` requires a reachable PostgreSQL database and runs inside isolated schemas with rollback. Prefer a dedicated disposable test database via `TEST_DATABASE_URL`; scripts fall back to `DATABASE_URL` when unset.
- Run `npm run start` after a successful `npm run build` to serve the production build.

## Routes

**Pages:** `/` · `/student` · `/discover` · `/discover/[restaurantId]` · `/menu-sync` · `/warden` · `/mcp-activity`

**API groups:** `/api/health` · `/api/demo-session` · `/api/mess-pulse/*` · `/api/skip-pacts/*` · `/api/food/restaurants/*` · `/api/food-intents/*` · `/api/menu-sync/*`

## Demo Scope & Limitations

- Restaurant listings, menu prices, availability, ratings, and delivery times are deterministic prototype fixtures; PostgreSQL seed data is synthetic.
- Temporary Food Plan selections live in tab-scoped `sessionStorage`; saved Food Intents persist in PostgreSQL.
- Group meal proposals are suggestions, not confirmed orders, and existing batch records are demo context—not proof of live ordering.
- No live restaurant delivery API, Swiggy MCP, OAuth, account linking, checkout, payment, dispatch, or rider tracking is connected.
- Optional Menu Sync vision extraction (Gemini/OpenAI) parses uploaded menu photos only and is unrelated to food-delivery ordering.
- Not affiliated with or authorized by Swiggy.

## Demo Walkthrough

See [HACKATHON_DEMO.md](./HACKATHON_DEMO.md) for the click-by-click presentation sequence and seeded demo scenario.
