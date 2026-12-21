"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  createFoodPlanStore,
  getPlanItemQuantity,
  summarizeFoodPlan,
  type FoodPlanState,
  type FoodPlanSummary,
  type MenuItem,
  type Restaurant,
  type SessionStorageLike,
} from "@/lib/domain";

function getBrowserSessionStorage(): SessionStorageLike | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

interface FoodPlanContextValue {
  state: FoodPlanState;
  summary: FoodPlanSummary;
  isHydrated: boolean;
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
 * Temporary planning selection provider scoped to /discover routes.
 * Persists strictly to tab-scoped sessionStorage (mess-mode:food-plan:v1)
 * via useSyncExternalStore so initial empty state never overwrites saved data.
 */
export function FoodPlanProvider({ children }: { children: React.ReactNode }) {
  const [store] = useState(() => createFoodPlanStore(getBrowserSessionStorage));

  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );

  const { state, isHydrated } = snapshot;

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
      store.addItem(restaurant, item);
    },
    [store],
  );

  const decrementItem = useCallback(
    (restaurantId: string, itemId: string) => {
      store.decrementItem(restaurantId, itemId);
    },
    [store],
  );

  const removeItem = useCallback(
    (restaurantId: string, itemId: string) => {
      store.removeItem(restaurantId, itemId);
    },
    [store],
  );

  const clearPlan = useCallback(() => {
    store.clearPlan();
  }, [store]);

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
      isHydrated,
      addItem,
      decrementItem,
      removeItem,
      clearPlan,
      getItemQuantity,
    }),
    [
      state,
      summary,
      isHydrated,
      addItem,
      decrementItem,
      removeItem,
      clearPlan,
      getItemQuantity,
    ],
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
