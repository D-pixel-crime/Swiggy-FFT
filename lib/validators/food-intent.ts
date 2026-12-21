import { z } from "zod";
import {
  DELIVERY_SLOTS,
  FOOD_INTENT_MAX_QUANTITY,
  FOOD_INTENT_MIN_QUANTITY,
} from "@/lib/domain";
import { RESTAURANT_ID_PATTERN, MAX_FOOD_FILTER_LENGTH } from "./food-discovery";
import { isoDateSchema } from "./menu-sync";

const dinnerMealTypeSchema = z.literal("dinner", {
  error: "Food intents are currently supported for dinner only.",
});

const providerItemIdSchema = z
  .string({ error: "itemId must be a string." })
  .trim()
  .min(1, "itemId is required.")
  .max(
    MAX_FOOD_FILTER_LENGTH,
    `itemId must be ${MAX_FOOD_FILTER_LENGTH} characters or fewer.`,
  )
  .regex(
    RESTAURANT_ID_PATTERN,
    "itemId may only contain letters, numbers, hyphens, and underscores.",
  );

const providerRestaurantIdSchema = z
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

/**
 * Strict query validator for GET /api/food-intents.
 * Rejects unknown and duplicate parameters (including spoofed userId/studentId/hostelBlock).
 */
export const foodIntentQuerySchema = z.strictObject({
  date: isoDateSchema.optional(),
  meal: dinnerMealTypeSchema.optional(),
});

export type FoodIntentQueryInput = z.infer<typeof foodIntentQuerySchema>;

const ALLOWED_FOOD_INTENT_QUERY_KEYS = new Set(["date", "meal"]);

export type ParseFoodIntentQueryResult =
  | { success: true; data: FoodIntentQueryInput }
  | { success: false; error: string };

export function parseFoodIntentQueryParams(
  searchParams: URLSearchParams,
): ParseFoodIntentQueryResult {
  const raw: Record<string, string> = {};

  for (const [key, value] of searchParams.entries()) {
    if (!ALLOWED_FOOD_INTENT_QUERY_KEYS.has(key)) {
      return {
        success: false,
        error: `Unknown query parameter "${key}" is not allowed. Only "date" and "meal" are supported.`,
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

  const parsed = foodIntentQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    };
  }

  return { success: true, data: parsed.data };
}

/**
 * Strict payload validator for POST /api/food-intents.
 * Intentionally rejects client-supplied userId, studentId, profileCode,
 * hostelBlock, skipPactId, foodIntentId, restaurantName, itemName,
 * unitPricePaise, currency, dataSource, datasetTag, status, or batchId.
 * All authoritative identity, provenance, and pricing fields are derived server-side.
 */
export const upsertFoodIntentSchema = z.strictObject({
  mealDate: isoDateSchema,
  mealType: dinnerMealTypeSchema,
  restaurantId: providerRestaurantIdSchema,
  itemId: providerItemIdSchema,
  quantity: z
    .number({ error: "quantity must be a whole number." })
    .int("quantity must be a whole number.")
    .min(
      FOOD_INTENT_MIN_QUANTITY,
      `quantity must be at least ${FOOD_INTENT_MIN_QUANTITY}.`,
    )
    .max(
      FOOD_INTENT_MAX_QUANTITY,
      `quantity must be ${FOOD_INTENT_MAX_QUANTITY} or fewer.`,
    ),
  slotTime: z
    .enum(DELIVERY_SLOTS, {
      error: "Select a supported delivery slot: 19:45 (7:45 PM) or 20:30 (8:30 PM).",
    })
    .optional(),
});

export type UpsertFoodIntentInput = z.infer<typeof upsertFoodIntentSchema>;

/**
 * Strict payload validator for POST /api/food-intents/cancel.
 * Intentionally rejects client-supplied userId, hostelBlock, skipPactId, or foodIntentId.
 */
export const cancelFoodIntentSchema = z.strictObject({
  mealDate: isoDateSchema,
  mealType: dinnerMealTypeSchema,
});

export type CancelFoodIntentInput = z.infer<typeof cancelFoodIntentSchema>;
