import type { DietaryPref } from "./constants";
import {
  formatPricePaiseToInr,
  type MenuItem,
  type Restaurant,
} from "./food-discovery";

export const MAX_FOOD_PLAN_ITEM_QUANTITY = 20;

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

/**
 * Adds an available menu item to the temporary in-memory food plan (or increments quantity).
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
