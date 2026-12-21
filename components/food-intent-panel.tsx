"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Lock,
  Minus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import {
  DELIVERY_SLOTS,
  DELIVERY_SLOT_LABELS,
  FOOD_INTENT_MAX_QUANTITY,
  FOOD_INTENT_MIN_QUANTITY,
  formatDateTimeLabel,
  formatLongDate,
  formatPricePaiseToInr,
  formatShortDate,
  formatWeekdayShort,
  type BatchMemberStatus,
  type BatchStatus,
  type DeliverySlot,
  type GroupCoordinationKind,
  type GroupSlotProposal,
} from "@/lib/domain";
import type { DemoStudentProfile } from "@/lib/server/demo-context";
import type { FoodPlanViewDTO } from "@/lib/server/food-intent-service";
import type { SkipPactViewDTO } from "@/lib/server/skip-pact-service";

export interface FoodPlanCatalogItem {
  id: string;
  name: string;
  pricePaise: number;
  priceLabel: string;
  dietary: "veg" | "non_veg" | "eggetarian";
}

export interface FoodPlanCatalogRestaurant {
  id: string;
  name: string;
  items: FoodPlanCatalogItem[];
}

interface FoodIntentPanelProps {
  activeStudent: DemoStudentProfile | null;
  selectedDate: string;
  availableDinnerDates: string[];
  foodPlan: FoodPlanViewDTO;
  catalog: FoodPlanCatalogRestaurant[];
  preselectedSelection: {
    restaurantId: string;
    itemId: string;
  } | null;
  isLoading: boolean;
  loadError: string | null;
  databaseUnavailable?: boolean;
  onRetry: () => void;
  onSelectDinnerDate: (date: string) => void;
  onFoodPlanUpdated: (
    nextFoodPlan: FoodPlanViewDTO,
    nextSkipPact?: SkipPactViewDTO,
    nextStudent?: DemoStudentProfile,
  ) => void;
}

function getIntentBadge(foodPlan: FoodPlanViewDTO): {
  label: string;
  className: string;
} {
  const intent = foodPlan.intent;
  if (!intent) {
    return {
      label: "No intent yet",
      className: "border-cream-300 bg-cream-100 text-charcoal-600",
    };
  }
  if (intent.isLockedInBatch) {
    return {
      label: getLockedIntentState(intent).badgeLabel,
      className: "border-charcoal-900 bg-charcoal-900 text-cream-50",
    };
  }
  if (intent.skipPactStatus === "cancelled") {
    return {
      label: "Paused · Skip Pact cancelled",
      className: "border-amber-200 bg-amber-50 text-amber-900",
    };
  }
  return {
    label: "Preference saved",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  };
}

function getGroupKindBadge(kind: GroupCoordinationKind): {
  label: string;
  className: string;
} {
  switch (kind) {
    case "suggested_match":
      return {
        label: "Suggested match · Not confirmed",
        className: "border-accent-400/50 bg-accent-soft text-accent-600",
      };
    case "existing_batch_linked":
      return {
        label: "Existing demo batch · No order placed",
        className: "border-charcoal-800 bg-charcoal-900 text-cream-50",
      };
    case "solo_interest":
      return {
        label: "Needs more interest",
        className: "border-amber-200 bg-amber-50 text-amber-900",
      };
    default:
      return {
        label: "No intents yet",
        className: "border-cream-300 bg-cream-100 text-charcoal-500",
      };
  }
}

function formatBatchStatusLabel(status: string): string {
  switch (status) {
    case "forming":
      return "Forming (demo)";
    case "ready":
      return "Ready for handoff (demo)";
    case "placed":
      return "Demo placed status";
    case "completed":
      return "Completed (demo)";
    case "cancelled":
      return "Cancelled (demo)";
    default:
      return `${status} (demo)`;
  }
}

function getLockedIntentState(intent: {
  linkedBatchMemberStatus: BatchMemberStatus | null;
  linkedBatchStatus: BatchStatus | null;
}): {
  badgeLabel: string;
  cardTitle: string;
  description: string;
} {
  const isMemberCancelled = intent.linkedBatchMemberStatus === "cancelled";
  const isBatchCancelled = intent.linkedBatchStatus === "cancelled";

  const statusParts: string[] = [];
  if (intent.linkedBatchMemberStatus) {
    statusParts.push(`membership: ${intent.linkedBatchMemberStatus}`);
  }
  if (intent.linkedBatchStatus) {
    statusParts.push(`batch: ${formatBatchStatusLabel(intent.linkedBatchStatus)}`);
  }
  const statusSuffix =
    statusParts.length > 0 ? ` (${statusParts.join(", ")})` : "";

  if (isMemberCancelled && isBatchCancelled) {
    return {
      badgeLabel: "Locked · Cancelled batch & membership",
      cardTitle: "Cancelled membership & batch reference",
      description: `Both the batch membership and the demo batch run are cancelled${statusSuffix}. This intent cannot be modified or removed because the historical database reference is retained to preserve database integrity. No live order has been placed.`,
    };
  }

  if (isMemberCancelled) {
    return {
      badgeLabel: "Locked · Cancelled membership ref",
      cardTitle: "Cancelled/historical membership reference",
      description: `Your membership in this demo batch record is cancelled${statusSuffix}. This intent remains locked and cannot be modified or removed because the historical database reference is retained to preserve database integrity. No live order has been placed.`,
    };
  }

  if (isBatchCancelled) {
    return {
      badgeLabel: "Locked · Cancelled batch ref",
      cardTitle: "Cancelled batch reference",
      description: `This demo batch run is cancelled${statusSuffix}. This intent remains locked and cannot be modified or removed because the historical database reference is retained to preserve database integrity. No live order has been placed.`,
    };
  }

  return {
    badgeLabel: "Linked to demo batch",
    cardTitle: "Linked to demo batch record",
    description: `This intent is linked to an existing demo batch record${statusSuffix} and cannot be modified or removed. The lock is retained to preserve database integrity. No live order has been placed.`,
  };
}

export function FoodIntentPanel({
  activeStudent,
  selectedDate,
  availableDinnerDates,
  foodPlan,
  catalog,
  preselectedSelection,
  isLoading,
  loadError,
  databaseUnavailable = false,
  onRetry,
  onSelectDinnerDate,
  onFoodPlanUpdated,
}: FoodIntentPanelProps) {
  const currentIntent = foodPlan.intent;
  const isLocked = currentIntent?.isLockedInBatch ?? false;
  const fallbackRestaurant = catalog[0] ?? null;

  const resolveInitialRestaurantId = (): string => {
    if (
      preselectedSelection &&
      catalog.some((r) => r.id === preselectedSelection.restaurantId)
    ) {
      return preselectedSelection.restaurantId;
    }
    if (
      currentIntent?.restaurantId &&
      catalog.some((r) => r.id === currentIntent.restaurantId)
    ) {
      return currentIntent.restaurantId;
    }
    return fallbackRestaurant?.id ?? "";
  };

  const resolveInitialItemId = (restId: string): string => {
    const rest = catalog.find((r) => r.id === restId);
    if (!rest) {
      return "";
    }
    if (
      preselectedSelection &&
      preselectedSelection.restaurantId === restId &&
      rest.items.some((i) => i.id === preselectedSelection.itemId)
    ) {
      return preselectedSelection.itemId;
    }
    if (
      currentIntent?.restaurantId === restId &&
      currentIntent.itemId &&
      rest.items.some((i) => i.id === currentIntent.itemId)
    ) {
      return currentIntent.itemId;
    }
    return rest.items[0]?.id ?? "";
  };

  const resolveInitialSlot = (): DeliverySlot => {
    if (currentIntent) {
      return currentIntent.slotTime;
    }
    if (
      foodPlan.activeSkipPactStatus === "active" &&
      foodPlan.activeSkipPactSlot
    ) {
      return foodPlan.activeSkipPactSlot;
    }
    return "19:45";
  };

  const initialRestId = resolveInitialRestaurantId();
  const [isFormOpen, setIsFormOpen] = useState(
    Boolean(preselectedSelection && !isLocked),
  );
  const [restaurantId, setRestaurantId] = useState<string>(initialRestId);
  const [itemId, setItemId] = useState<string>(
    resolveInitialItemId(initialRestId),
  );
  const [quantity, setQuantity] = useState<number>(currentIntent?.quantity ?? 1);
  const [slotTime, setSlotTime] = useState<DeliverySlot>(resolveInitialSlot());
  const [isSaving, setIsSaving] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [showPreselectNotice, setShowPreselectNotice] = useState(
    Boolean(preselectedSelection),
  );

  // Reset form state cleanly when switching student or dinner date.
  const contextKey = `${activeStudent?.id ?? "none"}:${selectedDate}`;
  const [lastContextKey, setLastContextKey] = useState(contextKey);
  if (contextKey !== lastContextKey) {
    setLastContextKey(contextKey);
    const nextRestId =
      currentIntent?.restaurantId &&
      catalog.some((r) => r.id === currentIntent.restaurantId)
        ? currentIntent.restaurantId
        : (fallbackRestaurant?.id ?? "");
    const nextRest = catalog.find((r) => r.id === nextRestId);
    const nextItemId =
      currentIntent?.restaurantId === nextRestId &&
      currentIntent.itemId &&
      nextRest?.items.some((i) => i.id === currentIntent.itemId)
        ? currentIntent.itemId
        : (nextRest?.items[0]?.id ?? "");

    setRestaurantId(nextRestId);
    setItemId(nextItemId);
    setQuantity(currentIntent?.quantity ?? 1);
    setSlotTime(resolveInitialSlot());
    setIsFormOpen(false);
    setActionError(null);
    setSuccessBanner(null);
    setShowPreselectNotice(false);
  }

  const isBusy = isLoading || isSaving || isRemoving;
  const isDateInPublishedMenu =
    foodPlan.hasPublishedDinnerMenu &&
    (availableDinnerDates.length === 0 ||
      availableDinnerDates.includes(selectedDate));

  const selectedRestaurant =
    catalog.find((r) => r.id === restaurantId) ?? null;
  const selectedItem =
    selectedRestaurant?.items.find((i) => i.id === itemId) ?? null;
  const preselectedRestaurant = preselectedSelection
    ? (catalog.find((r) => r.id === preselectedSelection.restaurantId) ?? null)
    : null;
  const preselectedItem = preselectedSelection
    ? (preselectedRestaurant?.items.find(
        (i) => i.id === preselectedSelection.itemId,
      ) ?? null)
    : null;
  const intentBadge = getIntentBadge(foodPlan);
  const lockedState =
    currentIntent && isLocked ? getLockedIntentState(currentIntent) : null;
  const groupSummary = foodPlan.groupSummary;

  const openEditor = () => {
    const nextRestId =
      currentIntent?.restaurantId &&
      catalog.some((r) => r.id === currentIntent.restaurantId)
        ? currentIntent.restaurantId
        : (fallbackRestaurant?.id ?? "");
    const nextRest = catalog.find((r) => r.id === nextRestId);
    const nextItemId =
      currentIntent?.restaurantId === nextRestId &&
      currentIntent.itemId &&
      nextRest?.items.some((i) => i.id === currentIntent.itemId)
        ? currentIntent.itemId
        : (nextRest?.items[0]?.id ?? "");

    setRestaurantId(nextRestId);
    setItemId(nextItemId);
    setQuantity(currentIntent?.quantity ?? 1);
    setSlotTime(resolveInitialSlot());
    setActionError(null);
    setSuccessBanner(null);
    setIsFormOpen(true);
  };

  const handleRestaurantChange = (nextRestId: string) => {
    setRestaurantId(nextRestId);
    const nextRest = catalog.find((r) => r.id === nextRestId);
    setItemId(nextRest?.items[0]?.id ?? "");
    setActionError(null);
  };

  const handleSaveIntent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) {
      return;
    }

    setActionError(null);
    setSuccessBanner(null);

    if (!activeStudent) {
      setActionError("No active demo student profile available.");
      return;
    }
    if (!isDateInPublishedMenu) {
      setActionError(
        "Choose a dinner date from the active published weekly menu.",
      );
      return;
    }
    if (!restaurantId || !itemId) {
      setActionError("Select a demo restaurant and menu item first.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch("/api/food-intents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealDate: selectedDate,
          mealType: "dinner",
          restaurantId,
          itemId,
          quantity,
          slotTime,
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        action?: "created" | "updated";
        skipPactAction?: "created" | "updated" | "reactivated" | "unchanged";
        foodPlan?: FoodPlanViewDTO;
        skipPact?: SkipPactViewDTO;
        activeStudent?: DemoStudentProfile;
      };

      if (!response.ok || !data.foodPlan) {
        setActionError(data.error ?? "Could not save your food intent.");
        if (response.status === 409) {
          onRetry();
        }
        return;
      }

      onFoodPlanUpdated(data.foodPlan, data.skipPact, data.activeStudent);
      setIsFormOpen(false);
      setShowPreselectNotice(false);

      const savedName = data.foodPlan.intent?.itemName ?? "item";
      const pactNote =
        data.skipPactAction === "created"
          ? " A matching dinner Skip Pact was also created."
          : data.skipPactAction === "reactivated"
            ? " Your dinner Skip Pact was reactivated."
            : data.skipPactAction === "updated"
              ? " Your Skip Pact slot was updated to match."
              : "";

      setSuccessBanner(
        data.action === "updated"
          ? `Updated your food intent to ${savedName}.${pactNote}`
          : `Saved your food intent for ${savedName}.${pactNote}`,
      );
    } catch {
      setActionError("Could not reach the food intent endpoint. Please retry.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveIntent = async () => {
    if (isBusy || !currentIntent || isLocked) {
      return;
    }

    setActionError(null);
    setSuccessBanner(null);
    setIsRemoving(true);

    try {
      const response = await fetch("/api/food-intents/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealDate: selectedDate,
          mealType: "dinner",
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        foodPlan?: FoodPlanViewDTO;
        activeStudent?: DemoStudentProfile;
      };

      if (!response.ok || !data.foodPlan) {
        setActionError(data.error ?? "Could not remove your food intent.");
        if (response.status === 409) {
          onRetry();
        }
        return;
      }

      onFoodPlanUpdated(data.foodPlan, undefined, data.activeStudent);
      setIsFormOpen(false);
      setSuccessBanner(
        "Food intent removed. Your dinner Skip Pact status was left unchanged.",
      );
    } catch {
      setActionError(
        "Could not reach the food intent cancel endpoint. Please retry.",
      );
    } finally {
      setIsRemoving(false);
    }
  };

  const willAutoCreatePact =
    !foodPlan.activeSkipPactStatus ||
    foodPlan.activeSkipPactStatus === "cancelled";

  return (
    <section
      id="food-plan"
      aria-labelledby="food-plan-heading"
      className="scroll-mt-6 rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-cream-300 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-400/50 bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent-600">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Food plan
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${intentBadge.className}`}
            >
              {intentBadge.label}
            </span>
            <span className="rounded-full border border-cream-300 bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-charcoal-600">
              Prototype demo data
            </span>
          </div>
          <h2
            id="food-plan-heading"
            className="text-xl font-semibold tracking-tight text-charcoal-900"
          >
            Coordinate a possible shared dinner
          </h2>
          <p className="max-w-2xl text-sm text-charcoal-500">
            Save a restaurant and item preference for{" "}
            <span className="font-medium text-charcoal-800">
              {formatLongDate(selectedDate)}
            </span>{" "}
            to see compatible Block{" "}
            {activeStudent?.hostelBlock ?? "—"} interests. This is a proposed
            plan, not a completed order.{" "}
            <span className="font-medium text-charcoal-700">
              Demo only &mdash; no order is placed.
            </span>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isLoading && (
            <Loader2
              className="h-4 w-4 animate-spin text-accent-500"
              aria-label="Loading food plan"
            />
          )}
          <Link
            href="/discover"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cream-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal-800 transition-colors hover:border-charcoal-500"
          >
            <UtensilsCrossed className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
            Browse demo menus
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Dinner date quick selector */}
      {availableDinnerDates.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-charcoal-500">
            Dinner dates:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {availableDinnerDates.map((date) => {
              const selected = date === selectedDate;
              return (
                <button
                  key={date}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onSelectDinnerDate(date)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    selected
                      ? "border-charcoal-900 bg-charcoal-900 text-cream-50"
                      : "border-cream-300 bg-white text-charcoal-700 hover:border-charcoal-500"
                  }`}
                >
                  {formatWeekdayShort(date)} {formatShortDate(date)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-900 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Split: Student's Food Intent + Group Coordination Summary */}
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        {/* Left: Current Student's Food Intent */}
        <div className="space-y-4 rounded-xl border border-cream-300 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-charcoal-900">
              Your food intent
            </h3>
            {currentIntent?.restaurantId && (
              <Link
                href={`/discover/${encodeURIComponent(currentIntent.restaurantId)}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-600 hover:underline"
              >
                Open restaurant menu
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </div>

          {!isDateInPublishedMenu ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-cream-300 bg-cream-100/70 px-4 py-8 text-center">
              <UtensilsCrossed
                className="h-6 w-6 text-charcoal-400"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm font-medium text-charcoal-900">
                No published dinner menu for this date
              </p>
              <p className="mt-1 text-xs text-charcoal-500">
                Food intents are scoped to dinner dates backed by an active published weekly menu.
              </p>
              <Link
                href="/menu-sync"
                className="mt-4 inline-flex items-center rounded-xl bg-accent-500 px-4 py-2 text-xs font-semibold text-white hover:bg-accent-600"
              >
                Open Menu Sync
              </Link>
            </div>
          ) : (
            <>
              {actionError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                    aria-hidden="true"
                  />
                  <span>{actionError}</span>
                </div>
              )}

              {successBanner && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span>{successBanner}</span>
                </div>
              )}

              {showPreselectNotice && isFormOpen && selectedItem && (
                <div className="flex items-start gap-2 rounded-xl border border-accent-400/40 bg-accent-soft/75 px-3.5 py-2.5 text-xs text-charcoal-800">
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-accent-600"
                    aria-hidden="true"
                  />
                  <span>
                    Pre-selected <span className="font-semibold">{selectedItem.name}</span>{" "}
                    from <span className="font-semibold">{selectedRestaurant?.name}</span>.
                    Confirm slot and quantity below to save your preference.
                  </span>
                </div>
              )}

              {showPreselectNotice && isLocked && preselectedItem && (
                <div
                  role="note"
                  className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
                >
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>
                    You selected{" "}
                    <span className="font-semibold">{preselectedItem.name}</span>{" "}
                    from{" "}
                    <span className="font-semibold">
                      {preselectedRestaurant?.name}
                    </span>
                    , but {activeStudent?.displayName ?? "this student"}&rsquo;s{" "}
                    {formatShortDate(selectedDate)} dinner intent is already
                    locked in a demo batch. Pick an open dinner date (e.g., Wed{" "}
                    23 Dec) or switch demo student above, then select the dish
                    again from Discover.
                  </span>
                </div>
              )}

              {/* STATE: LOCKED BY EXISTING BATCH REFERENCE */}
              {currentIntent && lockedState && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-charcoal-800 bg-charcoal-900 p-4 text-cream-50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-accent-400">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        {lockedState.cardTitle}
                      </span>
                      <span className="rounded-full border border-charcoal-700 bg-charcoal-800 px-2.5 py-0.5 text-xs font-semibold text-cream-100">
                        {DELIVERY_SLOT_LABELS[currentIntent.slotTime]}
                      </span>
                    </div>
                    <p className="mt-2.5 text-base font-semibold">
                      {currentIntent.itemName}
                    </p>
                    <p className="text-xs text-cream-300">
                      {currentIntent.restaurantName} &middot; Qty{" "}
                      {currentIntent.quantity}
                      {currentIntent.lineTotalLabel
                        ? ` · ${currentIntent.lineTotalLabel} (demo)`
                        : ""}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-cream-300">
                      {lockedState.description}
                    </p>
                  </div>
                </div>
              )}

              {/* STATE: SAVED INTENT (view + edit/remove) */}
              {currentIntent && !isLocked && !isFormOpen && (
                <div className="space-y-4">
                  <div
                    className={`rounded-xl border p-4 ${
                      currentIntent.skipPactStatus === "cancelled"
                        ? "border-amber-200 bg-amber-50/70"
                        : "border-emerald-200 bg-emerald-50/60"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          currentIntent.skipPactStatus === "cancelled"
                            ? "text-amber-900"
                            : "text-emerald-800"
                        }`}
                      >
                        {currentIntent.skipPactStatus === "cancelled"
                          ? "Saved preference (excluded while Skip Pact is cancelled)"
                          : "Saved food preference"}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-cream-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-charcoal-900">
                        <Clock className="h-3 w-3 text-accent-500" aria-hidden="true" />
                        {DELIVERY_SLOT_LABELS[currentIntent.slotTime]}
                      </span>
                    </div>

                    <p className="mt-2.5 text-base font-semibold text-charcoal-900">
                      {currentIntent.itemName}
                    </p>
                    <p className="text-xs text-charcoal-600">
                      {currentIntent.restaurantName}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-charcoal-700">
                      <span className="rounded-lg border border-cream-300 bg-white px-2.5 py-1 font-semibold tabular-nums">
                        Qty {currentIntent.quantity}
                      </span>
                      {currentIntent.unitPriceLabel && (
                        <span className="tabular-nums text-charcoal-600">
                          {currentIntent.unitPriceLabel} each
                        </span>
                      )}
                      {currentIntent.lineTotalLabel && (
                        <span className="font-semibold tabular-nums text-charcoal-900">
                          {currentIntent.lineTotalLabel} demo est.
                        </span>
                      )}
                    </div>

                    <p className="mt-2.5 text-[11px] text-charcoal-500">
                      Source: Prototype demo data &middot; Updated{" "}
                      {formatDateTimeLabel(currentIntent.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={isBusy || databaseUnavailable}
                      onClick={openEditor}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-charcoal-900 px-4 py-2 text-xs font-semibold text-cream-50 transition-colors hover:bg-charcoal-800 disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      {currentIntent.skipPactStatus === "cancelled"
                        ? "Reactivate & edit"
                        : "Update intent"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || databaseUnavailable}
                      onClick={() => void handleRemoveIntent()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-800 transition-colors hover:bg-red-50 disabled:opacity-50"
                    >
                      {isRemoving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {isRemoving ? "Removing..." : "Cancel intent"}
                    </button>
                  </div>
                </div>
              )}

              {/* STATE: EMPTY (no intent yet) */}
              {!currentIntent && !isFormOpen && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-dashed border-cream-300 bg-cream-100/60 p-4">
                    <p className="text-sm font-medium text-charcoal-900">
                      {activeStudent
                        ? `${activeStudent.displayName} hasn't shared a food preference for ${formatShortDate(selectedDate)} dinner yet.`
                        : "No food intent saved for this dinner yet."}
                    </p>
                    <p className="mt-1 text-xs text-charcoal-500">
                      Pick a dish from the demo catalog or browse full menus in Discover to add your preference to the block summary.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={
                        isBusy ||
                        !activeStudent ||
                        databaseUnavailable ||
                        catalog.length === 0
                      }
                      onClick={openEditor}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add food intent
                    </button>
                    <Link
                      href="/discover"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cream-300 bg-white px-4 py-2.5 text-sm font-semibold text-charcoal-800 hover:border-charcoal-500"
                    >
                      Start from Discover
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              )}

              {/* CREATE / UPDATE FORM */}
              {isFormOpen && !isLocked && (
                <form onSubmit={handleSaveIntent} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="food-intent-restaurant"
                      className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700"
                    >
                      Demo restaurant
                    </label>
                    <select
                      id="food-intent-restaurant"
                      value={restaurantId}
                      disabled={isBusy}
                      onChange={(e) => handleRestaurantChange(e.target.value)}
                      className="w-full rounded-xl border border-cream-300 bg-cream-50 px-3 py-2 text-sm text-charcoal-900 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20 disabled:opacity-60"
                    >
                      {catalog.map((rest) => (
                        <option key={rest.id} value={rest.id}>
                          {rest.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="food-intent-item"
                      className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700"
                    >
                      Menu item
                    </label>
                    <select
                      id="food-intent-item"
                      value={itemId}
                      disabled={isBusy || !selectedRestaurant}
                      onChange={(e) => {
                        setItemId(e.target.value);
                        setActionError(null);
                      }}
                      className="w-full rounded-xl border border-cream-300 bg-cream-50 px-3 py-2 text-sm text-charcoal-900 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20 disabled:opacity-60"
                    >
                      {(selectedRestaurant?.items ?? []).map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} — {item.priceLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700">
                        Delivery slot
                      </span>
                      <div
                        className="grid grid-cols-2 gap-2"
                        role="radiogroup"
                        aria-label="Food intent delivery slot"
                      >
                        {DELIVERY_SLOTS.map((slot) => {
                          const selected = slotTime === slot;
                          return (
                            <button
                              key={slot}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              disabled={isBusy}
                              onClick={() => setSlotTime(slot)}
                              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
                                selected
                                  ? "border-accent-500 bg-accent-soft text-charcoal-900"
                                  : "border-cream-300 bg-cream-50 text-charcoal-700 hover:border-charcoal-500"
                              }`}
                            >
                              {DELIVERY_SLOT_LABELS[slot]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700">
                        Quantity
                      </span>
                      <div className="flex items-center gap-2">
                        <div className="inline-flex items-center rounded-xl border border-cream-300 bg-cream-50">
                          <button
                            type="button"
                            disabled={isBusy || quantity <= FOOD_INTENT_MIN_QUANTITY}
                            onClick={() =>
                              setQuantity((prev) =>
                                Math.max(FOOD_INTENT_MIN_QUANTITY, prev - 1),
                              )
                            }
                            aria-label="Decrease quantity"
                            className="inline-flex h-9 w-9 items-center justify-center text-charcoal-700 hover:bg-cream-200 disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span className="w-10 text-center text-sm font-semibold tabular-nums text-charcoal-900">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            disabled={isBusy || quantity >= FOOD_INTENT_MAX_QUANTITY}
                            onClick={() =>
                              setQuantity((prev) =>
                                Math.min(FOOD_INTENT_MAX_QUANTITY, prev + 1),
                              )
                            }
                            aria-label="Increase quantity"
                            className="inline-flex h-9 w-9 items-center justify-center text-charcoal-700 hover:bg-cream-200 disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        {selectedItem && (
                          <span className="text-xs font-semibold tabular-nums text-charcoal-700">
                            {formatPricePaiseToInr(
                              selectedItem.pricePaise * quantity,
                            )}{" "}
                            <span className="font-normal text-charcoal-500">
                              demo
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {willAutoCreatePact && (
                    <p className="rounded-xl border border-cream-300 bg-cream-100/80 px-3 py-2 text-[11px] text-charcoal-600">
                      Saving this intent will also{" "}
                      {foodPlan.activeSkipPactStatus === "cancelled"
                        ? "reactivate"
                        : "create"}{" "}
                      your dinner Skip Pact for{" "}
                      <span className="font-semibold">
                        {DELIVERY_SLOT_LABELS[slotTime]}
                      </span>{" "}
                      so it stays linked in the database.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="submit"
                      disabled={
                        isBusy ||
                        databaseUnavailable ||
                        !activeStudent ||
                        !selectedItem
                      }
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isSaving ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          Saving intent...
                        </>
                      ) : currentIntent ? (
                        "Update intent"
                      ) : (
                        "Save food intent"
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setIsFormOpen(false);
                        setActionError(null);
                      }}
                      className="rounded-xl border border-cream-300 bg-white px-4 py-2.5 text-sm font-semibold text-charcoal-700 hover:bg-cream-100 disabled:opacity-50"
                    >
                      Back
                    </button>
                    <p className="w-full text-[11px] font-medium text-charcoal-600">
                      Demo only &mdash; no order is placed.
                    </p>
                  </div>
                </form>
              )}
            </>
          )}
        </div>

        {/* Right: Anonymized Group Coordination Summary */}
        <aside
          aria-label="Group food coordination summary"
          className="flex flex-col justify-between gap-4 rounded-xl border border-cream-300 bg-cream-100/70 p-4 sm:p-5"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-charcoal-500">
                  <Users className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
                  Block {activeStudent?.hostelBlock ?? "—"} Group Summary
                </p>
                <p className="mt-1 text-xs text-charcoal-500">
                  {formatShortDate(selectedDate)} dinner &middot; compatible preferences by slot
                </p>
              </div>
              <span className="rounded-full border border-cream-300 bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-charcoal-900">
                {groupSummary?.totalCompatibleStudents ?? 0}{" "}
                {(groupSummary?.totalCompatibleStudents ?? 0) === 1
                  ? "intent"
                  : "intents"}
              </span>
            </div>

            {!groupSummary ? (
              <div className="rounded-lg border border-dashed border-cream-300 bg-white/70 px-3 py-5 text-center text-xs text-charcoal-500">
                Connect PostgreSQL with a demo student profile to view block-level group coordination.
              </div>
            ) : (
              <div className="space-y-3">
                {groupSummary.slots.map((slot) => (
                  <SlotProposalCard key={slot.slotTime} slot={slot} />
                ))}
              </div>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-charcoal-500">
            <span className="font-semibold text-charcoal-700">
              Demo only &mdash; no order is placed.
            </span>{" "}
            Grouping rule: same dinner date, hostel block, and delivery slot;
            ranked by compatible student count, total quantity, then name. This
            is a proposed group plan, not a completed order, and no private
            student fields are shown.
          </p>
        </aside>
      </div>
    </section>
  );
}

function SlotProposalCard({ slot }: { slot: GroupSlotProposal }) {
  const badge = getGroupKindBadge(slot.kind);

  return (
    <div className="space-y-2.5 rounded-xl border border-cream-300 bg-white p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-900">
          <Clock className="h-3.5 w-3.5 text-accent-500" aria-hidden="true" />
          {DELIVERY_SLOT_LABELS[slot.slotTime]} ({slot.slotTime})
        </span>
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
        >
          {badge.label}
        </span>
      </div>

      {slot.kind === "empty" ? (
        <p className="rounded-lg border border-dashed border-cream-300 bg-cream-50 px-3 py-2.5 text-xs text-charcoal-500">
          No compatible food intents for Block {slot.hostelBlock} in this slot yet.
        </p>
      ) : (
        <div className="space-y-2">
          {slot.proposedRestaurant && (
            <div className="rounded-lg border border-cream-200 bg-cream-50/90 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-charcoal-500">
                  {slot.kind === "existing_batch_linked"
                    ? "Top choice in demo batch"
                    : "Proposed group choice"}
                </p>
                {slot.includesCurrentStudent && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    Includes your intent
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm font-semibold text-charcoal-900">
                {slot.proposedRestaurant.restaurantName}
              </p>
              {slot.proposedItem && (
                <p className="text-xs text-charcoal-700">
                  Top item: <span className="font-medium">{slot.proposedItem.itemName}</span>{" "}
                  &middot; {slot.proposedItem.totalQuantity} qty
                  {slot.proposedItem.unitPriceLabel
                    ? ` · ${slot.proposedItem.unitPriceLabel} demo`
                    : ""}
                </p>
              )}
              <p className="mt-1 text-[11px] tabular-nums text-charcoal-500">
                {slot.totalStudents}{" "}
                {slot.totalStudents === 1 ? "student" : "students"} in slot (
                {slot.openStudents} open, {slot.batchedStudents} in demo batch)
                &middot; {slot.totalQuantity} total qty
              </p>
            </div>
          )}

          {slot.restaurants.length > 1 && (
            <ul className="space-y-1 text-xs">
              {slot.restaurants.slice(1).map((rest) => (
                <li
                  key={rest.restaurantKey}
                  className="flex items-center justify-between gap-2 rounded-lg border border-cream-200 px-2.5 py-1.5 text-charcoal-700"
                >
                  <span className="truncate font-medium">
                    {rest.restaurantName}
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-charcoal-500">
                    {rest.studentCount}{" "}
                    {rest.studentCount === 1 ? "student" : "students"} &middot;{" "}
                    {rest.totalQuantity} qty
                  </span>
                </li>
              ))}
            </ul>
          )}

          {slot.existingBatch && (
            <p className="rounded-lg border border-cream-300 bg-cream-100/80 px-2.5 py-1.5 text-[11px] text-charcoal-600">
              Existing demo batch{" "}
              <span className="font-semibold text-charcoal-800">
                {slot.existingBatch.batchCode}
              </span>{" "}
              &middot; {formatBatchStatusLabel(slot.existingBatch.status)} &middot;{" "}
              {slot.existingBatch.memberCount} members
              {slot.existingBatch.includesCurrentStudent ? " (includes you)" : ""}
              .
            </p>
          )}
        </div>
      )}
    </div>
  );
}
