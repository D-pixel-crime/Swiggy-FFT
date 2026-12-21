"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import {
  MAX_FOOD_PLAN_ITEM_QUANTITY,
  formatPricePaiseToInr,
} from "@/lib/domain";
import { FoodDietaryMarker } from "./food-dietary-badge";
import { useFoodPlan } from "./food-plan-context";

interface FoodPlanSummaryProps {
  /**
   * "sidebar" renders the sticky desktop sidebar on restaurant menu pages.
   * "inline" renders a desktop-only summary card on the discovery page when items exist.
   * Mobile always uses the single shared MobileFoodPlanBar from DiscoverLayout.
   */
  variant?: "sidebar" | "inline";
}

function FoodPlanSummaryBody({
  showHeader = true,
  onAfterEmpty,
}: {
  showHeader?: boolean;
  onAfterEmpty?: () => void;
}) {
  const { summary, isHydrated, addItem, decrementItem, removeItem, clearPlan } =
    useFoodPlan();

  const isEmpty = summary.totalQuantity === 0;

  if (!isHydrated) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Restoring food plan">
        {showHeader && (
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cream-300 bg-cream-100 text-charcoal-500">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="space-y-1.5">
              <div className="skeleton-shimmer h-3.5 w-32 rounded" />
              <div className="skeleton-shimmer h-3 w-24 rounded" />
            </div>
          </div>
        )}
        <div className="skeleton-shimmer h-16 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {showHeader && (
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cream-300 bg-accent-soft text-accent-600">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-charcoal-900">
                Temporary Food Plan
              </h2>
              <p className="text-[11px] text-charcoal-500">
                {isEmpty
                  ? "No items selected yet"
                  : `${summary.totalQuantity} ${summary.totalQuantity === 1 ? "item" : "items"} · ${summary.restaurantCount} ${summary.restaurantCount === 1 ? "place" : "places"}`}
              </p>
            </div>
          </div>

          {!isEmpty && (
            <button
              type="button"
              onClick={() => {
                clearPlan();
                onAfterEmpty?.();
              }}
              className="rounded-lg border border-cream-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-charcoal-600 transition-colors hover:border-red-300 hover:text-red-700"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {isEmpty ? (
        <div className="rounded-xl border border-dashed border-cream-300 bg-cream-100/70 px-3.5 py-5 text-center text-xs leading-relaxed text-charcoal-500">
          Pick items from any demo restaurant menu to sketch a temporary dinner
          or snack plan. Saved in this browser tab until you clear it or close
          the tab.
        </div>
      ) : (
        <div className="space-y-3">
          {summary.groups.map((group) => (
            <div
              key={group.restaurantId}
              className="rounded-xl border border-cream-300 bg-white p-3"
            >
              <div className="flex items-center justify-between gap-2 border-b border-cream-200 pb-2">
                <Link
                  href={`/discover/${encodeURIComponent(group.restaurantId)}`}
                  className="truncate text-xs font-semibold text-charcoal-900 hover:text-accent-600"
                >
                  {group.restaurantName}
                </Link>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-charcoal-700">
                  {group.subtotalLabel}
                </span>
              </div>

              <ul className="mt-2.5 space-y-2.5">
                {group.items.map((item) => (
                  <li
                    key={`${item.restaurantId}:${item.itemId}`}
                    className="flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2">
                        <span className="mt-0.5">
                          <FoodDietaryMarker dietary={item.dietary} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-charcoal-900">
                            {item.itemName}
                          </p>
                          <p className="text-[11px] tabular-nums text-charcoal-500">
                            {item.priceLabel} each &middot;{" "}
                            {formatPricePaiseToInr(item.pricePaise * item.quantity)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const willBeEmpty =
                            summary.totalQuantity === item.quantity;
                          removeItem(item.restaurantId, item.itemId);
                          if (willBeEmpty) {
                            onAfterEmpty?.();
                          }
                        }}
                        aria-label={`Remove ${item.itemName} from plan`}
                        className="rounded-md p-1 text-charcoal-500 transition-colors hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pl-6">
                      <div className="inline-flex items-center rounded-lg border border-cream-300 bg-cream-50">
                        <button
                          type="button"
                          onClick={() => {
                            const willBeEmpty = summary.totalQuantity === 1;
                            decrementItem(item.restaurantId, item.itemId);
                            if (willBeEmpty) {
                              onAfterEmpty?.();
                            }
                          }}
                          aria-label={`Decrease quantity of ${item.itemName}`}
                          className="inline-flex h-7 w-7 items-center justify-center text-charcoal-700 transition-colors hover:bg-cream-200"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span className="w-7 text-center text-xs font-semibold tabular-nums text-charcoal-900">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={item.quantity >= MAX_FOOD_PLAN_ITEM_QUANTITY}
                          onClick={() =>
                            addItem(
                              {
                                id: item.restaurantId,
                                name: item.restaurantName,
                              },
                              {
                                id: item.itemId,
                                restaurantId: item.restaurantId,
                                name: item.itemName,
                                pricePaise: item.pricePaise,
                                priceLabel: item.priceLabel,
                                dietary: item.dietary,
                                isAvailable: item.isAvailable,
                              },
                            )
                          }
                          aria-label={`Increase quantity of ${item.itemName}`}
                          className="inline-flex h-7 w-7 items-center justify-center text-charcoal-700 transition-colors hover:bg-cream-200 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                      <Link
                        href={`/student?meal=dinner&restaurantId=${encodeURIComponent(item.restaurantId)}&itemId=${encodeURIComponent(item.itemId)}#food-plan`}
                        className="text-[11px] font-semibold text-accent-600 hover:underline"
                      >
                        Use in Food plan
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="flex items-center justify-between rounded-xl border border-charcoal-900 bg-charcoal-900 px-4 py-3 text-cream-50">
            <span className="text-xs font-medium text-cream-300">
              Demo plan estimate
            </span>
            <span className="text-base font-semibold tabular-nums">
              {summary.totalPriceLabel}
            </span>
          </div>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-charcoal-500">
        Demo only &mdash; no order is placed. Planning selection saved in this
        browser tab session; checkout and payment are not enabled.
      </p>
    </div>
  );
}

export function FoodPlanSummary({ variant = "sidebar" }: FoodPlanSummaryProps) {
  const { summary, isHydrated } = useFoodPlan();

  if (variant === "inline") {
    if (!isHydrated || summary.totalQuantity === 0) {
      return null;
    }

    return (
      <section
        aria-label="Temporary food plan"
        className="hidden rounded-2xl border border-cream-300 bg-cream-50 p-4 shadow-xs sm:p-5 lg:block"
      >
        <FoodPlanSummaryBody />
      </section>
    );
  }

  return (
    <aside
      aria-label="Temporary food plan"
      className="hidden lg:sticky lg:top-24 lg:block lg:self-start"
    >
      <div className="rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs">
        <FoodPlanSummaryBody />
      </div>
    </aside>
  );
}

/**
 * Single shared persistent mobile bottom Food Plan bar mounted in DiscoverLayout.
 * Stays mounted across /discover and /discover/[restaurantId] navigation so the
 * student always sees their active temporary selection while scrolling.
 */
export function MobileFoodPlanBar() {
  const { summary, isHydrated } = useFoodPlan();
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const hasItems = isHydrated && summary.totalQuantity > 0;
  const isExpanded = hasItems && mobileExpanded;

  if (!hasItems) {
    return null;
  }

  return (
    <>
      {isExpanded && (
        <button
          type="button"
          aria-label="Collapse temporary food plan"
          onClick={() => setMobileExpanded(false)}
          className="fixed inset-0 z-30 bg-charcoal-950/35 lg:hidden"
        />
      )}

      <section
        aria-label="Mobile temporary food plan bar"
        data-testid="mobile-food-plan-bar"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-charcoal-800 bg-cream-50/95 pb-[env(safe-area-inset-bottom)] shadow-lg backdrop-blur lg:hidden"
      >
        <button
          type="button"
          onClick={() => setMobileExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          aria-controls="mobile-food-plan-panel"
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-500 text-white">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-charcoal-900">
                {summary.totalQuantity}{" "}
                {summary.totalQuantity === 1 ? "item" : "items"} in plan
              </span>
              <span className="block text-[11px] text-charcoal-500">
                {isExpanded ? "Tap to collapse" : "Tap to view or edit"} &middot;
                Prototype demo data
              </span>
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="text-sm font-semibold tabular-nums text-charcoal-900">
              {summary.totalPriceLabel}
            </span>
            {isExpanded ? (
              <ChevronDown
                className="h-4 w-4 text-charcoal-600"
                aria-hidden="true"
              />
            ) : (
              <ChevronUp
                className="h-4 w-4 text-charcoal-600"
                aria-hidden="true"
              />
            )}
          </span>
        </button>

        {isExpanded && (
          <div
            id="mobile-food-plan-panel"
            className="max-h-[min(65dvh,32rem)] overflow-y-auto overscroll-contain border-t border-cream-300 px-4 py-4"
          >
            <FoodPlanSummaryBody onAfterEmpty={() => setMobileExpanded(false)} />
          </div>
        )}
      </section>
    </>
  );
}

/**
 * Shared chrome mounted once inside app/discover/layout.tsx so both /discover
 * and /discover/[restaurantId] receive consistent mobile bottom clearance and
 * share the exact same persistent MobileFoodPlanBar instance.
 */
export function FoodPlanLayoutChrome({
  children,
}: {
  children: React.ReactNode;
}) {
  const { summary, isHydrated } = useFoodPlan();
  const hasMobileBar = isHydrated && summary.totalQuantity > 0;

  return (
    <>
      <div className={hasMobileBar ? "pb-24 lg:pb-0" : ""}>{children}</div>
      <MobileFoodPlanBar />
    </>
  );
}
