import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Pool, type PoolClient } from "pg";
import { buildPoolConfig } from "../lib/db/config";
import { APP_DATASET_TAG, DEMO_DATASET_TAG } from "../lib/domain";
import {
  cancelSkipPactInTransaction,
  getHostelCommitmentSummaryFromClient,
  getSkipPactViewFromClient,
  getStudentSkipPactFromClient,
  listAvailableDinnerDatesFromClient,
  NoPublishedDinnerMenuError,
  SkipPactBatchedError,
  SkipPactNotFoundError,
  upsertSkipPactInTransaction,
} from "../lib/server/skip-pact-service";
import { loadLocalEnv } from "./load-env";

loadLocalEnv();

const connectionString =
  process.env.TEST_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();

function readMigration(filename: string): string {
  return fs.readFileSync(
    path.resolve(process.cwd(), "migrations", filename),
    "utf8",
  );
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withIsolatedSchema(
  fn: (client: PoolClient) => Promise<void>,
): Promise<void> {
  assert.ok(
    connectionString,
    "TEST_DATABASE_URL or DATABASE_URL must be configured to run scripts/skip-pact.db.test.ts",
  );

  const pool = new Pool(
    buildPoolConfig({ ...process.env, DATABASE_URL: connectionString }),
  );
  const client = await pool.connect();
  const schemaName = `test_skip_pact_${crypto.randomBytes(6).toString("hex")}`;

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

async function withCommittedIsolatedSchema(
  fn: (pool: Pool, schemaName: string) => Promise<void>,
): Promise<void> {
  assert.ok(
    connectionString,
    "TEST_DATABASE_URL or DATABASE_URL must be configured to run scripts/skip-pact.db.test.ts",
  );

  const pool = new Pool(
    buildPoolConfig({ ...process.env, DATABASE_URL: connectionString, DATABASE_POOL_MAX: "4" }),
  );
  const setupClient = await pool.connect();
  const schemaName = `test_skip_pact_cc_${crypto.randomBytes(6).toString("hex")}`;

  try {
    await setupClient.query("BEGIN");
    await setupClient.query(`CREATE SCHEMA ${schemaName}`);
    await setupClient.query(`SET LOCAL search_path TO ${schemaName}, public`);
    await setupClient.query(readMigration("0002_domain_schema.sql"));
    await setupClient.query(readMigration("0003_mess_pulse_meal_scope.sql"));
    await setupClient.query("COMMIT");
    setupClient.release();

    await fn(pool, schemaName);
  } finally {
    const cleanupClient = await pool.connect();
    try {
      await cleanupClient.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
    } finally {
      cleanupClient.release();
      await pool.end();
    }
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

  // Published dinner menus on 2026-12-21 and 2026-12-22; breakfast only on 2026-12-23.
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
      `INSERT INTO demo_profiles (profile_code, display_name, role, hostel_block, dataset_tag)
       VALUES ($1, $2, 'student', $3, $4)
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
  const c01 = await insertStudent("STU-C01", "Charvi C", "C");
  const c03 = await insertStudent("STU-C03", "Chirag C", "C");

  return { menuId, a01, a02, b01, c01, c03 };
}

test("creates, updates in place, cancels, and reactivates Skip Pact while preserving UUID", async () => {
  await withIsolatedSchema(async (client) => {
    const { a02 } = await seedFixtureMenuAndStudents(client);

    // Initially no pact exists.
    const initial = await getStudentSkipPactFromClient(client, {
      studentUserId: a02.id,
      mealDate: "2026-12-21",
    });
    assert.equal(initial, null);

    // A. Create a new pact.
    const created = await upsertSkipPactInTransaction(client, a02, {
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "19:45",
      reason: "  Skipping lauki dal.  ",
    });
    assert.equal(created.action, "created");
    assert.equal(created.pact.status, "active");
    assert.equal(created.pact.slotTime, "19:45");
    assert.equal(created.pact.hostelBlock, "A");
    assert.equal(created.pact.reason, "Skipping lauki dal.");
    assert.equal(created.pact.cancelledAt, null);
    assert.equal(created.pact.datasetTag, APP_DATASET_TAG);

    const originalId = created.pact.id;

    // B. Update existing active pact in place (same UUID, no duplicate row).
    const updated = await upsertSkipPactInTransaction(client, a02, {
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "20:30",
      reason: "Late lab — moving to 8:30 PM",
    });
    assert.equal(updated.action, "updated");
    assert.equal(updated.pact.id, originalId);
    assert.equal(updated.pact.slotTime, "20:30");
    assert.equal(updated.pact.reason, "Late lab — moving to 8:30 PM");
    assert.equal(updated.pact.status, "active");
    assert.equal(updated.pact.cancelledAt, null);

    const countAfterUpdate = await client.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM skip_pacts WHERE user_id = $1 AND meal_date = '2026-12-21' AND meal_type = 'dinner'",
      [a02.id],
    );
    assert.equal(countAfterUpdate.rows[0]?.cnt, "1");

    // D. Cancel active pact (record retained, cancelled_at populated).
    const cancelled = await cancelSkipPactInTransaction(client, a02, {
      mealDate: "2026-12-21",
    });
    assert.equal(cancelled.action, "cancelled");
    assert.equal(cancelled.pact.id, originalId);
    assert.equal(cancelled.pact.status, "cancelled");
    assert.ok(cancelled.pact.cancelledAt !== null);

    // Idempotent repeat cancel does not error or delete.
    const repeatCancel = await cancelSkipPactInTransaction(client, a02, {
      mealDate: "2026-12-21",
    });
    assert.equal(repeatCancel.action, "already_cancelled");
    assert.equal(repeatCancel.pact.id, originalId);
    assert.equal(repeatCancel.pact.status, "cancelled");
    assert.equal(repeatCancel.pact.cancelledAt, cancelled.pact.cancelledAt);

    // C. Reactivate cancelled pact in place (same UUID, active, cancelled_at NULL).
    const reactivated = await upsertSkipPactInTransaction(client, a02, {
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "19:45",
      reason: "Changed my mind, back in",
    });
    assert.equal(reactivated.action, "reactivated");
    assert.equal(reactivated.pact.id, originalId);
    assert.equal(reactivated.pact.status, "active");
    assert.equal(reactivated.pact.slotTime, "19:45");
    assert.equal(reactivated.pact.reason, "Changed my mind, back in");
    assert.equal(reactivated.pact.cancelledAt, null);
    assert.equal(reactivated.pact.datasetTag, APP_DATASET_TAG);
  });
});

test("reactivating a seeded cancelled pact preserves UUID and switches dataset_tag to 'app'", async () => {
  await withIsolatedSchema(async (client) => {
    const { c03 } = await seedFixtureMenuAndStudents(client);
    const seededId = "11111111-1111-5111-8111-111111111111";

    await client.query(
      `INSERT INTO skip_pacts (
         id, user_id, meal_date, meal_type, slot_time, hostel_block,
         status, reason, cancelled_at, dataset_tag
       )
       VALUES ($1, $2, '2026-12-21', 'dinner', '20:30', 'C', 'cancelled', 'Eating in mess', '2026-12-21T11:30:00Z', $3)`,
      [seededId, c03.id, DEMO_DATASET_TAG],
    );

    const reactivated = await upsertSkipPactInTransaction(client, c03, {
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "19:45",
      reason: "Rejoining for dinner",
    });

    assert.equal(reactivated.action, "reactivated");
    assert.equal(reactivated.pact.id, seededId);
    assert.equal(reactivated.pact.status, "active");
    assert.equal(reactivated.pact.cancelledAt, null);
    assert.equal(reactivated.pact.datasetTag, APP_DATASET_TAG);
    assert.equal(reactivated.pact.slotTime, "19:45");
  });
});

test("batched pact cannot be modified or cancelled and remains unchanged in PostgreSQL", async () => {
  await withIsolatedSchema(async (client) => {
    const { a01 } = await seedFixtureMenuAndStudents(client);
    const batchedId = "22222222-2222-5222-8222-222222222222";

    await client.query(
      `INSERT INTO skip_pacts (
         id, user_id, meal_date, meal_type, slot_time, hostel_block,
         status, reason, cancelled_at, dataset_tag
       )
       VALUES ($1, $2, '2026-12-21', 'dinner', '19:45', 'A', 'batched', 'Already batched seed', NULL, $3)`,
      [batchedId, a01.id, DEMO_DATASET_TAG],
    );

    await assert.rejects(
      () =>
        upsertSkipPactInTransaction(client, a01, {
          mealDate: "2026-12-21",
          mealType: "dinner",
          slotTime: "20:30",
          reason: "Try to change batched slot",
        }),
      SkipPactBatchedError,
    );

    await assert.rejects(
      () =>
        cancelSkipPactInTransaction(client, a01, {
          mealDate: "2026-12-21",
        }),
      SkipPactBatchedError,
    );

    const rowCheck = await client.query<{
      id: string;
      status: string;
      slot_time: string;
      reason: string;
      cancelled_at: Date | null;
      dataset_tag: string;
    }>("SELECT id, status, slot_time, reason, cancelled_at, dataset_tag FROM skip_pacts WHERE id = $1", [
      batchedId,
    ]);
    assert.equal(rowCheck.rows[0]?.status, "batched");
    assert.equal(rowCheck.rows[0]?.slot_time, "19:45");
    assert.equal(rowCheck.rows[0]?.reason, "Already batched seed");
    assert.equal(rowCheck.rows[0]?.cancelled_at, null);
    assert.equal(rowCheck.rows[0]?.dataset_tag, DEMO_DATASET_TAG);
  });
});

test("rejects dates without a published dinner menu and lists only dinner dates", async () => {
  await withIsolatedSchema(async (client) => {
    const { a02 } = await seedFixtureMenuAndStudents(client);

    const dinnerDates = await listAvailableDinnerDatesFromClient(client);
    assert.deepEqual(dinnerDates, ["2026-12-21", "2026-12-22"]);

    // 2026-12-23 only has breakfast, no dinner.
    await assert.rejects(
      () =>
        upsertSkipPactInTransaction(client, a02, {
          mealDate: "2026-12-23",
          mealType: "dinner",
          slotTime: "19:45",
        }),
      NoPublishedDinnerMenuError,
    );

    // Arbitrary date with no menu at all.
    await assert.rejects(
      () =>
        upsertSkipPactInTransaction(client, a02, {
          mealDate: "2027-01-15",
          mealType: "dinner",
          slotTime: "20:30",
        }),
      NoPublishedDinnerMenuError,
    );

    // Cancelling a non-existent pact throws SkipPactNotFoundError.
    await assert.rejects(
      () =>
        cancelSkipPactInTransaction(client, a02, {
          mealDate: "2026-12-21",
        }),
      SkipPactNotFoundError,
    );
  });
});

test("hostel commitment summary counts active and batched by block/slot, excludes cancelled, and isolates students", async () => {
  await withIsolatedSchema(async (client) => {
    const { a01, a02, b01, c01, c03 } = await seedFixtureMenuAndStudents(client);

    await client.query(
      `INSERT INTO skip_pacts (
         user_id, meal_date, meal_type, slot_time, hostel_block, status, reason, cancelled_at, dataset_tag
       )
       VALUES
         ($1, '2026-12-21', 'dinner', '19:45', 'A', 'batched', 'Batched A', NULL, $6),
         ($2, '2026-12-21', 'dinner', '19:45', 'A', 'active', 'Active A', NULL, $7),
         ($3, '2026-12-21', 'dinner', '20:30', 'B', 'batched', 'Batched B', NULL, $6),
         ($4, '2026-12-21', 'dinner', '19:45', 'C', 'active', 'Active C', NULL, $7),
         ($5, '2026-12-21', 'dinner', '20:30', 'C', 'cancelled', 'Cancelled C', NOW(), $6)`,
      [a01.id, a02.id, b01.id, c01.id, c03.id, DEMO_DATASET_TAG, APP_DATASET_TAG],
    );

    const summary = await getHostelCommitmentSummaryFromClient(client, "2026-12-21");
    assert.equal(summary.totalCommitted, 4);

    const findBucket = (block: "A" | "B" | "C", slot: "19:45" | "20:30") =>
      summary.slots.find((s) => s.hostelBlock === block && s.slotTime === slot);

    assert.deepEqual(findBucket("A", "19:45"), {
      hostelBlock: "A",
      slotTime: "19:45",
      activeCount: 1,
      batchedCount: 1,
      totalCount: 2,
    });
    assert.deepEqual(findBucket("A", "20:30"), {
      hostelBlock: "A",
      slotTime: "20:30",
      activeCount: 0,
      batchedCount: 0,
      totalCount: 0,
    });
    assert.deepEqual(findBucket("B", "20:30"), {
      hostelBlock: "B",
      slotTime: "20:30",
      activeCount: 0,
      batchedCount: 1,
      totalCount: 1,
    });
    assert.deepEqual(findBucket("C", "19:45"), {
      hostelBlock: "C",
      slotTime: "19:45",
      activeCount: 1,
      batchedCount: 0,
      totalCount: 1,
    });
    assert.deepEqual(findBucket("C", "20:30"), {
      hostelBlock: "C",
      slotTime: "20:30",
      activeCount: 0,
      batchedCount: 0,
      totalCount: 0,
    });

    // H. Switching between students displays only the selected student's pact.
    const viewA01 = await getSkipPactViewFromClient(client, {
      studentUserId: a01.id,
      mealDate: "2026-12-21",
    });
    const viewB01 = await getSkipPactViewFromClient(client, {
      studentUserId: b01.id,
      mealDate: "2026-12-21",
    });
    const viewC03 = await getSkipPactViewFromClient(client, {
      studentUserId: c03.id,
      mealDate: "2026-12-21",
    });

    assert.equal(viewA01.pact?.reason, "Batched A");
    assert.equal(viewA01.pact?.hostelBlock, "A");
    assert.equal(viewB01.pact?.reason, "Batched B");
    assert.equal(viewB01.pact?.hostelBlock, "B");
    assert.equal(viewC03.pact?.status, "cancelled");
    assert.equal(viewA01.commitmentSummary.totalCommitted, 4);
    assert.equal(viewB01.commitmentSummary.totalCommitted, 4);
  });
});

test("concurrent create/update requests do not create duplicates or overwrite a batched pact", async () => {
  await withCommittedIsolatedSchema(async (pool, schemaName) => {
    const setup = await pool.connect();
    let studentA: { id: string; hostelBlock: "A" };
    let studentB: { id: string; hostelBlock: "B" };
    try {
      await setup.query("BEGIN");
      await setup.query(`SET LOCAL search_path TO ${schemaName}, public`);
      const seeded = await seedFixtureMenuAndStudents(setup);
      await setup.query("COMMIT");
      studentA = { id: seeded.a02.id, hostelBlock: "A" };
      studentB = { id: seeded.b01.id, hostelBlock: "B" };
    } finally {
      setup.release();
    }

    // Scenario 1: Two simultaneous first-time creates for the same student & date.
    const runUpsert = async (
      student: { id: string; hostelBlock: "A" | "B" },
      slotTime: "19:45" | "20:30",
      reason: string,
    ) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(`SET LOCAL search_path TO ${schemaName}, public`);
        await client.query("SET LOCAL statement_timeout = '10000'");
        const res = await upsertSkipPactInTransaction(client, student, {
          mealDate: "2026-12-21",
          mealType: "dinner",
          slotTime,
          reason,
        });
        await client.query("COMMIT");
        return res;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    };

    const [r1, r2] = await Promise.all([
      runUpsert(studentA, "19:45", "First concurrent request"),
      runUpsert(studentA, "20:30", "Second concurrent request"),
    ]);

    assert.equal(r1.pact.id, r2.pact.id);
    const actions = [r1.action, r2.action].sort();
    assert.deepEqual(actions, ["created", "updated"]);

    const checkClient = await pool.connect();
    try {
      await checkClient.query("BEGIN");
      await checkClient.query(`SET LOCAL search_path TO ${schemaName}, public`);
      const dupCheck = await checkClient.query<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM skip_pacts WHERE user_id = $1 AND meal_date = '2026-12-21' AND meal_type = 'dinner'",
        [studentA.id],
      );
      await checkClient.query("COMMIT");
      assert.equal(dupCheck.rows[0]?.cnt, "1");
    } finally {
      checkClient.release();
    }

    // Scenario 2: Connection B sees no row initially, pauses, Connection A inserts & commits a
    // batched row, then Connection B resumes — atomic ON CONFLICT WHERE status <> 'batched'
    // must reject with SkipPactBatchedError without modifying the batched row.
    const connA = await pool.connect();
    const connB = await pool.connect();
    const lookupFinished = createDeferred();
    const resumeConnB = createDeferred();
    let intercepted = false;

    const wrappedConnB = {
      async query(queryText: string, values?: unknown[]) {
        const result = await connB.query(queryText, values);
        if (
          !intercepted &&
          queryText.includes("FROM skip_pacts") &&
          queryText.includes("FOR UPDATE")
        ) {
          intercepted = true;
          assert.equal(result.rows.length, 0);
          lookupFinished.resolve();
          await resumeConnB.promise;
        }
        return result;
      },
    } as Pick<PoolClient, "query">;

    try {
      await connB.query("BEGIN");
      await connB.query(`SET LOCAL search_path TO ${schemaName}, public`);
      await connB.query("SET LOCAL statement_timeout = '10000'");

      const pendingB = upsertSkipPactInTransaction(wrappedConnB, studentB, {
        mealDate: "2026-12-22",
        mealType: "dinner",
        slotTime: "20:30",
        reason: "Should NOT overwrite batched",
      }).then(
        (res) => {
          if (!intercepted) {
            lookupFinished.reject(new Error("pendingB resolved before FOR UPDATE lookup"));
          }
          return { ok: true as const, res };
        },
        (err: unknown) => {
          if (!intercepted) {
            lookupFinished.reject(err);
          }
          return { ok: false as const, err };
        },
      );

      await lookupFinished.promise;

      await connA.query("BEGIN");
      await connA.query(`SET LOCAL search_path TO ${schemaName}, public`);
      await connA.query(
        `INSERT INTO skip_pacts (
           user_id, meal_date, meal_type, slot_time, hostel_block,
           status, reason, cancelled_at, dataset_tag
         )
         VALUES ($1, '2026-12-22', 'dinner', '19:45', 'B', 'batched', 'Committed batched', NULL, $2)`,
        [studentB.id, DEMO_DATASET_TAG],
      );
      await connA.query("COMMIT");

      resumeConnB.resolve();
      await delay(50);
      const outcomeB = await pendingB;
      assert.equal(outcomeB.ok, false);
      assert.ok(outcomeB.err instanceof SkipPactBatchedError);
      await connB.query("ROLLBACK");

      await connA.query("BEGIN");
      await connA.query(`SET LOCAL search_path TO ${schemaName}, public`);
      const finalCheck = await connA.query<{
        status: string;
        slot_time: string;
        reason: string;
        dataset_tag: string;
      }>(
        "SELECT status, slot_time, reason, dataset_tag FROM skip_pacts WHERE user_id = $1 AND meal_date = '2026-12-22' AND meal_type = 'dinner'",
        [studentB.id],
      );
      await connA.query("COMMIT");
      assert.equal(finalCheck.rows.length, 1);
      assert.equal(finalCheck.rows[0]?.status, "batched");
      assert.equal(finalCheck.rows[0]?.slot_time, "19:45");
      assert.equal(finalCheck.rows[0]?.reason, "Committed batched");
      assert.equal(finalCheck.rows[0]?.dataset_tag, DEMO_DATASET_TAG);
    } finally {
      connA.release();
      connB.release();
    }
  });
});
