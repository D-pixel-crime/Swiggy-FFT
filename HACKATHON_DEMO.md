# Mess Mode — Hackathon Demo Guide (Food For Thought)

> **Explicit Integration Notice:** Swiggy MCP, OAuth 2.1, PKCE, dynamic client registration, callback routes, account linking, token storage, live restaurant API calls, and real ordering are **NOT connected** in this prototype. Restaurant discovery uses deterministic local demo fixtures and synthetic PostgreSQL seed data only. Menu Sync may optionally call a server-side Gemini/OpenAI vision provider when configured (defaulting to **Demo extraction**); that is unrelated to food-delivery ordering. This project is not affiliated with or authorized by Swiggy.

---

## 1. What This Prototype Demonstrates

Mess Mode helps hostel students decide when to skip a low-rated mess meal and coordinate shared dinner preferences by hostel block and delivery slot (`7:45 PM` or `8:30 PM`) — **without placing real orders**.

Active modules in the prototype:

- **Overview (`/`)** — Entry workspace with a live `/api/health` database check and navigation to every module.
- **Mess Pulse (`/student`)** — Meal-by-meal hostel dishes, demo student switcher (server-validated `HttpOnly` cookie), 1–5 ratings with reasons/notes, duplicate-safe upsert, and aggregate sentiment summary.
- **Dinner Skip Pact (`/student#skip-pact`)** — Dinner-only commitment flow for `19:45` (`7:45 PM`) or `20:30` (`8:30 PM`), in-place edit/cancel/reactivate, immutable batched-row protection (`409 Conflict`), and hostel block commitment summary.
- **Demo Food Discovery (`/discover` & `/discover/[restaurantId]`)** — Search and filter 8 fictional demo restaurants by keyword, cuisine, and tag; browse categorized menus with veg/egg/non-veg markers; and maintain a tab-scoped temporary food plan (`sessionStorage`).
- **Food Intent & Group Meal Proposal (`/student#food-plan`)** — Save a restaurant/item preference linked to a dinner Skip Pact (auto-creating/reactivating the pact when needed), validate selections strictly against `DemoFoodProvider`, and compute a deterministic, anonymized **Block Group Summary** showing either a solo interest, a **Suggested match · Not confirmed**, or an **Existing demo batch · No order placed**.
- **Menu Sync (`/menu-sync`)** — Upload JPG/PNG/WebP menu photos (max 5 MB, memory-only), review editable extracted dishes (labeled **Demo extraction** unless a server vision key is set), and safely publish to PostgreSQL with rating-reference protection (`409 Conflict`).

Placeholder modules (not implemented):

- **Warden (`/warden`)** — Reserved shell route.
- **MCP Activity (`/mcp-activity`)** — Reserved shell route; no external connector or MCP transport is configured.

---

## 2. Exact Local Setup & Run Commands

Prerequisites: Node.js 20.9+, npm, and a reachable PostgreSQL database.

```bash
# 1. Install dependencies
npm ci

# 2. Copy the environment template (do NOT commit .env)
cp .env.example .env

# 3. Edit .env and set DATABASE_URL to your PostgreSQL instance

# 4. Verify database connectivity
npm run db:check

# 5. Apply ordered SQL migrations (repeat-safe)
npm run db:migrate

# 6. Seed deterministic synthetic demo data (idempotent)
npm run db:seed

# 7. Optional: verify exact row counts (total vs demo_seed_v1)
npm run db:counts

# 8. Start the development server
npm run dev
```

Open `http://localhost:3000` (or `http://localhost:3000/student` directly).

To build and run the production server instead:

```bash
npm run build
npm run start
```

Optional safe reset (restores demo seed state cleanly only when confirmed; refuses to delete non-demo records with dependent rows):

```bash
npm run db:reset:demo -- --confirm RESET_DEMO_SEED_V1
npm run db:seed
```

---

## 3. Click-by-Click Presentation Sequence (~4–5 Minutes)

### Step 1: Start from the Student Entry Point (`/student`)
1. Optionally flash `/` for 5 seconds to show the **Mess Mode workspace** and healthy `/api/health` card, then click **Open Mess Pulse** (or start directly on `/student`).
2. Confirm the default profile is **Aarav Kulkarni · Block A (`STU-A01`)** on **Mon, 21 Dec · Dinner**.
3. Briefly point out:
   - The three dinner dishes from the seeded weekly menu.
   - The **Aggregate Summary** (1–5 distribution, reported reasons, and student notes).
   - That ratings update in place (no duplicates per student/date/meal).

### Step 2: Show Existing Skip Pact & Demo Batch Context (`/student#skip-pact`)
1. Scroll to **Dinner Skip Pact**.
2. Point out that **Aarav (`STU-A01`)** is **Already batched** for **7:45 PM (`19:45`)** on **Mon, 21 Dec**, so edit/cancel buttons are intentionally locked.
3. Highlight the **Hostel Commitment Summary** (counts grouped by Block A/B/C and 7:45 PM / 8:30 PM slots, excluding cancelled pacts).
4. Scroll slightly further to **Food plan** to show `BATCH-2026-12-21-A-1945` (`Existing demo batch · No order placed`) and the **Demo only — no order is placed.** notice.

### Step 3: Switch to an Open Dinner Slot / Student
1. At the top of `/student`, change **Active demo student** to **Karthik Reddy · Block A (`STU-A05`)**.
2. Click **Wed, 23 Dec** (keep **Dinner** selected).
3. Scroll to **Food plan** (`#food-plan`) and notice **Block A Group Summary** shows **1 intent (`Needs more interest`)** at **8:30 PM (`20:30`)** from an anonymous Block A student (`Tandoor Express (Demo)` — *Dal Makhani Mini Meal*).

### Step 4: Open Demo Food Discovery (`/discover`)
1. Click **Discover demo menus** in the banner near the top of `/student` (or **Discover** in the navbar).
2. Point out the **Prototype demo data** banner at the top of `/discover`.
3. Type `tandoor express` into the search bar for a single match (note: `tandoor` matches both *Campus Bowl Kitchen (Demo)* via its tandoori bowl and *Tandoor Express (Demo)*), or pick **North Indian** in the cuisine dropdown / **Comfort** quick tag, then click **Search**.
4. Point out that cards clearly show `(demo)` on open status, rating, and delivery time.

### Step 5: Browse a Restaurant Menu & Select an Item (`/discover/fixture-rest-003`)
1. On **Tandoor Express (Demo)**, click **Browse menu**.
2. Point out the **Prototype demo data** banner, category jump pills, veg/non-veg markers, and `demo price` labels.
3. Click **Add to plan** on **Dal Makhani Mini Meal** (₹199) to show the sticky **Temporary Food Plan** sidebar (desktop) or persistent bottom bar (mobile), including **`Demo only — no order is placed.`**.
4. Click **Plan for dinner** (or **Use in Food plan** inside the sidebar) to navigate to `/student?meal=dinner&restaurantId=fixture-rest-003&itemId=fixture-item-301#food-plan`.

### Step 6: Create a Food Intent & Show the Group Meal Proposal (`/student#food-plan`)
1. `Plan for dinner` links to `/student?meal=dinner&restaurantId=fixture-rest-003&itemId=fixture-item-301#food-plan`, which opens on the default date (**Mon, 21 Dec**) with **Tandoor Express (Demo) → Dal Makhani Mini Meal** pre-selected for **Karthik Reddy (`STU-A05`)**.
2. To create a live **`Suggested match · Not confirmed`** with **Sneha Iyer (`STU-A04`)** on **Wed, 23 Dec**, click **Wed, 23 Dec** under **Dinner dates**, click **Add food intent**, choose **Tandoor Express (Demo)** → **Dal Makhani Mini Meal**, select **8:30 PM (`20:30`)**, and keep quantity **1**. *(Alternatively, save right away on Mon, 21 Dec at 7:45 PM or 8:30 PM — notice how `demo_batch` vs `solo_interest` updates dynamically.)*
3. Note the helper explaining that saving will automatically create a matching dinner Skip Pact.
4. Point out **`Demo only — no order is placed.`** directly beneath **Save food intent**, then click **Save food intent**.
5. Show the updated **Block A Group Summary**:
   - On **Wed, 23 Dec**, the 8:30 PM slot upgrades from **1 intent (`Needs more interest`)** to **2 intents (`Suggested match · Not confirmed`)**.
   - **Proposed group choice** highlights **Tandoor Express (Demo)** and **Dal Makhani Mini Meal** (`2 students in slot (2 open, 0 in demo batch)`).
   - Emphasize aloud and point to the UI copy: **this is a proposed group plan, not a completed order, and no private student fields are exposed.**
6. Optional quick check: click **Update intent** again or refresh the page to show the saved intent persists in PostgreSQL without creating duplicates.

### Optional Backup Check: Menu Sync (`/menu-sync`)
If judges ask where the weekly mess menu comes from, briefly open `/menu-sync` to show the **Demo extraction** badge, review-before-save table, and rating-protection rules.

---

## 4. Which Data Is Fixture / Demo Data

| Area | Source | Details |
| --- | --- | --- |
| Demo profiles | PostgreSQL (`dataset_tag = 'demo_seed_v1'`) | 33 synthetic students (11 each in Blocks A, B, C) + 1 warden (`WRD-001`). |
| Weekly mess menu | PostgreSQL (`dataset_tag = 'demo_seed_v1'`) | 1 menu (`2026-12-21` to `2026-12-27`), 63 dishes (7 days × 3 meals × 3 dishes). |
| Mess Pulse ratings | PostgreSQL (`dataset_tag = 'demo_seed_v1'`) | 61 synthetic dish ratings seeded to demonstrate low-pulse dinner nights. |
| Skip Pacts | PostgreSQL (`dataset_tag = 'demo_seed_v1'`) | 12 seeded dinner pacts (`active`, `batched`, and `cancelled` states). |
| Food intents | PostgreSQL (`data_source = 'demo_fixture'`) | 11 seeded selections aligned with fixture IDs `fixture-rest-001` through `fixture-rest-005`. |
| Batch runs & members | PostgreSQL (`dataset_tag = 'demo_seed_v1'`) | 3 demo batches (`ready`, `forming`, `completed`), 8 members (`scrypt` OTP hashes or `NULL`). |
| MCP call logs | PostgreSQL (`data_source = 'demo_fixture'`) | 4 synthetic log rows (not rendered as live integration). |
| Restaurants & menus | Local code (`lib/integrations/food-fixtures.ts`) | 8 fictional `(Demo)` kitchens (`fixture-rest-001` to `fixture-rest-008`) served by `DemoFoodProvider`. Prices, availability, ratings, and delivery times are static demo values. |

---

## 5. Which Actions Are Simulated

- **Student identity switching** — Uses an `HttpOnly` demo cookie (`mess_demo_student_code`) validated against `demo_profiles` (no password/SSO login).
- **Menu photo extraction (default)** — Returns the bundled **Demo extraction** sample unless a server-side vision API key (`GEMINI_API_KEY` or `OPENAI_API_KEY`) is configured.
- **Temporary food plan (`/discover`)** — Stored only in browser tab `sessionStorage` (`mess-mode:food-plan:v1`); cleared when you clear it or close the tab.
- **Food intent submission & group proposal** — Persisted to PostgreSQL against `demo_fixture` restaurants/items and grouped deterministically by `(meal_date, hostel_block, slot_time)`. **No checkout, payment, order placement, or dispatch occurs.**
- **Batch records** — Existing seeded demo batches are read-only context; live batch formation, rider tracking, and OTP verification UIs are not implemented.

---

## 6. Known Limitations

- **No live ordering or external food-delivery connection:** Swiggy MCP, OAuth 2.1, PKCE, dynamic client registration, callback routes, account linking, token storage, live pricing, live availability, and live delivery ETAs are intentionally absent.
- **Cookie-based demo profiles only:** Suitable for a controlled hackathon demo, not multi-user production authentication.
- **Preselected link across student switch:** If you navigate from `/discover/[restaurantId]` with `?restaurantId=...&itemId=...` while a student's dinner intent is locked in a demo batch, the UI shows a notice explaining why it cannot open for that student. Switching the demo student or dinner date clears the preselection intentionally so stale items are never applied to the wrong student.
- **Database dependency:** Mess Pulse, Skip Pact, Food Plan, and Menu Sync require a reachable PostgreSQL instance. Restaurant discovery (`/discover`) works offline from local fixtures even if PostgreSQL is unreachable.
- **Unimplemented routes:** `/warden` and `/mcp-activity` are placeholder pages.

---

## 7. Verification Commands

```bash
# Offline unit tests (no database required)
npm test

# PostgreSQL integration tests (prefers TEST_DATABASE_URL, falls back to DATABASE_URL; uses isolated schemas)
npm run test:db

# ESLint, TypeScript typecheck, and production build
npm run lint
npm run typecheck
npm run build
```
