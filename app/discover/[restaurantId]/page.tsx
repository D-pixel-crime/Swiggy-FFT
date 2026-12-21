import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RestaurantMenuClient } from "@/components/restaurant-menu-client";
import {
  FoodProviderValidationError,
  RestaurantNotFoundError,
} from "@/lib/domain";
import { getFoodProvider } from "@/lib/integrations/food-provider";
import { getRestaurantMenuWithProvider } from "@/lib/server/food-discovery-service";
import { resolveOptionalActiveDemoStudent } from "@/lib/server/food-student-context";

export const dynamic = "force-dynamic";

export async function generateMetadata(
  props: PageProps<"/discover/[restaurantId]">,
): Promise<Metadata> {
  const { restaurantId } = await props.params;
  try {
    const menu = await getRestaurantMenuWithProvider(
      getFoodProvider(),
      restaurantId,
    );
    return {
      title: `${menu.restaurant.name} Menu`,
    };
  } catch {
    return {
      title: "Restaurant Not Found",
    };
  }
}

export default async function RestaurantMenuPage(
  props: PageProps<"/discover/[restaurantId]">,
) {
  const { restaurantId } = await props.params;
  const provider = getFoodProvider();

  let menu;
  try {
    menu = await getRestaurantMenuWithProvider(provider, restaurantId);
  } catch (err) {
    if (
      err instanceof RestaurantNotFoundError ||
      err instanceof FoodProviderValidationError
    ) {
      notFound();
    }
    throw err;
  }

  const activeStudent = await resolveOptionalActiveDemoStudent();

  return (
    <RestaurantMenuClient initialStudent={activeStudent} initialMenu={menu} />
  );
}
