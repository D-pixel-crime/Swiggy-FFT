import { z } from "zod";
import {
  FoodProviderValidationError,
  MenuItemNotFoundError,
  RestaurantNotFoundError,
  type FoodProvider,
  type GetMenuItemInput,
  type MenuItem,
  type Restaurant,
  type RestaurantMenu,
  type SearchRestaurantsInput,
  type SearchRestaurantsResult,
} from "@/lib/domain";
import { getDemoRestaurantMenus } from "./food-fixtures";

const MAX_FILTER_LENGTH = 100;

const optionalFilterSchema = z
  .string({ error: "Search filter values must be strings." })
  .trim()
  .max(MAX_FILTER_LENGTH, `Filter values must be ${MAX_FILTER_LENGTH} characters or fewer.`)
  .optional();

const searchRestaurantsInputSchema = z.strictObject({
  query: optionalFilterSchema,
  cuisine: optionalFilterSchema,
  tag: optionalFilterSchema,
});

const identifierSchema = (label: string) =>
  z
    .string({ error: `${label} must be a non-empty string.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(MAX_FILTER_LENGTH, `${label} must be ${MAX_FILTER_LENGTH} characters or fewer.`);

const getMenuItemInputSchema = z.strictObject({
  restaurantId: identifierSchema("restaurantId"),
  itemId: identifierSchema("itemId"),
});

function assertServerContext(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "DemoFoodProvider must only be used in a server environment.",
    );
  }
}

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function cloneRestaurant(restaurant: Restaurant): Restaurant {
  return {
    ...restaurant,
    cuisines: [...restaurant.cuisines],
    tags: [...restaurant.tags],
    dietaryOptions: [...restaurant.dietaryOptions],
  };
}

function cloneMenuItem(item: MenuItem): MenuItem {
  return {
    ...item,
    tags: [...item.tags],
  };
}

function cloneRestaurantMenu(menu: RestaurantMenu): RestaurantMenu {
  return {
    restaurant: cloneRestaurant(menu.restaurant),
    categories: menu.categories.map((category) => ({
      ...category,
      items: category.items.map(cloneMenuItem),
    })),
    dataSource: menu.dataSource,
    isDemoData: menu.isDemoData,
  };
}

function buildSortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function buildSearchableText(menu: RestaurantMenu): string {
  const parts: string[] = [
    menu.restaurant.name,
    menu.restaurant.description,
    menu.restaurant.locality,
    ...menu.restaurant.cuisines,
    ...menu.restaurant.tags,
  ];
  for (const category of menu.categories) {
    parts.push(category.name);
    for (const item of category.items) {
      parts.push(item.name, ...item.tags);
    }
  }
  return parts.join(" ").toLowerCase();
}

function firstIssueMessage(error: z.ZodError, fallback: string): string {
  return error.issues[0]?.message ?? fallback;
}

/**
 * Deterministic local demo implementation of FoodProvider.
 * Reads strictly from the dedicated `food-fixtures` module — no network calls,
 * no database writes, and no live restaurant integration.
 */
export class DemoFoodProvider implements FoodProvider {
  readonly providerId = "demo_food_provider" as const;
  readonly dataSource = "demo_fixture" as const;
  readonly isDemoData = true as const;

  async searchRestaurants(
    input: SearchRestaurantsInput = {},
  ): Promise<SearchRestaurantsResult> {
    assertServerContext();

    const parsed = searchRestaurantsInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new FoodProviderValidationError(
        firstIssueMessage(parsed.error, "Invalid restaurant search parameters."),
      );
    }

    const normalizedQuery = normalizeWhitespace(parsed.data.query ?? "");
    const normalizedCuisine = parsed.data.cuisine
      ? normalizeWhitespace(parsed.data.cuisine)
      : null;
    const normalizedTag = parsed.data.tag
      ? normalizeWhitespace(parsed.data.tag)
      : null;

    const queryTokens = normalizedQuery
      ? normalizedQuery.toLowerCase().split(" ")
      : [];
    const cuisineNeedle = normalizedCuisine?.toLowerCase() ?? null;
    const tagNeedle = normalizedTag?.toLowerCase() ?? null;

    const allMenus = getDemoRestaurantMenus();
    const availableCuisines = buildSortedUnique(
      allMenus.flatMap((entry) => entry.restaurant.cuisines),
    );
    const availableTags = buildSortedUnique(
      allMenus.flatMap((entry) => entry.restaurant.tags),
    );

    const matchedRestaurants = allMenus
      .filter((entry) => {
        if (
          cuisineNeedle &&
          !entry.restaurant.cuisines.some(
            (cuisine) => cuisine.toLowerCase() === cuisineNeedle,
          )
        ) {
          return false;
        }

        if (
          tagNeedle &&
          !entry.restaurant.tags.some((tag) => tag.toLowerCase() === tagNeedle)
        ) {
          return false;
        }

        if (queryTokens.length > 0) {
          const haystack = buildSearchableText(entry);
          if (!queryTokens.every((token) => haystack.includes(token))) {
            return false;
          }
        }

        return true;
      })
      .map((entry) => cloneRestaurant(entry.restaurant));

    return {
      restaurants: matchedRestaurants,
      totalCount: matchedRestaurants.length,
      appliedFilters: {
        query: normalizedQuery,
        cuisine: normalizedCuisine,
        tag: normalizedTag,
      },
      availableCuisines,
      availableTags,
      dataSource: this.dataSource,
      isDemoData: this.isDemoData,
    };
  }

  async getRestaurantById(restaurantId: string): Promise<Restaurant> {
    assertServerContext();

    const parsed = identifierSchema("restaurantId").safeParse(restaurantId);
    if (!parsed.success) {
      throw new FoodProviderValidationError(
        firstIssueMessage(parsed.error, "Invalid restaurantId."),
      );
    }

    const match = getDemoRestaurantMenus().find(
      (entry) => entry.restaurant.id === parsed.data,
    );
    if (!match) {
      throw new RestaurantNotFoundError(parsed.data);
    }

    return cloneRestaurant(match.restaurant);
  }

  async getRestaurantMenu(restaurantId: string): Promise<RestaurantMenu> {
    assertServerContext();

    const parsed = identifierSchema("restaurantId").safeParse(restaurantId);
    if (!parsed.success) {
      throw new FoodProviderValidationError(
        firstIssueMessage(parsed.error, "Invalid restaurantId."),
      );
    }

    const match = getDemoRestaurantMenus().find(
      (entry) => entry.restaurant.id === parsed.data,
    );
    if (!match) {
      throw new RestaurantNotFoundError(parsed.data);
    }

    return cloneRestaurantMenu(match);
  }

  async getMenuItem(input: GetMenuItemInput): Promise<MenuItem> {
    assertServerContext();

    const parsed = getMenuItemInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new FoodProviderValidationError(
        firstIssueMessage(parsed.error, "Invalid menu item lookup parameters."),
      );
    }

    const menu = getDemoRestaurantMenus().find(
      (entry) => entry.restaurant.id === parsed.data.restaurantId,
    );
    if (!menu) {
      throw new RestaurantNotFoundError(parsed.data.restaurantId);
    }

    for (const category of menu.categories) {
      const item = category.items.find((entry) => entry.id === parsed.data.itemId);
      if (item) {
        return cloneMenuItem(item);
      }
    }

    throw new MenuItemNotFoundError(parsed.data.restaurantId, parsed.data.itemId);
  }
}
