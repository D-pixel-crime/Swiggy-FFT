import type { DataSource, DietaryPref } from "./constants";

export interface Restaurant {
  id: string;
  name: string;
  cuisines: readonly string[];
  tags: readonly string[];
  description: string;
  locality: string;
  ratingLabel?: string;
  deliveryTimeLabel?: string;
  priceForTwoLabel?: string;
  dietaryOptions: readonly DietaryPref[];
  isOpen: boolean;
  dataSource: DataSource;
  isDemoData: boolean;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  pricePaise: number;
  priceLabel: string;
  dietary: DietaryPref;
  tags: readonly string[];
  isAvailable: boolean;
  dataSource: DataSource;
  isDemoData: boolean;
}

export interface MenuCategory {
  id: string;
  name: string;
  description?: string;
  items: readonly MenuItem[];
}

export interface RestaurantMenu {
  restaurant: Restaurant;
  categories: readonly MenuCategory[];
  dataSource: DataSource;
  isDemoData: boolean;
}

export interface SearchRestaurantsInput {
  query?: string;
  cuisine?: string;
  tag?: string;
}

export interface SearchRestaurantsResult {
  restaurants: readonly Restaurant[];
  totalCount: number;
  appliedFilters: {
    query: string;
    cuisine: string | null;
    tag: string | null;
  };
  availableCuisines: readonly string[];
  availableTags: readonly string[];
  dataSource: DataSource;
  isDemoData: boolean;
}

export interface GetMenuItemInput {
  restaurantId: string;
  itemId: string;
}

export type FoodProviderErrorCode =
  | "VALIDATION_ERROR"
  | "RESTAURANT_NOT_FOUND"
  | "MENU_ITEM_NOT_FOUND";

export class FoodProviderError extends Error {
  readonly code: FoodProviderErrorCode;

  constructor(code: FoodProviderErrorCode, message: string) {
    super(message);
    this.name = "FoodProviderError";
    this.code = code;
  }
}

export class FoodProviderValidationError extends FoodProviderError {
  constructor(message: string) {
    super("VALIDATION_ERROR", message);
    this.name = "FoodProviderValidationError";
  }
}

export class RestaurantNotFoundError extends FoodProviderError {
  readonly restaurantId: string;

  constructor(restaurantId: string) {
    super("RESTAURANT_NOT_FOUND", `Restaurant "${restaurantId}" was not found.`);
    this.name = "RestaurantNotFoundError";
    this.restaurantId = restaurantId;
  }
}

export class MenuItemNotFoundError extends FoodProviderError {
  readonly restaurantId: string;
  readonly itemId: string;

  constructor(restaurantId: string, itemId: string) {
    super(
      "MENU_ITEM_NOT_FOUND",
      `Menu item "${itemId}" was not found for restaurant "${restaurantId}".`,
    );
    this.name = "MenuItemNotFoundError";
    this.restaurantId = restaurantId;
    this.itemId = itemId;
  }
}

export interface FoodProvider {
  readonly providerId: string;
  readonly dataSource: DataSource;
  readonly isDemoData: boolean;

  searchRestaurants(
    input?: SearchRestaurantsInput,
  ): Promise<SearchRestaurantsResult>;
  getRestaurantById(restaurantId: string): Promise<Restaurant>;
  getRestaurantMenu(restaurantId: string): Promise<RestaurantMenu>;
  getMenuItem(input: GetMenuItemInput): Promise<MenuItem>;
}

/**
 * Formats integer INR paise into a consistent display label (e.g., 21900 -> "₹219").
 * Shared across search, menu, and future selection views so prices never drift.
 */
export function formatPricePaiseToInr(pricePaise: number): string {
  if (!Number.isInteger(pricePaise) || pricePaise < 0) {
    throw new FoodProviderValidationError(
      "Price in paise must be a non-negative integer.",
    );
  }
  const rupees = pricePaise / 100;
  return pricePaise % 100 === 0 ? `₹${rupees}` : `₹${rupees.toFixed(2)}`;
}
