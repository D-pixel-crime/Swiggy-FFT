import { z } from "zod";
import { MEAL_TYPES, PULSE_REASONS } from "@/lib/domain";
import { isoDateSchema } from "./menu-sync";

export const messPulseQuerySchema = z.strictObject({
  date: isoDateSchema.optional(),
  meal: z.enum(MEAL_TYPES).optional(),
});

/**
 * Strict payload validator for POST /api/mess-pulse/ratings.
 * Intentionally forbids client-supplied userId, id, datasetTag, or menuItemId:
 * identity is resolved strictly from the server-side demo student context.
 */
export const submitPulseRatingSchema = z.strictObject({
  mealDate: isoDateSchema,
  mealType: z.enum(MEAL_TYPES),
  rating: z
    .number()
    .int("Rating must be a whole number between 1 and 5.")
    .min(1, "Please select a rating between 1 and 5.")
    .max(5, "Please select a rating between 1 and 5."),
  reason: z.enum(PULSE_REASONS).nullable().optional(),
  comment: z
    .string()
    .trim()
    .max(280, "Comment must be 280 characters or fewer.")
    .nullable()
    .optional(),
});

export type SubmitPulseRatingInput = z.infer<typeof submitPulseRatingSchema>;

export const switchDemoStudentSchema = z.strictObject({
  profileCode: z
    .string()
    .trim()
    .regex(/^STU-[ABC]\d{2}$/, "Select a valid demo student code."),
});
