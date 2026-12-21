import "server-only";
import type { FoodProvider } from "@/lib/domain";
import { DemoFoodProvider } from "./demo-food-provider";

const demoFoodProviderInstance = new DemoFoodProvider();

/**
 * Single server-only resolver for food discovery.
 * Intentionally returns DemoFoodProvider backed by deterministic local fixtures.
 * No OAuth, MCP transport, or external restaurant API integration is wired here.
 */
export function getFoodProvider(): FoodProvider {
  return demoFoodProviderInstance;
}
