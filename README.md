# Swiggy Mess Mode (Menu Sync & Mess Pulse Stage)

Competition-demo prototype built with **Next.js App Router**, **TypeScript**, **Tailwind CSS v4**, and **PostgreSQL (`pg`)** using plain SQL migrations (no ORM).

> **Scope notice:** This stage implements **Menu Sync** (`/menu-sync`) and **Mess Pulse** (`/student`) on top of the domain schema, ordered migrations, deterministic demo seed data, and safe demo reset tooling. **Swiggy MCP ordering, Skip Pact, restaurant discovery, forecasting, batch logistics, and Warden analytics have not yet been implemented.**

---

## Project Structure

```text
app/
  api/
    demo-session/     Server-validated demo student switcher cookie (HttpOnly)
    health/           Public app + PostgreSQL health endpoint
    menu-sync/        active, extract, and save Route Handlers
    mess-pulse/       Meal pulse read and rating upsert Route Handlers
  menu-sync/          Menu Sync upload, extraction review, and active weekly menu UI
  student/            Mess Pulse meal view, 1–5 rating form, and aggregate summary UI
  warden/             Placeholder shell route (not yet implemented)
  mcp-activity/       Placeholder shell route (not yet implemented)
components/           Shared shell, diet badges, Menu Sync and Mess Pulse client UIs
lib/
  db/                 Server-only PostgreSQL config, singleton pool, and health helper
  domain/             Pure domain constants, date helpers, and navigation definitions
  integrations/       Bundled demo sample menu and server-only menu extraction adapter
  server/             Demo profile resolution, Menu Sync, and Mess Pulse DB services
  validators/         Zod environment, image/menu, and Mess Pulse validation schemas
migrations/           Ordered plain SQL migration files
  0001_init_schema_migrations.sql
  0002_domain_schema.sql
  0003_mess_pulse_meal_scope.sql
scripts/              CLI utilities (migration runner, seed/reset, counts, unit & DB tests)
```

---

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local environment file from the placeholder template:

   ```bash
   cp .env.example .env
   ```

3. Set `DATABASE_URL` in `.env` to your local or hosted PostgreSQL connection string (for hosted providers, include `?sslmode=verify-full` or `?sslmode=require` as recommended by your provider). `.env` is the canonical local environment file—never commit `.env` or print its credentials.

Optional environment variables:
- `DATABASE_SSL` (`true` | `false` | `require` | `disable`)
- `DATABASE_SSL_REJECT_UNAUTHORIZED` (`true` | `false`, defaults to `true`)
- `DATABASE_POOL_MAX`, `DATABASE_IDLE_TIMEOUT_MS`, `DATABASE_CONNECTION_TIMEOUT_MS`
- `NEXT_PUBLIC_APP_ENV` (`demo` | `development` | `staging` | `production`)
- Optional server-side vision extraction keys (never exposed to the browser):
  - `GEMINI_API_KEY` (and optional `GEMINI_VISION_MODEL`, defaults to `gemini-2.5-flash`)
  - `OPENAI_API_KEY` (and optional `OPENAI_VISION_MODEL`, defaults to `gpt-4o-mini`)

---

## Implemented Features

### Menu Sync (`/menu-sync`)
- **Upload & Validation:** Accepts JPG, PNG, and WebP menu photos up to **5 MB**, with client preview and server-side validation of MIME type, extension, size, filename sanitization, and magic-byte signatures. Raw image bytes are processed transiently in memory and are **never stored in PostgreSQL**.
- **Extraction Adapter (`lib/integrations/menu-extractor.ts`):**
  - **Demo extraction (default):** Used when no server-side vision key is configured (or when loading the bundled sample menu before upload). Always labeled **Demo extraction**—never presented as live AI.
  - **Optional live vision extraction:** Enabled only when `GEMINI_API_KEY` or `OPENAI_API_KEY` is explicitly configured on the server. Provider output is labeled accurately, and live failures surface an error instead of silently pretending a fallback is live AI.
- **Review & Save Workflow:** Extracted or sample dishes open in an editable week/day/meal/dish form and are **never** written automatically. Saving via `POST /api/menu-sync/save` validates strictly with Zod (rejecting client-supplied IDs, ownership, status, or dataset tags), resolves `uploaded_by` on the server from the demo warden profile, and prevents clients from claiming unconfigured live vision provenance.
- **Ownership & Rating Protection:**
  - Any menu created or updated through the application is tagged `dataset_tag = 'app'` (including when editing a menu originally seeded with `demo_seed_v1`), while preserving the existing menu UUID and retained dish UUIDs.
  - Attempting to remove an omitted dish that is referenced by any dish-level or meal-level rating in `mess_pulse_ratings` aborts the transaction cleanly before mutating data and returns **`409 Conflict`**. Unrated omitted dishes can still be deleted normally.
- **Active Weekly Menu:** Displays the saved menu from PostgreSQL with week selection (when multiple weeks exist), obvious day/meal switching, veg/non-veg indicators, category tags, and direct links into Mess Pulse.

### Mess Pulse (`/student`)
- **Demo Student Switching:** Resolves the active demo student strictly on the server via an `HttpOnly` cookie (`mess_demo_student_code`, defaulting to `STU-A01`) validated against `demo_profiles`. Switching students calls `POST /api/demo-session`.
- **Meal-Level Rating Submission:** Displays the dishes for the selected date/meal (URL-synced `?date=YYYY-MM-DD&meal=...`). Students submit a 1–5 rating with an optional reason (`Repetitive`, `Too oily`, `Taste`, `Portion size`, `Other`) and optional 280-character note via `POST /api/mess-pulse/ratings` (never trusting client-supplied `userId`).
- **Duplicate Prevention & Aggregation:** Upserts on `(user_id, meal_date, meal_type) WHERE rating_scope = 'meal'` so repeat submissions update the existing rating in place. The summary card counts each student once per date/meal (preferring meal-level ratings over seeded dish ratings) and shows the average score, 1–5 distribution, reason counts, and recent notes.

---

## Database Migrations

Ordered plain SQL migrations live in `migrations/` and are tracked in `schema_migrations` with SHA-256 checksums:

- `0001_init_schema_migrations.sql` — Creates `schema_migrations`.
- `0002_domain_schema.sql` — Creates the 9 core domain tables with UUID primary keys, `updated_at` triggers, strict CHECK/UNIQUE/composite FK constraints, provenance tracking (`swiggy_mcp` vs `demo_fixture`), and OTP hash-only enforcement:
  - `demo_profiles`
  - `mess_menus`
  - `mess_menu_items`
  - `mess_pulse_ratings`
  - `skip_pacts`
  - `food_intents`
  - `batch_runs`
  - `batch_members`
  - `mcp_call_logs`
- `0003_mess_pulse_meal_scope.sql` — Extends `mess_pulse_ratings` with `rating_scope` (`'dish' | 'meal'`), `meal_date`, `meal_type`, and optional `reason`; backfills existing seeded dish ratings; keeps `meal_date`/`meal_type` synced from `mess_menu_items` via trigger; and adds the partial unique index `uq_mess_pulse_ratings_user_meal` on `(user_id, meal_date, meal_type) WHERE rating_scope = 'meal'` so each student has at most one meal-level rating per date/meal without disturbing seeded dish ratings.

Check migration status (read-only):

```bash
npm run db:migrate:status
```

Apply pending ordered SQL migrations (repeat-safe, transactional, advisory-locked):

```bash
npm run db:migrate
```

Run a quick CLI connectivity check (`SELECT 1`):

```bash
npm run db:check
```

Once the server is running, inspect the public HTTP health endpoint:

```bash
curl -i http://localhost:3000/api/health
```

- Returns `200 OK` when the app and database probe succeed.
- Returns `503 Service Unavailable` with `database: "unconfigured"` or `"unavailable"` when `DATABASE_URL` is missing or unreachable.
- Never exposes connection strings, hostnames, SQL errors, or stack traces.

---

## Demo Seed Data & Verification

The seed dataset is **synthetic**, **deterministic**, and tagged with `dataset_tag = 'demo_seed_v1'` so repeated runs are safe and non-demo records are never overwritten. All seeded food selections and MCP log entries are explicitly marked `data_source = 'demo_fixture'` (not live Swiggy MCP results).

Run the idempotent seed script:

```bash
npm run db:seed
```

Expected demo counts:

| Table | Demo Rows | Notes |
| --- | ---: | --- |
| `demo_profiles` | 34 | 33 students (11 each in blocks A, B, C) + 1 warden |
| `mess_menus` | 1 | Campus-wide weekly menu (`2026-12-21` to `2026-12-27`) |
| `mess_menu_items` | 63 | 7 days × 3 meals × 3 Indian hostel dishes |
| `mess_pulse_ratings` | 61 | Includes low-rated dinner dishes to demonstrate skip triggers |
| `skip_pacts` | 12 | Seeded rows only; Skip Pact UI/API not yet implemented |
| `food_intents` | 11 | All `demo_fixture`; Swiggy MCP not yet implemented |
| `batch_runs` | 3 | Seeded rows only; batch logistics not yet implemented |
| `batch_members` | 8 | Seeded rows only (`scrypt` OTP hashes or `NULL`) |
| `mcp_call_logs` | 4 | Synthetic `demo_fixture` activity logs |

Verify exact table counts (total vs `demo_seed_v1`):

```bash
npm run db:counts
```

---

## Safe Demo Reset

A non-default demo-only reset script is provided. It refuses to run without an explicit confirmation token and deletes **only** demo-owned records inside a single transaction (never truncating tables):

```bash
npm run db:reset:demo -- --confirm RESET_DEMO_SEED_V1
```

Alternatively, pass `CONFIRM_DEMO_RESET=RESET_DEMO_SEED_V1`.

**Ownership & preflight safety rules:**
- **Demo-owned records** are rows tagged `dataset_tag = 'demo_seed_v1'` plus untagged child rows whose parent carries `demo_seed_v1` (`mess_menu_items` owned by `mess_menus`, and `batch_members` owned by `batch_runs`).
- When an application save edits a menu originally seeded with `demo_seed_v1`, its `dataset_tag` is updated to `'app'`. If that app-owned menu still references a demo profile via `uploaded_by`, the reset preflight check will block deletion rather than silently modifying or deleting it.
- Before executing any `DELETE`, the reset script checks every foreign-key relationship (`ON DELETE CASCADE`, `ON DELETE SET NULL`, and `ON DELETE RESTRICT`) and aborts before deleting anything if non-demo dependencies exist.

---

## Development, Build, Lint, Typecheck, and Tests

```bash
# Start local development server
npm run dev

# Run ESLint
npm run lint

# Generate Next.js route types and run TypeScript checking
npm run typecheck

# Run offline unit tests (foundation + seed invariants + Menu Sync & Mess Pulse validators)
npm test

# Run PostgreSQL schema, seed, reset, Menu Sync ownership/rating protection,
# and Mess Pulse upsert integration tests inside isolated rolled-back schemas
npm run test:db

# Create a production build
npm run build

# Start the production server after building
npm run start
```

---

## Routes

- `/` — Overview with `/api/health` probe and links to active and placeholder modules
- `/menu-sync` — **Active:** Menu image upload, extraction review, safe save, and weekly menu browser
- `/student` — **Active:** Mess Pulse meal dishes, demo student switcher, 1–5 rating submission, and aggregate summary
- `/warden` — **Placeholder:** Deferred beyond this stage
- `/mcp-activity` — **Placeholder:** Deferred beyond this stage
- `/api/health` — Public app + PostgreSQL health endpoint
- `/api/menu-sync/active`, `/api/menu-sync/extract`, `/api/menu-sync/save` — Menu Sync endpoints
- `/api/mess-pulse`, `/api/mess-pulse/ratings`, `/api/demo-session` — Mess Pulse & demo student session endpoints
