import {
  FoodProviderValidationError,
  MenuItemNotFoundError,
  RestaurantNotFoundError,
  type DataSource,
  type FoodProvider,
  type FoodProviderErrorCode,
  type Restaurant,
  type RestaurantMenu,
  type SearchRestaurantsInput,
  type SearchRestaurantsResult,
} from "@/lib/domain";
import { parseRestaurantIdParam } from "@/lib/validators/food-discovery";

export interface RestaurantDetailsResult {
  restaurant: Restaurant;
  dataSource: DataSource;
  isDemoData: boolean;
}

export interface HttpFoodError {
  status: number;
  code: FoodProviderErrorCode | "INTERNAL_ERROR";
  error: string;
}

export async function searchRestaurantsWithProvider(
  provider: FoodProvider,
  input: SearchRestaurantsInput = {},
): Promise<SearchRestaurantsResult> {
  return provider.searchRestaurants(input);
}

export async function getRestaurantDetailsWithProvider(
  provider: FoodProvider,
  rawRestaurantId: string,
): Promise<RestaurantDetailsResult> {
  const parsedId = parseRestaurantIdParam(rawRestaurantId);
  if (!parsedId.success) {
    throw new FoodProviderValidationError(parsedId.error);
  }

  const restaurant = await provider.getRestaurantById(parsedId.data);
  return {
    restaurant,
    dataSource: provider.dataSource,
    isDemoData: provider.isDemoData,
  };
}

export async function getRestaurantMenuWithProvider(
  provider: FoodProvider,
  rawRestaurantId: string,
): Promise<RestaurantMenu> {
  const parsedId = parseRestaurantIdParam(rawRestaurantId);
  if (!parsedId.success) {
    throw new FoodProviderValidationError(parsedId.error);
  }

  return provider.getRestaurantMenu(parsedId.data);
}

/**
 * Maps FoodProvider domain errors to consistent HTTP status codes and payloads
 * without leaking stack traces or internal details.
 */
export function mapFoodProviderError(err: unknown): HttpFoodError {
  if (err instanceof FoodProviderValidationError) {
    return {
      status: 400,
      code: err.code,
      error: err.message,
    };
  }

  if (
    err instanceof RestaurantNotFoundError ||
    err instanceof MenuItemNotFoundError
  ) {
    return {
      status: 404,
      code: err.code,
      error: err.message,
    };
  }

  return {
    status: 500,
    code: "INTERNAL_ERROR",
    error: "An unexpected error occurred while loading demo restaurant data.",
  };
}
