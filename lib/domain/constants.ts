export const HOSTEL_BLOCKS = ["A", "B", "C"] as const;
export type HostelBlock = (typeof HOSTEL_BLOCKS)[number];

export const MEAL_TYPES = ["breakfast", "lunch", "dinner"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

/** Canonical 24-hour slot keys mapped to user-facing labels. */
export const DELIVERY_SLOTS = ["19:45", "20:30"] as const;
export type DeliverySlot = (typeof DELIVERY_SLOTS)[number];

export const DELIVERY_SLOT_LABELS: Record<DeliverySlot, string> = {
  "19:45": "7:45 PM",
  "20:30": "8:30 PM",
};

export const DATA_SOURCES = ["swiggy_mcp", "demo_fixture"] as const;
export type DataSource = (typeof DATA_SOURCES)[number];

export const PROFILE_ROLES = ["student", "warden"] as const;
export type ProfileRole = (typeof PROFILE_ROLES)[number];

export const DIETARY_PREFS = ["veg", "non_veg", "eggetarian"] as const;
export type DietaryPref = (typeof DIETARY_PREFS)[number];

export const MENU_STATUSES = ["draft", "published", "archived"] as const;
export type MenuStatus = (typeof MENU_STATUSES)[number];

export const SKIP_PACT_STATUSES = ["active", "batched", "cancelled"] as const;
export type SkipPactStatus = (typeof SKIP_PACT_STATUSES)[number];

export const BATCH_STATUSES = [
  "forming",
  "ready",
  "placed",
  "completed",
  "cancelled",
] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export const BATCH_MEMBER_STATUSES = [
  "joined",
  "verified",
  "picked_up",
  "cancelled",
] as const;
export type BatchMemberStatus = (typeof BATCH_MEMBER_STATUSES)[number];

export const MCP_LOG_STATUSES = ["success", "error", "timeout"] as const;
export type McpLogStatus = (typeof MCP_LOG_STATUSES)[number];

/** Identifier tag applied to synthetic demo seed rows so resets stay scoped. */
export const DEMO_DATASET_TAG = "demo_seed_v1" as const;
export const DEMO_RESET_CONFIRM_TOKEN = "RESET_DEMO_SEED_V1" as const;
export const APP_DATASET_TAG = "app" as const;

export const DEFAULT_DEMO_STUDENT_CODE = "STU-A01" as const;
export const DEFAULT_DEMO_WARDEN_CODE = "WRD-001" as const;
export const DEMO_STUDENT_COOKIE_NAME = "mess_demo_student_code" as const;

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

export const DISH_CATEGORIES = [
  "main",
  "side",
  "bread",
  "rice",
  "beverage",
  "dessert",
] as const;
export type DishCategory = (typeof DISH_CATEGORIES)[number];

export const DISH_CATEGORY_LABELS: Record<DishCategory, string> = {
  main: "Main",
  side: "Side",
  bread: "Bread",
  rice: "Rice",
  beverage: "Beverage",
  dessert: "Dessert",
};

export const PULSE_REASONS = [
  "repetitive",
  "too_oily",
  "taste",
  "portion_size",
  "other",
] as const;
export type PulseReason = (typeof PULSE_REASONS)[number];

export const PULSE_REASON_LABELS: Record<PulseReason, string> = {
  repetitive: "Repetitive",
  too_oily: "Too oily",
  taste: "Taste",
  portion_size: "Portion size",
  other: "Other",
};

export const MENU_UPLOAD_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const MENU_UPLOAD_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export type MenuUploadMimeType = (typeof MENU_UPLOAD_ALLOWED_MIME_TYPES)[number];

export const MENU_UPLOAD_ALLOWED_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
] as const;

export const MENU_SOURCE_LABELS = [
  "demo_extraction",
  "demo_fixture",
  "manual_review",
  "openai_vision",
  "gemini_vision",
] as const;
export type MenuSourceLabel = (typeof MENU_SOURCE_LABELS)[number];
