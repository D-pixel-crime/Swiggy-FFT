import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { DEMO_DATASET_TAG } from "../lib/domain/constants";
import { buildDemoSeedBundle, deterministicUuid } from "./demo-seed-data";
import { loadMigrations } from "./migrate";

test("loadMigrations includes 0001 and 0002 in order", () => {
  const migrations = loadMigrations(path.resolve(process.cwd(), "migrations"));
  assert.ok(migrations.length >= 2);
  assert.equal(migrations[0]?.version, "0001_init_schema_migrations");
  assert.equal(migrations[1]?.version, "0002_domain_schema");

  const sql = migrations[1]?.sql ?? "";
  for (const table of [
    "demo_profiles",
    "mess_menus",
    "mess_menu_items",
    "mess_pulse_ratings",
    "skip_pacts",
    "food_intents",
    "batch_runs",
    "batch_members",
    "mcp_call_logs",
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE ${table}\\b`));
  }
});

test("deterministicUuid produces stable RFC-shaped UUIDs", () => {
  const a = deterministicUuid("profile:STU-A01");
  const b = deterministicUuid("profile:STU-A01");
  const c = deterministicUuid("profile:STU-A02");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("demo seed bundle meets campus counts, slots, provenance, and OTP rules", () => {
  const bundle = buildDemoSeedBundle();
  assert.equal(bundle.datasetTag, DEMO_DATASET_TAG);

  // Profiles: 33 students evenly distributed across A, B, C + 1 warden.
  const students = bundle.profiles.filter((p) => p.role === "student");
  const wardens = bundle.profiles.filter((p) => p.role === "warden");
  assert.equal(students.length, 33);
  assert.equal(wardens.length, 1);
  assert.equal(students.filter((s) => s.hostel_block === "A").length, 11);
  assert.equal(students.filter((s) => s.hostel_block === "B").length, 11);
  assert.equal(students.filter((s) => s.hostel_block === "C").length, 11);

  // Weekly menu: 7 days x 3 meals x 3 dishes = 63 items.
  assert.equal(bundle.menus.length, 1);
  assert.equal(bundle.menuItems.length, 63);
  const mealTypes = new Set(bundle.menuItems.map((item) => item.meal_type));
  assert.deepEqual([...mealTypes].sort(), ["breakfast", "dinner", "lunch"]);

  // Pulse ratings: valid 1-5 range and clearly low-rated dinner dishes.
  assert.ok(bundle.pulseRatings.length >= 50);
  for (const r of bundle.pulseRatings) {
    assert.ok(Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5);
  }
  const scoresByDish = new Map<string, number[]>();
  const dishNameById = new Map(
    bundle.menuItems.map((i) => [i.id, `${i.meal_type}:${i.dish_name}`]),
  );
  for (const r of bundle.pulseRatings) {
    const label = dishNameById.get(r.menu_item_id) ?? "";
    const list = scoresByDish.get(label) ?? [];
    list.push(r.rating);
    scoresByDish.set(label, list);
  }
  const lowRatedDinners = [...scoresByDish.entries()].filter(([label, scores]) => {
    const avg = scores.reduce((sum, n) => sum + n, 0) / scores.length;
    return label.startsWith("dinner:") && avg <= 2.0;
  });
  assert.ok(lowRatedDinners.length >= 3);

  // Skip Pacts: unique (user_id, meal_date, meal_type), both slots & all blocks.
  const pactKeys = new Set(
    bundle.skipPacts.map((p) => `${p.user_id}:${p.meal_date}:${p.meal_type}`),
  );
  assert.equal(pactKeys.size, bundle.skipPacts.length);
  assert.deepEqual(
    [...new Set(bundle.skipPacts.map((p) => p.slot_time))].sort(),
    ["19:45", "20:30"],
  );
  assert.deepEqual(
    [...new Set(bundle.skipPacts.map((p) => p.hostel_block))].sort(),
    ["A", "B", "C"],
  );

  // Food intents: all demo_fixture with positive quantities.
  for (const intent of bundle.foodIntents) {
    assert.equal(intent.data_source, "demo_fixture");
    assert.ok(intent.quantity > 0);
    assert.ok(intent.swiggy_restaurant_id.startsWith("fixture-"));
    assert.ok(intent.swiggy_item_id.startsWith("fixture-"));
  }

  // Batch members: valid hashes only when present.
  for (const member of bundle.batchMembers) {
    if (member.otp_hash !== null) {
      assert.match(member.otp_hash, /^scrypt\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
      assert.ok(member.otp_hash.length >= 32);
    }
  }
});

test("reset-demo CLI refuses to execute without explicit confirmation token", () => {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/reset-demo.ts"],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, CONFIRM_DEMO_RESET: "" },
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Refusing to reset demo data without explicit confirmation/);
});
