import type { Metadata } from "next";
import { FoodDiscoveryClient } from "@/components/food-discovery-client";
import type { SearchRestaurantsResult } from "@/lib/domain";
import { getFoodProvider } from "@/lib/integrations/food-provider";
import {
  mapFoodProviderError,
  searchRestaurantsWithProvider,
} from "@/lib/server/food-discovery-service";
import { resolveOptionalActiveDemoStudent } from "@/lib/server/food-student-context";
import { foodSearchQuerySchema } from "@/lib/validators/food-discovery";

export const metadata: Metadata = {
  title: "Discover Demo Restaurants",
};

export const dynamic = "force-dynamic";

interface DiscoverPageProps {
  searchParams: Promise<{ query?: string; cuisine?: string; tag?: string }>;
}

export default async function DiscoverPage({
  searchParams,
}: DiscoverPageProps) {
  const params = await searchParams;
  const parsed = foodSearchQuerySchema.safeParse({
    query: typeof params.query === "string" ? params.query : undefined,
    cuisine: typeof params.cuisine === "string" ? params.cuisine : undefined,
    tag: typeof params.tag === "string" ? params.tag : undefined,
  });

  const provider = getFoodProvider();
  let initialResult: SearchRestaurantsResult = {
    restaurants: [],
    totalCount: 0,
    appliedFilters: {
      query: "",
      cuisine: null,
      tag: null,
    },
    availableCuisines: [],
    availableTags: [],
    dataSource: provider.dataSource,
    isDemoData: provider.isDemoData,
  };
  let initialError: string | null = null;

  const [activeStudent, fallbackCatalog] = await Promise.all([
    resolveOptionalActiveDemoStudent(),
    searchRestaurantsWithProvider(provider, {}),
  ]);

  if (!parsed.success) {
    initialResult = fallbackCatalog;
    initialError =
      parsed.error.issues[0]?.message ?? "Invalid search filter parameters.";
  } else {
    try {
      initialResult = await searchRestaurantsWithProvider(provider, {
        ...(parsed.data.query ? { query: parsed.data.query } : {}),
        ...(parsed.data.cuisine ? { cuisine: parsed.data.cuisine } : {}),
        ...(parsed.data.tag ? { tag: parsed.data.tag } : {}),
      });
    } catch (err) {
      const mapped = mapFoodProviderError(err);
      initialResult = fallbackCatalog;
      initialError = mapped.error;
    }
  }

  return (
    <FoodDiscoveryClient
      initialStudent={activeStudent}
      initialResult={initialResult}
      initialError={initialError}
    />
  );
}
