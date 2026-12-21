"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  MapPin,
  RotateCcw,
  Search,
  ShoppingBag,
  Star,
  UserCheck,
  UtensilsCrossed,
  X,
} from "lucide-react";
import type { SearchRestaurantsResult } from "@/lib/domain";
import type { DemoStudentProfile } from "@/lib/server/demo-context";
import {
  FoodDietaryMarker,
  PrototypeDemoBanner,
  formatDietaryLabel,
} from "./food-dietary-badge";
import { useFoodPlan } from "./food-plan-context";
import { FoodPlanSummary } from "./food-plan-summary";

interface FoodDiscoveryClientProps {
  initialStudent: DemoStudentProfile | null;
  initialResult: SearchRestaurantsResult;
  initialError?: string | null;
}

const MAX_TAG_CHIPS = 8;

function formatTagLabel(tag: string): string {
  return tag
    .split("-")
    .map((part) => (part ? part[0]!.toUpperCase() + part.slice(1) : part))
    .join(" ");
}

function buildDiscoveryQueryString(filters: {
  query: string;
  cuisine: string;
  tag: string;
}): string {
  const params = new URLSearchParams();
  const trimmedQuery = filters.query.trim();
  const trimmedCuisine = filters.cuisine.trim();
  const trimmedTag = filters.tag.trim();
  if (trimmedQuery) {
    params.set("query", trimmedQuery);
  }
  if (trimmedCuisine) {
    params.set("cuisine", trimmedCuisine);
  }
  if (trimmedTag) {
    params.set("tag", trimmedTag);
  }
  return params.toString();
}

export function FoodDiscoveryClient({
  initialStudent,
  initialResult,
  initialError = null,
}: FoodDiscoveryClientProps) {
  const router = useRouter();
  const { summary, isHydrated } = useFoodPlan();

  const [activeStudent, setActiveStudent] = useState<DemoStudentProfile | null>(
    initialStudent,
  );
  const [result, setResult] = useState<SearchRestaurantsResult>(initialResult);
  const [queryInput, setQueryInput] = useState<string>(
    initialResult.appliedFilters.query,
  );
  const [selectedCuisine, setSelectedCuisine] = useState<string>(
    initialResult.appliedFilters.cuisine ?? "",
  );
  const [selectedTag, setSelectedTag] = useState<string>(
    initialResult.appliedFilters.tag ?? "",
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const requestCounterRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const fetchRestaurants = async (nextFilters: {
    query: string;
    cuisine: string;
    tag: string;
  }) => {
    const requestId = requestCounterRef.current + 1;
    requestCounterRef.current = requestId;
    abortControllerRef.current?.abort();

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const qs = buildDiscoveryQueryString(nextFilters);
    const urlPath = qs ? `/discover?${qs}` : "/discover";
    router.replace(urlPath, { scroll: false });

    setIsLoading(true);
    setError(null);

    try {
      const apiUrl = qs
        ? `/api/food/restaurants?${qs}`
        : "/api/food/restaurants";
      const response = await fetch(apiUrl, {
        cache: "no-store",
        signal: controller.signal,
      });

      const payload = (await response.json()) as Partial<SearchRestaurantsResult> & {
        error?: string;
        activeStudent?: DemoStudentProfile | null;
      };

      if (requestId !== requestCounterRef.current) {
        return;
      }

      if (!response.ok || !Array.isArray(payload.restaurants)) {
        setError(payload.error ?? "Could not load demo restaurants.");
        return;
      }

      if (payload.activeStudent !== undefined) {
        setActiveStudent(payload.activeStudent);
      }

      setResult({
        restaurants: payload.restaurants,
        totalCount: payload.totalCount ?? payload.restaurants.length,
        appliedFilters: payload.appliedFilters ?? {
          query: nextFilters.query.trim(),
          cuisine: nextFilters.cuisine.trim() || null,
          tag: nextFilters.tag.trim() || null,
        },
        availableCuisines:
          payload.availableCuisines ?? initialResult.availableCuisines,
        availableTags: payload.availableTags ?? initialResult.availableTags,
        dataSource: payload.dataSource ?? "demo_fixture",
        isDemoData: payload.isDemoData ?? true,
      });
    } catch (err) {
      if (
        requestId !== requestCounterRef.current ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setError("Could not reach the demo restaurant search endpoint. Please retry.");
    } finally {
      if (requestId === requestCounterRef.current) {
        setIsLoading(false);
      }
    }
  };

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchRestaurants({
      query: queryInput,
      cuisine: selectedCuisine,
      tag: selectedTag,
    });
  };

  const handleSelectCuisine = (cuisine: string) => {
    const nextCuisine = cuisine === selectedCuisine ? "" : cuisine;
    setSelectedCuisine(nextCuisine);
    void fetchRestaurants({
      query: queryInput,
      cuisine: nextCuisine,
      tag: selectedTag,
    });
  };

  const handleSelectTag = (tag: string) => {
    const nextTag = tag === selectedTag ? "" : tag;
    setSelectedTag(nextTag);
    void fetchRestaurants({
      query: queryInput,
      cuisine: selectedCuisine,
      tag: nextTag,
    });
  };

  const handleClearAll = () => {
    setQueryInput("");
    setSelectedCuisine("");
    setSelectedTag("");
    void fetchRestaurants({ query: "", cuisine: "", tag: "" });
  };

  const hasActiveFilters = Boolean(
    queryInput.trim() ||
      selectedCuisine.trim() ||
      selectedTag.trim() ||
      result.appliedFilters.query ||
      result.appliedFilters.cuisine ||
      result.appliedFilters.tag,
  );

  const planCountByRestaurant = new Map<string, number>();
  if (isHydrated) {
    for (const group of summary.groups) {
      planCountByRestaurant.set(
        group.restaurantId,
        group.items.reduce((acc, item) => acc + item.quantity, 0),
      );
    }
  }

  const featuredTags = result.availableTags.slice(0, MAX_TAG_CHIPS);
  if (selectedTag && !featuredTags.includes(selectedTag)) {
    featuredTags.push(selectedTag);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2.5">
          <Link
            href="/student"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-600 transition-colors hover:text-accent-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Mess Pulse
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cream-300 bg-cream-50 px-3 py-1 text-xs font-medium text-charcoal-700">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-accent-500"
              />
              Restaurant Discovery
            </span>
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-charcoal-900">
            Discover demo menus
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-charcoal-500 sm:text-base">
            Search nearby prototype demo kitchens, filter by cuisine or tag, browse
            categorized menus, and assemble a temporary food plan.
          </p>
        </div>

        {activeStudent && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-cream-300 bg-cream-50 px-4 py-3 text-xs sm:min-w-[260px]">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cream-300 bg-cream-100 text-accent-600">
              <UserCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-charcoal-900">
                {activeStudent.displayName}
              </p>
              <p className="text-[11px] text-charcoal-500">
                Block {activeStudent.hostelBlock} &middot;{" "}
                {formatDietaryLabel(activeStudent.dietaryPref)}
              </p>
            </div>
          </div>
        )}
      </header>

      <PrototypeDemoBanner />

      {/* Search & Filters */}
      <section
        aria-label="Search and filter demo restaurants"
        className="space-y-4 rounded-2xl border border-cream-300 bg-cream-50 p-4 shadow-xs sm:p-5"
      >
        <form
          onSubmit={handleSubmitSearch}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-charcoal-500"
              aria-hidden="true"
            />
            <label htmlFor="food-search-query" className="sr-only">
              Search restaurants, cuisines, or dishes
            </label>
            <input
              id="food-search-query"
              type="search"
              maxLength={100}
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search by restaurant, dish, locality, or tag (e.g., biryani, momos, bowl)..."
              className="w-full rounded-xl border border-cream-300 bg-white py-2.5 pr-9 pl-10 text-sm text-charcoal-900 placeholder:text-charcoal-500/70 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20"
            />
            {queryInput && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => {
                  setQueryInput("");
                  void fetchRestaurants({
                    query: "",
                    cuisine: selectedCuisine,
                    tag: selectedTag,
                  });
                }}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-charcoal-500 hover:bg-cream-100 hover:text-charcoal-900"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <div className="flex-1 sm:flex-none">
              <label htmlFor="food-cuisine-filter" className="sr-only">
                Filter by cuisine
              </label>
              <select
                id="food-cuisine-filter"
                value={selectedCuisine}
                onChange={(e) => {
                  const nextCuisine = e.target.value;
                  setSelectedCuisine(nextCuisine);
                  void fetchRestaurants({
                    query: queryInput,
                    cuisine: nextCuisine,
                    tag: selectedTag,
                  });
                }}
                className="w-full rounded-xl border border-cream-300 bg-white px-3 py-2.5 text-sm font-medium text-charcoal-800 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20 sm:w-44"
              >
                <option value="">All cuisines</option>
                {result.availableCuisines.map((cuisine) => (
                  <option key={cuisine} value={cuisine}>
                    {cuisine}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 sm:flex-none">
              <label htmlFor="food-tag-filter" className="sr-only">
                Filter by tag
              </label>
              <select
                id="food-tag-filter"
                value={selectedTag}
                onChange={(e) => {
                  const nextTag = e.target.value;
                  setSelectedTag(nextTag);
                  void fetchRestaurants({
                    query: queryInput,
                    cuisine: selectedCuisine,
                    tag: nextTag,
                  });
                }}
                className="w-full rounded-xl border border-cream-300 bg-white px-3 py-2.5 text-sm font-medium text-charcoal-800 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20 sm:w-40"
              >
                <option value="">All tags</option>
                {result.availableTags.map((tag) => (
                  <option key={tag} value={tag}>
                    {formatTagLabel(tag)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex shrink-0 items-center justify-center rounded-xl bg-charcoal-900 px-4 py-2.5 text-sm font-semibold text-cream-50 transition-colors hover:bg-charcoal-800 disabled:opacity-60"
            >
              Search
            </button>
          </div>
        </form>

        {/* Quick tag chips */}
        {featuredTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-charcoal-500">
              Quick tags
            </span>
            {featuredTags.map((tag) => {
              const active = selectedTag.toLowerCase() === tag.toLowerCase();
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectTag(tag)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-accent-500 bg-accent-500 text-white"
                      : "border-cream-300 bg-cream-100 text-charcoal-700 hover:border-charcoal-500"
                  }`}
                >
                  {formatTagLabel(tag)}
                </button>
              );
            })}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 rounded-full border border-cream-300 bg-white px-3 py-1 text-xs font-semibold text-charcoal-700 transition-colors hover:border-accent-400 hover:text-accent-600"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset filters
              </button>
            )}
          </div>
        )}
      </section>

      {/* Active plan banner when returning from menu browsing */}
      {summary.totalQuantity > 0 && <FoodPlanSummary variant="inline" />}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() =>
              void fetchRestaurants({
                query: queryInput,
                cuisine: selectedCuisine,
                tag: selectedTag,
              })
            }
            className="inline-flex shrink-0 items-center justify-center rounded-xl border border-red-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* Results Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-charcoal-700" aria-live="polite">
          {isLoading
            ? "Searching demo restaurants..."
            : `${result.totalCount} ${result.totalCount === 1 ? "demo restaurant" : "demo restaurants"}`}
          {result.appliedFilters.query ? (
            <span className="text-charcoal-500">
              {" "}
              for &ldquo;{result.appliedFilters.query}&rdquo;
            </span>
          ) : null}
          {result.appliedFilters.cuisine ? (
            <span className="text-charcoal-500">
              {" "}
              &middot; {result.appliedFilters.cuisine}
            </span>
          ) : null}
          {result.appliedFilters.tag ? (
            <span className="text-charcoal-500">
              {" "}
              &middot; {formatTagLabel(result.appliedFilters.tag)}
            </span>
          ) : null}
        </p>

        {result.availableCuisines.length > 0 && selectedCuisine && (
          <button
            type="button"
            onClick={() => handleSelectCuisine(selectedCuisine)}
            className="inline-flex items-center gap-1 rounded-full border border-cream-300 bg-cream-50 px-2.5 py-0.5 text-xs text-charcoal-700 hover:border-charcoal-500"
          >
            Cuisine: {selectedCuisine}
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Loading State */}
      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading restaurants"
          className="grid gap-4 md:grid-cols-2"
        >
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-cream-300 bg-cream-50 p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="skeleton-shimmer h-6 w-52 rounded-md" />
                <div className="skeleton-shimmer h-5 w-16 rounded-full" />
              </div>
              <div className="skeleton-shimmer mt-2 h-4 w-36 rounded-md" />
              <div className="skeleton-shimmer mt-4 h-4 w-full rounded-md" />
              <div className="skeleton-shimmer mt-1.5 h-4 w-4/5 rounded-md" />
              <div className="mt-4 flex gap-2">
                <div className="skeleton-shimmer h-6 w-20 rounded-full" />
                <div className="skeleton-shimmer h-6 w-24 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : result.restaurants.length === 0 ? (
        /* Empty State */
        <section className="rounded-2xl border border-dashed border-cream-300 bg-cream-50 p-8 text-center sm:p-10">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl border border-cream-300 bg-accent-soft text-accent-600">
            <UtensilsCrossed className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-charcoal-900">
            No matching demo restaurants
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-charcoal-500">
            Try a broader search term or reset your cuisine and tag filters to
            browse all available fixture listings.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearAll}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-charcoal-900 px-4 py-2 text-sm font-semibold text-cream-50 transition-colors hover:bg-charcoal-800"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Show all demo restaurants
            </button>
          )}
        </section>
      ) : (
        /* Restaurant Grid */
        <div className="grid gap-4 md:grid-cols-2">
          {result.restaurants.map((restaurant) => {
            const inPlanCount = planCountByRestaurant.get(restaurant.id) ?? 0;
            return (
              <article
                key={restaurant.id}
                className="group flex flex-col justify-between rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs transition-all hover:border-accent-400/70 hover:shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-lg font-semibold tracking-tight text-charcoal-900 group-hover:text-accent-600">
                        <Link
                          href={`/discover/${encodeURIComponent(restaurant.id)}`}
                          className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500"
                        >
                          {restaurant.name}
                        </Link>
                      </h2>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-charcoal-500">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{restaurant.locality}</span>
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          restaurant.isOpen
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-cream-300 bg-cream-200 text-charcoal-600"
                        }`}
                      >
                        {restaurant.isOpen ? "Open (demo)" : "Closed (demo)"}
                      </span>
                      {inPlanCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-600">
                          <ShoppingBag className="h-3 w-3" aria-hidden="true" />
                          {inPlanCount} in plan
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Optional fixture metadata labels */}
                  {(restaurant.ratingLabel ||
                    restaurant.deliveryTimeLabel ||
                    restaurant.priceForTwoLabel) && (
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-charcoal-700">
                      {restaurant.ratingLabel && (
                        <span className="inline-flex items-center gap-1">
                          <Star
                            className="h-3.5 w-3.5 fill-accent-500 text-accent-500"
                            aria-hidden="true"
                          />
                          {restaurant.ratingLabel}
                          <span className="text-[11px] font-normal text-charcoal-500">
                            demo
                          </span>
                        </span>
                      )}
                      {restaurant.deliveryTimeLabel && (
                        <span className="inline-flex items-center gap-1 text-charcoal-600">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {restaurant.deliveryTimeLabel} (demo)
                        </span>
                      )}
                      {restaurant.priceForTwoLabel && (
                        <span className="text-charcoal-600">
                          {restaurant.priceForTwoLabel}
                        </span>
                      )}
                    </div>
                  )}

                  <p className="mt-3 text-sm leading-relaxed text-charcoal-600">
                    {restaurant.description}
                  </p>

                  {/* Cuisines */}
                  <div className="mt-3.5 flex flex-wrap gap-1.5">
                    {restaurant.cuisines.map((cuisine) => (
                      <button
                        key={cuisine}
                        type="button"
                        onClick={() => handleSelectCuisine(cuisine)}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                          selectedCuisine.toLowerCase() === cuisine.toLowerCase()
                            ? "border-charcoal-900 bg-charcoal-900 text-cream-50"
                            : "border-cream-300 bg-white text-charcoal-700 hover:border-charcoal-500"
                        }`}
                      >
                        {cuisine}
                      </button>
                    ))}
                  </div>

                  {/* Tags & dietary options */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {restaurant.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-cream-100 px-2 py-0.5 text-[11px] text-charcoal-500"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {restaurant.dietaryOptions.map((diet) => (
                        <FoodDietaryMarker key={diet} dietary={diet} />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-cream-200 pt-3.5">
                  <span className="text-[11px] font-medium text-charcoal-500">
                    Demo fixture listing
                  </span>
                  <Link
                    href={`/discover/${encodeURIComponent(restaurant.id)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-accent-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-600"
                  >
                    Browse menu
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
