import { z } from "zod";
import { DELIVERY_SLOTS } from "@/lib/domain";
import { isoDateSchema } from "./menu-sync";

const dinnerMealTypeSchema = z.literal("dinner", {
  error: "Skip Pact is currently available for dinner only.",
});

const optionalReasonSchema = z
  .string()
  .trim()
  .max(280, "Reason must be 280 characters or fewer.")
  .nullable()
  .optional();

/**
 * Strict query validator for GET /api/skip-pacts.
 * Only allows optional ISO date and optional meal (must be 'dinner' if supplied).
 */
export const skipPactQuerySchema = z.strictObject({
  date: isoDateSchema.optional(),
  meal: dinnerMealTypeSchema.optional(),
});

export type SkipPactQueryInput = z.infer<typeof skipPactQuerySchema>;

const ALLOWED_SKIP_PACT_QUERY_KEYS = new Set(["date", "meal"]);

export type ParseSkipPactQueryResult =
  | { success: true; data: SkipPactQueryInput }
  | { success: false; error: string };

/**
 * Parses URLSearchParams strictly for GET /api/skip-pacts:
 * - Allows only `date` and `meal`.
 * - Rejects any unknown query parameter.
 * - Rejects duplicate occurrences of `date` or `meal`.
 * - Validates values with `skipPactQuerySchema`.
 */
export function parseSkipPactQueryParams(
  searchParams: URLSearchParams,
): ParseSkipPactQueryResult {
  const raw: Record<string, string> = {};

  for (const [key, value] of searchParams.entries()) {
    if (!ALLOWED_SKIP_PACT_QUERY_KEYS.has(key)) {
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

  const parsed = skipPactQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
    };
  }

  return { success: true, data: parsed.data };
}

/**
 * Strict payload validator for POST /api/skip-pacts.
 * Intentionally rejects client-supplied userId, hostelBlock, status,
 * datasetTag, id, pactId, or cancelledAt — those are always server-derived.
 */
export const upsertSkipPactSchema = z.strictObject({
  mealDate: isoDateSchema,
  mealType: dinnerMealTypeSchema,
  slotTime: z.enum(DELIVERY_SLOTS, {
    error: "Select a supported delivery slot: 19:45 (7:45 PM) or 20:30 (8:30 PM).",
  }),
  reason: optionalReasonSchema,
});

export type UpsertSkipPactInput = z.infer<typeof upsertSkipPactSchema>;

/**
 * Strict payload validator for POST /api/skip-pacts/cancel.
 * Intentionally rejects client-supplied userId, hostelBlock, status,
 * datasetTag, id, pactId, or cancelledAt.
 */
export const cancelSkipPactSchema = z.strictObject({
  mealDate: isoDateSchema,
  mealType: dinnerMealTypeSchema,
});

export type CancelSkipPactInput = z.infer<typeof cancelSkipPactSchema>;
