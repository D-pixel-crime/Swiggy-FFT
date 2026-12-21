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
  /** Compact variant highlights the summary cleanly on the discovery page. */
  variant?: "sidebar" | "inline";
}

export function FoodPlanSummary({ variant = "sidebar" }: FoodPlanSummaryProps) {
  const { summary, addItem, decrementItem, removeItem, clearPlan } = useFoodPlan();
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const isEmpty = summary.totalQuantity === 0;

  const content = (
    <div className="space-y-4">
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
            onClick={clearPlan}
            className="rounded-lg border border-cream-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-charcoal-600 transition-colors hover:border-red-300 hover:text-red-700"
          >
            Clear
          </button>
        )}
      </div>

      {isEmpty ? (
        <div className="rounded-xl border border-dashed border-cream-300 bg-cream-100/70 px-3.5 py-5 text-center text-xs leading-relaxed text-charcoal-500">
          Pick items from any demo restaurant menu to sketch a temporary dinner
          or snack plan. Resets when you reload this page.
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
                        onClick={() => removeItem(item.restaurantId, item.itemId)}
                        aria-label={`Remove ${item.itemName} from plan`}
                        className="rounded-md p-1 text-charcoal-500 transition-colors hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 pl-6">
                      <div className="inline-flex items-center rounded-lg border border-cream-300 bg-cream-50">
                        <button
                          type="button"
                          onClick={() =>
                            decrementItem(item.restaurantId, item.itemId)
                          }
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
        Planning only &mdash; held in memory for this tab. No checkout, payment,
        or order placement is enabled.
      </p>
    </div>
  );

  if (variant === "inline") {
    return (
      <section
        aria-label="Temporary food plan"
        className="rounded-2xl border border-cream-300 bg-cream-50 p-4 shadow-xs sm:p-5"
      >
        {content}
      </section>
    );
  }

  return (
    <>
      {/* Desktop sticky sidebar */}
      <aside
        aria-label="Temporary food plan"
        className="hidden lg:sticky lg:top-24 lg:block lg:self-start"
      >
        <div className="rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs">
          {content}
        </div>
      </aside>

      {/* Mobile collapsible bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-charcoal-800 bg-cream-50/95 shadow-lg backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setMobileExpanded((prev) => !prev)}
          aria-expanded={mobileExpanded}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <span className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent-500 text-white">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-xs font-semibold text-charcoal-900">
                {isEmpty
                  ? "Food plan is empty"
                  : `${summary.totalQuantity} ${summary.totalQuantity === 1 ? "item" : "items"} in plan`}
              </span>
              <span className="block text-[11px] text-charcoal-500">
                Prototype demo data &middot; temporary only
              </span>
            </span>
          </span>
          <span className="flex items-center gap-2">
            {!isEmpty && (
              <span className="text-sm font-semibold tabular-nums text-charcoal-900">
                {summary.totalPriceLabel}
              </span>
            )}
            {mobileExpanded ? (
              <ChevronDown className="h-4 w-4 text-charcoal-600" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-4 w-4 text-charcoal-600" aria-hidden="true" />
            )}
          </span>
        </button>

        {mobileExpanded && (
          <div className="max-h-[65vh] overflow-y-auto border-t border-cream-300 px-4 py-4">
            {content}
          </div>
        )}
      </div>
    </>
  );
}
