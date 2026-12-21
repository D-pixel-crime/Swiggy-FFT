import { NextRequest, NextResponse } from "next/server";
import { getFoodProvider } from "@/lib/integrations/food-provider";
import {
  getRestaurantDetailsWithProvider,
  mapFoodProviderError,
} from "@/lib/server/food-discovery-service";
import { resolveOptionalActiveDemoStudent } from "@/lib/server/food-student-context";
import {
  parseEmptyFoodQueryParams,
  parseRestaurantIdParam,
} from "@/lib/validators/food-discovery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/food/restaurants/[restaurantId]">,
) {
  const queryCheck = parseEmptyFoodQueryParams(request.nextUrl.searchParams);
  if (!queryCheck.success) {
    return NextResponse.json(
      {
        error: queryCheck.error,
        code: "VALIDATION_ERROR",
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const { restaurantId: rawRestaurantId } = await context.params;
  const parsedId = parseRestaurantIdParam(rawRestaurantId);
  if (!parsedId.success) {
    return NextResponse.json(
      {
        error: parsedId.error,
        code: "VALIDATION_ERROR",
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const provider = getFoodProvider();
    const [activeStudent, details] = await Promise.all([
      resolveOptionalActiveDemoStudent(),
      getRestaurantDetailsWithProvider(provider, parsedId.data),
    ]);

    return NextResponse.json(
      {
        activeStudent,
        providerId: provider.providerId,
        ...details,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    const mapped = mapFoodProviderError(err);
    if (mapped.status >= 500) {
      console.error("[food/restaurants/:id] Load failed");
    }
    return NextResponse.json(
      {
        error: mapped.error,
        code: mapped.code,
      },
      { status: mapped.status, headers: NO_STORE_HEADERS },
    );
  }
}
