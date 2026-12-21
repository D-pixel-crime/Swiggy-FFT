import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_FOOD_PLAN,
  FoodProviderValidationError,
  MAX_FOOD_PLAN_ITEM_QUANTITY,
  MenuItemNotFoundError,
  RestaurantNotFoundError,
  addItemToPlan,
  decrementItemInPlan,
  getPlanItemQuantity,
  removeItemFromPlan,
  summarizeFoodPlan,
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
