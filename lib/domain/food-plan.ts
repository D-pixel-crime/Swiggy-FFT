import { DIETARY_PREFS, type DietaryPref } from "./constants";
import {
  formatPricePaiseToInr,
  type MenuItem,
  type Restaurant,
} from "./food-discovery";

export const MAX_FOOD_PLAN_ITEM_QUANTITY = 20;
export const FOOD_PLAN_STORAGE_KEY = "mess-mode:food-plan:v1" as const;
export const FOOD_PLAN_STORAGE_VERSION = 1 as const;

const MAX_PLAN_ID_LENGTH = 100;
const MAX_PLAN_NAME_LENGTH = 200;
const MAX_PLAN_PRICE_PAISE = 100_000_000; // ₹10,00,000 upper sanity bound
const SAFE_PLAN_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const DIETARY_PREF_SET = new Set<string>(DIETARY_PREFS);

export interface FoodPlanItem {
  restaurantId: string;
  restaurantName: string;
  itemId: string;
  itemName: string;
  pricePaise: number;
  priceLabel: string;
  dietary: DietaryPref;
  quantity: number;
  isAvailable: boolean;
}

export interface FoodPlanState {
  items: readonly FoodPlanItem[];
}

export interface StoredFoodPlanEnvelope {
  version: typeof FOOD_PLAN_STORAGE_VERSION;
  items: readonly FoodPlanItem[];
}

export interface SessionStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface FoodPlanRestaurantGroup {
  restaurantId: string;
  restaurantName: string;
  items: readonly FoodPlanItem[];
  subtotalPaise: number;
  subtotalLabel: string;
}

export interface FoodPlanSummary {
  totalQuantity: number;
  totalPricePaise: number;
  totalPriceLabel: string;
  restaurantCount: number;
  groups: readonly FoodPlanRestaurantGroup[];
}

export const EMPTY_FOOD_PLAN: FoodPlanState = {
  items: [],
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validatePlanId(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_PLAN_ID_LENGTH ||
    !SAFE_PLAN_ID_PATTERN.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

function validatePlanName(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_PLAN_NAME_LENGTH) {
    return null;
  }
  return trimmed;
}

function validateStoredFoodPlanItem(raw: unknown): FoodPlanItem | null {
  if (!isPlainRecord(raw)) {
    return null;
  }

  const restaurantId = validatePlanId(raw.restaurantId);
  const restaurantName = validatePlanName(raw.restaurantName);
  const itemId = validatePlanId(raw.itemId);
  const itemName = validatePlanName(raw.itemName);

  if (!restaurantId || !restaurantName || !itemId || !itemName) {
    return null;
  }

  const pricePaise = raw.pricePaise;
  if (
    typeof pricePaise !== "number" ||
    !Number.isSafeInteger(pricePaise) ||
    pricePaise < 0 ||
    pricePaise > MAX_PLAN_PRICE_PAISE
  ) {
    return null;
  }

  const quantity = raw.quantity;
  if (
    typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > MAX_FOOD_PLAN_ITEM_QUANTITY
  ) {
    return null;
  }

  const dietary = raw.dietary;
  if (typeof dietary !== "string" || !DIETARY_PREF_SET.has(dietary)) {
    return null;
  }

  if (raw.isAvailable !== true) {
    return null;
  }

  return {
    restaurantId,
    restaurantName,
    itemId,
    itemName,
    pricePaise,
    priceLabel: formatPricePaiseToInr(pricePaise),
    dietary: dietary as DietaryPref,
    quantity,
    isAvailable: true,
  };
}

/**
 * Parses and strictly validates a raw sessionStorage JSON string.
 * Rejects malformed JSON, invalid envelope/version, and invalid entries safely.
 */
export function parseStoredFoodPlan(raw: string | null): FoodPlanState {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return EMPTY_FOOD_PLAN;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY_FOOD_PLAN;
  }

  if (
    !isPlainRecord(parsed) ||
    parsed.version !== FOOD_PLAN_STORAGE_VERSION ||
    !Array.isArray(parsed.items)
  ) {
    return EMPTY_FOOD_PLAN;
  }

  const validItems: FoodPlanItem[] = [];
  const indexByKey = new Map<string, number>();

  for (const entry of parsed.items) {
    const validated = validateStoredFoodPlanItem(entry);
    if (!validated) {
      continue;
    }

    const key = `${validated.restaurantId}:${validated.itemId}`;
    const existingIndex = indexByKey.get(key);
    if (existingIndex !== undefined) {
      const existing = validItems[existingIndex]!;
      // Only merge duplicates when unit price matches; otherwise reject conflicting entry.
      if (existing.pricePaise !== validated.pricePaise) {
        continue;
      }
      validItems[existingIndex] = {
        ...existing,
        quantity: Math.min(
          MAX_FOOD_PLAN_ITEM_QUANTITY,
          existing.quantity + validated.quantity,
        ),
      };
      continue;
    }

    indexByKey.set(key, validItems.length);
    validItems.push(validated);
  }

  return validItems.length === 0 ? EMPTY_FOOD_PLAN : { items: validItems };
}

/**
 * Reads and validates the temporary food plan from sessionStorage.
 * Safely falls back to EMPTY_FOOD_PLAN if storage is unavailable or invalid.
 */
export function loadFoodPlanFromStorage(
  storage: SessionStorageLike | null | undefined,
): FoodPlanState {
  if (!storage) {
    return EMPTY_FOOD_PLAN;
  }

  try {
    const raw = storage.getItem(FOOD_PLAN_STORAGE_KEY);
    return parseStoredFoodPlan(raw);
  } catch {
    return EMPTY_FOOD_PLAN;
  }
}

/**
 * Persists the current temporary food plan to sessionStorage under the versioned key.
 * Removes the stored entry when the plan is empty.
 */
export function saveFoodPlanToStorage(
  storage: SessionStorageLike | null | undefined,
  state: FoodPlanState,
): void {
  if (!storage) {
    return;
  }

  if (state.items.length === 0) {
    clearFoodPlanFromStorage(storage);
    return;
  }

  const envelope: StoredFoodPlanEnvelope = {
    version: FOOD_PLAN_STORAGE_VERSION,
    items: state.items,
  };

  try {
    storage.setItem(FOOD_PLAN_STORAGE_KEY, JSON.stringify(envelope));
  } catch {
    // Gracefully fall back to in-memory behaviour if storage is blocked or full.
  }
}

/**
 * Removes the saved food plan key from sessionStorage safely.
 */
export function clearFoodPlanFromStorage(
  storage: SessionStorageLike | null | undefined,
): void {
  if (!storage) {
    return;
  }

  try {
    storage.removeItem(FOOD_PLAN_STORAGE_KEY);
  } catch {
    // Gracefully ignore unavailable storage.
  }
}

export interface FoodPlanSnapshot {
  state: FoodPlanState;
  isHydrated: boolean;
}

export interface FoodPlanStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): FoodPlanSnapshot;
  getServerSnapshot(): FoodPlanSnapshot;
  addItem(
    restaurant: Pick<Restaurant, "id" | "name">,
    item: Pick<
      MenuItem,
      | "id"
      | "restaurantId"
      | "name"
      | "pricePaise"
      | "priceLabel"
      | "dietary"
      | "isAvailable"
    >,
  ): void;
  decrementItem(restaurantId: string, itemId: string): void;
  removeItem(restaurantId: string, itemId: string): void;
  clearPlan(): void;
}

const SERVER_FOOD_PLAN_SNAPSHOT: FoodPlanSnapshot = {
  state: EMPTY_FOOD_PLAN,
  isHydrated: false,
};

/**
 * Framework-agnostic store backing FoodPlanProvider via React's useSyncExternalStore.
 * - Never writes to storage before client hydration/read completes.
 * - Persists every explicit add/decrement/remove/clear mutation.
 * - Always resolves a validated snapshot with zero SSR/hydration mismatch.
 */
export function createFoodPlanStore(
  resolveStorage: () => SessionStorageLike | null | undefined,
): FoodPlanStore {
  let snapshot: FoodPlanSnapshot = SERVER_FOOD_PLAN_SNAPSHOT;
  let initialized = false;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const ensureInitialized = (): FoodPlanSnapshot => {
    if (!initialized) {
      initialized = true;
      const restored = loadFoodPlanFromStorage(resolveStorage());
      snapshot = {
        state: restored,
        isHydrated: true,
      };
    }
    return snapshot;
  };

  const commitMutation = (
    updater: (prev: FoodPlanState) => FoodPlanState,
    options?: { forceClear?: boolean },
  ) => {
    const current = ensureInitialized();
    const nextState = updater(current.state);

    if (options?.forceClear) {
      snapshot = {
        state: EMPTY_FOOD_PLAN,
        isHydrated: true,
      };
      clearFoodPlanFromStorage(resolveStorage());
      notify();
      return;
    }

    if (nextState === current.state) {
      return;
    }

    snapshot = {
      state: nextState,
      isHydrated: true,
    };
    saveFoodPlanToStorage(resolveStorage(), nextState);
    notify();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return ensureInitialized();
    },
    getServerSnapshot() {
      return SERVER_FOOD_PLAN_SNAPSHOT;
    },
    addItem(restaurant, item) {
      commitMutation((prev) => addItemToPlan(prev, restaurant, item));
    },
    decrementItem(restaurantId, itemId) {
      commitMutation((prev) => decrementItemInPlan(prev, restaurantId, itemId));
    },
    removeItem(restaurantId, itemId) {
      commitMutation((prev) => removeItemFromPlan(prev, restaurantId, itemId));
    },
    clearPlan() {
      commitMutation(() => EMPTY_FOOD_PLAN, { forceClear: true });
    },
  };
}

/**
 * Adds an available menu item to the temporary food plan (or increments quantity).
 * Unavailable items are never added.
 */
export function addItemToPlan(
  state: FoodPlanState,
  restaurant: Pick<Restaurant, "id" | "name">,
  item: Pick<
    MenuItem,
    "id" | "restaurantId" | "name" | "pricePaise" | "priceLabel" | "dietary" | "isAvailable"
  >,
): FoodPlanState {
  if (!item.isAvailable) {
    return state;
  }

  const index = state.items.findIndex(
    (entry) =>
      entry.restaurantId === restaurant.id && entry.itemId === item.id,
  );

  if (index >= 0) {
    const existing = state.items[index]!;
    if (existing.quantity >= MAX_FOOD_PLAN_ITEM_QUANTITY) {
      return state;
    }
    const nextItems = [...state.items];
    nextItems[index] = {
      ...existing,
      quantity: existing.quantity + 1,
    };
    return { items: nextItems };
  }

  const nextItem: FoodPlanItem = {
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    itemId: item.id,
    itemName: item.name,
    pricePaise: item.pricePaise,
    priceLabel: item.priceLabel,
    dietary: item.dietary,
    quantity: 1,
    isAvailable: item.isAvailable,
  };

  return {
    items: [...state.items, nextItem],
  };
}

/**
 * Decrements an item's quantity by 1, removing it if the quantity drops to 0.
 */
export function decrementItemInPlan(
  state: FoodPlanState,
  restaurantId: string,
  itemId: string,
): FoodPlanState {
  const index = state.items.findIndex(
    (entry) => entry.restaurantId === restaurantId && entry.itemId === itemId,
  );
  if (index < 0) {
    return state;
  }

  const existing = state.items[index]!;
  if (existing.quantity <= 1) {
    return removeItemFromPlan(state, restaurantId, itemId);
  }

  const nextItems = [...state.items];
  nextItems[index] = {
    ...existing,
    quantity: existing.quantity - 1,
  };
  return { items: nextItems };
}

/**
 * Removes an item completely from the temporary food plan.
 */
export function removeItemFromPlan(
  state: FoodPlanState,
  restaurantId: string,
  itemId: string,
): FoodPlanState {
  const nextItems = state.items.filter(
    (entry) => !(entry.restaurantId === restaurantId && entry.itemId === itemId),
  );
  return nextItems.length === state.items.length ? state : { items: nextItems };
}

export function getPlanItemQuantity(
  state: FoodPlanState,
  restaurantId: string,
  itemId: string,
): number {
  const found = state.items.find(
    (entry) => entry.restaurantId === restaurantId && entry.itemId === itemId,
  );
  return found?.quantity ?? 0;
}

export function summarizeFoodPlan(state: FoodPlanState): FoodPlanSummary {
  const groupMap = new Map<
    string,
    { restaurantName: string; items: FoodPlanItem[]; subtotalPaise: number }
  >();

  let totalQuantity = 0;
  let totalPricePaise = 0;

  for (const item of state.items) {
    const lineTotal = item.pricePaise * item.quantity;
    totalQuantity += item.quantity;
    totalPricePaise += lineTotal;

    const existing = groupMap.get(item.restaurantId);
    if (existing) {
      existing.items.push(item);
      existing.subtotalPaise += lineTotal;
    } else {
      groupMap.set(item.restaurantId, {
        restaurantName: item.restaurantName,
        items: [item],
        subtotalPaise: lineTotal,
      });
    }
  }

  const groups: FoodPlanRestaurantGroup[] = Array.from(groupMap.entries()).map(
    ([restaurantId, group]) => ({
      restaurantId,
      restaurantName: group.restaurantName,
      items: group.items,
      subtotalPaise: group.subtotalPaise,
      subtotalLabel: formatPricePaiseToInr(group.subtotalPaise),
    }),
  );

  return {
    totalQuantity,
    totalPricePaise,
    totalPriceLabel: formatPricePaiseToInr(totalPricePaise),
    restaurantCount: groups.length,
    groups,
  };
}
