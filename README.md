# Swiggy Mess Mode (Foundation Stage)

Competition-demo prototype shell built with **Next.js App Router**, **TypeScript**, **Tailwind CSS v4**, and **PostgreSQL (`pg`)** using plain SQL migrations (no ORM).

> **Scope notice:** This repository is currently at the **project foundation stage only**. Product workflows (Menu Sync, Skip Pact, Swiggy MCP OAuth, checkout, batch logic, dashboards, and seed data) are intentionally not implemented yet.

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
scripts/              CLI utilities (migration runner, DB check, foundation tests)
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

3. Set `DATABASE_URL` in `.env` to your local or hosted PostgreSQL connection string (for hosted providers, include `?sslmode=verify-full` or `?sslmode=require` as recommended by your provider). Never commit `.env`.

Optional variables documented in `.env.example`:
- `DATABASE_SSL` (`true` | `false` | `require` | `disable`)
- `DATABASE_SSL_REJECT_UNAUTHORIZED` (`true` | `false`, defaults to `true`)
- `DATABASE_POOL_MAX`, `DATABASE_IDLE_TIMEOUT_MS`, `DATABASE_CONNECTION_TIMEOUT_MS`
- `NEXT_PUBLIC_APP_ENV` (`demo` | `development` | `staging` | `production`)

---

## Database Migrations & Health Check

Check migration status (does not modify the database):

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

## Seed Command (Planned)

Seed scripts are not implemented at the foundation stage. Once domain tables exist, seeding will be exposed as:

```bash
# Not yet available at foundation stage
npm run db:seed
```

---

## Development, Build, Lint, Typecheck, and Tests

```bash
# Start local development server
npm run dev

# Run ESLint
npm run lint

# Generate Next.js route types and run TypeScript checking
npm run typecheck

# Run foundation unit tests (Node built-in test runner via tsx)
npm test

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
