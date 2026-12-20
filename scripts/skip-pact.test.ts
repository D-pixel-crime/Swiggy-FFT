import assert from "node:assert/strict";
import test from "node:test";
import {
  cancelSkipPactSchema,
  parseSkipPactQueryParams,
  skipPactQuerySchema,
  upsertSkipPactSchema,
} from "../lib/validators/skip-pact";

test("upsertSkipPactSchema accepts valid dinner Skip Pact payloads", () => {
  const withReason = upsertSkipPactSchema.safeParse({
    mealDate: "2026-12-21",
    mealType: "dinner",
    slotTime: "19:45",
    reason: "  Skipping Lauki Chana Dal tonight.  ",
  });
  assert.equal(withReason.success, true);
  if (withReason.success) {
    assert.equal(withReason.data.slotTime, "19:45");
    assert.equal(withReason.data.reason, "Skipping Lauki Chana Dal tonight.");
  }

  const minimal = upsertSkipPactSchema.safeParse({
    mealDate: "2026-12-22",
    mealType: "dinner",
    slotTime: "20:30",
  });
  assert.equal(minimal.success, true);

  const nullReason = upsertSkipPactSchema.safeParse({
    mealDate: "2026-12-22",
    mealType: "dinner",
    slotTime: "20:30",
    reason: null,
  });
  assert.equal(nullReason.success, true);
});

test("upsertSkipPactSchema rejects spoofed identity, block, status, datasetTag, and pact ID", () => {
  const base = {
    mealDate: "2026-12-21",
    mealType: "dinner" as const,
    slotTime: "19:45" as const,
  };

  const spoofedPayloads = [
    { ...base, userId: "00000000-0000-0000-0000-000000000001" },
    { ...base, hostelBlock: "B" },
    { ...base, status: "batched" },
    { ...base, datasetTag: "demo_seed_v1" },
    { ...base, id: "00000000-0000-0000-0000-000000000002" },
    { ...base, pactId: "00000000-0000-0000-0000-000000000002" },
    { ...base, cancelledAt: null },
  ];

  for (const payload of spoofedPayloads) {
    assert.equal(
      upsertSkipPactSchema.safeParse(payload).success,
      false,
      `Expected spoofed payload to be rejected: ${JSON.stringify(payload)}`,
    );
  }
});

test("upsertSkipPactSchema rejects non-dinner meals, malformed dates, unsupported slots, and long reasons", () => {
  assert.equal(
    upsertSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "breakfast",
      slotTime: "19:45",
    }).success,
    false,
  );
  assert.equal(
    upsertSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "lunch",
      slotTime: "20:30",
    }).success,
    false,
  );
  assert.equal(
    upsertSkipPactSchema.safeParse({
      mealDate: "2026-02-30",
      mealType: "dinner",
      slotTime: "19:45",
    }).success,
    false,
  );
  assert.equal(
    upsertSkipPactSchema.safeParse({
      mealDate: "21-12-2026",
      mealType: "dinner",
      slotTime: "19:45",
    }).success,
    false,
  );
  assert.equal(
    upsertSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "21:00",
    }).success,
    false,
  );
  assert.equal(
    upsertSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "7:45 PM",
    }).success,
    false,
  );
  assert.equal(
    upsertSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "19:45",
      reason: "x".repeat(281),
    }).success,
    false,
  );
  assert.equal(
    upsertSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "19:45",
      reason: "x".repeat(280),
    }).success,
    true,
  );
});

test("cancelSkipPactSchema and skipPactQuerySchema enforce strict dinner-only validation", () => {
  assert.equal(
    cancelSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
    }).success,
    true,
  );
  assert.equal(
    cancelSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      userId: "attacker",
    }).success,
    false,
  );
  assert.equal(
    cancelSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      hostelBlock: "C",
    }).success,
    false,
  );
  assert.equal(
    cancelSkipPactSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "lunch",
    }).success,
    false,
  );
  assert.equal(
    cancelSkipPactSchema.safeParse({
      mealDate: "not-a-date",
      mealType: "dinner",
    }).success,
    false,
  );

  assert.equal(skipPactQuerySchema.safeParse({}).success, true);
  assert.equal(
    skipPactQuerySchema.safeParse({ date: "2026-12-21", meal: "dinner" }).success,
    true,
  );
  assert.equal(
    skipPactQuerySchema.safeParse({ date: "2026-12-21", meal: "breakfast" })
      .success,
    false,
  );
  assert.equal(
    skipPactQuerySchema.safeParse({ date: "2026-13-01" }).success,
    false,
  );
  assert.equal(
    skipPactQuerySchema.safeParse({ date: "2026-12-21", userId: "spoof" })
      .success,
    false,
  );
});

test("parseSkipPactQueryParams allows only single optional date/meal and rejects unknown or duplicate params", () => {
  // Valid date and meal.
  const validBoth = parseSkipPactQueryParams(
    new URLSearchParams("date=2026-12-21&meal=dinner"),
  );
  assert.deepEqual(validBoth, {
    success: true,
    data: { date: "2026-12-21", meal: "dinner" },
  });

  // Missing optional parameters.
  const missingBoth = parseSkipPactQueryParams(new URLSearchParams(""));
  assert.deepEqual(missingBoth, { success: true, data: {} });

  const dateOnly = parseSkipPactQueryParams(
    new URLSearchParams("date=2026-12-22"),
  );
  assert.deepEqual(dateOnly, {
    success: true,
    data: { date: "2026-12-22" },
  });

  const mealOnly = parseSkipPactQueryParams(new URLSearchParams("meal=dinner"));
  assert.deepEqual(mealOnly, {
    success: true,
    data: { meal: "dinner" },
  });

  // Unknown userId parameter.
  const unknownUserId = parseSkipPactQueryParams(
    new URLSearchParams("date=2026-12-21&meal=dinner&userId=STU-B01"),
  );
  assert.equal(unknownUserId.success, false);
  if (!unknownUserId.success) {
    assert.match(unknownUserId.error, /Unknown query parameter "userId"/);
  }

  // Unknown hostelBlock parameter.
  const unknownBlock = parseSkipPactQueryParams(
    new URLSearchParams("date=2026-12-21&hostelBlock=B"),
  );
  assert.equal(unknownBlock.success, false);
  if (!unknownBlock.success) {
    assert.match(unknownBlock.error, /Unknown query parameter "hostelBlock"/);
  }

  // Duplicate date.
  const dupDate = parseSkipPactQueryParams(
    new URLSearchParams("date=2026-12-21&date=2026-12-22"),
  );
  assert.equal(dupDate.success, false);
  if (!dupDate.success) {
    assert.match(dupDate.error, /Duplicate query parameter "date"/);
  }

  // Duplicate meal.
  const dupMeal = parseSkipPactQueryParams(
    new URLSearchParams("meal=dinner&meal=dinner"),
  );
  assert.equal(dupMeal.success, false);
  if (!dupMeal.success) {
    assert.match(dupMeal.error, /Duplicate query parameter "meal"/);
  }

  // Invalid date and non-dinner meal.
  assert.equal(
    parseSkipPactQueryParams(new URLSearchParams("date=2026-02-30")).success,
    false,
  );
  assert.equal(
    parseSkipPactQueryParams(new URLSearchParams("meal=lunch")).success,
    false,
  );
  assert.equal(
    parseSkipPactQueryParams(new URLSearchParams("date=2026-12-21&meal=breakfast"))
      .success,
    false,
  );
  assert.equal(
    parseSkipPactQueryParams(new URLSearchParams("date=")).success,
    false,
  );
});
