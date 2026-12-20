import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Pool, type PoolClient } from "pg";
import { buildPoolConfig } from "../lib/db/config";
import { APP_DATASET_TAG, DEMO_DATASET_TAG } from "../lib/domain";
import {
  MenuDishRatingsProtectedError,
  saveMenuInTransaction,
  type QueryableClient,
} from "../lib/server/menu-sync-service";
import {
  getMealPulseFromClient,
  NoMealDishesError,
  upsertMealPulseRatingInTransaction,
} from "../lib/server/mess-pulse-service";
import { loadLocalEnv } from "./load-env";
import { checkDemoResetBlockers } from "./reset-demo";

loadLocalEnv();

const connectionString =
  process.env.TEST_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();

function readMigration(filename: string): string {
  return fs.readFileSync(
    path.resolve(process.cwd(), "migrations", filename),
    "utf8",
  );
}

async function withIsolatedSchema(
  fn: (client: PoolClient) => Promise<void>,
): Promise<void> {
  assert.ok(
    connectionString,
    "TEST_DATABASE_URL or DATABASE_URL must be configured to run scripts/menu-sync-pulse.db.test.ts",
  );

  const pool = new Pool(
    buildPoolConfig({ ...process.env, DATABASE_URL: connectionString }),
  );
  const client = await pool.connect();
  const schemaName = `test_sync_pulse_${crypto.randomBytes(6).toString("hex")}`;

  try {
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA ${schemaName}`);
    await client.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await client.query(readMigration("0002_domain_schema.sql"));
    await client.query(readMigration("0003_mess_pulse_meal_scope.sql"));
    await fn(client);
  } finally {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection dropped.
    }
    client.release();
    await pool.end();
  }
}

test("saveMenuInTransaction creates, updates in place, and preserves existing dish IDs and ratings", async () => {
  await withIsolatedSchema(async (client) => {
    const wardenRes = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('WRD-TEST', 'Test Warden', 'warden', NULL)
       RETURNING id`,
    );
    const studentRes = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('STU-A01', 'Test Student', 'student', 'A')
       RETURNING id`,
    );
    const wardenId = wardenRes.rows[0]?.id;
    const studentId = studentRes.rows[0]?.id;
    assert.ok(wardenId && studentId);

    const created = await saveMenuInTransaction(
      client,
      {
        title: "Week One Menu",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "demo_extraction",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Rajma Masala",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Steamed Rice",
            category: "rice",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: wardenId, sourceLabel: "demo_extraction" },
    );

    assert.equal(created.action, "created");
    assert.equal(created.menu.dishes.length, 2);
    const rajmaBefore = created.menu.dishes.find(
      (d) => d.dishName === "Rajma Masala",
    );
    assert.ok(rajmaBefore);

    // Record a rating tied to Rajma Masala.
    await upsertMealPulseRatingInTransaction(client, studentId, {
      mealDate: "2026-12-28",
      mealType: "dinner",
      rating: 4,
      reason: "taste",
      comment: "Really tasty!",
    });

    // Update menu: keep Rajma Masala (change category), drop Steamed Rice, add Jeera Rice.
    const updated = await saveMenuInTransaction(
      client,
      {
        title: "Week One Menu (Revised)",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "manual_review",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Rajma Masala",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Jeera Rice",
            category: "rice",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: wardenId, sourceLabel: "manual_review" },
    );

    assert.equal(updated.action, "updated");
    assert.equal(updated.removedDishCount, 1);
    assert.equal(updated.menu.title, "Week One Menu (Revised)");
    assert.equal(updated.menu.dishes.length, 2);

    const rajmaAfter = updated.menu.dishes.find(
      (d) => d.dishName === "Rajma Masala",
    );
    assert.equal(rajmaAfter?.id, rajmaBefore.id);

    // Rating is still intact after menu update.
    const pulse = await getMealPulseFromClient(client, {
      studentUserId: studentId,
      mealDate: "2026-12-28",
      mealType: "dinner",
    });
    assert.equal(pulse.studentRating?.rating, 4);
    assert.equal(pulse.summary.totalStudentsRated, 1);
  });
});

test("upsertMealPulseRatingInTransaction prevents duplicates, updates in place, and deduplicates summary", async () => {
  await withIsolatedSchema(async (client) => {
    const stu1 = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('STU-A01', 'Student One', 'student', 'A')
       RETURNING id`,
    );
    const stu2 = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('STU-B01', 'Student Two', 'student', 'B')
       RETURNING id`,
    );
    const studentOneId = stu1.rows[0]?.id;
    const studentTwoId = stu2.rows[0]?.id;
    assert.ok(studentOneId && studentTwoId);

    // Missing meal dishes should throw NoMealDishesError.
    await assert.rejects(
      () =>
        upsertMealPulseRatingInTransaction(client, studentOneId, {
          mealDate: "2026-12-30",
          mealType: "dinner",
          rating: 2,
        }),
      NoMealDishesError,
    );

    const saved = await saveMenuInTransaction(
      client,
      {
        title: "Pulse Test Menu",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "demo_extraction",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Lauki Dal",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Plain Roti",
            category: "bread",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "demo_extraction" },
    );
    const dishOne = saved.menu.dishes[0];
    assert.ok(dishOne);

    // First meal rating creates a row.
    const first = await upsertMealPulseRatingInTransaction(client, studentOneId, {
      mealDate: "2026-12-28",
      mealType: "dinner",
      rating: 2,
      reason: "repetitive",
      comment: "Again lauki.",
    });
    assert.equal(first.action, "created");
    assert.equal(first.rating.rating, 2);
    assert.equal(first.view.summary.totalStudentsRated, 1);

    // Second submission by same student/date/meal updates existing row (no duplicate).
    const second = await upsertMealPulseRatingInTransaction(client, studentOneId, {
      mealDate: "2026-12-28",
      mealType: "dinner",
      rating: 1,
      reason: "too_oily",
      comment: "Revised down to 1.",
    });
    assert.equal(second.action, "updated");
    assert.equal(second.rating.id, first.rating.id);
    assert.equal(second.rating.rating, 1);
    assert.equal(second.rating.reason, "too_oily");
    assert.equal(second.view.summary.totalStudentsRated, 1);
    assert.equal(second.view.summary.averageRating, 1);

    // Confirm only 1 meal-scoped row exists in Postgres.
    const countRes = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM mess_pulse_ratings
       WHERE user_id = $1 AND meal_date = '2026-12-28' AND meal_type = 'dinner' AND rating_scope = 'meal'`,
      [studentOneId],
    );
    assert.equal(Number(countRes.rows[0]?.cnt), 1);

    // Direct duplicate INSERT with rating_scope='meal' violates partial unique index (23505).
    await client.query("SAVEPOINT sp_dup_meal_rating");
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO mess_pulse_ratings (user_id, menu_item_id, meal_date, meal_type, rating_scope, rating)
           VALUES ($1, $2, '2026-12-28', 'dinner', 'meal', 5)`,
          [studentOneId, dishOne.id],
        ),
      (err: unknown) => {
        assert.ok(typeof err === "object" && err !== null && "code" in err);
        assert.equal((err as { code?: unknown }).code, "23505");
        return true;
      },
    );
    await client.query("ROLLBACK TO SAVEPOINT sp_dup_meal_rating");
    await client.query("RELEASE SAVEPOINT sp_dup_meal_rating");

    // Second student submits a dish-level rating (legacy seed style) and gets counted cleanly.
    await client.query(
      `INSERT INTO mess_pulse_ratings (user_id, menu_item_id, rating, comment, rating_scope)
       VALUES ($1, $2, 3, 'Legacy dish rating', 'dish')`,
      [studentTwoId, dishOne.id],
    );

    const combined = await getMealPulseFromClient(client, {
      studentUserId: studentOneId,
      mealDate: "2026-12-28",
      mealType: "dinner",
    });
    assert.equal(combined.summary.totalStudentsRated, 2);
    assert.equal(combined.summary.averageRating, 2);
    assert.equal(combined.summary.reasonCounts.too_oily, 1);
  });
});

test("A. updating a seeded demo-owned menu retags it to app while preserving menu and dish UUIDs", async () => {
  await withIsolatedSchema(async (client) => {
    const wardenRes = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block, dataset_tag)
       VALUES ('WRD-001', 'Demo Warden', 'warden', NULL, $1)
       RETURNING id`,
      [DEMO_DATASET_TAG],
    );
    const wardenId = wardenRes.rows[0]?.id;
    assert.ok(wardenId);

    // Campus-wide demo-seeded menu
    const campusMenuRes = await client.query<{ id: string }>(
      `INSERT INTO mess_menus (
         title, week_start_date, hostel_block, status, source_label, uploaded_by, dataset_tag
       )
       VALUES ('Seeded Campus Menu', '2026-12-21', NULL, 'published', 'demo_fixture', $1, $2)
       RETURNING id`,
      [wardenId, DEMO_DATASET_TAG],
    );
    const campusMenuId = campusMenuRes.rows[0]?.id;
    assert.ok(campusMenuId);

    const campusDishRes = await client.query<{ id: string }>(
      `INSERT INTO mess_menu_items (menu_id, meal_date, meal_type, dish_name, category, is_veg, display_order)
       VALUES ($1, '2026-12-21', 'dinner', 'Lauki Chana Dal', 'main', TRUE, 1)
       RETURNING id`,
      [campusMenuId],
    );
    const campusDishId = campusDishRes.rows[0]?.id;
    assert.ok(campusDishId);

    // Update campus-wide menu via Menu Sync save
    const updatedCampus = await saveMenuInTransaction(
      client,
      {
        title: "Edited Campus Menu",
        weekStartDate: "2026-12-21",
        hostelBlock: null,
        sourceLabel: "manual_review",
        dishes: [
          {
            mealDate: "2026-12-21",
            mealType: "dinner",
            dishName: "Lauki Chana Dal",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-21",
            mealType: "dinner",
            dishName: "Jeera Rice",
            category: "rice",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: wardenId, sourceLabel: "manual_review" },
    );

    assert.equal(updatedCampus.action, "updated");
    assert.equal(updatedCampus.menu.id, campusMenuId);
    assert.equal(updatedCampus.menu.datasetTag, APP_DATASET_TAG);
    assert.equal(updatedCampus.menu.sourceLabel, "manual_review");
    const retainedCampusDish = updatedCampus.menu.dishes.find(
      (d) => d.dishName === "Lauki Chana Dal",
    );
    assert.equal(retainedCampusDish?.id, campusDishId);

    // Confirm demo reset preflight now protects this app-owned menu referencing a demo profile.
    const blockers = await checkDemoResetBlockers(client, DEMO_DATASET_TAG);
    assert.ok(blockers.some((b) => b.key === "mess_menus_demo_uploader"));

    // Hostel-block demo-seeded menu
    const blockMenuRes = await client.query<{ id: string }>(
      `INSERT INTO mess_menus (
         title, week_start_date, hostel_block, status, source_label, uploaded_by, dataset_tag
       )
       VALUES ('Seeded Block B Menu', '2026-12-21', 'B', 'published', 'demo_fixture', $1, $2)
       RETURNING id`,
      [wardenId, DEMO_DATASET_TAG],
    );
    const blockMenuId = blockMenuRes.rows[0]?.id;
    assert.ok(blockMenuId);

    const blockDishRes = await client.query<{ id: string }>(
      `INSERT INTO mess_menu_items (menu_id, meal_date, meal_type, dish_name, category, is_veg, display_order)
       VALUES ($1, '2026-12-21', 'lunch', 'Kadhi Pakora', 'main', TRUE, 1)
       RETURNING id`,
      [blockMenuId],
    );
    const blockDishId = blockDishRes.rows[0]?.id;
    assert.ok(blockDishId);

    const updatedBlock = await saveMenuInTransaction(
      client,
      {
        title: "Edited Block B Menu",
        weekStartDate: "2026-12-21",
        hostelBlock: "B",
        sourceLabel: "manual_review",
        dishes: [
          {
            mealDate: "2026-12-21",
            mealType: "lunch",
            dishName: "Kadhi Pakora",
            category: "main",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: wardenId, sourceLabel: "manual_review" },
    );

    assert.equal(updatedBlock.action, "updated");
    assert.equal(updatedBlock.menu.id, blockMenuId);
    assert.equal(updatedBlock.menu.datasetTag, APP_DATASET_TAG);
    assert.equal(updatedBlock.menu.dishes[0]?.id, blockDishId);
  });
});

test("B. removing a dish with an existing dish-level rating is refused without modifying data", async () => {
  await withIsolatedSchema(async (client) => {
    const studentRes = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('STU-A01', 'Dish Rater', 'student', 'A')
       RETURNING id`,
    );
    const studentId = studentRes.rows[0]?.id;
    assert.ok(studentId);

    const created = await saveMenuInTransaction(
      client,
      {
        title: "Original Dish Menu",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "demo_extraction",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Tinda Masala",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Plain Roti",
            category: "bread",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "demo_extraction" },
    );
    const tindaDish = created.menu.dishes.find((d) => d.dishName === "Tinda Masala");
    assert.ok(tindaDish);

    // Add a legacy dish-level rating referencing Tinda Masala.
    await client.query(
      `INSERT INTO mess_pulse_ratings (user_id, menu_item_id, rating, comment, rating_scope)
       VALUES ($1, $2, 1, 'Do not delete me', 'dish')`,
      [studentId, tindaDish.id],
    );

    await assert.rejects(
      () =>
        saveMenuInTransaction(
          client,
          {
            title: "Should Not Apply",
            weekStartDate: "2026-12-28",
            hostelBlock: null,
            sourceLabel: "manual_review",
            dishes: [
              {
                mealDate: "2026-12-28",
                mealType: "dinner",
                dishName: "Plain Roti",
                category: "bread",
                isVeg: true,
              },
            ],
          },
          { uploadedByUserId: null, sourceLabel: "manual_review" },
        ),
      (err: unknown) => {
        assert.ok(err instanceof MenuDishRatingsProtectedError);
        assert.equal(err.protectedRatingCount, 1);
        assert.match(err.message, /1 existing rating/);
        assert.match(err.message, /Tinda Masala/);
        return true;
      },
    );

    // Confirm menu title, both dishes, and rating are completely unchanged.
    const menuCheck = await client.query<{ title: string }>(
      "SELECT title FROM mess_menus WHERE id = $1",
      [created.menu.id],
    );
    assert.equal(menuCheck.rows[0]?.title, "Original Dish Menu");

    const dishCount = await client.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM mess_menu_items WHERE menu_id = $1",
      [created.menu.id],
    );
    assert.equal(Number(dishCount.rows[0]?.cnt), 2);

    const ratingCheck = await client.query<{ comment: string; rating: number }>(
      "SELECT comment, rating FROM mess_pulse_ratings WHERE menu_item_id = $1",
      [tindaDish.id],
    );
    assert.equal(ratingCheck.rows.length, 1);
    assert.equal(ratingCheck.rows[0]?.rating, 1);
    assert.equal(ratingCheck.rows[0]?.comment, "Do not delete me");
  });
});

test("C. removing a dish with an existing meal-level rating is refused and preserves the rating", async () => {
  await withIsolatedSchema(async (client) => {
    const studentRes = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('STU-B01', 'Meal Rater', 'student', 'B')
       RETURNING id`,
    );
    const studentId = studentRes.rows[0]?.id;
    assert.ok(studentId);

    await saveMenuInTransaction(
      client,
      {
        title: "Original Meal Menu",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "demo_extraction",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Lauki Dal",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Steamed Rice",
            category: "rice",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "demo_extraction" },
    );

    // Meal-level rating anchors to the first dish (Lauki Dal).
    const rated = await upsertMealPulseRatingInTransaction(client, studentId, {
      mealDate: "2026-12-28",
      mealType: "dinner",
      rating: 2,
      reason: "repetitive",
      comment: "Meal-level feedback must survive.",
    });
    assert.equal(rated.action, "created");

    await assert.rejects(
      () =>
        saveMenuInTransaction(
          client,
          {
            title: "Blocked Meal Update",
            weekStartDate: "2026-12-28",
            hostelBlock: null,
            sourceLabel: "manual_review",
            dishes: [
              {
                mealDate: "2026-12-28",
                mealType: "dinner",
                dishName: "Steamed Rice",
                category: "rice",
                isVeg: true,
              },
            ],
          },
          { uploadedByUserId: null, sourceLabel: "manual_review" },
        ),
      (err: unknown) => {
        assert.ok(err instanceof MenuDishRatingsProtectedError);
        assert.equal(err.protectedRatingCount, 1);
        assert.match(err.message, /Lauki Dal/);
        return true;
      },
    );

    const pulse = await getMealPulseFromClient(client, {
      studentUserId: studentId,
      mealDate: "2026-12-28",
      mealType: "dinner",
    });
    assert.equal(pulse.menuTitle, "Original Meal Menu");
    assert.equal(pulse.dishes.length, 2);
    assert.equal(pulse.studentRating?.ratingScope, "meal");
    assert.equal(pulse.studentRating?.rating, 2);
    assert.equal(pulse.studentRating?.reason, "repetitive");
    assert.equal(pulse.studentRating?.comment, "Meal-level feedback must survive.");
  });
});

test("D. removing an unrated dish succeeds and leaves retained dishes intact", async () => {
  await withIsolatedSchema(async (client) => {
    const studentRes = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('STU-C01', 'Retained Rater', 'student', 'C')
       RETURNING id`,
    );
    const studentId = studentRes.rows[0]?.id;
    assert.ok(studentId);

    const created = await saveMenuInTransaction(
      client,
      {
        title: "Unrated Removal Menu",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "demo_extraction",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Paneer Bhurji",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Unrated Pickle",
            category: "side",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "demo_extraction" },
    );

    const paneerBefore = created.menu.dishes.find(
      (d) => d.dishName === "Paneer Bhurji",
    );
    assert.ok(paneerBefore);

    await upsertMealPulseRatingInTransaction(client, studentId, {
      mealDate: "2026-12-28",
      mealType: "dinner",
      rating: 5,
      reason: "taste",
      comment: "Great paneer!",
    });

    const updated = await saveMenuInTransaction(
      client,
      {
        title: "Unrated Removal Menu v2",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "manual_review",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Paneer Bhurji",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Tandoori Roti",
            category: "bread",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "manual_review" },
    );

    assert.equal(updated.action, "updated");
    assert.equal(updated.removedDishCount, 1);
    assert.deepEqual(
      updated.menu.dishes.map((d) => d.dishName),
      ["Paneer Bhurji", "Tandoori Roti"],
    );
    const paneerAfter = updated.menu.dishes.find(
      (d) => d.dishName === "Paneer Bhurji",
    );
    assert.equal(paneerAfter?.id, paneerBefore.id);

    const pulse = await getMealPulseFromClient(client, {
      studentUserId: studentId,
      mealDate: "2026-12-28",
      mealType: "dinner",
    });
    assert.equal(pulse.studentRating?.rating, 5);
    assert.equal(pulse.summary.totalStudentsRated, 1);
  });
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Creates a dedicated temporary schema committed so multiple independent
 * PostgreSQL connections can observe the same fixtures concurrently.
 * Always drops the schema in finally without touching public tables.
 */
async function withCommittedIsolatedSchema(
  fn: (ctx: {
    schemaName: string;
    openConnection: () => Promise<PoolClient>;
  }) => Promise<void>,
): Promise<void> {
  assert.ok(
    connectionString,
    "TEST_DATABASE_URL or DATABASE_URL must be configured to run scripts/menu-sync-pulse.db.test.ts",
  );

  const pool = new Pool({
    ...buildPoolConfig({ ...process.env, DATABASE_URL: connectionString }),
    max: 4,
  });
  const schemaName = `test_sync_conc_${crypto.randomBytes(6).toString("hex")}`;
  const openClients: PoolClient[] = [];

  const openConnection = async (): Promise<PoolClient> => {
    const client = await pool.connect();
    openClients.push(client);
    return client;
  };

  try {
    const schemaSetupClient = await pool.connect();
    try {
      await schemaSetupClient.query("BEGIN");
      await schemaSetupClient.query(`CREATE SCHEMA ${schemaName}`);
      await schemaSetupClient.query(`SET LOCAL search_path TO ${schemaName}, public`);
      await schemaSetupClient.query(readMigration("0002_domain_schema.sql"));
      await schemaSetupClient.query(readMigration("0003_mess_pulse_meal_scope.sql"));
      await schemaSetupClient.query("COMMIT");
    } catch (err) {
      try {
        await schemaSetupClient.query("ROLLBACK");
      } catch {
        // Ignore rollback errors if connection dropped.
      }
      throw err;
    } finally {
      schemaSetupClient.release();
    }

    await fn({ schemaName, openConnection });
  } finally {
    for (const client of openClients) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback errors if connection already closed or idle.
      }
      client.release();
    }

    try {
      await pool.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
    } catch {
      // Ignore cleanup errors only if connection died completely.
    }
    await pool.end();
  }
}

test("E. concurrent dish deletion and rating insert serialize via FOR UPDATE OF mi locks", async () => {
  await withCommittedIsolatedSchema(async ({ schemaName, openConnection }) => {
    const setupClient = await openConnection();
    await setupClient.query("BEGIN");
    await setupClient.query(`SET LOCAL search_path TO ${schemaName}, public`);

    const studentRes = await setupClient.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('STU-A01', 'Concurrency Student', 'student', 'A')
       RETURNING id`,
    );
    const studentId = studentRes.rows[0]?.id;
    assert.ok(studentId);

    const initialMenu = await saveMenuInTransaction(
      setupClient,
      {
        title: "Concurrency Test Menu",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "demo_extraction",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Retained Dish",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Omitted Dish",
            category: "side",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Race Dish",
            category: "rice",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "demo_extraction" },
    );
    await setupClient.query("COMMIT");

    const omittedDish = initialMenu.menu.dishes.find(
      (d) => d.dishName === "Omitted Dish",
    );
    const raceDish = initialMenu.menu.dishes.find(
      (d) => d.dishName === "Race Dish",
    );
    assert.ok(omittedDish && raceDish);

    const connMenu = await openConnection();
    const connRating = await openConnection();

    // --- Scenario 1: Menu Sync holds FOR UPDATE lock on Omitted Dish first ---
    await connMenu.query("BEGIN");
    await connMenu.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await connMenu.query("SET LOCAL statement_timeout = '10000'");

    const deleteResult = await saveMenuInTransaction(
      connMenu,
      {
        title: "Concurrency Test Menu v2",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "manual_review",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Retained Dish",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Race Dish",
            category: "rice",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "manual_review" },
    );
    assert.equal(deleteResult.removedDishCount, 1);

    // Concurrent rating insert referencing Omitted Dish must block while connMenu holds the lock.
    await connRating.query("BEGIN");
    await connRating.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await connRating.query("SET LOCAL statement_timeout = '10000'");

    let ratingSettledBeforeCommit = false;
    const pendingRatingInsert = connRating
      .query(
        `INSERT INTO mess_pulse_ratings (user_id, menu_item_id, rating, comment, rating_scope)
         VALUES ($1, $2, 2, 'Should fail after delete commits', 'dish')`,
        [studentId, omittedDish.id],
      )
      .then(
        (res) => {
          ratingSettledBeforeCommit = true;
          return { ok: true as const, res };
        },
        (err: unknown) => {
          ratingSettledBeforeCommit = true;
          return { ok: false as const, err };
        },
      );

    await delay(500);
    assert.equal(
      ratingSettledBeforeCommit,
      false,
      "Rating insert referencing locked omitted dish must remain blocked until Menu Sync commits",
    );

    // Commit Menu Sync deletion; pending rating insert must now fail with FK violation (23503).
    await connMenu.query("COMMIT");
    const insertOutcome = await pendingRatingInsert;
    assert.equal(insertOutcome.ok, false);
    assert.ok(
      typeof insertOutcome.err === "object" &&
        insertOutcome.err !== null &&
        "code" in insertOutcome.err,
    );
    assert.equal((insertOutcome.err as { code?: unknown }).code, "23503");
    await connRating.query("ROLLBACK");

    // Verify omitted dish is gone and zero ratings exist referencing it.
    await setupClient.query("BEGIN");
    await setupClient.query(`SET LOCAL search_path TO ${schemaName}, public`);
    const orphanCount = await setupClient.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM mess_pulse_ratings WHERE menu_item_id = $1",
      [omittedDish.id],
    );
    assert.equal(Number(orphanCount.rows[0]?.cnt), 0);
    await setupClient.query("COMMIT");

    // --- Scenario 2: In-flight rating insert holds FK KEY SHARE lock before Menu Sync ---
    await connRating.query("BEGIN");
    await connRating.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await connRating.query("SET LOCAL statement_timeout = '10000'");
    await connRating.query(
      `INSERT INTO mess_pulse_ratings (user_id, menu_item_id, rating, comment, rating_scope)
       VALUES ($1, $2, 1, 'In-flight rating must not be lost', 'dish')`,
      [studentId, raceDish.id],
    );

    await connMenu.query("BEGIN");
    await connMenu.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await connMenu.query("SET LOCAL statement_timeout = '10000'");

    let menuSettledWhileRatingOpen = false;
    const pendingMenuSave = saveMenuInTransaction(
      connMenu,
      {
        title: "Should Be Blocked By In-Flight Rating",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "manual_review",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Retained Dish",
            category: "main",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "manual_review" },
    ).then(
      (res) => {
        menuSettledWhileRatingOpen = true;
        return { ok: true as const, res };
      },
      (err: unknown) => {
        menuSettledWhileRatingOpen = true;
        return { ok: false as const, err };
      },
    );

    await delay(500);
    assert.equal(
      menuSettledWhileRatingOpen,
      false,
      "Menu Sync deletion must block on FOR UPDATE OF mi while an in-flight rating holds FOR KEY SHARE",
    );

    // Commit rating; Menu Sync wakes up, observes the committed rating, and refuses deletion.
    await connRating.query("COMMIT");
    const menuOutcome = await pendingMenuSave;
    assert.equal(menuOutcome.ok, false);
    assert.ok(menuOutcome.err instanceof MenuDishRatingsProtectedError);
    assert.equal(menuOutcome.err.protectedRatingCount, 1);
    assert.match(menuOutcome.err.message, /Race Dish/);
    await connMenu.query("ROLLBACK");

    // Verify both Race Dish and its committed rating survived intact.
    await setupClient.query("BEGIN");
    await setupClient.query(`SET LOCAL search_path TO ${schemaName}, public`);
    const survivedDish = await setupClient.query<{ id: string }>(
      "SELECT id FROM mess_menu_items WHERE id = $1",
      [raceDish.id],
    );
    assert.equal(survivedDish.rows.length, 1);
    const survivedRating = await setupClient.query<{ comment: string }>(
      "SELECT comment FROM mess_pulse_ratings WHERE menu_item_id = $1",
      [raceDish.id],
    );
    assert.equal(survivedRating.rows.length, 1);
    assert.equal(
      survivedRating.rows[0]?.comment,
      "In-flight rating must not be lost",
    );
    await setupClient.query("COMMIT");
  });
});

function createDeferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
} {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

test("F. concurrent first-time menu creation and rating insert are protected by post-upsert FOR UPDATE OF mi locks", async () => {
  await withCommittedIsolatedSchema(async ({ schemaName, openConnection }) => {
    const connA = await openConnection();
    const connB = await openConnection();

    // A. Create synthetic student on connection A (no menu exists yet for 2026-12-28).
    await connA.query("BEGIN");
    await connA.query(`SET LOCAL search_path TO ${schemaName}, public`);
    const studentRes = await connA.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('STU-A01', 'First-Create Student', 'student', 'A')
       RETURNING id`,
    );
    const studentId = studentRes.rows[0]?.id;
    assert.ok(studentId);
    await connA.query("COMMIT");

    const initialLookupFinished = createDeferred();
    const resumeConnB = createDeferred();
    let interceptedInitialLookup = false;

    // Wrap connection B so we pause right after the initial empty SELECT ... FOR UPDATE.
    const wrappedConnB: QueryableClient = {
      query: async (
        queryTextOrConfig: Parameters<PoolClient["query"]>[0],
        values?: unknown[],
      ) => {
        const result =
          values !== undefined
            ? await connB.query(queryTextOrConfig as string, values)
            : await connB.query(queryTextOrConfig as string);
        const sqlText =
          typeof queryTextOrConfig === "string"
            ? queryTextOrConfig
            : typeof queryTextOrConfig === "object" &&
                queryTextOrConfig !== null &&
                "text" in queryTextOrConfig
              ? String((queryTextOrConfig as { text: unknown }).text)
              : "";

        if (
          !interceptedInitialLookup &&
          sqlText.includes("FROM mess_menus") &&
          sqlText.includes("FOR UPDATE")
        ) {
          interceptedInitialLookup = true;
          assert.equal(
            result.rows.length,
            0,
            "Initial menu lookup on connection B must observe no existing menu",
          );
          initialLookupFinished.resolve();
          await resumeConnB.promise;
        }
        return result;
      },
    } as QueryableClient;

    // Start connection B's transaction and menu save (omitting Protected Dish).
    await connB.query("BEGIN");
    await connB.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await connB.query("SET LOCAL statement_timeout = '10000'");

    let menuSaveSettled = false;
    const pendingMenuSave = saveMenuInTransaction(
      wrappedConnB,
      {
        title: "Competing Update Menu",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "manual_review",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Retained Dish",
            category: "main",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "manual_review" },
    ).then(
      (res) => {
        menuSaveSettled = true;
        return { ok: true as const, res };
      },
      (err: unknown) => {
        menuSaveSettled = true;
        return { ok: false as const, err };
      },
    );

    // Wait until connection B confirms no menu existed and pauses before upsert.
    await initialLookupFinished.promise;

    // B. On connection A, create and commit the matching weekly menu with two dishes.
    await connA.query("BEGIN");
    await connA.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await connA.query("SET LOCAL statement_timeout = '10000'");
    const createdByA = await saveMenuInTransaction(
      connA,
      {
        title: "Original Concurrent Menu",
        weekStartDate: "2026-12-28",
        hostelBlock: null,
        sourceLabel: "demo_extraction",
        dishes: [
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Retained Dish",
            category: "main",
            isVeg: true,
          },
          {
            mealDate: "2026-12-28",
            mealType: "dinner",
            dishName: "Protected Dish",
            category: "side",
            isVeg: true,
          },
        ],
      },
      { uploadedByUserId: null, sourceLabel: "demo_extraction" },
    );
    await connA.query("COMMIT");

    const originalMenuId = createdByA.menu.id;
    const protectedDish = createdByA.menu.dishes.find(
      (d) => d.dishName === "Protected Dish",
    );
    const retainedDish = createdByA.menu.dishes.find(
      (d) => d.dishName === "Retained Dish",
    );
    assert.ok(protectedDish && retainedDish);

    // C. On connection A, start an open transaction inserting a rating on Protected Dish.
    await connA.query("BEGIN");
    await connA.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await connA.query("SET LOCAL statement_timeout = '10000'");
    await connA.query(
      `INSERT INTO mess_pulse_ratings (user_id, menu_item_id, rating, comment, rating_scope)
       VALUES ($1, $2, 1, 'Protect me during concurrent create', 'dish')`,
      [studentId, protectedDish.id],
    );

    // D. Resume connection B. Its upsert updates connection A's menu, then blocks on
    // the mandatory post-upsert FOR UPDATE OF mi lock while connection A stays open.
    resumeConnB.resolve();
    await delay(500);
    assert.equal(
      menuSaveSettled,
      false,
      "Connection B must block in the post-upsert row-locking pass while connection A holds the FK lock",
    );

    // E. Commit connection A's rating; connection B resumes, sees the rating, and refuses deletion.
    await connA.query("COMMIT");
    const menuOutcome = await pendingMenuSave;
    assert.equal(menuOutcome.ok, false);
    assert.ok(menuOutcome.err instanceof MenuDishRatingsProtectedError);
    assert.equal(menuOutcome.err.protectedRatingCount, 1);
    assert.match(menuOutcome.err.message, /Protected Dish/);
    await connB.query("ROLLBACK");

    // F. Verify original menu UUID, title, both dishes, and committed rating are intact.
    await connA.query("BEGIN");
    await connA.query(`SET LOCAL search_path TO ${schemaName}, public`);
    const menuCheck = await connA.query<{ id: string; title: string }>(
      "SELECT id, title FROM mess_menus WHERE week_start_date = '2026-12-28' AND hostel_block IS NULL",
    );
    assert.equal(menuCheck.rows.length, 1);
    assert.equal(menuCheck.rows[0]?.id, originalMenuId);
    assert.equal(menuCheck.rows[0]?.title, "Original Concurrent Menu");

    const dishesCheck = await connA.query<{ id: string; dish_name: string }>(
      "SELECT id, dish_name FROM mess_menu_items WHERE menu_id = $1 ORDER BY dish_name ASC",
      [originalMenuId],
    );
    assert.deepEqual(
      dishesCheck.rows.map((r) => ({ id: r.id, dishName: r.dish_name })),
      [
        { id: protectedDish.id, dishName: "Protected Dish" },
        { id: retainedDish.id, dishName: "Retained Dish" },
      ],
    );

    const ratingCheck = await connA.query<{ rating: number; comment: string }>(
      "SELECT rating, comment FROM mess_pulse_ratings WHERE menu_item_id = $1",
      [protectedDish.id],
    );
    assert.equal(ratingCheck.rows.length, 1);
    assert.equal(ratingCheck.rows[0]?.rating, 1);
    assert.equal(
      ratingCheck.rows[0]?.comment,
      "Protect me during concurrent create",
    );
    await connA.query("COMMIT");
  });
});
