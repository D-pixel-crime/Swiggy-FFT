"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Ban,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Pencil,
  RotateCcw,
  Users,
} from "lucide-react";
import {
  DELIVERY_SLOTS,
  DELIVERY_SLOT_LABELS,
  HOSTEL_BLOCKS,
  formatLongDate,
  formatShortDate,
  formatWeekdayShort,
  type DeliverySlot,
} from "@/lib/domain";
import type { DemoStudentProfile } from "@/lib/server/demo-context";
import type { SkipPactViewDTO } from "@/lib/server/skip-pact-service";

interface SkipPactPanelProps {
  activeStudent: DemoStudentProfile | null;
  selectedDate: string;
  availableDinnerDates: string[];
  skipPact: SkipPactViewDTO;
  isLoading: boolean;
  loadError: string | null;
  databaseUnavailable?: boolean;
  onRetry: () => void;
  onSelectDinnerDate: (date: string) => void;
  onSkipPactUpdated: (nextView: SkipPactViewDTO, nextStudent?: DemoStudentProfile) => void;
}

function formatTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}

function getStatusBadge(
  status: "none" | "active" | "cancelled" | "batched",
): { label: string; className: string } {
  switch (status) {
    case "active":
      return {
        label: "Active",
        className: "border-emerald-200 bg-emerald-50 text-emerald-800",
      };
    case "batched":
      return {
        label: "Already batched",
        className: "border-charcoal-900 bg-charcoal-900 text-cream-50",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        className: "border-amber-200 bg-amber-50 text-amber-900",
      };
    default:
      return {
        label: "Not skipping yet",
        className: "border-cream-300 bg-cream-100 text-charcoal-600",
      };
  }
}

export function SkipPactPanel({
  activeStudent,
  selectedDate,
  availableDinnerDates,
  skipPact,
  isLoading,
  loadError,
  databaseUnavailable = false,
  onRetry,
  onSelectDinnerDate,
  onSkipPactUpdated,
}: SkipPactPanelProps) {
  const currentPact = skipPact.pact;
  const pactStatus = currentPact?.status ?? "none";

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [slotTime, setSlotTime] = useState<DeliverySlot>(
    currentPact?.slotTime ?? "19:45",
  );
  const [reason, setReason] = useState<string>(currentPact?.reason ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Reset local form inputs and banners cleanly when the selected student or
  // dinner date changes (without an effect or wiping success banners on save).
  const contextKey = `${activeStudent?.id ?? "none"}:${selectedDate}`;
  const [lastContextKey, setLastContextKey] = useState(contextKey);
  if (contextKey !== lastContextKey) {
    setLastContextKey(contextKey);
    setSlotTime(currentPact?.slotTime ?? "19:45");
    setReason(currentPact?.reason ?? "");
    setIsFormOpen(false);
    setActionError(null);
    setSuccessBanner(null);
  }

  const isBusy = isLoading || isSaving || isCancelling;
  const isDateInPublishedMenu =
    skipPact.hasPublishedDinnerMenu &&
    (availableDinnerDates.length === 0 ||
      availableDinnerDates.includes(selectedDate));
  const statusBadge = getStatusBadge(pactStatus);

  const openFormWithCurrentValues = () => {
    setSlotTime(currentPact?.slotTime ?? "19:45");
    setReason(currentPact?.reason ?? "");
    setActionError(null);
    setSuccessBanner(null);
    setIsFormOpen(true);
  };

  const handleConfirmPact = async (e: React.FormEvent) => {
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
    if (reason.trim().length > 280) {
      setActionError("Reason must be 280 characters or fewer.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch("/api/skip-pacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealDate: selectedDate,
          mealType: "dinner",
          slotTime,
          reason: reason.trim().length > 0 ? reason.trim() : null,
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        action?: "created" | "updated" | "reactivated";
        skipPact?: SkipPactViewDTO;
        activeStudent?: DemoStudentProfile;
      };

      if (!response.ok || !data.skipPact) {
        setActionError(data.error ?? "Could not save your Skip Pact.");
        if (response.status === 409) {
          onRetry();
        }
        return;
      }

      const message =
        data.action === "reactivated"
          ? `Skip Pact reactivated for ${DELIVERY_SLOT_LABELS[data.skipPact.pact?.slotTime ?? slotTime]} (${data.skipPact.pact?.slotTime ?? slotTime}).`
          : data.action === "updated"
            ? `Skip Pact updated in place to ${DELIVERY_SLOT_LABELS[data.skipPact.pact?.slotTime ?? slotTime]} (${data.skipPact.pact?.slotTime ?? slotTime}).`
            : `Skip Pact confirmed for ${DELIVERY_SLOT_LABELS[data.skipPact.pact?.slotTime ?? slotTime]} (${data.skipPact.pact?.slotTime ?? slotTime}).`;

      onSkipPactUpdated(data.skipPact, data.activeStudent);
      setIsFormOpen(false);
      setSuccessBanner(message);
    } catch {
      setActionError("Could not reach the Skip Pact endpoint. Please retry.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelPact = async () => {
    if (isBusy || !currentPact || currentPact.status !== "active") {
      return;
    }

    setActionError(null);
    setSuccessBanner(null);
    setIsCancelling(true);

    try {
      const response = await fetch("/api/skip-pacts/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealDate: selectedDate,
          mealType: "dinner",
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        action?: "cancelled" | "already_cancelled";
        skipPact?: SkipPactViewDTO;
        activeStudent?: DemoStudentProfile;
      };

      if (!response.ok || !data.skipPact) {
        setActionError(data.error ?? "Could not cancel your Skip Pact.");
        if (response.status === 409) {
          onRetry();
        }
        return;
      }

      onSkipPactUpdated(data.skipPact, data.activeStudent);
      setIsFormOpen(false);
      setSuccessBanner(
        data.action === "already_cancelled"
          ? "Your Skip Pact was already cancelled."
          : "Skip Pact cancelled. Your record is kept if you decide to rejoin.",
      );
    } catch {
      setActionError("Could not reach the Skip Pact cancel endpoint. Please retry.");
    } finally {
      setIsCancelling(false);
    }
  };

  const committedSlots = skipPact.commitmentSummary.slots;
  const nonZeroSlots = committedSlots.filter((entry) => entry.totalCount > 0);

  return (
    <section
      id="skip-pact"
      aria-labelledby="skip-pact-heading"
      className="scroll-mt-6 rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-cream-300 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-400/50 bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent-600">
              <CalendarCheck2 className="h-3 w-3" aria-hidden="true" />
              Dinner Skip Pact
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <h2
            id="skip-pact-heading"
            className="text-xl font-semibold tracking-tight text-charcoal-900"
          >
            Skipping tonight&apos;s mess dinner?
          </h2>
          <p className="max-w-2xl text-sm text-charcoal-500">
            Commit to a dinner delivery slot for{" "}
            <span className="font-medium text-charcoal-800">
              {formatLongDate(selectedDate)}
            </span>{" "}
            so your hostel block can build an early demand signal before ordering opens.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isLoading && (
            <Loader2
              className="h-4 w-4 animate-spin text-accent-500"
              aria-label="Loading Skip Pact"
            />
          )}
          <div className="rounded-xl border border-cream-300 bg-white px-3 py-2 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-charcoal-500">
              Hostel Block
            </p>
            <p className="text-sm font-semibold text-charcoal-900">
              {activeStudent ? `Block ${activeStudent.hostelBlock}` : "—"}
            </p>
          </div>
        </div>
      </div>

      {/* Dinner date quick selector (strictly published menu dinner dates) */}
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

      {/* Main Split: Pact Action Panel + Hostel Commitment Summary */}
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        {/* Left: Current Student's Skip Pact State & Controls */}
        <div className="space-y-4 rounded-xl border border-cream-300 bg-white p-4 sm:p-5">
          {!isDateInPublishedMenu ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-cream-300 bg-cream-100/70 px-4 py-8 text-center">
              <CalendarCheck2
                className="h-6 w-6 text-charcoal-400"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm font-medium text-charcoal-900">
                No published dinner menu for this date
              </p>
              <p className="mt-1 text-xs text-charcoal-500">
                Skip Pact commitments are restricted to dinner dates in the active published weekly menu.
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
              {/* Feedback Banners */}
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

              {/* STATE: BATCHED (locked & immutable) */}
              {currentPact?.status === "batched" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-charcoal-800 bg-charcoal-900 p-4 text-cream-50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-accent-400">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        Locked in batch
                      </span>
                      <span className="rounded-full border border-charcoal-700 bg-charcoal-800 px-2.5 py-0.5 text-xs font-semibold text-cream-100">
                        {DELIVERY_SLOT_LABELS[currentPact.slotTime]} ({currentPact.slotTime})
                      </span>
                    </div>
                    <p className="mt-2.5 text-sm font-semibold">
                      Already batched for Block {currentPact.hostelBlock} dinner
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-cream-300">
                      This Skip Pact has already been batched and cannot be modified or cancelled.
                    </p>
                    {currentPact.reason && (
                      <p className="mt-3 rounded-lg bg-charcoal-800 px-3 py-2 text-xs text-cream-100">
                        &ldquo;{currentPact.reason}&rdquo;
                      </p>
                    )}
                    <p className="mt-3 text-[11px] text-cream-400">
                      Committed by {activeStudent?.displayName ?? "student"} &middot; Updated{" "}
                      {formatTimestamp(currentPact.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled
                      className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-cream-300 bg-cream-100 px-4 py-2 text-xs font-semibold text-charcoal-500 opacity-70"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit slot (locked)
                    </button>
                    <button
                      type="button"
                      disabled
                      className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-cream-300 bg-cream-100 px-4 py-2 text-xs font-semibold text-charcoal-500 opacity-70"
                    >
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel Skip Pact (locked)
                    </button>
                  </div>
                </div>
              )}

              {/* STATE: ACTIVE (display details + edit/cancel controls) */}
              {currentPact?.status === "active" && !isFormOpen && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Skip Pact active
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-charcoal-900">
                        <Clock className="h-3 w-3 text-accent-500" aria-hidden="true" />
                        {DELIVERY_SLOT_LABELS[currentPact.slotTime]} ({currentPact.slotTime})
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-charcoal-800">
                      {activeStudent?.displayName ?? "You"} committed to skipping dinner on{" "}
                      <span className="font-semibold">
                        {formatShortDate(currentPact.mealDate)}
                      </span>{" "}
                      with{" "}
                      <span className="font-semibold">
                        Block {currentPact.hostelBlock}
                      </span>
                      .
                    </p>
                    {currentPact.reason && (
                      <p className="mt-2.5 rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-xs text-charcoal-700">
                        Reason: &ldquo;{currentPact.reason}&rdquo;
                      </p>
                    )}
                    <p className="mt-2.5 text-[11px] text-charcoal-500">
                      Updated {formatTimestamp(currentPact.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={isBusy || databaseUnavailable}
                      onClick={openFormWithCurrentValues}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-charcoal-900 px-4 py-2 text-xs font-semibold text-cream-50 transition-colors hover:bg-charcoal-800 disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit slot / reason
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || databaseUnavailable}
                      onClick={() => void handleCancelPact()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-800 transition-colors hover:bg-red-50 disabled:opacity-50"
                    >
                      {isCancelling ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {isCancelling ? "Cancelling..." : "Cancel Skip Pact"}
                    </button>
                  </div>
                </div>
              )}

              {/* STATE: CANCELLED (display preserved history + reactivate CTA) */}
              {currentPact?.status === "cancelled" && !isFormOpen && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-amber-900">
                      Previous Skip Pact cancelled
                    </p>
                    <p className="mt-1.5 text-sm text-charcoal-800">
                      You cancelled your dinner Skip Pact
                      {currentPact.cancelledAt
                        ? ` on ${formatTimestamp(currentPact.cancelledAt)}`
                        : ""}
                      . Previous slot:{" "}
                      <span className="font-semibold">
                        {DELIVERY_SLOT_LABELS[currentPact.slotTime]} ({currentPact.slotTime})
                      </span>
                      .
                    </p>
                    {currentPact.reason && (
                      <p className="mt-2 rounded-lg border border-amber-200/80 bg-white px-3 py-2 text-xs text-charcoal-700">
                        Previous note: &ldquo;{currentPact.reason}&rdquo;
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isBusy || !activeStudent || databaseUnavailable}
                    onClick={openFormWithCurrentValues}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Skipping dinner again
                  </button>
                </div>
              )}

              {/* STATE: NO PACT (primary CTA) */}
              {!currentPact && !isFormOpen && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-dashed border-cream-300 bg-cream-100/60 p-4">
                    <p className="text-sm font-medium text-charcoal-900">
                      {activeStudent
                        ? `${activeStudent.displayName} has not committed to skipping dinner on ${formatShortDate(selectedDate)}.`
                        : "No active Skip Pact for this dinner."}
                    </p>
                    <p className="mt-1 text-xs text-charcoal-500">
                      Choose a delivery slot (7:45 PM or 8:30 PM) to join your hostel block&apos;s Skip Pact.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy || !activeStudent || databaseUnavailable}
                    onClick={openFormWithCurrentValues}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                    Skipping dinner
                  </button>
                </div>
              )}

              {/* CREATE / EDIT / REACTIVATE FORM */}
              {isFormOpen && currentPact?.status !== "batched" && (
                <form onSubmit={handleConfirmPact} className="space-y-4">
                  <div className="space-y-2">
                    <span className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700">
                      Choose delivery slot
                    </span>
                    <div
                      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                      role="radiogroup"
                      aria-label="Dinner delivery slot"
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
                            onClick={() => {
                              setSlotTime(slot);
                              setActionError(null);
                            }}
                            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-all disabled:opacity-60 ${
                              selected
                                ? "border-accent-500 bg-accent-soft text-charcoal-900 shadow-xs"
                                : "border-cream-300 bg-cream-50 text-charcoal-700 hover:border-charcoal-500"
                            }`}
                          >
                            <div>
                              <p className="text-sm font-semibold">
                                {DELIVERY_SLOT_LABELS[slot]}
                              </p>
                              <p className="text-xs text-charcoal-500">
                                Slot {slot}
                              </p>
                            </div>
                            <Clock
                              className={`h-4 w-4 ${
                                selected ? "text-accent-600" : "text-charcoal-400"
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="skip-pact-reason"
                        className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700"
                      >
                        Reason{" "}
                        <span className="font-normal normal-case text-charcoal-500">
                          (optional)
                        </span>
                      </label>
                      <span className="text-[11px] text-charcoal-500">
                        {reason.length}/280
                      </span>
                    </div>
                    <textarea
                      id="skip-pact-reason"
                      rows={2}
                      maxLength={280}
                      disabled={isBusy}
                      placeholder="Short note (e.g., skipping lauki dal, late lab, eating with floor mates)..."
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value);
                        setActionError(null);
                      }}
                      className="w-full rounded-xl border border-cream-300 bg-cream-50 px-3.5 py-2 text-sm text-charcoal-900 placeholder:text-charcoal-500/70 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20 disabled:opacity-60"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="submit"
                      disabled={isBusy || databaseUnavailable || !activeStudent}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isSaving ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          Saving Skip Pact...
                        </>
                      ) : currentPact?.status === "active" ? (
                        "Save changes"
                      ) : currentPact?.status === "cancelled" ? (
                        "Reactivate Skip Pact"
                      ) : (
                        "Confirm Skip Pact"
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
                  </div>
                </form>
              )}
            </>
          )}
        </div>

        {/* Right: Hostel Commitment Summary (PostgreSQL-backed early demand signal) */}
        <aside
          aria-label="Hostel commitment summary"
          className="flex flex-col justify-between gap-4 rounded-xl border border-cream-300 bg-cream-100/70 p-4 sm:p-5"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-charcoal-500">
                  <Users className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
                  Hostel Commitment Summary
                </p>
                <p className="mt-1 text-xs text-charcoal-500">
                  {formatShortDate(selectedDate)} dinner &middot; active + batched
                </p>
              </div>
              <span className="rounded-full border border-cream-300 bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-charcoal-900">
                {skipPact.commitmentSummary.totalCommitted} total
              </span>
            </div>

            {nonZeroSlots.length === 0 ? (
              <p className="rounded-lg border border-dashed border-cream-300 bg-white/70 px-3 py-4 text-center text-xs text-charcoal-500">
                No active or batched dinner commitments yet for{" "}
                {formatShortDate(selectedDate)}.
              </p>
            ) : (
              <ul className="space-y-2">
                {nonZeroSlots.map((entry) => {
                  const noun = entry.totalCount === 1 ? "student" : "students";
                  return (
                    <li
                      key={`${entry.hostelBlock}-${entry.slotTime}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cream-300 bg-white px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-charcoal-900">
                        Block {entry.hostelBlock} &mdash;{" "}
                        <span className="font-semibold tabular-nums text-accent-600">
                          {entry.totalCount}
                        </span>{" "}
                        {noun} at {DELIVERY_SLOT_LABELS[entry.slotTime]}
                      </span>
                      <span className="flex items-center gap-1.5 text-[10px] font-semibold">
                        {entry.activeCount > 0 && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">
                            {entry.activeCount} active
                          </span>
                        )}
                        {entry.batchedCount > 0 && (
                          <span className="rounded-full bg-charcoal-900 px-2 py-0.5 text-cream-50">
                            {entry.batchedCount} batched
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Compact per-block matrix so zero slots are also transparent */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              {HOSTEL_BLOCKS.map((block) => {
                const slot1945 =
                  committedSlots.find(
                    (s) => s.hostelBlock === block && s.slotTime === "19:45",
                  )?.totalCount ?? 0;
                const slot2030 =
                  committedSlots.find(
                    (s) => s.hostelBlock === block && s.slotTime === "20:30",
                  )?.totalCount ?? 0;
                return (
                  <div
                    key={block}
                    className="rounded-lg border border-cream-300 bg-white px-2.5 py-2 text-center"
                  >
                    <p className="text-[11px] font-semibold text-charcoal-900">
                      Block {block}
                    </p>
                    <p className="mt-1 text-[10px] tabular-nums text-charcoal-500">
                      7:45: <span className="font-semibold text-charcoal-800">{slot1945}</span>
                    </p>
                    <p className="text-[10px] tabular-nums text-charcoal-500">
                      8:30: <span className="font-semibold text-charcoal-800">{slot2030}</span>
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-charcoal-500">
            Early demand signal only (excludes cancelled pacts). Restaurant discovery,
            food intents, Swiggy ordering, and final forecasting are deferred to later stages.
          </p>
        </aside>
      </div>
    </section>
  );
}
