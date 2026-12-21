import { NextRequest, NextResponse } from "next/server";
import { getFoodProvider } from "@/lib/integrations/food-provider";
import {
  mapFoodProviderError,
  searchRestaurantsWithProvider,
} from "@/lib/server/food-discovery-service";
import { resolveOptionalActiveDemoStudent } from "@/lib/server/food-student-context";
import { parseFoodSearchQueryParams } from "@/lib/validators/food-discovery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET(request: NextRequest) {
  const parsedQuery = parseFoodSearchQueryParams(request.nextUrl.searchParams);

  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        error: parsedQuery.error,
        code: "VALIDATION_ERROR",
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const provider = getFoodProvider();
    const [activeStudent, result] = await Promise.all([
      resolveOptionalActiveDemoStudent(),
      searchRestaurantsWithProvider(provider, parsedQuery.data),
    ]);

    return NextResponse.json(
      {
        activeStudent,
        providerId: provider.providerId,
        ...result,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    const mapped = mapFoodProviderError(err);
    if (mapped.status >= 500) {
      console.error("[food/restaurants] Search failed");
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
