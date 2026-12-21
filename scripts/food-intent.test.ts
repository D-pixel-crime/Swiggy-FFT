import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGroupSlotProposal,
  FOOD_INTENT_MAX_QUANTITY,
  MenuItemNotFoundError,
  RestaurantNotFoundError,
  type GroupCoordinationItemInput,
} from "../lib/domain";
import { DemoFoodProvider } from "../lib/integrations/demo-food-provider";
import {
  FoodItemUnavailableError,
  validateFoodSelectionWithProvider,
} from "../lib/server/food-intent-service";
import {
  cancelFoodIntentSchema,
  parseFoodIntentQueryParams,
  upsertFoodIntentSchema,
} from "../lib/validators/food-intent";

const provider = new DemoFoodProvider();

test("upsertFoodIntentSchema accepts valid dinner food intent payloads", () => {
  const minimal = upsertFoodIntentSchema.safeParse({
    mealDate: "2026-12-21",
    mealType: "dinner",
    restaurantId: "fixture-rest-001",
    itemId: "fixture-item-101",
    quantity: 1,
  });
  assert.equal(minimal.success, true);

  const withSlot = upsertFoodIntentSchema.safeParse({
    mealDate: "2026-12-23",
    mealType: "dinner",
    restaurantId: "fixture-rest-003",
    itemId: "fixture-item-301",
    quantity: FOOD_INTENT_MAX_QUANTITY,
    slotTime: "20:30",
  });
  assert.equal(withSlot.success, true);
});

test("upsertFoodIntentSchema rejects spoofed identity, block, provenance, price, and ID fields", () => {
  const base = {
    mealDate: "2026-12-21",
    mealType: "dinner" as const,
    restaurantId: "fixture-rest-001",
    itemId: "fixture-item-101",
    quantity: 1,
  };

  const spoofedPayloads = [
    { ...base, userId: "00000000-0000-0000-0000-000000000001" },
    { ...base, studentId: "STU-B01" },
    { ...base, profileCode: "STU-B01" },
    { ...base, hostelBlock: "C" },
    { ...base, skipPactId: "00000000-0000-0000-0000-000000000002" },
    { ...base, foodIntentId: "00000000-0000-0000-0000-000000000003" },
    { ...base, restaurantName: "Fake Name" },
    { ...base, itemName: "Fake Dish" },
    { ...base, unitPricePaise: 100 },
    { ...base, currency: "USD" },
    { ...base, dataSource: "swiggy_mcp" },
    { ...base, datasetTag: "demo_seed_v1" },
    { ...base, status: "batched" },
    { ...base, batchId: "00000000-0000-0000-0000-000000000004" },
  ];

  for (const payload of spoofedPayloads) {
    assert.equal(
      upsertFoodIntentSchema.safeParse(payload).success,
      false,
      `Expected spoofed payload to be rejected: ${JSON.stringify(payload)}`,
    );
  }
});

test("upsertFoodIntentSchema rejects invalid mealType, date, quantity, slotTime, and IDs", () => {
  assert.equal(
    upsertFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "lunch",
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
      quantity: 1,
    }).success,
    false,
  );
  assert.equal(
    upsertFoodIntentSchema.safeParse({
      mealDate: "2026-02-30",
      mealType: "dinner",
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
      quantity: 1,
    }).success,
    false,
  );
  assert.equal(
    upsertFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
      quantity: 0,
    }).success,
    false,
  );
  assert.equal(
    upsertFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
      quantity: 21,
    }).success,
    false,
  );
  assert.equal(
    upsertFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
      quantity: 1.5,
    }).success,
    false,
  );
  assert.equal(
    upsertFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      restaurantId: "bad id with spaces",
      itemId: "fixture-item-101",
      quantity: 1,
    }).success,
    false,
  );
  assert.equal(
    upsertFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      restaurantId: "fixture-rest-001",
      itemId: "bad/item",
      quantity: 1,
    }).success,
    false,
  );
  assert.equal(
    upsertFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      restaurantId: "fixture-rest-001",
      itemId: "fixture-item-101",
      quantity: 1,
      slotTime: "21:00",
    }).success,
    false,
  );
});

test("cancelFoodIntentSchema and parseFoodIntentQueryParams strictly reject spoofed/unknown fields", () => {
  assert.equal(
    cancelFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
    }).success,
    true,
  );
  assert.equal(
    cancelFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      userId: "attacker",
    }).success,
    false,
  );
  assert.equal(
    cancelFoodIntentSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "breakfast",
    }).success,
    false,
  );

  assert.deepEqual(parseFoodIntentQueryParams(new URLSearchParams()), {
    success: true,
    data: {},
  });
  assert.deepEqual(
    parseFoodIntentQueryParams(new URLSearchParams("date=2026-12-21&meal=dinner")),
    { success: true, data: { date: "2026-12-21", meal: "dinner" } },
  );
  for (const qs of [
    "userId=spoof",
    "studentId=STU-A01",
    "hostelBlock=B",
    "date=2026-12-21&date=2026-12-22",
    "meal=lunch",
  ]) {
    assert.equal(
      parseFoodIntentQueryParams(new URLSearchParams(qs)).success,
      false,
      `Expected rejection for query "${qs}"`,
    );
  }
});

test("validateFoodSelectionWithProvider accepts valid available items and derives authoritative values", async () => {
  const selection = await validateFoodSelectionWithProvider(provider, {
    restaurantId: "fixture-rest-001",
    itemId: "fixture-item-101",
  });

  assert.equal(selection.dataSource, "demo_fixture");
  assert.equal(selection.isDemoData, true);
  assert.equal(selection.restaurant.id, "fixture-rest-001");
  assert.equal(selection.restaurant.name, "Campus Bowl Kitchen (Demo)");
  assert.equal(selection.item.id, "fixture-item-101");
  assert.equal(selection.item.name, "Paneer Tikka Rice Bowl");
  assert.equal(selection.item.pricePaise, 21900);
});

test("validateFoodSelectionWithProvider rejects invalid restaurant, missing item, mismatched pair, and unavailable item", async () => {
  await assert.rejects(
    () =>
      validateFoodSelectionWithProvider(provider, {
        restaurantId: "non-existent-rest",
        itemId: "fixture-item-101",
      }),
    RestaurantNotFoundError,
  );

  await assert.rejects(
    () =>
      validateFoodSelectionWithProvider(provider, {
        restaurantId: "fixture-rest-001",
        itemId: "non-existent-item",
      }),
    MenuItemNotFoundError,
  );

  // Item belongs to fixture-rest-002, not fixture-rest-001.
  await assert.rejects(
    () =>
      validateFoodSelectionWithProvider(provider, {
        restaurantId: "fixture-rest-001",
        itemId: "fixture-item-201",
      }),
    MenuItemNotFoundError,
  );

  // Find an unavailable item dynamically from DemoFoodProvider and verify rejection.
  const search = await provider.searchRestaurants({});
  let unavailablePair: { restaurantId: string; itemId: string } | null = null;
  for (const rest of search.restaurants) {
    const menu = await provider.getRestaurantMenu(rest.id);
    for (const category of menu.categories) {
      const unavailable = category.items.find((i) => !i.isAvailable);
      if (unavailable) {
        unavailablePair = { restaurantId: rest.id, itemId: unavailable.id };
        break;
      }
    }
    if (unavailablePair) break;
  }

  assert.ok(unavailablePair, "Expected at least one unavailable fixture item");
  await assert.rejects(
    () => validateFoodSelectionWithProvider(provider, unavailablePair),
    FoodItemUnavailableError,
  );
});

test("buildGroupSlotProposal handles empty, solo, suggested_match, tie-breaking, and existing_batch_linked", () => {
  const empty = buildGroupSlotProposal({
    hostelBlock: "A",
    slotTime: "19:45",
    intents: [],
    existingBatch: null,
  });
  assert.equal(empty.kind, "empty");
  assert.equal(empty.totalStudents, 0);
  assert.equal(empty.proposedRestaurant, null);
  assert.equal(empty.proposedItem, null);

  const solo = buildGroupSlotProposal({
    hostelBlock: "A",
    slotTime: "20:30",
    intents: [
      {
        hostelBlock: "A",
        slotTime: "20:30",
        skipPactStatus: "active",
        isCurrentStudent: true,
        restaurantId: "fixture-rest-003",
        restaurantName: "Tandoor Express (Demo)",
        itemId: "fixture-item-301",
        itemName: "Dal Makhani Mini Meal",
        quantity: 1,
        unitPricePaise: 19900,
        linkedBatchStatus: null,
      },
      // Different slot — must be excluded.
      {
        hostelBlock: "A",
        slotTime: "19:45",
        skipPactStatus: "active",
        isCurrentStudent: false,
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-101",
        itemName: "Paneer Tikka Rice Bowl",
        quantity: 2,
        unitPricePaise: 21900,
        linkedBatchStatus: null,
      },
      // Different block — must be excluded.
      {
        hostelBlock: "B",
        slotTime: "20:30",
        skipPactStatus: "active",
        isCurrentStudent: false,
        restaurantId: "fixture-rest-003",
        restaurantName: "Tandoor Express (Demo)",
        itemId: "fixture-item-301",
        itemName: "Dal Makhani Mini Meal",
        quantity: 1,
        unitPricePaise: 19900,
        linkedBatchStatus: null,
      },
    ],
    existingBatch: null,
  });
  assert.equal(solo.kind, "solo_interest");
  assert.equal(solo.totalStudents, 1);
  assert.equal(solo.includesCurrentStudent, true);
  assert.equal(solo.proposedRestaurant?.restaurantId, "fixture-rest-003");

  // Deterministic tie-breaking: same student count (2 each), higher totalQuantity wins.
  const tiedInputs: GroupCoordinationItemInput[] = [
    {
      hostelBlock: "A",
      slotTime: "19:45",
      skipPactStatus: "active",
      isCurrentStudent: false,
      restaurantId: "rest-alpha",
      restaurantName: "Alpha Kitchen",
      itemId: "item-a1",
      itemName: "Alpha Bowl",
      quantity: 1,
      unitPricePaise: 20000,
      linkedBatchStatus: null,
    },
    {
      hostelBlock: "A",
      slotTime: "19:45",
      skipPactStatus: "active",
      isCurrentStudent: false,
      restaurantId: "rest-alpha",
      restaurantName: "Alpha Kitchen",
      itemId: "item-a1",
      itemName: "Alpha Bowl",
      quantity: 1,
      unitPricePaise: 20000,
      linkedBatchStatus: null,
    },
    {
      hostelBlock: "A",
      slotTime: "19:45",
      skipPactStatus: "active",
      isCurrentStudent: true,
      restaurantId: "rest-zeta",
      restaurantName: "Zeta Grill",
      itemId: "item-z1",
      itemName: "Zeta Wrap",
      quantity: 2,
      unitPricePaise: 15000,
      linkedBatchStatus: null,
    },
    {
      hostelBlock: "A",
      slotTime: "19:45",
      skipPactStatus: "active",
      isCurrentStudent: false,
      restaurantId: "rest-zeta",
      restaurantName: "Zeta Grill",
      itemId: "item-z2",
      itemName: "Zeta Fries",
      quantity: 1,
      unitPricePaise: 9900,
      linkedBatchStatus: null,
    },
  ];
  const forward = buildGroupSlotProposal({
    hostelBlock: "A",
    slotTime: "19:45",
    intents: tiedInputs,
    existingBatch: null,
  });
  const reversed = buildGroupSlotProposal({
    hostelBlock: "A",
    slotTime: "19:45",
    intents: [...tiedInputs].reverse(),
    existingBatch: null,
  });
  assert.equal(forward.kind, "suggested_match");
  assert.equal(forward.proposedRestaurant?.restaurantId, "rest-zeta");
  assert.equal(forward.proposedItem?.itemId, "item-z1");
  assert.deepEqual(forward, reversed);

  // All batched intents -> existing_batch_linked (distinct from open suggestion).
  const batchedOnly = buildGroupSlotProposal({
    hostelBlock: "A",
    slotTime: "19:45",
    intents: [
      {
        hostelBlock: "A",
        slotTime: "19:45",
        skipPactStatus: "batched",
        isCurrentStudent: true,
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-101",
        itemName: "Paneer Tikka Rice Bowl",
        quantity: 1,
        unitPricePaise: 21900,
        linkedBatchStatus: "ready",
      },
      {
        hostelBlock: "A",
        slotTime: "19:45",
        skipPactStatus: "batched",
        isCurrentStudent: false,
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-102",
        itemName: "Rajma Masala Khichdi Bowl",
        quantity: 1,
        unitPricePaise: 18900,
        linkedBatchStatus: "ready",
      },
    ],
    existingBatch: {
      batchCode: "BATCH-2026-12-21-A-1945",
      status: "ready",
      memberCount: 2,
      includesCurrentStudent: true,
    },
  });
  assert.equal(batchedOnly.kind, "existing_batch_linked");
  assert.equal(batchedOnly.batchedStudents, 2);
  assert.equal(batchedOnly.openStudents, 0);
  assert.equal(batchedOnly.existingBatch?.status, "ready");
});

test("buildGroupSlotProposal counts active batch link as batched and cancelled batch status as open", () => {
  // Active Skip Pact linked to a non-cancelled batch run must count as batched.
  const activeWithLiveBatch = buildGroupSlotProposal({
    hostelBlock: "A",
    slotTime: "19:45",
    intents: [
      {
        hostelBlock: "A",
        slotTime: "19:45",
        skipPactStatus: "active",
        isCurrentStudent: true,
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-101",
        itemName: "Paneer Tikka Rice Bowl",
        quantity: 1,
        unitPricePaise: 21900,
        linkedBatchStatus: "ready",
      },
    ],
    existingBatch: {
      batchCode: "BATCH-LIVE-A",
      status: "ready",
      memberCount: 1,
      includesCurrentStudent: true,
    },
  });
  assert.equal(activeWithLiveBatch.kind, "existing_batch_linked");
  assert.equal(activeWithLiveBatch.batchedStudents, 1);
  assert.equal(activeWithLiveBatch.openStudents, 0);
  assert.equal(activeWithLiveBatch.proposedRestaurant?.batchedStudentCount, 1);
  assert.equal(activeWithLiveBatch.proposedRestaurant?.openStudentCount, 0);

  // Active Skip Pact linked only to a cancelled batch run stays open in coordination.
  const activeWithCancelledBatch = buildGroupSlotProposal({
    hostelBlock: "A",
    slotTime: "19:45",
    intents: [
      {
        hostelBlock: "A",
        slotTime: "19:45",
        skipPactStatus: "active",
        isCurrentStudent: true,
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-101",
        itemName: "Paneer Tikka Rice Bowl",
        quantity: 1,
        unitPricePaise: 21900,
        linkedBatchStatus: "cancelled",
      },
    ],
    existingBatch: null,
  });
  assert.equal(activeWithCancelledBatch.kind, "solo_interest");
  assert.equal(activeWithCancelledBatch.batchedStudents, 0);
  assert.equal(activeWithCancelledBatch.openStudents, 1);
  assert.equal(activeWithCancelledBatch.proposedRestaurant?.batchedStudentCount, 0);
  assert.equal(activeWithCancelledBatch.proposedRestaurant?.openStudentCount, 1);

  // Mixed slot: 1 active+live-batch + 1 active+open -> suggested_match with 1 open, 1 batched.
  const mixed = buildGroupSlotProposal({
    hostelBlock: "A",
    slotTime: "19:45",
    intents: [
      {
        hostelBlock: "A",
        slotTime: "19:45",
        skipPactStatus: "active",
        isCurrentStudent: true,
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-101",
        itemName: "Paneer Tikka Rice Bowl",
        quantity: 1,
        unitPricePaise: 21900,
        linkedBatchStatus: "forming",
      },
      {
        hostelBlock: "A",
        slotTime: "19:45",
        skipPactStatus: "active",
        isCurrentStudent: false,
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-102",
        itemName: "Rajma Masala Khichdi Bowl",
        quantity: 1,
        unitPricePaise: 18900,
        linkedBatchStatus: null,
      },
    ],
    existingBatch: null,
  });
  assert.equal(mixed.kind, "suggested_match");
  assert.equal(mixed.batchedStudents, 1);
  assert.equal(mixed.openStudents, 1);
});
