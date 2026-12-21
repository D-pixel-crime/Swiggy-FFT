import assert from "node:assert/strict";
import test from "node:test";
import {
  FoodProviderValidationError,
  MenuItemNotFoundError,
  RestaurantNotFoundError,
  formatPricePaiseToInr,
} from "../lib/domain";
import { DemoFoodProvider } from "../lib/integrations/demo-food-provider";
import { getDemoRestaurantMenus } from "../lib/integrations/food-fixtures";
import { buildDemoSeedBundle } from "./demo-seed-data";

const provider = new DemoFoodProvider();

test("provider metadata explicitly marks local demo fixture source", () => {
  assert.equal(provider.providerId, "demo_food_provider");
  assert.equal(provider.dataSource, "demo_fixture");
  assert.equal(provider.isDemoData, true);
});

test("empty search returns all demo restaurants in deterministic order with filter metadata", async () => {
  const first = await provider.searchRestaurants();
  const second = await provider.searchRestaurants({
    query: "   ",
    cuisine: "",
    tag: "  ",
  });

  assert.deepEqual(first, second);
  assert.equal(first.dataSource, "demo_fixture");
  assert.equal(first.isDemoData, true);
  assert.equal(first.restaurants.length, first.totalCount);
  assert.equal(first.restaurants.length, 8);
  assert.deepEqual(first.appliedFilters, {
    query: "",
    cuisine: null,
    tag: null,
  });

  const ids = first.restaurants.map((r) => r.id);
  const sortedIds = [...ids].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(ids, sortedIds);

  // Every restaurant has explicit demo provenance and non-empty core fields.
  for (const restaurant of first.restaurants) {
    assert.equal(restaurant.dataSource, "demo_fixture");
    assert.equal(restaurant.isDemoData, true);
    assert.ok(restaurant.name.length > 0);
    assert.ok(restaurant.locality.length > 0);
    assert.ok(restaurant.cuisines.length > 0);
    assert.ok(restaurant.tags.length > 0);
    assert.ok(restaurant.dietaryOptions.length > 0);
  }

  // Every advertised cuisine and tag resolves cleanly when passed back as a filter.
  assert.ok(first.availableCuisines.includes("South Indian"));
  assert.ok(first.availableCuisines.includes("Biryani"));
  assert.ok(first.availableTags.includes("meal"));
  assert.ok(first.availableTags.includes("snack"));
  assert.ok(first.availableTags.includes("late-night"));
});

test("name search matches restaurants case-insensitively across single and multi-word queries", async () => {
  const byName = await provider.searchRestaurants({ query: "campus bowl" });
  assert.equal(byName.totalCount, 1);
  assert.equal(byName.restaurants[0]?.id, "fixture-rest-001");

  const byUpper = await provider.searchRestaurants({ query: "DECCAN BIRYANI" });
  assert.equal(byUpper.totalCount, 1);
  assert.equal(byUpper.restaurants[0]?.id, "fixture-rest-002");

  const byItem = await provider.searchRestaurants({ query: "momos" });
  assert.equal(byItem.totalCount, 1);
  assert.equal(byItem.restaurants[0]?.id, "fixture-rest-006");

  const noMatch = await provider.searchRestaurants({ query: "sushi-nonexistent" });
  assert.equal(noMatch.totalCount, 0);
  assert.deepEqual(noMatch.restaurants, []);
  assert.equal(noMatch.availableCuisines.length > 0, true);
});

test("cuisine and tag filtering work individually and together", async () => {
  const byCuisine = await provider.searchRestaurants({ cuisine: "south indian" });
  assert.equal(byCuisine.totalCount, 1);
  assert.equal(byCuisine.restaurants[0]?.id, "fixture-rest-004");

  const byTag = await provider.searchRestaurants({ tag: "late-night" });
  assert.deepEqual(
    byTag.restaurants.map((r) => r.id),
    [
      "fixture-rest-005",
      "fixture-rest-006",
      "fixture-rest-007",
      "fixture-rest-008",
    ],
  );

  const combined = await provider.searchRestaurants({
    cuisine: "North Indian",
    tag: "late-night",
  });
  assert.equal(combined.totalCount, 1);
  assert.equal(combined.restaurants[0]?.id, "fixture-rest-005");

  const mismatchedFilter = await provider.searchRestaurants({
    cuisine: "South Indian",
    tag: "late-night",
  });
  assert.equal(mismatchedFilter.totalCount, 0);
  assert.deepEqual(mismatchedFilter.restaurants, []);
});

test("getRestaurantById returns matching restaurant and rejects missing or invalid IDs", async () => {
  const restaurant = await provider.getRestaurantById("fixture-rest-003");
  assert.equal(restaurant.id, "fixture-rest-003");
  assert.equal(restaurant.name, "Tandoor Express (Demo)");
  assert.equal(restaurant.dataSource, "demo_fixture");
  assert.equal(restaurant.isDemoData, true);

  await assert.rejects(
    () => provider.getRestaurantById("fixture-rest-999"),
    (err: unknown) => {
      assert.ok(err instanceof RestaurantNotFoundError);
      assert.equal(err.code, "RESTAURANT_NOT_FOUND");
      assert.equal(err.restaurantId, "fixture-rest-999");
      return true;
    },
  );

  await assert.rejects(
    () => provider.getRestaurantById("   "),
    (err: unknown) => {
      assert.ok(err instanceof FoodProviderValidationError);
      assert.equal(err.code, "VALIDATION_ERROR");
      return true;
    },
  );
});

test("getRestaurantMenu returns consistent restaurant metadata, categories, items, and prices", async () => {
  const searchResult = await provider.searchRestaurants({
    query: "Campus Bowl Kitchen",
  });
  const searchRestaurant = searchResult.restaurants[0];
  assert.ok(searchRestaurant);

  const menu = await provider.getRestaurantMenu("fixture-rest-001");
  assert.equal(menu.dataSource, "demo_fixture");
  assert.equal(menu.isDemoData, true);
  assert.deepEqual(menu.restaurant, searchRestaurant);
  assert.equal(menu.categories.length, 2);

  for (const category of menu.categories) {
    assert.ok(category.items.length > 0);
    for (const item of category.items) {
      assert.equal(item.restaurantId, menu.restaurant.id);
      assert.equal(item.categoryId, category.id);
      assert.equal(item.dataSource, "demo_fixture");
      assert.equal(item.isDemoData, true);
      assert.equal(item.priceLabel, formatPricePaiseToInr(item.pricePaise));
    }
  }

  await assert.rejects(
    () => provider.getRestaurantMenu("missing-rest"),
    (err: unknown) => {
      assert.ok(err instanceof RestaurantNotFoundError);
      assert.equal(err.code, "RESTAURANT_NOT_FOUND");
      return true;
    },
  );
});

test("getMenuItem fetches items within a restaurant and enforces scoping", async () => {
  const item = await provider.getMenuItem({
    restaurantId: "fixture-rest-002",
    itemId: "fixture-item-201",
  });
  assert.equal(item.name, "Boneless Chicken Biryani");
  assert.equal(item.pricePaise, 27900);
  assert.equal(item.priceLabel, "₹279");
  assert.equal(item.dietary, "non_veg");
  assert.equal(item.isAvailable, true);
  assert.equal(item.dataSource, "demo_fixture");
  assert.equal(item.isDemoData, true);

  // Item belonging to a different restaurant must not resolve under rest-001.
  await assert.rejects(
    () =>
      provider.getMenuItem({
        restaurantId: "fixture-rest-001",
        itemId: "fixture-item-201",
      }),
    (err: unknown) => {
      assert.ok(err instanceof MenuItemNotFoundError);
      assert.equal(err.code, "MENU_ITEM_NOT_FOUND");
      assert.equal(err.restaurantId, "fixture-rest-001");
      assert.equal(err.itemId, "fixture-item-201");
      return true;
    },
  );

  await assert.rejects(
    () =>
      provider.getMenuItem({
        restaurantId: "fixture-rest-999",
        itemId: "fixture-item-201",
      }),
    (err: unknown) => {
      assert.ok(err instanceof RestaurantNotFoundError);
      assert.equal(err.code, "RESTAURANT_NOT_FOUND");
      return true;
    },
  );

  await assert.rejects(
    () =>
      provider.getMenuItem({
        restaurantId: "fixture-rest-001",
        itemId: "",
      }),
    (err: unknown) => {
      assert.ok(err instanceof FoodProviderValidationError);
      assert.equal(err.code, "VALIDATION_ERROR");
      return true;
    },
  );
});

test("searchRestaurants rejects malformed or unknown filter parameters", async () => {
  await assert.rejects(
    () =>
      provider.searchRestaurants({
        query: "biryani",
        extraField: "unexpected",
      } as unknown as { query: string }),
    (err: unknown) => {
      assert.ok(err instanceof FoodProviderValidationError);
      assert.equal(err.code, "VALIDATION_ERROR");
      return true;
    },
  );

  await assert.rejects(
    () => provider.searchRestaurants({ query: "x".repeat(101) }),
    (err: unknown) => {
      assert.ok(err instanceof FoodProviderValidationError);
      assert.equal(err.code, "VALIDATION_ERROR");
      return true;
    },
  );
});

test("fixtures are deterministic, defensively cloned, varied, and aligned with demo seed food intents", async () => {
  const firstMenus = getDemoRestaurantMenus();
  const secondMenus = getDemoRestaurantMenus();
  assert.deepEqual(firstMenus, secondMenus);

  // Mutating returned objects must not leak back into subsequent reads.
  const firstRestaurant = firstMenus[0]?.restaurant;
  assert.ok(firstRestaurant);
  const originalName = firstRestaurant.name;
  firstRestaurant.name = "Mutated Name";
  (firstRestaurant.cuisines as string[]).push("Mutated Cuisine");
  const refetched = await provider.getRestaurantById(firstRestaurant.id);
  assert.equal(refetched.name, originalName);
  assert.equal(refetched.cuisines.includes("Mutated Cuisine"), false);

  // Verify unique stable IDs across restaurants, categories, and items, and variety.
  const restaurantIds = new Set<string>();
  const categoryIds = new Set<string>();
  const itemIds = new Set<string>();
  const dietarySeen = new Set<string>();
  const itemTagsSeen = new Set<string>();
  let unavailableCount = 0;

  for (const menu of secondMenus) {
    assert.equal(restaurantIds.has(menu.restaurant.id), false);
    restaurantIds.add(menu.restaurant.id);
    assert.equal(/swiggy/i.test(menu.restaurant.name), false);
    assert.equal(/swiggy/i.test(menu.restaurant.description), false);

    for (const category of menu.categories) {
      assert.equal(categoryIds.has(category.id), false);
      categoryIds.add(category.id);

      for (const item of category.items) {
        assert.equal(itemIds.has(item.id), false);
        itemIds.add(item.id);
        dietarySeen.add(item.dietary);
        item.tags.forEach((tag) => itemTagsSeen.add(tag));
        if (!item.isAvailable) {
          unavailableCount += 1;
        }
        assert.equal(/swiggy/i.test(item.name), false);
        assert.equal(/swiggy/i.test(item.description), false);
      }
    }
  }

  assert.equal(restaurantIds.size, 8);
  assert.equal(categoryIds.size, 16);
  assert.equal(itemIds.size, 36);
  assert.ok(dietarySeen.has("veg"));
  assert.ok(dietarySeen.has("non_veg"));
  assert.ok(dietarySeen.has("eggetarian"));
  assert.ok(itemTagsSeen.has("meal"));
  assert.ok(itemTagsSeen.has("snack"));
  assert.ok(unavailableCount >= 1);

  // Ensure every demo seed food intent matches the provider fixtures exactly.
  const seedBundle = buildDemoSeedBundle();
  for (const intent of seedBundle.foodIntents) {
    const restaurant = await provider.getRestaurantById(
      intent.swiggy_restaurant_id,
    );
    const item = await provider.getMenuItem({
      restaurantId: intent.swiggy_restaurant_id,
      itemId: intent.swiggy_item_id,
    });
    assert.equal(restaurant.name, intent.restaurant_name);
    assert.equal(item.name, intent.item_name);
    assert.equal(item.pricePaise, intent.unit_price_paise);
  }
});

test("formatPricePaiseToInr handles whole and fractional rupees and rejects invalid inputs", () => {
  assert.equal(formatPricePaiseToInr(0), "₹0");
  assert.equal(formatPricePaiseToInr(21900), "₹219");
  assert.equal(formatPricePaiseToInr(14950), "₹149.50");
  assert.throws(() => formatPricePaiseToInr(-1), FoodProviderValidationError);
  assert.throws(() => formatPricePaiseToInr(12.5), FoodProviderValidationError);
});
