import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Pool, type PoolClient } from "pg";
import { buildPoolConfig } from "../lib/db/config";
import { APP_DATASET_TAG, DEMO_DATASET_TAG } from "../lib/domain";
import { DemoFoodProvider } from "../lib/integrations/demo-food-provider";
import {
  cancelFoodIntentInTransaction,
  FoodIntentBatchedError,
  FoodIntentNotFoundError,
  FoodIntentSlotRequiredError,
  getFoodPlanViewFromClient,
  upsertFoodIntentInTransaction,
  validateFoodSelectionWithProvider,
} from "../lib/server/food-intent-service";
import {
  cancelSkipPactInTransaction,
  NoPublishedDinnerMenuError,
} from "../lib/server/skip-pact-service";
import { loadLocalEnv } from "./load-env";

loadLocalEnv();

const connectionString =
  process.env.TEST_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();

const provider = new DemoFoodProvider();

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
    "TEST_DATABASE_URL or DATABASE_URL must be configured to run scripts/food-intent.db.test.ts",
  );

  const pool = new Pool(
    buildPoolConfig({ ...process.env, DATABASE_URL: connectionString }),
  );
  const client = await pool.connect();
  const schemaName = `test_food_intent_${crypto.randomBytes(6).toString("hex")}`;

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

async function seedFixtureMenuAndStudents(client: PoolClient) {
  const menuRes = await client.query<{ id: string }>(
    `INSERT INTO mess_menus (title, week_start_date, hostel_block, status, source_label, dataset_tag)
     VALUES ('Test Week Menu', '2026-12-21', NULL, 'published', 'demo_fixture', $1)
     RETURNING id`,
    [DEMO_DATASET_TAG],
  );
  const menuId = menuRes.rows[0]?.id;
  assert.ok(menuId);

  await client.query(
    `INSERT INTO mess_menu_items (menu_id, meal_date, meal_type, dish_name, category, is_veg, display_order)
     VALUES
       ($1, '2026-12-21', 'dinner', 'Lauki Chana Dal', 'main', TRUE, 1),
       ($1, '2026-12-22', 'dinner', 'Aloo Gobhi', 'main', TRUE, 1),
       ($1, '2026-12-23', 'breakfast', 'Poha', 'main', TRUE, 1)`,
    [menuId],
  );

  const insertStudent = async (code: string, name: string, block: "A" | "B" | "C") => {
    const res = await client.query<{ id: string }>(
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block, room_label, dataset_tag)
       VALUES ($1, $2, 'student', $3, '101', $4)
       RETURNING id`,
      [code, name, block, DEMO_DATASET_TAG],
    );
    const id = res.rows[0]?.id;
    assert.ok(id);
    return { id, code, name, hostelBlock: block };
  };

  const a01 = await insertStudent("STU-A01", "Aarav A", "A");
  const a02 = await insertStudent("STU-A02", "Ananya A", "A");
  const b01 = await insertStudent("STU-B01", "Bhavin B", "B");

  return { menuId, a01, a02, b01 };
}

test("creates, updates in place (no duplicate), and cancels food intent while preserving Skip Pact", async () => {
  await withIsolatedSchema(async (client) => {
    const { a01 } = await seedFixtureMenuAndStudents(client);
    const item1 = await validateFoodSelectionWithProvider(provider, {
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
    });
    const item2 = await validateFoodSelectionWithProvider(provider, {
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-102",
    });

    // Missing slotTime when no active Skip Pact exists must fail cleanly.
    await assert.rejects(
      () =>
        upsertFoodIntentInTransaction(
          client,
          a01,
          {
            mealDate: "2026-12-21",
            mealType: "dinner",
            restaurantId: item1.restaurant.id,
            itemId: item1.item.id,
            quantity: 1,
          },
          item1,
        ),
      FoodIntentSlotRequiredError,
    );

    // Date without published dinner menu must fail cleanly.
    await assert.rejects(
      () =>
        upsertFoodIntentInTransaction(
          client,
          a01,
          {
            mealDate: "2026-12-23",
            mealType: "dinner",
            restaurantId: item1.restaurant.id,
            itemId: item1.item.id,
            quantity: 1,
            slotTime: "19:45",
          },
          item1,
        ),
      NoPublishedDinnerMenuError,
    );

    // Create food intent (atomically creates matching dinner Skip Pact).
    const created = await upsertFoodIntentInTransaction(
      client,
      a01,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: item1.restaurant.id,
        itemId: item1.item.id,
        quantity: 1,
        slotTime: "19:45",
      },
      item1,
    );
    assert.equal(created.action, "created");
    assert.equal(created.skipPactAction, "created");
    assert.equal(created.intent.restaurantId, "fixture-rest-001");
    assert.equal(created.intent.itemId, "fixture-item-101");
    assert.equal(created.intent.unitPricePaise, 21900);
    assert.equal(created.intent.dataSource, "demo_fixture");
    assert.equal(created.skipPact.pact?.slotTime, "19:45");

    const dbRow = await client.query<{ dataset_tag: string }>(
      `SELECT dataset_tag FROM food_intents WHERE id = $1`,
      [created.intent.id],
    );
    assert.equal(dbRow.rows[0]?.dataset_tag, APP_DATASET_TAG);

    // Update food intent in place — same intent UUID, no duplicate row.
    const updated = await upsertFoodIntentInTransaction(
      client,
      a01,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: item2.restaurant.id,
        itemId: item2.item.id,
        quantity: 2,
      },
      item2,
    );
    assert.equal(updated.action, "updated");
    assert.equal(updated.skipPactAction, "unchanged");
    assert.equal(updated.intent.id, created.intent.id);
    assert.equal(updated.intent.skipPactId, created.intent.skipPactId);
    assert.equal(updated.intent.itemId, "fixture-item-102");
    assert.equal(updated.intent.quantity, 2);

    const countRes = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM food_intents WHERE skip_pact_id = $1`,
      [created.intent.skipPactId],
    );
    assert.equal(Number(countRes.rows[0]?.count), 1);

    // Cancel food intent leaves Skip Pact active and untouched.
    const cancelled = await cancelFoodIntentInTransaction(client, a01, {
      mealDate: "2026-12-21",
    });
    assert.equal(cancelled.action, "cancelled");
    assert.equal(cancelled.deletedIntentId, created.intent.id);
    assert.equal(cancelled.foodPlan.intent, null);
    assert.equal(cancelled.foodPlan.activeSkipPactStatus, "active");

    // Cancelling again throws FoodIntentNotFoundError.
    await assert.rejects(
      () =>
        cancelFoodIntentInTransaction(client, a01, {
          mealDate: "2026-12-21",
        }),
      FoodIntentNotFoundError,
    );
  });
});

test("enforces student isolation and rejects modification/cancellation of batched intents", async () => {
  await withIsolatedSchema(async (client) => {
    const { a01, a02 } = await seedFixtureMenuAndStudents(client);
    const item1 = await validateFoodSelectionWithProvider(provider, {
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
    });

    const a01Created = await upsertFoodIntentInTransaction(
      client,
      a01,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: item1.restaurant.id,
        itemId: item1.item.id,
        quantity: 1,
        slotTime: "19:45",
      },
      item1,
    );

    // Student a02 cannot see or cancel a01's intent.
    const a02View = await getFoodPlanViewFromClient(client, {
      student: a02,
      mealDate: "2026-12-21",
    });
    assert.equal(a02View.intent, null);
    await assert.rejects(
      () => cancelFoodIntentInTransaction(client, a02, { mealDate: "2026-12-21" }),
      FoodIntentNotFoundError,
    );

    // Link a01's pact + intent into a demo batch_runs/batch_members record and mark batched.
    await client.query(
      `UPDATE skip_pacts SET status = 'batched' WHERE id = $1`,
      [a01Created.intent.skipPactId],
    );
    const batchRes = await client.query<{ id: string }>(
      `INSERT INTO batch_runs (batch_code, meal_date, meal_type, hostel_block, slot_time, captain_user_id, status, dataset_tag)
       VALUES ('BATCH-TEST-A-1945', '2026-12-21', 'dinner', 'A', '19:45', $1, 'ready', $2)
       RETURNING id`,
      [a01.id, DEMO_DATASET_TAG],
    );
    await client.query(
      `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id, status)
       VALUES ($1, $2, $3, $4, 'joined')`,
      [
        batchRes.rows[0]?.id,
        a01.id,
        a01Created.intent.skipPactId,
        a01Created.intent.id,
      ],
    );

    // Batched intent cannot be updated or removed.
    await assert.rejects(
      () =>
        upsertFoodIntentInTransaction(
          client,
          a01,
          {
            mealDate: "2026-12-21",
            mealType: "dinner",
            restaurantId: item1.restaurant.id,
            itemId: item1.item.id,
            quantity: 3,
          },
          item1,
        ),
      FoodIntentBatchedError,
    );

    await assert.rejects(
      () => cancelFoodIntentInTransaction(client, a01, { mealDate: "2026-12-21" }),
      FoodIntentBatchedError,
    );

    // Read-only view accurately exposes locked batch status without private fields.
    const a01View = await getFoodPlanViewFromClient(client, {
      student: a01,
      mealDate: "2026-12-21",
    });
    assert.equal(a01View.intent?.hasBatchMemberReference, true);
    assert.equal(a01View.intent?.isLockedInBatch, true);
    assert.equal(a01View.intent?.linkedBatchMemberStatus, "joined");
    assert.equal(a01View.intent?.linkedBatchStatus, "ready");
    const slot1945 = a01View.groupSummary?.slots.find((s) => s.slotTime === "19:45");
    assert.equal(slot1945?.kind, "existing_batch_linked");
    assert.equal(slot1945?.existingBatch?.batchCode, "BATCH-TEST-A-1945");
    assert.equal(slot1945?.existingBatch?.memberCount, 1);
  });
});

test("group coordination isolates hostel blocks, excludes cancelled Skip Pacts, and omits private fields", async () => {
  await withIsolatedSchema(async (client) => {
    const { a01, a02, b01 } = await seedFixtureMenuAndStudents(client);
    const bowl = await validateFoodSelectionWithProvider(provider, {
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
    });
    const biryani = await validateFoodSelectionWithProvider(provider, {
      restaurantId: "fixture-rest-002",
      itemId: "fixture-item-201",
    });

    await upsertFoodIntentInTransaction(
      client,
      a01,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: bowl.restaurant.id,
        itemId: bowl.item.id,
        quantity: 1,
        slotTime: "19:45",
      },
      bowl,
    );
    await upsertFoodIntentInTransaction(
      client,
      a02,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: bowl.restaurant.id,
        itemId: bowl.item.id,
        quantity: 2,
        slotTime: "19:45",
      },
      bowl,
    );
    // Block B student — must NOT appear in Block A's summary.
    await upsertFoodIntentInTransaction(
      client,
      b01,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: biryani.restaurant.id,
        itemId: biryani.item.id,
        quantity: 3,
        slotTime: "19:45",
      },
      biryani,
    );

    const a01View = await getFoodPlanViewFromClient(client, {
      student: a01,
      mealDate: "2026-12-21",
    });
    const slot1945 = a01View.groupSummary?.slots.find((s) => s.slotTime === "19:45");
    assert.equal(slot1945?.kind, "suggested_match");
    assert.equal(slot1945?.totalStudents, 2);
    assert.equal(slot1945?.totalQuantity, 3);
    assert.equal(slot1945?.proposedRestaurant?.restaurantId, "fixture-rest-001");
    assert.equal(slot1945?.proposedItem?.itemId, "fixture-item-101");

    // Ensure no private student fields leak in the serialized groupSummary.
    const serialized = JSON.stringify(a01View.groupSummary);
    assert.equal(serialized.includes("Aarav"), false);
    assert.equal(serialized.includes("Ananya"), false);
    assert.equal(serialized.includes("Bhavin"), false);
    assert.equal(serialized.includes("STU-A01"), false);
    assert.equal(serialized.includes("STU-A02"), false);
    assert.equal(serialized.includes("otp_hash"), false);
    assert.equal(serialized.includes(a02.id), false);

    // Cancelling a02's Skip Pact removes a02 from active group coordination.
    await cancelSkipPactInTransaction(client, a02, { mealDate: "2026-12-21" });
    const afterCancel = await getFoodPlanViewFromClient(client, {
      student: a01,
      mealDate: "2026-12-21",
    });
    const slotAfter = afterCancel.groupSummary?.slots.find((s) => s.slotTime === "19:45");
    assert.equal(slotAfter?.kind, "solo_interest");
    assert.equal(slotAfter?.totalStudents, 1);

    // Cancelled Skip Pact owner sees their saved intent marked as cancelled/paused.
    const a02After = await getFoodPlanViewFromClient(client, {
      student: a02,
      mealDate: "2026-12-21",
    });
    assert.equal(a02After.intent?.skipPactStatus, "cancelled");
  });
});

test("aligns lock detection and group coordination for active Skip Pacts with live or cancelled batch references", async () => {
  await withIsolatedSchema(async (client) => {
    const { a01, a02 } = await seedFixtureMenuAndStudents(client);
    const bowl = await validateFoodSelectionWithProvider(provider, {
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
    });

    // Case 1: Active Skip Pact with non-cancelled batch membership in a non-cancelled batch run.
    const a01Intent = await upsertFoodIntentInTransaction(
      client,
      a01,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: bowl.restaurant.id,
        itemId: bowl.item.id,
        quantity: 1,
        slotTime: "19:45",
      },
      bowl,
    );
    const liveBatchRes = await client.query<{ id: string }>(
      `INSERT INTO batch_runs (batch_code, meal_date, meal_type, hostel_block, slot_time, captain_user_id, status, dataset_tag)
       VALUES ('BATCH-LIVE-A-1945', '2026-12-21', 'dinner', 'A', '19:45', $1, 'ready', $2)
       RETURNING id`,
      [a01.id, DEMO_DATASET_TAG],
    );
    await client.query(
      `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id, status)
       VALUES ($1, $2, $3, $4, 'joined')`,
      [
        liveBatchRes.rows[0]?.id,
        a01.id,
        a01Intent.intent.skipPactId,
        a01Intent.intent.id,
      ],
    );

    const a01View = await getFoodPlanViewFromClient(client, {
      student: a01,
      mealDate: "2026-12-21",
    });
    assert.equal(a01View.intent?.skipPactStatus, "active");
    assert.equal(a01View.intent?.hasBatchMemberReference, true);
    assert.equal(a01View.intent?.isLockedInBatch, true);
    assert.equal(a01View.intent?.linkedBatchMemberStatus, "joined");
    assert.equal(a01View.intent?.linkedBatchStatus, "ready");

    // Must not be counted as open/unbatched in group coordination.
    const liveSlot = a01View.groupSummary?.slots.find((s) => s.slotTime === "19:45");
    assert.equal(liveSlot?.kind, "existing_batch_linked");
    assert.equal(liveSlot?.batchedStudents, 1);
    assert.equal(liveSlot?.openStudents, 0);

    // Mutations must be rejected with FoodIntentBatchedError (HTTP 409).
    await assert.rejects(
      () =>
        upsertFoodIntentInTransaction(
          client,
          a01,
          {
            mealDate: "2026-12-21",
            mealType: "dinner",
            restaurantId: bowl.restaurant.id,
            itemId: bowl.item.id,
            quantity: 2,
          },
          bowl,
        ),
      FoodIntentBatchedError,
    );
    await assert.rejects(
      () => cancelFoodIntentInTransaction(client, a01, { mealDate: "2026-12-21" }),
      FoodIntentBatchedError,
    );

    // Case 2: Active Skip Pact with ONLY a cancelled batch-member reference (in a cancelled batch run).
    const a02Intent = await upsertFoodIntentInTransaction(
      client,
      a02,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: bowl.restaurant.id,
        itemId: bowl.item.id,
        quantity: 1,
        slotTime: "20:30",
      },
      bowl,
    );
    const cancelledBatchRes = await client.query<{ id: string }>(
      `INSERT INTO batch_runs (batch_code, meal_date, meal_type, hostel_block, slot_time, captain_user_id, status, dataset_tag)
       VALUES ('BATCH-CANC-A-2030', '2026-12-21', 'dinner', 'A', '20:30', $1, 'cancelled', $2)
       RETURNING id`,
      [a02.id, DEMO_DATASET_TAG],
    );
    await client.query(
      `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id, status)
       VALUES ($1, $2, $3, $4, 'cancelled')`,
      [
        cancelledBatchRes.rows[0]?.id,
        a02.id,
        a02Intent.intent.skipPactId,
        a02Intent.intent.id,
      ],
    );

    const a02View = await getFoodPlanViewFromClient(client, {
      student: a02,
      mealDate: "2026-12-21",
    });
    // Still locked because any batch_members reference blocks mutation (FK RESTRICT policy).
    assert.equal(a02View.intent?.skipPactStatus, "active");
    assert.equal(a02View.intent?.hasBatchMemberReference, true);
    assert.equal(a02View.intent?.isLockedInBatch, true);
    assert.equal(a02View.intent?.linkedBatchMemberStatus, "cancelled");
    assert.equal(a02View.intent?.linkedBatchStatus, "cancelled");

    // Not treated as an active batch in group coordination.
    const cancelledSlot = a02View.groupSummary?.slots.find((s) => s.slotTime === "20:30");
    assert.equal(cancelledSlot?.kind, "solo_interest");
    assert.equal(cancelledSlot?.batchedStudents, 0);
    assert.equal(cancelledSlot?.openStudents, 1);
    assert.equal(cancelledSlot?.existingBatch, null);

    // Mutations must still be rejected with FoodIntentBatchedError (HTTP 409).
    await assert.rejects(
      () =>
        upsertFoodIntentInTransaction(
          client,
          a02,
          {
            mealDate: "2026-12-21",
            mealType: "dinner",
            restaurantId: bowl.restaurant.id,
            itemId: bowl.item.id,
            quantity: 2,
          },
          bowl,
        ),
      FoodIntentBatchedError,
    );
    await assert.rejects(
      () => cancelFoodIntentInTransaction(client, a02, { mealDate: "2026-12-21" }),
      FoodIntentBatchedError,
    );
  });
});

test("non-cancelled batch membership in a cancelled batch run locks intent but stays open in coordination", async () => {
  await withIsolatedSchema(async (client) => {
    const { a01 } = await seedFixtureMenuAndStudents(client);
    const bowl = await validateFoodSelectionWithProvider(provider, {
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
    });

    const created = await upsertFoodIntentInTransaction(
      client,
      a01,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: bowl.restaurant.id,
        itemId: bowl.item.id,
        quantity: 1,
        slotTime: "19:45",
      },
      bowl,
    );
    const cancelledBatchRes = await client.query<{ id: string }>(
      `INSERT INTO batch_runs (batch_code, meal_date, meal_type, hostel_block, slot_time, captain_user_id, status, dataset_tag)
       VALUES ('BATCH-CANC-RUN-A', '2026-12-21', 'dinner', 'A', '19:45', $1, 'cancelled', $2)
       RETURNING id`,
      [a01.id, DEMO_DATASET_TAG],
    );
    await client.query(
      `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id, status)
       VALUES ($1, $2, $3, $4, 'joined')`,
      [
        cancelledBatchRes.rows[0]?.id,
        a01.id,
        created.intent.skipPactId,
        created.intent.id,
      ],
    );

    const view = await getFoodPlanViewFromClient(client, {
      student: a01,
      mealDate: "2026-12-21",
    });
    assert.equal(view.intent?.hasBatchMemberReference, true);
    assert.equal(view.intent?.isLockedInBatch, true);
    assert.equal(view.intent?.linkedBatchMemberStatus, "joined");
    assert.equal(view.intent?.linkedBatchStatus, "cancelled");

    const slot = view.groupSummary?.slots.find((s) => s.slotTime === "19:45");
    assert.equal(slot?.kind, "solo_interest");
    assert.equal(slot?.batchedStudents, 0);
    assert.equal(slot?.openStudents, 1);

    await assert.rejects(
      () => cancelFoodIntentInTransaction(client, a01, { mealDate: "2026-12-21" }),
      FoodIntentBatchedError,
    );
  });
});

test("cancelled batch membership in a ready batch run exposes both statuses, locks mutations, and stays open in coordination", async () => {
  await withIsolatedSchema(async (client) => {
    const { a01 } = await seedFixtureMenuAndStudents(client);
    const bowl = await validateFoodSelectionWithProvider(provider, {
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
    });

    const created = await upsertFoodIntentInTransaction(
      client,
      a01,
      {
        mealDate: "2026-12-21",
        mealType: "dinner",
        restaurantId: bowl.restaurant.id,
        itemId: bowl.item.id,
        quantity: 1,
        slotTime: "19:45",
      },
      bowl,
    );
    const readyBatchRes = await client.query<{ id: string }>(
      `INSERT INTO batch_runs (batch_code, meal_date, meal_type, hostel_block, slot_time, captain_user_id, status, dataset_tag)
       VALUES ('BATCH-READY-MEM-CANC', '2026-12-21', 'dinner', 'A', '19:45', $1, 'ready', $2)
       RETURNING id`,
      [a01.id, DEMO_DATASET_TAG],
    );
    await client.query(
      `INSERT INTO batch_members (batch_id, user_id, skip_pact_id, food_intent_id, status)
       VALUES ($1, $2, $3, $4, 'cancelled')`,
      [
        readyBatchRes.rows[0]?.id,
        a01.id,
        created.intent.skipPactId,
        created.intent.id,
      ],
    );

    const view = await getFoodPlanViewFromClient(client, {
      student: a01,
      mealDate: "2026-12-21",
    });
    assert.equal(view.intent?.skipPactStatus, "active");
    assert.equal(view.intent?.hasBatchMemberReference, true);
    assert.equal(view.intent?.isLockedInBatch, true);
    assert.equal(view.intent?.linkedBatchMemberStatus, "cancelled");
    assert.equal(view.intent?.linkedBatchStatus, "ready");

    const slot = view.groupSummary?.slots.find((s) => s.slotTime === "19:45");
    assert.equal(slot?.kind, "solo_interest");
    assert.equal(slot?.batchedStudents, 0);
    assert.equal(slot?.openStudents, 1);

    await assert.rejects(
      () =>
        upsertFoodIntentInTransaction(
          client,
          a01,
          {
            mealDate: "2026-12-21",
            mealType: "dinner",
            restaurantId: bowl.restaurant.id,
            itemId: bowl.item.id,
            quantity: 2,
          },
          bowl,
        ),
      FoodIntentBatchedError,
    );
    await assert.rejects(
      () => cancelFoodIntentInTransaction(client, a01, { mealDate: "2026-12-21" }),
      FoodIntentBatchedError,
    );
  });
});
