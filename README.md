# Swiggy Mess Mode (Foundation + Database Schema Stage)

Competition-demo prototype built with **Next.js App Router**, **TypeScript**, **Tailwind CSS v4**, and **PostgreSQL (`pg`)** using plain SQL migrations (no ORM).

> **Scope notice:** Product workflows and UI screens (Menu Sync upload, Mess Pulse UI, Student Skip Pact UI, Swiggy MCP OAuth, restaurant discovery, forecasting, batch simulation UI, and warden dashboard) are intentionally not implemented yet. This stage completes the **domain schema, ordered migrations, deterministic demo seed data, safe demo reset command, and verification tests**.

---

## Project Structure

```text
app/                  App Router layouts, shell pages, loading skeletons, and /api/health
components/           Shared visual shell components (header, empty states, skeletons, health probe)
lib/
  db/                 Server-only PostgreSQL config, singleton pool, and health helper
  domain/             Pure domain constants and navigation definitions
  integrations/       Placeholder for future external integration adapters
  validators/         Zod environment and input validation schemas
migrations/           Ordered plain SQL migration files
  0001_init_schema_migrations.sql
  0002_domain_schema.sql
scripts/              CLI utilities (migration runner, seed/reset, count verification, tests)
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

Optional variables documented in `.env.example`:
- `DATABASE_SSL` (`true` | `false` | `require` | `disable`)
- `DATABASE_SSL_REJECT_UNAUTHORIZED` (`true` | `false`, defaults to `true`)
- `DATABASE_POOL_MAX`, `DATABASE_IDLE_TIMEOUT_MS`, `DATABASE_CONNECTION_TIMEOUT_MS`
- `NEXT_PUBLIC_APP_ENV` (`demo` | `development` | `staging` | `production`)

---

## Database Migrations

Ordered plain SQL migrations live in `migrations/` and are tracked in `schema_migrations` with SHA-256 checksums:

- `0001_init_schema_migrations.sql` — Creates `schema_migrations` (applied).
- `0002_domain_schema.sql` — Creates the 9 core domain tables with UUID primary keys, `updated_at` triggers, strict CHECK/UNIQUE/composite FK constraints, provenance tracking (`swiggy_mcp` vs `demo_fixture`), and OTP hash-only enforcement:
  - `demo_profiles`
  - `mess_menus`
  - `mess_menu_items`
  - `mess_pulse_ratings`
  - `skip_pacts` (one per `(user_id, meal_date, meal_type)`, canonical slots `'19:45'` / `'20:30'`)
  - `food_intents` (one per `skip_pact_id`, positive quantities, provenance preserved)
  - `batch_runs`
  - `batch_members` (one per `(batch_id, user_id)`, composite FKs to owner & intent, `otp_hash` only)
  - `mcp_call_logs` (append-only)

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
| `skip_pacts` | 12 | Distributed across blocks A/B/C and `19:45` / `20:30` slots (includes 1 cancelled) |
| `food_intents` | 11 | All `demo_fixture` with synthetic restaurant/item IDs |
| `batch_runs` | 3 | `ready`, `forming`, and `completed` sample batches |
| `batch_members` | 8 | Linked to matching profiles, Skip Pacts, and food intents (`scrypt` OTP hashes or `NULL`) |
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
- Before executing any `DELETE`, the reset script runs a **preflight dependency check** covering every foreign-key relationship (`ON DELETE CASCADE`, `ON DELETE SET NULL`, and `ON DELETE RESTRICT`), including non-demo `mess_pulse_ratings`, `food_intents`, `skip_pacts`, `mess_menus`, `batch_runs`, `mcp_call_logs`, and `batch_members` in non-demo batches.
- If any non-demo record depends on a demo-owned entity, reset **aborts before deleting or modifying any rows** and reports each blocking dependency type, FK action, and row count. You must explicitly resolve those dependencies before retrying.

---

## Development, Build, Lint, Typecheck, and Tests

```bash
# Start local development server
npm run dev

# Run ESLint
npm run lint

# Generate Next.js route types and run TypeScript checking
npm run typecheck

# Run offline unit tests (foundation + seed invariants + reset safeguard)
npm test

# Run PostgreSQL schema/constraint/seed integration tests inside an isolated
# temporary schema wrapped in a rolled-back transaction (uses TEST_DATABASE_URL
# if set, otherwise DATABASE_URL; never mutates public tables)
npm run test:db

# Create a production build
npm run build

# Start the production server after building
npm run start
```

---

## Placeholder Routes

- `/` — Foundation overview with live `/api/health` probe card
- `/student` — Empty-state placeholder for future student workflows
- `/warden` — Empty-state placeholder for future warden workflows
- `/mcp-activity` — Empty-state placeholder for future MCP activity logs
- `/api/health` — Public app + PostgreSQL health endpoint
