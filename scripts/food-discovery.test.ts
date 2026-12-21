import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_FOOD_PLAN,
  FOOD_PLAN_STORAGE_KEY,
  FOOD_PLAN_STORAGE_VERSION,
  FoodProviderValidationError,
  MAX_FOOD_PLAN_ITEM_QUANTITY,
  MenuItemNotFoundError,
  RestaurantNotFoundError,
  addItemToPlan,
  clearFoodPlanFromStorage,
  createFoodPlanStore,
  decrementItemInPlan,
  getPlanItemQuantity,
  loadFoodPlanFromStorage,
  parseStoredFoodPlan,
  removeItemFromPlan,
  saveFoodPlanToStorage,
  summarizeFoodPlan,
  type SessionStorageLike,
} from "../lib/domain";
import { DemoFoodProvider } from "../lib/integrations/demo-food-provider";
import {
  getRestaurantDetailsWithProvider,
  getRestaurantMenuWithProvider,
  mapFoodProviderError,
  searchRestaurantsWithProvider,
} from "../lib/server/food-discovery-service";
import {
  parseEmptyFoodQueryParams,
  parseFoodSearchQueryParams,
  parseRestaurantIdParam,
} from "../lib/validators/food-discovery";

const provider = new DemoFoodProvider();

test("parseFoodSearchQueryParams accepts valid optional query, cuisine, and tag filters", () => {
  const empty = parseFoodSearchQueryParams(new URLSearchParams());
  assert.deepEqual(empty, { success: true, data: {} });

  const full = parseFoodSearchQueryParams(
    new URLSearchParams("query=%20biryani%20&cuisine=Biryani&tag=group-order"),
  );
  assert.deepEqual(full, {
    success: true,
    data: {
      query: "biryani",
      cuisine: "Biryani",
      tag: "group-order",
    },
  });

  const whitespaceOnly = parseFoodSearchQueryParams(
    new URLSearchParams("query=%20%20&cuisine=&tag=%20"),
  );
  assert.deepEqual(whitespaceOnly, { success: true, data: {} });
});

test("parseFoodSearchQueryParams rejects unknown, spoofed identity, duplicate, and over-long params", () => {
  for (const qs of [
    "userId=spoofed-id",
    "studentId=STU-B01",
    "profileCode=STU-A01",
    "limit=50",
    "query=bowl&query=dosa",
    "cuisine=Biryani&cuisine=Pizza",
    "tag=meal&tag=snack",
  ]) {
    const res = parseFoodSearchQueryParams(new URLSearchParams(qs));
    assert.equal(res.success, false, `Expected rejection for "${qs}"`);
  }

  const tooLong = parseFoodSearchQueryParams(
    new URLSearchParams(`query=${"a".repeat(101)}`),
  );
  assert.equal(tooLong.success, false);
});

test("parseEmptyFoodQueryParams rejects any unexpected query parameters", () => {
  assert.deepEqual(parseEmptyFoodQueryParams(new URLSearchParams()), {
    success: true,
    data: {},
  });
  assert.equal(
    parseEmptyFoodQueryParams(new URLSearchParams("userId=spoof")).success,
    false,
  );
  assert.equal(
    parseEmptyFoodQueryParams(new URLSearchParams("foo=bar")).success,
    false,
  );
});

test("parseRestaurantIdParam validates stable IDs and rejects malformed input", () => {
  assert.deepEqual(parseRestaurantIdParam("fixture-rest-001"), {
    success: true,
    data: "fixture-rest-001",
  });
  assert.deepEqual(parseRestaurantIdParam("  rest_42  "), {
    success: true,
    data: "rest_42",
  });

  for (const bad of [
    "",
    "   ",
    "../secret",
    "rest/001",
    "rest 001",
    "rest?x=1",
    "x".repeat(101),
    null,
    123,
  ]) {
    const res = parseRestaurantIdParam(bad);
    assert.equal(res.success, false, `Expected rejection for ${String(bad)}`);
  }
});

test("food discovery service supports search, filtering, empty results, details, and menu retrieval", async () => {
  const all = await searchRestaurantsWithProvider(provider, {});
  assert.equal(all.totalCount, 8);
  assert.equal(all.dataSource, "demo_fixture");
  assert.equal(all.isDemoData, true);

  const filtered = await searchRestaurantsWithProvider(provider, {
    query: "paneer",
    cuisine: "North Indian",
    tag: "budget",
  });
  assert.equal(filtered.totalCount, 1);
  assert.equal(filtered.restaurants[0]?.id, "fixture-rest-001");

  const empty = await searchRestaurantsWithProvider(provider, {
    query: "ramen-not-in-fixtures",
  });
  assert.equal(empty.totalCount, 0);
  assert.deepEqual(empty.restaurants, []);

  const details = await getRestaurantDetailsWithProvider(
    provider,
    "fixture-rest-004",
  );
  assert.equal(details.restaurant.name, "South Tiffin Point (Demo)");
  assert.equal(details.dataSource, "demo_fixture");
  assert.equal(details.isDemoData, true);

  const menu = await getRestaurantMenuWithProvider(provider, "fixture-rest-003");
  assert.equal(menu.restaurant.id, "fixture-rest-003");
  assert.ok(menu.categories.length >= 1);
  const unavailableItem = menu.categories
    .flatMap((c) => c.items)
    .find((item) => !item.isAvailable);
  assert.ok(unavailableItem, "Expected at least one unavailable demo item fixture");
});

test("food discovery service rejects invalid IDs and surfaces not-found errors", async () => {
  await assert.rejects(
    () => getRestaurantDetailsWithProvider(provider, "../bad"),
    FoodProviderValidationError,
  );
  await assert.rejects(
    () => getRestaurantMenuWithProvider(provider, "   "),
    FoodProviderValidationError,
  );
  await assert.rejects(
    () => getRestaurantDetailsWithProvider(provider, "fixture-rest-404"),
    RestaurantNotFoundError,
  );
  await assert.rejects(
    () => getRestaurantMenuWithProvider(provider, "fixture-rest-404"),
    RestaurantNotFoundError,
  );
});

test("mapFoodProviderError maps domain errors to consistent HTTP status codes", () => {
  assert.deepEqual(
    mapFoodProviderError(new FoodProviderValidationError("Bad filter.")),
    {
      status: 400,
      code: "VALIDATION_ERROR",
      error: "Bad filter.",
    },
  );

  assert.deepEqual(
    mapFoodProviderError(new RestaurantNotFoundError("fixture-rest-404")),
    {
      status: 404,
      code: "RESTAURANT_NOT_FOUND",
      error: 'Restaurant "fixture-rest-404" was not found.',
    },
  );

  assert.deepEqual(
    mapFoodProviderError(
      new MenuItemNotFoundError("fixture-rest-001", "item-404"),
    ),
    {
      status: 404,
      code: "MENU_ITEM_NOT_FOUND",
      error:
        'Menu item "item-404" was not found for restaurant "fixture-rest-001".',
    },
  );

  const unexpected = mapFoodProviderError(new Error("internal secret trace"));
  assert.equal(unexpected.status, 500);
  assert.equal(unexpected.code, "INTERNAL_ERROR");
  assert.equal(unexpected.error.includes("internal secret trace"), false);
});

test("food plan helpers handle add, increment, cap, unavailable blocking, decrement, remove, and summaries", async () => {
  const menu1 = await getRestaurantMenuWithProvider(provider, "fixture-rest-001");
  const menu3 = await getRestaurantMenuWithProvider(provider, "fixture-rest-003");
  const bowl = menu1.categories[0]!.items[0]!;
  const chaas = menu1.categories[1]!.items[0]!;
  const unavailable = menu3.categories
    .flatMap((c) => c.items)
    .find((item) => !item.isAvailable)!;
  const thali = menu3.categories[0]!.items[0]!;

  // Unavailable items must never be added to the planning cart.
  const afterUnavailable = addItemToPlan(
    EMPTY_FOOD_PLAN,
    menu3.restaurant,
    unavailable,
  );
  assert.equal(afterUnavailable.items.length, 0);

  // Add available items across two restaurants.
  let plan = addItemToPlan(EMPTY_FOOD_PLAN, menu1.restaurant, bowl);
  plan = addItemToPlan(plan, menu1.restaurant, bowl);
  plan = addItemToPlan(plan, menu1.restaurant, chaas);
  plan = addItemToPlan(plan, menu3.restaurant, thali);

  assert.equal(getPlanItemQuantity(plan, menu1.restaurant.id, bowl.id), 2);
  assert.equal(getPlanItemQuantity(plan, menu1.restaurant.id, chaas.id), 1);
  assert.equal(getPlanItemQuantity(plan, menu3.restaurant.id, thali.id), 1);

  const summary = summarizeFoodPlan(plan);
  assert.equal(summary.totalQuantity, 4);
  assert.equal(summary.restaurantCount, 2);
  assert.equal(
    summary.totalPricePaise,
    bowl.pricePaise * 2 + chaas.pricePaise + thali.pricePaise,
  );

  // Decrement removes item when quantity drops from 1 to 0.
  plan = decrementItemInPlan(plan, menu1.restaurant.id, chaas.id);
  assert.equal(getPlanItemQuantity(plan, menu1.restaurant.id, chaas.id), 0);

  // Remove removes all quantities immediately.
  plan = removeItemFromPlan(plan, menu1.restaurant.id, bowl.id);
  assert.equal(getPlanItemQuantity(plan, menu1.restaurant.id, bowl.id), 0);
  assert.equal(plan.items.length, 1);

  // Cap quantity safely.
  let capped = EMPTY_FOOD_PLAN;
  for (let i = 0; i < MAX_FOOD_PLAN_ITEM_QUANTITY + 5; i++) {
    capped = addItemToPlan(capped, menu1.restaurant, bowl);
  }
  assert.equal(
    getPlanItemQuantity(capped, menu1.restaurant.id, bowl.id),
    MAX_FOOD_PLAN_ITEM_QUANTITY,
  );
});

function createMemoryStorage() {
  const map = new Map<string, string>();
  const ops: string[] = [];
  const storage: SessionStorageLike = {
    getItem(key) {
      ops.push(`get:${key}`);
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key, value) {
      ops.push(`set:${key}`);
      map.set(key, value);
    },
    removeItem(key) {
      ops.push(`remove:${key}`);
      map.delete(key);
    },
  };
  return { storage, map, ops };
}

test("parseStoredFoodPlan restores valid plans and rejects malformed JSON or invalid envelopes", () => {
  assert.deepEqual(parseStoredFoodPlan(null), EMPTY_FOOD_PLAN);
  assert.deepEqual(parseStoredFoodPlan("   "), EMPTY_FOOD_PLAN);
  assert.deepEqual(parseStoredFoodPlan("{bad json"), EMPTY_FOOD_PLAN);
  assert.deepEqual(parseStoredFoodPlan("[]"), EMPTY_FOOD_PLAN);
  assert.deepEqual(
    parseStoredFoodPlan(JSON.stringify({ version: 99, items: [] })),
    EMPTY_FOOD_PLAN,
  );
  assert.deepEqual(
    parseStoredFoodPlan(
      JSON.stringify({ version: FOOD_PLAN_STORAGE_VERSION, items: "not-array" }),
    ),
    EMPTY_FOOD_PLAN,
  );

  const valid = parseStoredFoodPlan(
    JSON.stringify({
      version: FOOD_PLAN_STORAGE_VERSION,
      items: [
        {
          restaurantId: "fixture-rest-001",
          restaurantName: "Campus Bowl Kitchen (Demo)",
          itemId: "fixture-item-101",
          itemName: "Paneer Tikka Rice Bowl",
          pricePaise: 21950,
          priceLabel: "stale label ignored",
          dietary: "veg",
          quantity: 2,
          isAvailable: true,
        },
      ],
    }),
  );

  assert.equal(valid.items.length, 1);
  assert.equal(valid.items[0]?.pricePaise, 21950);
  assert.equal(valid.items[0]?.priceLabel, "₹219.50");
  assert.equal(valid.items[0]?.quantity, 2);
});

test("parseStoredFoodPlan safely filters out invalid IDs, names, prices, quantities, dietary, and unavailable entries", () => {
  const baseItem = {
    restaurantId: "fixture-rest-001",
    restaurantName: "Campus Bowl Kitchen (Demo)",
    itemId: "fixture-item-101",
    itemName: "Paneer Tikka Rice Bowl",
    pricePaise: 21900,
    priceLabel: "₹219",
    dietary: "veg",
    quantity: 1,
    isAvailable: true,
  };

  const restored = parseStoredFoodPlan(
    JSON.stringify({
      version: FOOD_PLAN_STORAGE_VERSION,
      items: [
        null,
        { ...baseItem, restaurantId: "../bad" },
        { ...baseItem, itemId: "bad id!" },
        { ...baseItem, itemName: "   " },
        { ...baseItem, restaurantName: "" },
        { ...baseItem, pricePaise: -100 },
        { ...baseItem, pricePaise: 12.5 },
        { ...baseItem, pricePaise: "21900" },
        { ...baseItem, quantity: 0 },
        { ...baseItem, quantity: -2 },
        { ...baseItem, quantity: 2.5 },
        { ...baseItem, quantity: MAX_FOOD_PLAN_ITEM_QUANTITY + 1 },
        { ...baseItem, dietary: "vegan" },
        { ...baseItem, isAvailable: false },
        // Valid item kept
        baseItem,
        // Duplicate matching price merges quantity
        { ...baseItem, quantity: 3 },
        // Duplicate conflicting price is rejected
        { ...baseItem, pricePaise: 99900, quantity: 2 },
      ],
    }),
  );

  assert.equal(restored.items.length, 1);
  assert.equal(restored.items[0]?.quantity, 4);
  assert.equal(restored.items[0]?.pricePaise, 21900);
});

test("createFoodPlanStore restores without overwriting, persists mutations, isolates tabs, and clears storage", async () => {
  const menu1 = await getRestaurantMenuWithProvider(provider, "fixture-rest-001");
  const menu3 = await getRestaurantMenuWithProvider(provider, "fixture-rest-003");
  const bowl = menu1.categories[0]!.items[0]!;
  const thali = menu3.categories[0]!.items[0]!;

  // Seed storage as if user added an item before refreshing.
  const tabA = createMemoryStorage();
  const seededState = addItemToPlan(EMPTY_FOOD_PLAN, menu1.restaurant, bowl);
  saveFoodPlanToStorage(tabA.storage, seededState);
  tabA.ops.length = 0;

  const storeA = createFoodPlanStore(() => tabA.storage);

  // Server snapshot never touches storage and reports unhydrated.
  const serverSnap = storeA.getServerSnapshot();
  assert.equal(serverSnap.isHydrated, false);
  assert.equal(serverSnap.state.items.length, 0);
  assert.equal(tabA.ops.length, 0);

  // Client snapshot restores saved plan without overwriting storage.
  const hydratedSnap = storeA.getSnapshot();
  assert.equal(hydratedSnap.isHydrated, true);
  assert.equal(hydratedSnap.state.items.length, 1);
  assert.equal(hydratedSnap.state.items[0]?.itemId, bowl.id);
  assert.deepEqual(tabA.ops, [`get:${FOOD_PLAN_STORAGE_KEY}`]);

  // Separate tab remains isolated.
  const tabB = createMemoryStorage();
  const storeB = createFoodPlanStore(() => tabB.storage);
  assert.equal(storeB.getSnapshot().state.items.length, 0);

  // Add, increment, decrement, and remove persist to sessionStorage.
  storeA.addItem(menu3.restaurant, thali);
  storeA.addItem(menu1.restaurant, bowl);
  const afterAdd = loadFoodPlanFromStorage(tabA.storage);
  assert.equal(summarizeFoodPlan(afterAdd).totalQuantity, 3);

  storeA.decrementItem(menu1.restaurant.id, bowl.id);
  const afterDecrement = loadFoodPlanFromStorage(tabA.storage);
  assert.equal(getPlanItemQuantity(afterDecrement, menu1.restaurant.id, bowl.id), 1);

  storeA.removeItem(menu3.restaurant.id, thali.id);
  const afterRemove = loadFoodPlanFromStorage(tabA.storage);
  assert.equal(afterRemove.items.length, 1);

  // Clear removes both in-memory state and sessionStorage key.
  storeA.clearPlan();
  assert.equal(storeA.getSnapshot().state.items.length, 0);
  assert.equal(tabA.map.has(FOOD_PLAN_STORAGE_KEY), false);

  // Simulating reload after clear stays empty.
  const reloadedA = createFoodPlanStore(() => tabA.storage);
  assert.equal(reloadedA.getSnapshot().state.items.length, 0);
});

test("food plan storage helpers fall back gracefully when sessionStorage is unavailable or throws", async () => {
  const menu1 = await getRestaurantMenuWithProvider(provider, "fixture-rest-001");
  const bowl = menu1.categories[0]!.items[0]!;

  assert.deepEqual(loadFoodPlanFromStorage(null), EMPTY_FOOD_PLAN);
  saveFoodPlanToStorage(null, EMPTY_FOOD_PLAN);
  clearFoodPlanFromStorage(null);

  const throwingStorage: SessionStorageLike = {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
    removeItem() {
      throw new Error("SecurityError");
    },
  };

  const store = createFoodPlanStore(() => throwingStorage);
  assert.equal(store.getSnapshot().isHydrated, true);
  assert.equal(store.getSnapshot().state.items.length, 0);

  // In-memory operations still succeed without throwing.
  store.addItem(menu1.restaurant, bowl);
  assert.equal(store.getSnapshot().state.items.length, 1);
  store.clearPlan();
  assert.equal(store.getSnapshot().state.items.length, 0);
});
