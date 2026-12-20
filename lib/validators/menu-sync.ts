import { z } from "zod";
import {
  DISH_CATEGORIES,
  HOSTEL_BLOCKS,
  MEAL_TYPES,
  MENU_SOURCE_LABELS,
  MENU_UPLOAD_ALLOWED_EXTENSIONS,
  MENU_UPLOAD_ALLOWED_MIME_TYPES,
  MENU_UPLOAD_MAX_BYTES,
  isValidIsoDate,
  type MenuUploadMimeType,
} from "@/lib/domain";

export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, { message: "Use a valid YYYY-MM-DD calendar date." });

export const editableDishSchema = z.strictObject({
  mealDate: isoDateSchema,
  mealType: z.enum(MEAL_TYPES),
  dishName: z
    .string()
    .trim()
    .min(2, "Dish name must be at least 2 characters.")
    .max(80, "Dish name must be 80 characters or fewer."),
  category: z.enum(DISH_CATEGORIES),
  isVeg: z.boolean(),
  displayOrder: z.number().int().min(0).max(50).optional(),
});

export type EditableDishInput = z.infer<typeof editableDishSchema>;

/**
 * Strict payload validator for POST /api/menu-sync/save.
 * Explicitly rejects unexpected client-supplied ownership/ID fields such as
 * id, menuId, uploadedBy, datasetTag, or status.
 */
export const saveMenuSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(3, "Menu title must be at least 3 characters.")
      .max(120, "Menu title must be 120 characters or fewer."),
    weekStartDate: isoDateSchema,
    hostelBlock: z.enum(HOSTEL_BLOCKS).nullable(),
    sourceLabel: z.enum(MENU_SOURCE_LABELS).default("manual_review"),
    dishes: z
      .array(editableDishSchema)
      .min(1, "Add at least one dish before saving the menu.")
      .max(140, "A weekly menu cannot exceed 140 dishes."),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.dishes.forEach((dish, index) => {
      const key = `${dish.mealDate}:${dish.mealType}:${dish.dishName.trim().toLowerCase()}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["dishes", index, "dishName"],
          message: `Duplicate dish "${dish.dishName}" for ${dish.mealDate} ${dish.mealType}.`,
        });
      }
      seen.add(key);
    });
  });

export type SaveMenuInput = z.infer<typeof saveMenuSchema>;

export const extractedMenuDraftSchema = z.strictObject({
  title: z.string().trim().min(3).max(120),
  weekStartDate: isoDateSchema,
  hostelBlock: z.enum(HOSTEL_BLOCKS).nullable(),
  dishes: z.array(editableDishSchema).min(1).max(140),
});

export type ExtractedMenuDraft = z.infer<typeof extractedMenuDraftSchema>;

export interface ImageValidationResult {
  ok: true;
  mimeType: MenuUploadMimeType;
  sanitizedFileName: string;
  sizeBytes: number;
}

export interface ImageValidationError {
  ok: false;
  error: string;
}

export function sanitizeUploadFileName(fileName: string): string {
  const base = fileName.replaceAll("\\", "/").split("/").pop() ?? "menu-image";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  const trimmed = cleaned.slice(0, 80);
  return trimmed.length > 0 ? trimmed : "menu-image";
}

function hasAllowedExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return MENU_UPLOAD_ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function detectImageMimeFromBytes(bytes: Uint8Array): MenuUploadMimeType | null {
  if (bytes.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" .... "WEBP"
  const isRiff =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  const isWebp =
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (isRiff && isWebp) {
    return "image/webp";
  }

  return null;
}

export function validateMenuImageMetadata(input: {
  name: string;
  type: string;
  size: number;
}): ImageValidationResult | ImageValidationError {
  if (!input.size || input.size <= 0) {
    return { ok: false, error: "The selected file is empty. Please choose a valid image." };
  }

  if (input.size > MENU_UPLOAD_MAX_BYTES) {
    const mb = (MENU_UPLOAD_MAX_BYTES / (1024 * 1024)).toFixed(0);
    return {
      ok: false,
      error: `Image exceeds the ${mb} MB limit. Please upload a smaller JPG, PNG, or WebP photo.`,
    };
  }

  const normalizedMime = input.type.trim().toLowerCase();
  const mimeAllowed = (MENU_UPLOAD_ALLOWED_MIME_TYPES as readonly string[]).includes(
    normalizedMime,
  );

  if (!mimeAllowed && !hasAllowedExtension(input.name)) {
    return {
      ok: false,
      error: "Unsupported file type. Please upload a JPG, PNG, or WebP image.",
    };
  }

  if (!mimeAllowed) {
    return {
      ok: false,
      error: "Unsupported MIME type. Only image/jpeg, image/png, and image/webp are accepted.",
    };
  }

  return {
    ok: true,
    mimeType: normalizedMime as MenuUploadMimeType,
    sanitizedFileName: sanitizeUploadFileName(input.name),
    sizeBytes: input.size,
  };
}

export function validateMenuImageBytes(
  declaredMime: MenuUploadMimeType,
  bytes: Uint8Array,
): { ok: true; detectedMime: MenuUploadMimeType } | { ok: false; error: string } {
  const detected = detectImageMimeFromBytes(bytes);
  if (!detected) {
    return {
      ok: false,
      error: "File contents do not match a valid JPG, PNG, or WebP image.",
    };
  }
  if (detected !== declaredMime) {
    return {
      ok: false,
      error: `File signature (${detected}) does not match declared type (${declaredMime}).`,
    };
  }
  return { ok: true, detectedMime: detected };
}
