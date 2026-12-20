import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Pool, type PoolClient } from "pg";
import { buildPoolConfig } from "../lib/db/config";
import { DEMO_DATASET_TAG } from "../lib/domain/constants";
import { loadLocalEnv } from "./load-env";
import { DemoResetBlockedError, resetDemoData } from "./reset-demo";
import { queryDemoCounts, seedDemoData } from "./seed";

loadLocalEnv();

const connectionString =
  process.env.TEST_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();

function getMigrationSql(): string {
  const fullPath = path.resolve(
    process.cwd(),
    "migrations",
    "0002_domain_schema.sql",
  );
  return fs.readFileSync(fullPath, "utf8");
}

/**
 * Runs a test callback inside an isolated temporary schema wrapped in a
 * rolled-back transaction so production/demo data is never modified.
 */
async function withIsolatedSchema(
  fn: (client: PoolClient) => Promise<void>,
): Promise<void> {
  assert.ok(
    connectionString,
    "TEST_DATABASE_URL or DATABASE_URL must be configured to run scripts/db-schema.test.ts",
  );

  const pool = new Pool(
    buildPoolConfig({ ...process.env, DATABASE_URL: connectionString }),
  );
  const client = await pool.connect();
  const schemaName = `test_mess_mode_${crypto.randomBytes(6).toString("hex")}`;

  try {
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA ${schemaName}`);
    await client.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await client.query(getMigrationSql());
    await fn(client);
  } finally {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection died.
    }
    client.release();
    await pool.end();
  }
}

async function expectPgError(
  client: PoolClient,
  savepointName: string,
  expectedCode: string,
  fn: () => Promise<unknown>,
): Promise<void> {
  await client.query(`SAVEPOINT ${savepointName}`);
  try {
    await assert.rejects(fn, (err: unknown) => {
      assert.ok(typeof err === "object" && err !== null && "code" in err);
      assert.equal((err as { code?: unknown }).code, expectedCode);
      return true;
    });
  } finally {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
    await client.query(`RELEASE SAVEPOINT ${savepointName}`);
  }
}

test("schema enforces uniqueness, valid enums, provenance, and OTP hash rules", async () => {
  await withIsolatedSchema(async (client) => {
    const profileRes = await client.query<{ id: string }>(
      `
      INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
      VALUES ('TEST-STU-1', 'Test Student One', 'student', 'A')
      RETURNING id
      `,
    );
    const userId = profileRes.rows[0]?.id;
    assert.ok(userId);

    // Student without hostel_block violates check constraint.
    await expectPgError(client, "sp_student_block", "23514", () =>
      client.query(
        `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
         VALUES ('TEST-STU-BAD', 'Bad Student', 'student', NULL)`,
      ),
    );

    // Insert a valid Skip Pact.
    const pactRes = await client.query<{ id: string }>(
      `
      INSERT INTO skip_pacts (user_id, meal_date, meal_type, slot_time, hostel_block)
      VALUES ($1, '2026-12-21', 'dinner', '19:45', 'A')
      RETURNING id
      `,
      [userId],
    );
    const pactId = pactRes.rows[0]?.id;
    assert.ok(pactId);

    // Duplicate (user_id, meal_date, meal_type) rejected.
    await expectPgError(client, "sp_dup_pact", "23505", () =>
      client.query(
        `INSERT INTO skip_pacts (user_id, meal_date, meal_type, slot_time, hostel_block)
         VALUES ($1, '2026-12-21', 'dinner', '20:30', 'A')`,
        [userId],
      ),
    );

    // Invalid slot rejected.
    await expectPgError(client, "sp_bad_slot", "23514", () =>
      client.query(
        `INSERT INTO skip_pacts (user_id, meal_date, meal_type, slot_time, hostel_block)
         VALUES ($1, '2026-12-22', 'dinner', '21:15', 'A')`,
        [userId],
      ),
    );

    // Invalid meal type rejected.
    await expectPgError(client, "sp_bad_meal", "23514", () =>
      client.query(
        `INSERT INTO skip_pacts (user_id, meal_date, meal_type, slot_time, hostel_block)
         VALUES ($1, '2026-12-22', 'brunch', '19:45', 'A')`,
        [userId],
      ),
    );

    // Cancelling without cancelled_at fails consistency check.
    await expectPgError(client, "sp_cancel_ts", "23514", () =>
      client.query(`UPDATE skip_pacts SET status = 'cancelled' WHERE id = $1`, [
        pactId,
      ]),
    );

    // Updating and cancelling in place with cancelled_at succeeds.
    await client.query(
      `UPDATE skip_pacts
       SET status = 'cancelled', cancelled_at = NOW(), slot_time = '20:30'
       WHERE id = $1`,
      [pactId],
    );

    // Food intent provenance rules.
    await expectPgError(client, "sp_bad_source", "23514", () =>
      client.query(
        `INSERT INTO food_intents (skip_pact_id, data_source, restaurant_name, item_name, quantity)
         VALUES ($1, 'unknown_source', 'Cafe', 'Roll', 1)`,
        [pactId],
      ),
    );

    // swiggy_mcp requires restaurant and item IDs.
    await expectPgError(client, "sp_mcp_ids", "23514", () =>
      client.query(
        `INSERT INTO food_intents (skip_pact_id, data_source, restaurant_name, item_name, quantity)
         VALUES ($1, 'swiggy_mcp', 'Live Rest', 'Live Item', 1)`,
        [pactId],
      ),
    );

    // Insert valid food intent and verify 1-per-pact uniqueness.
    const intentRes = await client.query<{ id: string }>(
      `INSERT INTO food_intents (
        skip_pact_id, data_source, swiggy_restaurant_id, restaurant_name,
        swiggy_item_id, item_name, quantity
      ) VALUES ($1, 'swiggy_mcp', 'rest-42', 'Live Rest', 'item-99', 'Biryani', 1)
      RETURNING id`,
      [pactId],
    );
    const intentId = intentRes.rows[0]?.id;
    assert.ok(intentId);

    await expectPgError(client, "sp_dup_intent", "23505", () =>
      client.query(
        `INSERT INTO food_intents (skip_pact_id, data_source, restaurant_name, item_name, quantity)
         VALUES ($1, 'demo_fixture', 'Demo Rest', 'Dosa', 1)`,
        [pactId],
      ),
    );

    // Batch member OTP hash check rejects plaintext OTPs and allows real hash format.
    const batchRes = await client.query<{ id: string }>(
      `INSERT INTO batch_runs (batch_code, meal_date, meal_type, hostel_block, slot_time)
       VALUES ('TEST-BATCH-1', '2026-12-21', 'dinner', 'A', '20:30')
       RETURNING id`,
    );
    const batchId = batchRes.rows[0]?.id;
    assert.ok(batchId);

    await expectPgError(client, "sp_plain_otp", "23514", () =>
      client.query(
        `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id, otp_hash)
         VALUES ($1, $2, $3, $4, '123456')`,
        [batchId, userId, pactId, intentId],
      ),
    );

    const validHash =
      "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=";
    await client.query(
      `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id, otp_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      [batchId, userId, pactId, intentId, validHash],
    );

    // Duplicate (batch_id, user_id) rejected.
    await expectPgError(client, "sp_dup_member", "23505", () =>
      client.query(
        `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id)
         VALUES ($1, $2, $3, $4)`,
        [batchId, userId, pactId, intentId],
      ),
    );
  });
});

test("schema rejects invalid ratings and non-positive quantities", async () => {
  await withIsolatedSchema(async (client) => {
    const userRes = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
       VALUES ('TEST-R-1', 'Rating Student', 'student', 'B')
       RETURNING id`,
    );
    const userId = userRes.rows[0]?.id;

    const menuRes = await client.query<{ id: string }>(
      `INSERT INTO mess_menus (title, week_start_date)
       VALUES ('Test Menu', '2026-12-21')
       RETURNING id`,
    );
    const menuId = menuRes.rows[0]?.id;

    const itemRes = await client.query<{ id: string }>(
      `INSERT INTO mess_menu_items (menu_id, meal_date, meal_type, dish_name)
       VALUES ($1, '2026-12-21', 'dinner', 'Test Dal')
       RETURNING id`,
      [menuId],
    );
    const itemId = itemRes.rows[0]?.id;

    for (const badRating of [0, 6, -1]) {
      await expectPgError(client, `sp_rating_${badRating < 0 ? "neg" : badRating}`, "23514", () =>
        client.query(
          `INSERT INTO mess_pulse_ratings (user_id, menu_item_id, rating)
           VALUES ($1, $2, $3)`,
          [userId, itemId, badRating],
        ),
      );
    }

    // Valid rating boundary values work.
    await client.query(
      `INSERT INTO mess_pulse_ratings (user_id, menu_item_id, rating)
       VALUES ($1, $2, 1)`,
      [userId, itemId],
    );
    await client.query(
      `UPDATE mess_pulse_ratings SET rating = 5 WHERE user_id = $1 AND menu_item_id = $2`,
      [userId, itemId],
    );

    const pactRes = await client.query<{ id: string }>(
      `INSERT INTO skip_pacts (user_id, meal_date, meal_type, slot_time, hostel_block)
       VALUES ($1, '2026-12-21', 'dinner', '19:45', 'B')
       RETURNING id`,
      [userId],
    );
    const pactId = pactRes.rows[0]?.id;

    for (const badQty of [0, -3]) {
      await expectPgError(client, `sp_qty_${badQty < 0 ? "neg" : badQty}`, "23514", () =>
        client.query(
          `INSERT INTO food_intents (skip_pact_id, data_source, restaurant_name, item_name, quantity)
           VALUES ($1, 'demo_fixture', 'Demo Kitchen', 'Bowl', $2)`,
          [pactId, badQty],
        ),
      );
    }

    await expectPgError(client, "sp_neg_price", "23514", () =>
      client.query(
        `INSERT INTO food_intents (
          skip_pact_id, data_source, restaurant_name, item_name, quantity, unit_price_paise
        ) VALUES ($1, 'demo_fixture', 'Demo Kitchen', 'Bowl', 1, -100)`,
        [pactId],
      ),
    );
  });
});

test("schema enforces composite foreign-key integrity on batch members", async () => {
  await withIsolatedSchema(async (client) => {
    const u1 = (
      await client.query<{ id: string }>(
        `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
         VALUES ('FK-U1', 'Student One', 'student', 'A') RETURNING id`,
      )
    ).rows[0]?.id;
    const u2 = (
      await client.query<{ id: string }>(
        `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block)
         VALUES ('FK-U2', 'Student Two', 'student', 'A') RETURNING id`,
      )
    ).rows[0]?.id;

    const p1 = (
      await client.query<{ id: string }>(
        `INSERT INTO skip_pacts (user_id, meal_date, meal_type, slot_time, hostel_block)
         VALUES ($1, '2026-12-21', 'dinner', '19:45', 'A') RETURNING id`,
        [u1],
      )
    ).rows[0]?.id;
    const p2 = (
      await client.query<{ id: string }>(
        `INSERT INTO skip_pacts (user_id, meal_date, meal_type, slot_time, hostel_block)
         VALUES ($1, '2026-12-21', 'dinner', '19:45', 'A') RETURNING id`,
        [u2],
      )
    ).rows[0]?.id;

    const i1 = (
      await client.query<{ id: string }>(
        `INSERT INTO food_intents (skip_pact_id, data_source, restaurant_name, item_name, quantity)
         VALUES ($1, 'demo_fixture', 'Demo A', 'Item A', 1) RETURNING id`,
        [p1],
      )
    ).rows[0]?.id;
    const i2 = (
      await client.query<{ id: string }>(
        `INSERT INTO food_intents (skip_pact_id, data_source, restaurant_name, item_name, quantity)
         VALUES ($1, 'demo_fixture', 'Demo B', 'Item B', 1) RETURNING id`,
        [p2],
      )
    ).rows[0]?.id;

    const batchId = (
      await client.query<{ id: string }>(
        `INSERT INTO batch_runs (batch_code, meal_date, meal_type, hostel_block, slot_time)
         VALUES ('FK-BATCH', '2026-12-21', 'dinner', 'A', '19:45') RETURNING id`,
      )
    ).rows[0]?.id;

    // Cross-user skip pact reference must fail composite FK.
    await expectPgError(client, "sp_fk_owner", "23503", () =>
      client.query(
        `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id)
         VALUES ($1, $2, $3, $4)`,
        [batchId, u1, p2, i2],
      ),
    );

    // Cross-pact food intent reference must fail composite FK.
    await expectPgError(client, "sp_fk_intent", "23503", () =>
      client.query(
        `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id)
         VALUES ($1, $2, $3, $4)`,
        [batchId, u1, p1, i2],
      ),
    );

    // Valid member succeeds and protects profile/pact from accidental deletion.
    await client.query(
      `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id)
       VALUES ($1, $2, $3, $4)`,
      [batchId, u1, p1, i1],
    );

    await expectPgError(client, "sp_del_pact", "23001", () =>
      client.query(`DELETE FROM skip_pacts WHERE id = $1`, [p1]),
    );
    await expectPgError(client, "sp_del_user", "23001", () =>
      client.query(`DELETE FROM demo_profiles WHERE id = $1`, [u1]),
    );
  });
});

test("seedDemoData is idempotent, preserves non-demo rows, and links batches validly", async () => {
  await withIsolatedSchema(async (client) => {
    // Insert an unrelated non-demo app profile that must survive seed and demo reset.
    await client.query(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block, dataset_tag)
       VALUES ('REAL-STU-01', 'Real App Record', 'student', 'A', 'app')`,
    );

    const first = await seedDemoData(client);
    const second = await seedDemoData(client);
    assert.deepEqual(second, first);

    assert.equal(second.demo_profiles, 34);
    assert.equal(second.mess_menus, 1);
    assert.equal(second.mess_menu_items, 63);
    assert.equal(second.skip_pacts, 12);
    assert.equal(second.food_intents, 11);
    assert.equal(second.batch_runs, 3);
    assert.equal(second.batch_members, 8);
    assert.equal(second.mcp_call_logs, 4);

    // Verify referential integrity and consistency of all seeded batch members.
    const integrity = await client.query<{
      mismatches: string;
      total_members: string;
    }>(
      `
      SELECT
        COUNT(*) AS total_members,
        COUNT(*) FILTER (
          WHERE sp.user_id <> bm.user_id
             OR fi.skip_pact_id <> bm.skip_pact_id
             OR sp.hostel_block <> br.hostel_block
             OR sp.meal_date <> br.meal_date
             OR sp.meal_type <> br.meal_type
             OR sp.slot_time <> br.slot_time
             OR fi.data_source <> 'demo_fixture'
        ) AS mismatches
      FROM batch_members bm
      JOIN batch_runs br ON br.id = bm.batch_id
      JOIN demo_profiles dp ON dp.id = bm.user_id
      JOIN skip_pacts sp ON sp.id = bm.skip_pact_id
      JOIN food_intents fi ON fi.id = bm.food_intent_id
      WHERE br.dataset_tag = $1
      `,
      [DEMO_DATASET_TAG],
    );
    assert.equal(Number(integrity.rows[0]?.total_members), 8);
    assert.equal(Number(integrity.rows[0]?.mismatches), 0);

    // Resetting demo data deletes only demo_seed_v1 and preserves 'app' rows.
    const reset = await resetDemoData(client, DEMO_DATASET_TAG);
    assert.equal(reset.deleted.demo_profiles, 34);
    const remaining = await client.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM demo_profiles WHERE dataset_tag = 'app'`,
    );
    assert.equal(Number(remaining.rows[0]?.count), 1);
  });
});

test("resetDemoData preflight protects non-demo dependents before deleting", async (t) => {
  await withIsolatedSchema(async (client) => {
    const initialCounts = await seedDemoData(client);

    // Unrelated app profile that must survive the entire scenario and final reset.
    const appProfileRes = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block, dataset_tag)
       VALUES ('APP-SAFE-01', 'Unrelated App User', 'student', 'A', 'app')
       RETURNING id`,
    );
    const appProfileId = appProfileRes.rows[0]?.id;
    assert.ok(appProfileId);

    const demoProfileId = (
      await client.query<{ id: string }>(
        `SELECT id FROM demo_profiles WHERE dataset_tag = $1 AND role = 'student' ORDER BY profile_code ASC LIMIT 1`,
        [DEMO_DATASET_TAG],
      )
    ).rows[0]?.id;
    assert.ok(demoProfileId);

    const demoMenuItemId = (
      await client.query<{ id: string }>(
        `SELECT mi.id
         FROM mess_menu_items mi
         JOIN mess_menus m ON m.id = mi.menu_id
         WHERE m.dataset_tag = $1
         ORDER BY mi.meal_date ASC, mi.display_order ASC
         LIMIT 1`,
        [DEMO_DATASET_TAG],
      )
    ).rows[0]?.id;
    assert.ok(demoMenuItemId);

    const demoPactWithoutIntentId = (
      await client.query<{ id: string }>(
        `SELECT sp.id
         FROM skip_pacts sp
         LEFT JOIN food_intents fi ON fi.skip_pact_id = sp.id
         WHERE sp.dataset_tag = $1 AND fi.id IS NULL
         LIMIT 1`,
        [DEMO_DATASET_TAG],
      )
    ).rows[0]?.id;
    assert.ok(demoPactWithoutIntentId);

    const demoBatchId = (
      await client.query<{ id: string }>(
        `SELECT id FROM batch_runs WHERE dataset_tag = $1 ORDER BY batch_code ASC LIMIT 1`,
        [DEMO_DATASET_TAG],
      )
    ).rows[0]?.id;
    assert.ok(demoBatchId);

    let appRatingId = "";
    let appIntentId = "";
    let appMenuId = "";
    let appBatchId = "";
    let appLogId = "";
    let appPactId = "";

    await t.test("B. refuses when app-tagged rating references a demo menu item (CASCADE)", async () => {
      const res = await client.query<{ id: string }>(
        `INSERT INTO mess_pulse_ratings (user_id, menu_item_id, rating, comment, dataset_tag)
         VALUES ($1, $2, 4, 'App rating on demo dish', 'app')
         RETURNING id`,
        [appProfileId, demoMenuItemId],
      );
      appRatingId = res.rows[0]?.id ?? "";
      assert.ok(appRatingId);

      await assert.rejects(
        () => resetDemoData(client, DEMO_DATASET_TAG),
        (err: unknown) => {
          assert.ok(err instanceof DemoResetBlockedError);
          const blocker = err.blockers.find(
            (b) => b.key === "mess_pulse_ratings_demo_menu_item",
          );
          assert.ok(blocker);
          assert.equal(blocker.action, "CASCADE");
          assert.equal(blocker.count, 1);
          return true;
        },
      );

      // Verify both the app rating and all demo seed records remain untouched.
      const ratingExists = await client.query<{ count: string }>(
        `SELECT COUNT(*) AS count FROM mess_pulse_ratings WHERE id = $1`,
        [appRatingId],
      );
      assert.equal(Number(ratingExists.rows[0]?.count), 1);
      assert.deepEqual(await queryDemoCounts(client, DEMO_DATASET_TAG), initialCounts);
    });

    await t.test("C. refuses when app-tagged food intent references a demo skip pact (CASCADE)", async () => {
      // Remove the rating blocker from B first so C specifically isolates food_intents.
      await client.query(`DELETE FROM mess_pulse_ratings WHERE id = $1`, [appRatingId]);

      const res = await client.query<{ id: string }>(
        `INSERT INTO food_intents (
           skip_pact_id, data_source, restaurant_name, item_name, quantity, dataset_tag
         ) VALUES ($1, 'demo_fixture', 'App Kitchen', 'App Bowl', 1, 'app')
         RETURNING id`,
        [demoPactWithoutIntentId],
      );
      appIntentId = res.rows[0]?.id ?? "";
      assert.ok(appIntentId);

      await assert.rejects(
        () => resetDemoData(client, DEMO_DATASET_TAG),
        (err: unknown) => {
          assert.ok(err instanceof DemoResetBlockedError);
          const blocker = err.blockers.find(
            (b) => b.key === "food_intents_demo_skip_pact",
          );
          assert.ok(blocker);
          assert.equal(blocker.action, "CASCADE");
          assert.equal(blocker.count, 1);
          return true;
        },
      );

      const intentExists = await client.query<{ count: string }>(
        `SELECT COUNT(*) AS count FROM food_intents WHERE id = $1`,
        [appIntentId],
      );
      assert.equal(Number(intentExists.rows[0]?.count), 1);
      assert.deepEqual(await queryDemoCounts(client, DEMO_DATASET_TAG), initialCounts);
    });

    await t.test("D. refuses when app-tagged records reference demo entities (SET NULL & RESTRICT)", async () => {
      // Remove food intent blocker from C so D isolates SET NULL and RESTRICT refs.
      await client.query(`DELETE FROM food_intents WHERE id = $1`, [appIntentId]);

      appMenuId =
        (
          await client.query<{ id: string }>(
            `INSERT INTO mess_menus (title, week_start_date, uploaded_by, dataset_tag)
             VALUES ('App Menu', '2027-01-04', $1, 'app')
             RETURNING id`,
            [demoProfileId],
          )
        ).rows[0]?.id ?? "";

      appBatchId =
        (
          await client.query<{ id: string }>(
            `INSERT INTO batch_runs (
               batch_code, meal_date, meal_type, hostel_block, slot_time,
               captain_user_id, dataset_tag
             ) VALUES ('APP-BATCH-01', '2027-01-04', 'dinner', 'A', '19:45', $1, 'app')
             RETURNING id`,
            [demoProfileId],
          )
        ).rows[0]?.id ?? "";

      appLogId =
        (
          await client.query<{ id: string }>(
            `INSERT INTO mcp_call_logs (
               user_id, skip_pact_id, batch_id, tool_name, data_source, status, dataset_tag
             ) VALUES ($1, $2, $3, 'app_tool', 'demo_fixture', 'success', 'app')
             RETURNING id`,
            [demoProfileId, demoPactWithoutIntentId, demoBatchId],
          )
        ).rows[0]?.id ?? "";

      appPactId =
        (
          await client.query<{ id: string }>(
            `INSERT INTO skip_pacts (
               user_id, meal_date, meal_type, slot_time, hostel_block, dataset_tag
             ) VALUES ($1, '2027-01-04', 'dinner', '19:45', 'A', 'app')
             RETURNING id`,
            [demoProfileId],
          )
        ).rows[0]?.id ?? "";

      await assert.rejects(
        () => resetDemoData(client, DEMO_DATASET_TAG),
        (err: unknown) => {
          assert.ok(err instanceof DemoResetBlockedError);
          const keys = new Set(err.blockers.map((b) => b.key));
          assert.ok(keys.has("mess_menus_demo_uploader"));
          assert.ok(keys.has("batch_runs_demo_captain"));
          assert.ok(keys.has("mcp_call_logs_demo_profile"));
          assert.ok(keys.has("mcp_call_logs_demo_skip_pact"));
          assert.ok(keys.has("mcp_call_logs_demo_batch"));
          assert.ok(keys.has("skip_pacts_demo_profile"));
          return true;
        },
      );

      // Verify none of the SET NULL foreign keys were cleared.
      const menuCheck = await client.query<{ uploaded_by: string | null }>(
        `SELECT uploaded_by FROM mess_menus WHERE id = $1`,
        [appMenuId],
      );
      assert.equal(menuCheck.rows[0]?.uploaded_by, demoProfileId);

      const batchCheck = await client.query<{ captain_user_id: string | null }>(
        `SELECT captain_user_id FROM batch_runs WHERE id = $1`,
        [appBatchId],
      );
      assert.equal(batchCheck.rows[0]?.captain_user_id, demoProfileId);

      const logCheck = await client.query<{
        user_id: string | null;
        skip_pact_id: string | null;
        batch_id: string | null;
      }>(
        `SELECT user_id, skip_pact_id, batch_id FROM mcp_call_logs WHERE id = $1`,
        [appLogId],
      );
      assert.equal(logCheck.rows[0]?.user_id, demoProfileId);
      assert.equal(logCheck.rows[0]?.skip_pact_id, demoPactWithoutIntentId);
      assert.equal(logCheck.rows[0]?.batch_id, demoBatchId);

      assert.deepEqual(await queryDemoCounts(client, DEMO_DATASET_TAG), initialCounts);
    });

    await t.test("E. succeeds after blocking dependencies are removed and keeps unrelated app data", async () => {
      await client.query(`DELETE FROM mcp_call_logs WHERE id = $1`, [appLogId]);
      await client.query(`DELETE FROM skip_pacts WHERE id = $1`, [appPactId]);
      await client.query(`DELETE FROM batch_runs WHERE id = $1`, [appBatchId]);
      await client.query(`DELETE FROM mess_menus WHERE id = $1`, [appMenuId]);

      const summary = await resetDemoData(client, DEMO_DATASET_TAG);
      assert.equal(summary.deleted.demo_profiles, 34);
      assert.equal(summary.deleted.mess_menus, 1);
      assert.equal(summary.deleted.mess_menu_items, 63);
      assert.equal(summary.deleted.skip_pacts, 12);
      assert.equal(summary.deleted.food_intents, 11);
      assert.equal(summary.deleted.batch_runs, 3);
      assert.equal(summary.deleted.batch_members, 8);
      assert.equal(summary.deleted.mcp_call_logs, 4);

      const demoAfter = await queryDemoCounts(client, DEMO_DATASET_TAG);
      assert.equal(demoAfter.demo_profiles, 0);
      assert.equal(demoAfter.mess_menus, 0);
      assert.equal(demoAfter.mess_menu_items, 0);
      assert.equal(demoAfter.mess_pulse_ratings, 0);
      assert.equal(demoAfter.skip_pacts, 0);
      assert.equal(demoAfter.food_intents, 0);
      assert.equal(demoAfter.batch_runs, 0);
      assert.equal(demoAfter.batch_members, 0);
      assert.equal(demoAfter.mcp_call_logs, 0);

      const appAfter = await client.query<{ count: string }>(
        `SELECT COUNT(*) AS count FROM demo_profiles WHERE id = $1 AND dataset_tag = 'app'`,
        [appProfileId],
      );
      assert.equal(Number(appAfter.rows[0]?.count), 1);
    });
  });
});
