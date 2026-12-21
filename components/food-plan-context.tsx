"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  EMPTY_FOOD_PLAN,
  addItemToPlan,
  decrementItemInPlan,
  getPlanItemQuantity,
  removeItemFromPlan,
  summarizeFoodPlan,
  type FoodPlanState,
  type FoodPlanSummary,
  type MenuItem,
  type Restaurant,
} from "@/lib/domain";

interface FoodPlanContextValue {
  state: FoodPlanState;
  summary: FoodPlanSummary;
  addItem: (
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
  ) => void;
  decrementItem: (restaurantId: string, itemId: string) => void;
  removeItem: (restaurantId: string, itemId: string) => void;
  clearPlan: () => void;
  getItemQuantity: (restaurantId: string, itemId: string) => number;
}

const FoodPlanContext = createContext<FoodPlanContextValue | null>(null);

/**
 * In-memory temporary planning selection provider scoped to /discover routes.
 * Deliberately uses plain React state with no database, cookie, or localStorage persistence.
 */
export function FoodPlanProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<FoodPlanState>(EMPTY_FOOD_PLAN);

  const addItem = useCallback(
    (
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
    ) => {
      setState((prev) => addItemToPlan(prev, restaurant, item));
    },
    [],
  );

  const decrementItem = useCallback((restaurantId: string, itemId: string) => {
    setState((prev) => decrementItemInPlan(prev, restaurantId, itemId));
  }, []);

  const removeItem = useCallback((restaurantId: string, itemId: string) => {
    setState((prev) => removeItemFromPlan(prev, restaurantId, itemId));
  }, []);

  const clearPlan = useCallback(() => {
    setState(EMPTY_FOOD_PLAN);
  }, []);

  const getItemQuantity = useCallback(
    (restaurantId: string, itemId: string) =>
      getPlanItemQuantity(state, restaurantId, itemId),
    [state],
  );

  const summary = useMemo(() => summarizeFoodPlan(state), [state]);

  const value = useMemo<FoodPlanContextValue>(
    () => ({
      state,
      summary,
      addItem,
      decrementItem,
      removeItem,
      clearPlan,
      getItemQuantity,
    }),
    [state, summary, addItem, decrementItem, removeItem, clearPlan, getItemQuantity],
  );

  return (
    <FoodPlanContext.Provider value={value}>{children}</FoodPlanContext.Provider>
  );
}

export function useFoodPlan(): FoodPlanContextValue {
  const ctx = useContext(FoodPlanContext);
  if (!ctx) {
    throw new Error("useFoodPlan must be used within a FoodPlanProvider.");
  }
  return ctx;
}
