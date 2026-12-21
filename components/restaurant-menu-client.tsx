"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  UserCheck,
  UtensilsCrossed,
} from "lucide-react";
import {
  MAX_FOOD_PLAN_ITEM_QUANTITY,
  type RestaurantMenu,
} from "@/lib/domain";
import type { DemoStudentProfile } from "@/lib/server/demo-context";
import {
  FoodDietaryMarker,
  PrototypeDemoBanner,
  formatDietaryLabel,
} from "./food-dietary-badge";
import { useFoodPlan } from "./food-plan-context";
import { FoodPlanSummary } from "./food-plan-summary";

interface RestaurantMenuClientProps {
  initialStudent: DemoStudentProfile | null;
  initialMenu: RestaurantMenu;
}

export function RestaurantMenuClient({
  initialStudent,
  initialMenu,
}: RestaurantMenuClientProps) {
  const { addItem, decrementItem, removeItem, getItemQuantity } = useFoodPlan();

  const [menu, setMenu] = useState<RestaurantMenu>(initialMenu);
  const [activeStudent, setActiveStudent] = useState<DemoStudentProfile | null>(
    initialStudent,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const { restaurant, categories } = menu;
  const totalItems = categories.reduce((sum, cat) => sum + cat.items.length, 0);

  const handleRefreshMenu = async () => {
    setIsRefreshing(true);
    setRefreshError(null);

    try {
      const response = await fetch(
        `/api/food/restaurants/${encodeURIComponent(restaurant.id)}/menu`,
        { cache: "no-store" },
      );
      const data = (await response.json()) as Partial<RestaurantMenu> & {
        error?: string;
        activeStudent?: DemoStudentProfile | null;
      };

      if (!response.ok || !data.restaurant || !Array.isArray(data.categories)) {
        setRefreshError(data.error ?? "Failed to reload demo menu.");
        return;
      }

      if (data.activeStudent !== undefined) {
        setActiveStudent(data.activeStudent);
      }

      setMenu({
        restaurant: data.restaurant,
        categories: data.categories,
        dataSource: data.dataSource ?? "demo_fixture",
        isDemoData: data.isDemoData ?? true,
      });
    } catch {
      setRefreshError("Could not reach the menu endpoint. Please retry.");
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top breadcrumb & actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/discover"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-600 transition-colors hover:text-accent-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to demo restaurants
          </Link>
          <Link
            href="/student?meal=dinner#food-plan"
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent-600 transition-colors hover:underline"
          >
            Back to Food plan
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeStudent && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cream-300 bg-cream-50 px-3 py-1 text-[11px] font-medium text-charcoal-700">
              <UserCheck className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
              {activeStudent.displayName} &middot;{" "}
              {formatDietaryLabel(activeStudent.dietaryPref)}
            </span>
          )}
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void handleRefreshMenu()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cream-300 bg-cream-50 px-3 py-1.5 text-xs font-semibold text-charcoal-700 transition-colors hover:border-charcoal-500 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {isRefreshing ? "Refreshing..." : "Refresh menu"}
          </button>
        </div>
      </div>

      <PrototypeDemoBanner />

      {refreshError && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <span>{refreshError}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshMenu()}
            className="inline-flex shrink-0 items-center justify-center rounded-xl border border-red-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* Restaurant Details Hero */}
      <section className="rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  restaurant.isOpen
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-cream-300 bg-cream-200 text-charcoal-700"
                }`}
              >
                {restaurant.isOpen ? "Open (demo)" : "Closed (demo)"}
              </span>
              <PrototypeDemoBanner compact />
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-charcoal-900 sm:text-3xl">
              {restaurant.name}
            </h1>

            <p className="flex items-center gap-1.5 text-xs font-medium text-charcoal-500 sm:text-sm">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{restaurant.locality}</span>
            </p>

            <p className="max-w-2xl text-sm leading-relaxed text-charcoal-600">
              {restaurant.description}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-end">
            {restaurant.ratingLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-cream-300 bg-white px-3 py-1.5 text-sm font-semibold text-charcoal-900">
                <Star
                  className="h-4 w-4 fill-accent-500 text-accent-500"
                  aria-hidden="true"
                />
                {restaurant.ratingLabel}
                <span className="text-[11px] font-normal text-charcoal-500">
                  demo
                </span>
              </span>
            )}
            {restaurant.deliveryTimeLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-cream-300 bg-white px-3 py-1.5 text-xs font-medium text-charcoal-700">
                <Clock className="h-3.5 w-3.5 text-charcoal-500" aria-hidden="true" />
                {restaurant.deliveryTimeLabel} (demo)
              </span>
            )}
            {restaurant.priceForTwoLabel && (
              <span className="inline-flex items-center rounded-xl border border-cream-300 bg-white px-3 py-1.5 text-xs font-medium text-charcoal-700">
                {restaurant.priceForTwoLabel}
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-cream-200 pt-4">
          {restaurant.cuisines.map((cuisine) => (
            <span
              key={cuisine}
              className="rounded-full border border-cream-300 bg-white px-2.5 py-0.5 text-xs font-medium text-charcoal-800"
            >
              {cuisine}
            </span>
          ))}
          {restaurant.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-md bg-cream-100 px-2 py-0.5 text-[11px] text-charcoal-500"
            >
              #{tag}
            </span>
          ))}
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {restaurant.dietaryOptions.map((diet) => (
              <FoodDietaryMarker key={diet} dietary={diet} showLabel />
            ))}
          </div>
        </div>

        {!restaurant.isOpen && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            This demo listing is marked closed in fixture data. You can still
            browse its menu and draft a temporary food plan.
          </p>
        )}
      </section>

      {/* Main layout: categorized menu + sticky planning sidebar */}
      <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-6">
          {/* Category jump pills */}
          {categories.length > 1 && (
            <nav
              aria-label="Menu categories"
              className="flex gap-2 overflow-x-auto pb-1"
            >
              {categories.map((category) => (
                <a
                  key={category.id}
                  href={`#cat-${category.id}`}
                  className="shrink-0 rounded-full border border-cream-300 bg-cream-50 px-3.5 py-1.5 text-xs font-semibold text-charcoal-700 transition-colors hover:border-charcoal-900 hover:bg-charcoal-900 hover:text-cream-50"
                >
                  {category.name}
                  <span className="ml-1.5 text-[11px] font-normal opacity-75">
                    {category.items.length}
                  </span>
                </a>
              ))}
            </nav>
          )}

          {totalItems === 0 ? (
            <section className="rounded-2xl border border-dashed border-cream-300 bg-cream-50 p-8 text-center">
              <UtensilsCrossed
                className="mx-auto h-6 w-6 text-charcoal-500"
                aria-hidden="true"
              />
              <h2 className="mt-3 text-base font-semibold text-charcoal-900">
                No menu items available
              </h2>
              <p className="mt-1 text-sm text-charcoal-500">
                This demo restaurant fixture currently has no menu entries.
              </p>
            </section>
          ) : (
            categories.map((category) => (
              <section
                key={category.id}
                id={`cat-${category.id}`}
                aria-labelledby={`heading-${category.id}`}
                className="scroll-mt-24 space-y-3"
              >
                <div className="border-b border-cream-300 pb-2">
                  <h2
                    id={`heading-${category.id}`}
                    className="text-lg font-semibold tracking-tight text-charcoal-900"
                  >
                    {category.name}
                  </h2>
                  {category.description && (
                    <p className="mt-0.5 text-xs text-charcoal-500">
                      {category.description}
                    </p>
                  )}
                </div>

                {category.items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-cream-300 bg-cream-50 p-4 text-xs text-charcoal-500">
                    No items in this category.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {category.items.map((item) => {
                      const qty = getItemQuantity(restaurant.id, item.id);
                      const isUnavailable = !item.isAvailable;
                      return (
                        <li
                          key={item.id}
                          className={`rounded-2xl border p-4 transition-colors sm:p-5 ${
                            isUnavailable
                              ? "border-cream-300 bg-cream-100/75 opacity-85"
                              : "border-cream-300 bg-cream-50 hover:border-accent-400/60"
                          }`}
                        >
                          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <FoodDietaryMarker dietary={item.dietary} />
                                <h3 className="text-base font-semibold text-charcoal-900">
                                  {item.name}
                                </h3>
                                <FoodDietaryMarker
                                  dietary={item.dietary}
                                  showLabel
                                />
                                {isUnavailable && (
                                  <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-800">
                                    Unavailable in demo fixture
                                  </span>
                                )}
                              </div>

                              <p className="text-sm font-semibold tabular-nums text-charcoal-900">
                                {item.priceLabel}
                                <span className="ml-1.5 text-[11px] font-normal text-charcoal-500">
                                  demo price
                                </span>
                              </p>

                              <p className="text-sm leading-relaxed text-charcoal-600">
                                {item.description}
                              </p>

                              {item.tags.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                  {item.tags.map((tag) => (
                                    <span
                                      key={tag}
                                      className="rounded-md bg-cream-200/80 px-2 py-0.5 text-[11px] text-charcoal-600"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Plan Selection Controls */}
                            <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                              {isUnavailable ? (
                                <button
                                  type="button"
                                  disabled
                                  className="inline-flex cursor-not-allowed items-center justify-center rounded-xl border border-cream-300 bg-cream-200 px-4 py-2 text-xs font-semibold text-charcoal-500"
                                >
                                  Unavailable
                                </button>
                              ) : qty === 0 ? (
                                <button
                                  type="button"
                                  onClick={() => addItem(restaurant, item)}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-accent-600"
                                >
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                  Add to plan
                                </button>
                              ) : (
                                <div className="flex items-center gap-2">
                                  <div className="inline-flex items-center rounded-xl border border-accent-500 bg-white">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        decrementItem(restaurant.id, item.id)
                                      }
                                      aria-label={`Remove one ${item.name}`}
                                      className="inline-flex h-8 w-8 items-center justify-center text-accent-600 transition-colors hover:bg-accent-soft"
                                    >
                                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                    <span
                                      aria-label={`${qty} of ${item.name} in plan`}
                                      className="w-8 text-center text-xs font-semibold tabular-nums text-charcoal-900"
                                    >
                                      {qty}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={qty >= MAX_FOOD_PLAN_ITEM_QUANTITY}
                                      onClick={() => addItem(restaurant, item)}
                                      aria-label={`Add one more ${item.name}`}
                                      className="inline-flex h-8 w-8 items-center justify-center text-accent-600 transition-colors hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      removeItem(restaurant.id, item.id)
                                    }
                                    aria-label={`Remove all ${item.name} from plan`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-cream-300 bg-white text-charcoal-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              )}
                              {!isUnavailable && (
                                <Link
                                  href={`/student?meal=dinner&restaurantId=${encodeURIComponent(restaurant.id)}&itemId=${encodeURIComponent(item.id)}#food-plan`}
                                  className="inline-flex items-center justify-center rounded-xl border border-cream-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-charcoal-800 transition-colors hover:border-accent-400 hover:text-accent-600"
                                >
                                  Plan for dinner
                                </Link>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ))
          )}
        </div>

        {/* Temporary Food Plan Summary (desktop sticky sidebar + mobile bottom bar) */}
        <FoodPlanSummary variant="sidebar" />
      </div>
    </div>
  );
}
