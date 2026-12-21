import { z } from "zod";

export const MAX_FOOD_FILTER_LENGTH = 100;
export const RESTAURANT_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

const optionalFilterSchema = z
  .string({ error: "Filter values must be strings." })
  .trim()
  .max(
    MAX_FOOD_FILTER_LENGTH,
    `Filter values must be ${MAX_FOOD_FILTER_LENGTH} characters or fewer.`,
  )
  .optional();

/**
 * Strict query validator for GET /api/food/restaurants.
 * Only allows optional query, cuisine, and tag filters.
 * Rejects any unexpected field (including client-supplied userId/profileCode).
 */
export const foodSearchQuerySchema = z.strictObject({
  query: optionalFilterSchema,
  cuisine: optionalFilterSchema,
  tag: optionalFilterSchema,
});

export type FoodSearchQueryInput = z.infer<typeof foodSearchQuerySchema>;

const ALLOWED_SEARCH_QUERY_KEYS = new Set(["query", "cuisine", "tag"]);

export type ParseResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

/**
 * Validates URLSearchParams strictly for GET /api/food/restaurants.
 * Rejects unknown and duplicate query parameters.
 */
export function parseFoodSearchQueryParams(
  searchParams: URLSearchParams,
): ParseResult<FoodSearchQueryInput> {
  const raw: Record<string, string> = {};

  for (const [key, value] of searchParams.entries()) {
    if (!ALLOWED_SEARCH_QUERY_KEYS.has(key)) {
      return {
        success: false,
        error: `Unknown query parameter "${key}" is not allowed. Only "query", "cuisine", and "tag" are supported.`,
      };
    }

    if (Object.prototype.hasOwnProperty.call(raw, key)) {
      return {
        success: false,
        error: `Duplicate query parameter "${key}" is not allowed.`,
      };
    }

    raw[key] = value;
  }

  const parsed = foodSearchQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid search parameters.",
    };
  }

  return {
    success: true,
    data: {
      ...(parsed.data.query ? { query: parsed.data.query } : {}),
      ...(parsed.data.cuisine ? { cuisine: parsed.data.cuisine } : {}),
      ...(parsed.data.tag ? { tag: parsed.data.tag } : {}),
    },
  };
}

/**
 * Ensures endpoints that do not accept query parameters reject unexpected input
 * (such as spoofed userId or studentId parameters).
 */
export function parseEmptyFoodQueryParams(
  searchParams: URLSearchParams,
): ParseResult<Record<string, never>> {
  for (const [key] of searchParams.entries()) {
    return {
      success: false,
      error: `Query parameter "${key}" is not supported on this endpoint.`,
    };
  }

  return { success: true, data: {} };
}

export const restaurantIdSchema = z
  .string({ error: "restaurantId must be a string." })
  .trim()
  .min(1, "restaurantId is required.")
  .max(
    MAX_FOOD_FILTER_LENGTH,
    `restaurantId must be ${MAX_FOOD_FILTER_LENGTH} characters or fewer.`,
  )
  .regex(
    RESTAURANT_ID_PATTERN,
    "restaurantId may only contain letters, numbers, hyphens, and underscores.",
  );

export function parseRestaurantIdParam(raw: unknown): ParseResult<string> {
  const parsed = restaurantIdSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid restaurantId.",
    };
  }
  return { success: true, data: parsed.data };
}
