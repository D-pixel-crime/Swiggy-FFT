"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Star,
  UserCheck,
  UtensilsCrossed,
} from "lucide-react";
import {
  DELIVERY_SLOT_LABELS,
  MEAL_TYPES,
  MEAL_TYPE_LABELS,
  PULSE_REASONS,
  PULSE_REASON_LABELS,
  formatDateTimeLabel,
  formatShortDate,
  formatWeekdayShort,
  type MealType,
  type PulseReason,
} from "@/lib/domain";
import type { DemoStudentProfile } from "@/lib/server/demo-context";
import type { FoodPlanViewDTO } from "@/lib/server/food-intent-service";
import type { MealPulseViewDTO } from "@/lib/server/mess-pulse-service";
import type { SkipPactViewDTO } from "@/lib/server/skip-pact-service";
import { CategoryTag, DietBadge } from "@/components/diet-badge";
import {
  FoodIntentPanel,
  type FoodPlanCatalogRestaurant,
} from "@/components/food-intent-panel";
import { SkipPactPanel } from "@/components/skip-pact-panel";

interface MessPulseClientProps {
  initialStudent: DemoStudentProfile | null;
  students: DemoStudentProfile[];
  availableDates: string[];
  availableDinnerDates: string[];
  initialPulse: MealPulseViewDTO;
  initialSkipPact: SkipPactViewDTO;
  initialFoodPlan: FoodPlanViewDTO;
  foodCatalog: FoodPlanCatalogRestaurant[];
  preselectedFoodSelection?: { restaurantId: string; itemId: string } | null;
  databaseUnavailable?: boolean;
}

const RATING_LABELS: Record<number, string> = {
  1: "Skip-worthy",
  2: "Below average",
  3: "Okay",
  4: "Good",
  5: "Great",
};

function getSentimentBadge(average: number | null): {
  label: string;
  className: string;
} {
  if (average === null) {
    return {
      label: "No ratings yet",
      className: "border-cream-300 bg-cream-100 text-charcoal-500",
    };
  }
  if (average <= 2.3) {
    return {
      label: "Low pulse",
      className: "border-red-200 bg-red-50 text-red-800",
    };
  }
  if (average < 3.6) {
    return {
      label: "Mixed pulse",
      className: "border-amber-200 bg-amber-50 text-amber-900",
    };
  }
  return {
    label: "Strong pulse",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  };
}

export function MessPulseClient({
  initialStudent,
  students,
  availableDates,
  availableDinnerDates,
  initialPulse,
  initialSkipPact,
  initialFoodPlan,
  foodCatalog,
  preselectedFoodSelection = null,
  databaseUnavailable = false,
}: MessPulseClientProps) {
  const router = useRouter();

  const [activeStudent, setActiveStudent] = useState<DemoStudentProfile | null>(
    initialStudent,
  );
  const [dates, setDates] = useState<string[]>(availableDates);
  const [dinnerDates, setDinnerDates] = useState<string[]>(availableDinnerDates);
  const [selectedDate, setSelectedDate] = useState<string>(initialPulse.mealDate);
  const [selectedMeal, setSelectedMeal] = useState<MealType>(initialPulse.mealType);
  const [pulse, setPulse] = useState<MealPulseViewDTO>(initialPulse);
  const [skipPact, setSkipPact] = useState<SkipPactViewDTO>(initialSkipPact);
  const [foodPlan, setFoodPlan] = useState<FoodPlanViewDTO>(initialFoodPlan);

  // Loading & error states for meal/student fetching
  const [isLoadingMeal, setIsLoadingMeal] = useState(false);
  const [isLoadingSkipPact, setIsLoadingSkipPact] = useState(false);
  const [isLoadingFoodPlan, setIsLoadingFoodPlan] = useState(false);
  const [isSwitchingStudent, setIsSwitchingStudent] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(
    databaseUnavailable
      ? "Database connection is unavailable. Connect Postgres to load dishes and save ratings."
      : null,
  );
  const [skipPactLoadError, setSkipPactLoadError] = useState<string | null>(
    databaseUnavailable
      ? "Database connection is unavailable. Connect Postgres to load or save Skip Pacts."
      : null,
  );
  const [foodPlanLoadError, setFoodPlanLoadError] = useState<string | null>(
    databaseUnavailable
      ? "Database connection is unavailable. Connect Postgres to load or save food intents."
      : null,
  );

  // Form state synchronized with active student's existing rating for the selected meal
  const [rating, setRating] = useState<number | null>(
    initialPulse.studentRating?.rating ?? null,
  );
  const [reason, setReason] = useState<PulseReason | null>(
    initialPulse.studentRating?.reason ?? null,
  );
  const [comment, setComment] = useState<string>(
    initialPulse.studentRating?.comment ?? "",
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitBanner, setSubmitBanner] = useState<{
    action: "created" | "updated";
    message: string;
  } | null>(null);

  const syncFormFromPulse = (nextPulse: MealPulseViewDTO) => {
    setRating(nextPulse.studentRating?.rating ?? null);
    setReason(nextPulse.studentRating?.reason ?? null);
    setComment(nextPulse.studentRating?.comment ?? "");
  };

  const [hasInteractedWithFilters, setHasInteractedWithFilters] = useState(false);

  const pulseRequestRef = useRef(0);
  const skipPactRequestRef = useRef(0);
  const foodPlanRequestRef = useRef(0);

  useEffect(() => {
    if (!hasInteractedWithFilters && preselectedFoodSelection) {
      return;
    }
    const query = `?date=${encodeURIComponent(selectedDate)}&meal=${encodeURIComponent(selectedMeal)}`;
    router.replace(`/student${query}`, { scroll: false });
  }, [selectedDate, selectedMeal, router, hasInteractedWithFilters, preselectedFoodSelection]);

  const fetchMealPulse = async (date: string, meal: MealType) => {
    const requestId = pulseRequestRef.current + 1;
    pulseRequestRef.current = requestId;
    setIsLoadingMeal(true);
    setLoadError(null);
    setFormError(null);
    setSubmitBanner(null);

    try {
      const response = await fetch(
        `/api/mess-pulse?date=${encodeURIComponent(date)}&meal=${encodeURIComponent(meal)}`,
        { cache: "no-store" },
      );
      const data = (await response.json()) as {
        error?: string;
        activeStudent?: DemoStudentProfile | null;
        availableDates?: string[];
        pulse?: MealPulseViewDTO;
      };

      if (requestId !== pulseRequestRef.current) {
        return;
      }

      if (!response.ok || !data.pulse) {
        setLoadError(data.error ?? "Failed to load meal ratings.");
        return;
      }

      if (data.activeStudent) {
        setActiveStudent(data.activeStudent);
      }
      if (data.availableDates && data.availableDates.length > 0) {
        setDates(data.availableDates);
      }
      setPulse(data.pulse);
      syncFormFromPulse(data.pulse);
    } catch {
      if (requestId !== pulseRequestRef.current) {
        return;
      }
      setLoadError("Could not reach the Mess Pulse endpoint. Please retry.");
    } finally {
      if (requestId === pulseRequestRef.current) {
        setIsLoadingMeal(false);
      }
    }
  };

  const fetchSkipPact = async (date: string) => {
    const requestId = skipPactRequestRef.current + 1;
    skipPactRequestRef.current = requestId;
    setIsLoadingSkipPact(true);
    setSkipPactLoadError(null);

    try {
      const response = await fetch(
        `/api/skip-pacts?date=${encodeURIComponent(date)}&meal=dinner`,
        { cache: "no-store" },
      );
      const data = (await response.json()) as {
        error?: string;
        activeStudent?: DemoStudentProfile | null;
        availableDinnerDates?: string[];
        skipPact?: SkipPactViewDTO;
      };

      if (requestId !== skipPactRequestRef.current) {
        return;
      }

      if (!response.ok || !data.skipPact) {
        setSkipPactLoadError(data.error ?? "Failed to load Skip Pact status.");
        return;
      }

      if (data.activeStudent) {
        setActiveStudent(data.activeStudent);
      }
      if (data.availableDinnerDates) {
        setDinnerDates(data.availableDinnerDates);
      }
      setSkipPact(data.skipPact);
    } catch {
      if (requestId !== skipPactRequestRef.current) {
        return;
      }
      setSkipPactLoadError(
        "Could not reach the Skip Pact endpoint. Please retry.",
      );
    } finally {
      if (requestId === skipPactRequestRef.current) {
        setIsLoadingSkipPact(false);
      }
    }
  };

  const fetchFoodPlan = async (date: string) => {
    const requestId = foodPlanRequestRef.current + 1;
    foodPlanRequestRef.current = requestId;
    setIsLoadingFoodPlan(true);
    setFoodPlanLoadError(null);

    try {
      const response = await fetch(
        `/api/food-intents?date=${encodeURIComponent(date)}&meal=dinner`,
        { cache: "no-store" },
      );
      const data = (await response.json()) as {
        error?: string;
        activeStudent?: DemoStudentProfile | null;
        availableDinnerDates?: string[];
        foodPlan?: FoodPlanViewDTO;
      };

      if (requestId !== foodPlanRequestRef.current) {
        return;
      }

      if (!response.ok || !data.foodPlan) {
        setFoodPlanLoadError(data.error ?? "Failed to load food plan.");
        return;
      }

      if (data.activeStudent) {
        setActiveStudent(data.activeStudent);
      }
      if (data.availableDinnerDates) {
        setDinnerDates(data.availableDinnerDates);
      }
      setFoodPlan(data.foodPlan);
    } catch {
      if (requestId !== foodPlanRequestRef.current) {
        return;
      }
      setFoodPlanLoadError(
        "Could not reach the food plan endpoint. Please retry.",
      );
    } finally {
      if (requestId === foodPlanRequestRef.current) {
        setIsLoadingFoodPlan(false);
      }
    }
  };

  const handleSelectDate = (date: string) => {
    setHasInteractedWithFilters(true);
    setSelectedDate(date);
    void fetchMealPulse(date, selectedMeal);
    void fetchSkipPact(date);
    void fetchFoodPlan(date);
  };

  const handleSelectMeal = (meal: MealType) => {
    setHasInteractedWithFilters(true);
    setSelectedMeal(meal);
    void fetchMealPulse(selectedDate, meal);
    if (meal === "dinner") {
      void fetchSkipPact(selectedDate);
      void fetchFoodPlan(selectedDate);
    }
  };

  const handleSelectDinnerDate = (date: string) => {
    setHasInteractedWithFilters(true);
    setSelectedDate(date);
    setSelectedMeal("dinner");
    void fetchMealPulse(date, "dinner");
    void fetchSkipPact(date);
    void fetchFoodPlan(date);
  };

  const handleSwitchStudent = async (profileCode: string) => {
    setIsSwitchingStudent(true);
    setLoadError(null);
    setSkipPactLoadError(null);
    setFoodPlanLoadError(null);
    setFormError(null);
    setSubmitBanner(null);

    try {
      const response = await fetch("/api/demo-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileCode }),
      });
      const data = (await response.json()) as {
        error?: string;
        activeStudent?: DemoStudentProfile;
      };
      if (!response.ok || !data.activeStudent) {
        setLoadError(data.error ?? "Could not switch demo student.");
        return;
      }
      setActiveStudent(data.activeStudent);
      await Promise.all([
        fetchMealPulse(selectedDate, selectedMeal),
        fetchSkipPact(selectedDate),
        fetchFoodPlan(selectedDate),
      ]);
    } catch {
      setLoadError("Could not reach the session endpoint. Please retry.");
    } finally {
      setIsSwitchingStudent(false);
    }
  };

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) {
      return;
    }

    setFormError(null);
    setSubmitBanner(null);

    if (!activeStudent) {
      setFormError("No active demo student profile available.");
      return;
    }
    if (pulse.dishes.length === 0) {
      setFormError("No dishes are scheduled for this meal yet.");
      return;
    }
    if (rating === null || rating < 1 || rating > 5) {
      setFormError("Select a rating from 1 to 5 stars before submitting.");
      return;
    }
    if (comment.trim().length > 280) {
      setFormError("Comment must be 280 characters or fewer.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/mess-pulse/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealDate: selectedDate,
          mealType: selectedMeal,
          rating,
          reason,
          comment: comment.trim().length > 0 ? comment.trim() : null,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        action?: "created" | "updated";
        pulse?: MealPulseViewDTO;
        activeStudent?: DemoStudentProfile;
      };

      if (!response.ok || !data.pulse) {
        setFormError(data.error ?? "Could not save your rating. Please retry.");
        return;
      }

      setPulse(data.pulse);
      if (data.activeStudent) {
        setActiveStudent(data.activeStudent);
      }
      syncFormFromPulse(data.pulse);
      setSubmitBanner({
        action: data.action ?? "created",
        message:
          data.action === "updated"
            ? "Updated your existing rating for this meal — no duplicate created."
            : "Rating saved for this meal.",
      });
    } catch {
      setFormError("Could not reach the rating endpoint. Please retry.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const sentiment = getSentimentBadge(pulse.summary.averageRating);
  const existingMealRating = pulse.studentRating?.ratingScope === "meal";
  const maxDistribution = Math.max(
    1,
    pulse.summary.distribution[1],
    pulse.summary.distribution[2],
    pulse.summary.distribution[3],
    pulse.summary.distribution[4],
    pulse.summary.distribution[5],
  );
  const activeReasons = PULSE_REASONS.map((key) => ({
    key,
    label: PULSE_REASON_LABELS[key],
    count: pulse.summary.reasonCounts[key],
  })).filter((entry) => entry.count > 0);

  return (
    <div className="space-y-7">
      {/* Header + Active Student Switcher */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cream-300 bg-cream-50 px-3 py-1 text-xs font-medium text-charcoal-700">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-accent-500"
              />
              Student Mess Pulse
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${sentiment.className}`}
            >
              {sentiment.label}
            </span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-charcoal-900">
            Mess Pulse
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-charcoal-500 sm:text-base">
            Check the dishes served for a meal, submit a 1–5 rating with an
            optional reason, and see the live student sentiment summary.
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-cream-300 bg-cream-50 p-3.5 sm:min-w-[290px]">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-charcoal-500">
            <UserCheck className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
            Active demo student
          </div>
          {students.length > 0 && activeStudent ? (
            <select
              aria-label="Active demo student"
              disabled={isSwitchingStudent || isLoadingMeal}
              value={activeStudent.profileCode}
              onChange={(e) => void handleSwitchStudent(e.target.value)}
              className="rounded-xl border border-cream-300 bg-white px-3 py-2 text-sm font-medium text-charcoal-900 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20 disabled:opacity-60"
            >
              {students.map((s) => (
                <option key={s.id} value={s.profileCode}>
                  {s.displayName} &middot; Block {s.hostelBlock} ({s.profileCode})
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-charcoal-500">
              No demo students found in the database.
            </p>
          )}
        </div>
      </header>

      {/* Discovery Entry Point */}
      <section
        aria-label="Explore alternative demo food options"
        className="flex flex-col justify-between gap-3 rounded-2xl border border-accent-400/40 bg-accent-soft/75 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-900">
              <UtensilsCrossed className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
              Skipping today&rsquo;s mess meal?
            </span>
            <span className="rounded-full border border-accent-400/50 bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-accent-600">
              Prototype demo data
            </span>
          </div>
          <p className="text-xs text-charcoal-600">
            Search nearby demo restaurants, browse menus, and sketch a temporary
            food plan before committing a dinner slot.
          </p>
        </div>
        <Link
          href="/discover"
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-accent-600"
        >
          Discover demo menus
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </section>

      {/* Day & Meal Selector */}
      <section
        aria-label="Select meal date and type"
        className="space-y-3 rounded-2xl border border-cream-300 bg-cream-50 p-4 sm:p-5"
      >
        <div className="flex gap-2 overflow-x-auto pb-1">
          {dates.map((date) => {
            const selected = date === selectedDate;
            return (
              <button
                key={date}
                type="button"
                onClick={() => handleSelectDate(date)}
                className={`flex shrink-0 flex-col items-start rounded-xl border px-3.5 py-2 text-left transition-colors ${
                  selected
                    ? "border-charcoal-900 bg-charcoal-900 text-cream-50"
                    : "border-cream-300 bg-cream-100 text-charcoal-700 hover:border-charcoal-500"
                }`}
              >
                <span className="text-xs font-semibold">
                  {formatWeekdayShort(date)}
                </span>
                <span
                  className={`text-[11px] ${
                    selected ? "text-cream-300" : "text-charcoal-500"
                  }`}
                >
                  {formatShortDate(date)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-cream-300 bg-cream-100 p-1">
            {MEAL_TYPES.map((meal) => {
              const selected = meal === selectedMeal;
              return (
                <button
                  key={meal}
                  type="button"
                  onClick={() => handleSelectMeal(meal)}
                  className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                    selected
                      ? "bg-accent-500 text-white shadow-xs"
                      : "text-charcoal-700 hover:bg-cream-200"
                  }`}
                >
                  {MEAL_TYPE_LABELS[meal]}
                </button>
              );
            })}
          </div>

          <Link
            href="/menu-sync"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-700 hover:text-accent-600"
          >
            Edit menu in Menu Sync
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Dinner Skip Pact quick status / dinner-only guidance */}
        {selectedMeal === "dinner" ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-400/40 bg-accent-soft/70 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-charcoal-800">
              <CalendarCheck2
                className="h-4 w-4 shrink-0 text-accent-600"
                aria-hidden="true"
              />
              <span>
                <span className="font-semibold">Dinner Skip Pact:</span>{" "}
                {skipPact.pact?.status === "batched"
                  ? `Already batched for ${DELIVERY_SLOT_LABELS[skipPact.pact.slotTime]} (${skipPact.pact.slotTime}).`
                  : skipPact.pact?.status === "active"
                    ? `Active for ${DELIVERY_SLOT_LABELS[skipPact.pact.slotTime]} (${skipPact.pact.slotTime}) · Block ${skipPact.pact.hostelBlock}.`
                    : skipPact.pact?.status === "cancelled"
                      ? "Previous commitment cancelled — you can reactivate below."
                      : `${skipPact.commitmentSummary.totalCommitted} ${skipPact.commitmentSummary.totalCommitted === 1 ? "student" : "students"} committed for ${formatShortDate(selectedDate)} dinner.`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#skip-pact"
                className="inline-flex items-center gap-1 font-semibold text-accent-600 hover:underline"
              >
                Skip Pact
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="#food-plan"
                className="inline-flex items-center gap-1 font-semibold text-charcoal-800 hover:text-accent-600 hover:underline"
              >
                Food plan
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cream-300 bg-cream-100/80 px-3.5 py-2.5 text-xs text-charcoal-600">
            <span>
              <span className="font-semibold text-charcoal-800">Skip Pact is dinner-only.</span>{" "}
              Breakfast and lunch ratings work normally here; switch to dinner to commit a delivery slot (7:45 PM or 8:30 PM).
            </span>
            <button
              type="button"
              onClick={() => handleSelectMeal("dinner")}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cream-300 bg-white px-2.5 py-1 text-xs font-semibold text-accent-600 hover:border-accent-400"
            >
              Switch to Dinner
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchMealPulse(selectedDate, selectedMeal)}
            className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-900 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        {/* Left Column: Dishes + Rating Form */}
        <div className="space-y-6">
          {/* Selected Meal Dishes */}
          <section className="rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-500">
                  {formatWeekdayShort(selectedDate)}, {formatShortDate(selectedDate)}{" "}
                  &middot; {MEAL_TYPE_LABELS[selectedMeal]}
                </p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-charcoal-900">
                  On the mess menu
                </h2>
              </div>
              {isLoadingMeal && (
                <Loader2 className="h-4 w-4 animate-spin text-accent-500" aria-label="Loading meal" />
              )}
            </div>

            {pulse.dishes.length === 0 ? (
              <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-cream-300 bg-cream-100/70 px-4 py-8 text-center">
                <UtensilsCrossed className="h-6 w-6 text-charcoal-400" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-medium text-charcoal-900">
                  No dishes saved for this meal
                </p>
                <p className="mt-1 text-xs text-charcoal-500">
                  Sync and publish a weekly menu in Menu Sync to enable ratings.
                </p>
                <Link
                  href="/menu-sync"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2 text-xs font-semibold text-white hover:bg-accent-600"
                >
                  Open Menu Sync
                </Link>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {pulse.dishes.map((dish) => (
                  <li
                    key={dish.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-cream-300 bg-white px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <DietBadge isVeg={dish.isVeg} />
                      <span className="truncate font-medium text-charcoal-900">
                        {dish.dishName}
                      </span>
                    </div>
                    <CategoryTag category={dish.category} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Rating Form */}
          <section className="rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-600">
                  Your Feedback
                </p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-charcoal-900">
                  Rate this meal
                </h2>
              </div>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  existingMealRating
                    ? "border-accent-400/50 bg-accent-soft text-accent-600"
                    : "border-cream-300 bg-cream-100 text-charcoal-500"
                }`}
              >
                {existingMealRating ? "Already rated · updates in place" : "1–5 meal rating"}
              </span>
            </div>

            <form onSubmit={handleSubmitRating} className="mt-5 space-y-5">
              {/* Star rating selector */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700">
                  Overall rating
                </span>
                <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Meal rating from 1 to 5">
                  {[1, 2, 3, 4, 5].map((value) => {
                    const active = rating !== null && value <= rating;
                    const exact = rating === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={exact}
                        aria-label={`${value} out of 5: ${RATING_LABELS[value]}`}
                        disabled={pulse.dishes.length === 0 || isSubmitting}
                        onClick={() => {
                          setRating(value);
                          setFormError(null);
                          setSubmitBanner(null);
                        }}
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-3 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 disabled:cursor-not-allowed disabled:opacity-50 ${
                          exact
                            ? "border-accent-500 bg-accent-soft text-accent-600 shadow-xs"
                            : active
                              ? "border-accent-400/50 bg-white text-accent-500"
                              : "border-cream-300 bg-white text-charcoal-500 hover:border-cream-400 hover:bg-cream-100"
                        }`}
                      >
                        <Star
                          className={`h-5 w-5 ${active ? "fill-accent-500 text-accent-500" : ""}`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold text-charcoal-900">
                          {value}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {rating !== null && (
                  <p className="text-xs font-medium text-charcoal-700">
                    Selected:{" "}
                    <span className="text-accent-600">
                      {rating}/5 &middot; {RATING_LABELS[rating]}
                    </span>
                  </p>
                )}
              </div>

              {/* Reason chips */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700">
                  Reason{" "}
                  <span className="font-normal normal-case text-charcoal-500">
                    (optional)
                  </span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {PULSE_REASONS.map((key) => {
                    const selected = reason === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={pulse.dishes.length === 0 || isSubmitting}
                        onClick={() => {
                          setReason(selected ? null : key);
                          setSubmitBanner(null);
                        }}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                          selected
                            ? "border-charcoal-900 bg-charcoal-900 text-cream-50"
                            : "border-cream-300 bg-white text-charcoal-700 hover:border-charcoal-500 hover:bg-cream-100"
                        }`}
                      >
                        {PULSE_REASON_LABELS[key]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Comment input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="pulse-comment"
                    className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700"
                  >
                    Note{" "}
                    <span className="font-normal normal-case text-charcoal-500">
                      (optional)
                    </span>
                  </label>
                  <span className="text-[11px] text-charcoal-500">
                    {comment.length}/280
                  </span>
                </div>
                <textarea
                  id="pulse-comment"
                  rows={3}
                  maxLength={280}
                  disabled={pulse.dishes.length === 0 || isSubmitting}
                  placeholder="Share quick feedback (e.g., watery dal, great paneer, small portion)..."
                  value={comment}
                  onChange={(e) => {
                    setComment(e.target.value);
                    setSubmitBanner(null);
                  }}
                  className="w-full rounded-xl border border-cream-300 bg-white px-3.5 py-2.5 text-sm text-charcoal-900 placeholder:text-charcoal-500/70 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20 disabled:opacity-60"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              {submitBanner && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>{submitBanner.message}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  isLoadingMeal ||
                  pulse.dishes.length === 0 ||
                  !activeStudent ||
                  databaseUnavailable
                }
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Saving rating...
                  </>
                ) : existingMealRating ? (
                  "Update rating"
                ) : (
                  "Submit rating"
                )}
              </button>
            </form>
          </section>
        </div>

        {/* Right Column: Submitted Rating + Aggregate Summary */}
        <div className="space-y-6">
          {/* Student's Submitted Rating */}
          <section className="rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-500">
              Your Submitted Rating
            </p>
            {pulse.studentRating ? (
              <div className="mt-3 rounded-xl border border-cream-300 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`h-4.5 w-4.5 ${
                          n <= (pulse.studentRating?.rating ?? 0)
                            ? "fill-accent-500 text-accent-500"
                            : "text-cream-300"
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                    <span className="ml-1.5 text-sm font-semibold text-charcoal-900">
                      {pulse.studentRating.rating}/5
                    </span>
                  </div>
                  <span className="rounded-full border border-cream-300 bg-cream-100 px-2.5 py-0.5 text-[11px] font-medium text-charcoal-700">
                    {pulse.studentRating.ratingScope === "meal"
                      ? "Meal rating"
                      : `Seeded dish rating${pulse.studentRating.dishName ? ` · ${pulse.studentRating.dishName}` : ""}`}
                  </span>
                </div>

                {pulse.studentRating.reason && (
                  <p className="mt-2.5 inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent-600">
                    {PULSE_REASON_LABELS[pulse.studentRating.reason]}
                  </p>
                )}

                {pulse.studentRating.comment && (
                  <p className="mt-2.5 text-sm leading-relaxed text-charcoal-700">
                    &ldquo;{pulse.studentRating.comment}&rdquo;
                  </p>
                )}

                <p className="mt-3 text-[11px] text-charcoal-500">
                  Saved for {activeStudent?.displayName ?? "active student"} &middot;{" "}
                  {formatDateTimeLabel(pulse.studentRating.updatedAt)}
                </p>
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-dashed border-cream-300 bg-cream-100/70 p-4 text-sm text-charcoal-500">
                {activeStudent
                  ? `${activeStudent.displayName} hasn't rated this meal yet.`
                  : "No rating submitted yet."}
              </div>
            )}
          </section>

          {/* Aggregate Pulse Summary */}
          <section className="rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-500">
                  Aggregate Summary
                </p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-charcoal-900">
                  {MEAL_TYPE_LABELS[selectedMeal]} sentiment
                </h2>
              </div>
              <div className="text-right">
                <p className="text-3xl font-semibold tracking-tight text-charcoal-900">
                  {pulse.summary.averageRating !== null
                    ? pulse.summary.averageRating.toFixed(1)
                    : "—"}
                </p>
                <p className="text-[11px] text-charcoal-500">
                  {pulse.summary.totalStudentsRated}{" "}
                  {pulse.summary.totalStudentsRated === 1 ? "student" : "students"}
                </p>
              </div>
            </div>

            {pulse.summary.totalStudentsRated === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-cream-300 bg-cream-100/70 px-4 py-8 text-center text-sm text-charcoal-500">
                No student ratings recorded for this meal yet. Be the first to share
                your pulse!
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                {/* 1-5 Distribution Bars */}
                <div className="space-y-2">
                  {([5, 4, 3, 2, 1] as const).map((star) => {
                    const count = pulse.summary.distribution[star];
                    const widthPct = Math.round((count / maxDistribution) * 100);
                    return (
                      <div key={star} className="flex items-center gap-2.5 text-xs">
                        <span className="flex w-7 shrink-0 items-center gap-1 font-semibold text-charcoal-700">
                          {star}
                          <Star className="h-3 w-3 fill-accent-500 text-accent-500" aria-hidden="true" />
                        </span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-cream-200">
                          <div
                            className="h-full rounded-full bg-accent-500 transition-all duration-300"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                        <span className="w-6 shrink-0 text-right tabular-nums text-charcoal-500">
                          {count}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Top reasons */}
                {activeReasons.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-500">
                      Reported reasons
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {activeReasons.map((entry) => (
                        <span
                          key={entry.key}
                          className="inline-flex items-center gap-1.5 rounded-full border border-cream-300 bg-white px-3 py-1 text-xs font-medium text-charcoal-800"
                        >
                          {entry.label}
                          <span className="rounded-full bg-cream-200 px-1.5 py-0.5 text-[10px] font-semibold text-charcoal-700">
                            {entry.count}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recent feedback */}
                {pulse.summary.recentComments.length > 0 && (
                  <div className="space-y-2.5 border-t border-cream-300 pt-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-500">
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      Recent notes
                    </p>
                    <ul className="space-y-2">
                      {pulse.summary.recentComments.map((item) => (
                        <li
                          key={item.id}
                          className="rounded-xl border border-cream-300 bg-white p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-charcoal-900">
                              {item.studentName}
                              {item.hostelBlock ? (
                                <span className="font-normal text-charcoal-500">
                                  {" "}
                                  &middot; Block {item.hostelBlock}
                                </span>
                              ) : null}
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-accent-600">
                              {item.rating}
                              <Star className="h-3 w-3 fill-accent-500 text-accent-500" aria-hidden="true" />
                            </span>
                          </div>
                          <p className="mt-1.5 leading-relaxed text-charcoal-700">
                            {item.comment}
                          </p>
                          {item.reason && (
                            <span className="mt-1.5 inline-block rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-600">
                              {PULSE_REASON_LABELS[item.reason]}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          <p className="rounded-xl border border-cream-300 bg-cream-50/70 px-4 py-3 text-xs text-charcoal-500">
            Ratings are counted once per student per date and meal. Demo only
            &mdash; no order is placed. Live ordering, checkout, rider simulation,
            and final forecasting are not connected.
          </p>
        </div>
      </div>

      {/* Prominent Dinner-Only Skip Pact Section */}
      {selectedMeal === "dinner" && (
        <SkipPactPanel
          activeStudent={activeStudent}
          selectedDate={selectedDate}
          availableDinnerDates={dinnerDates}
          skipPact={skipPact}
          isLoading={isLoadingSkipPact}
          loadError={skipPactLoadError}
          databaseUnavailable={databaseUnavailable}
          onRetry={() => void fetchSkipPact(selectedDate)}
          onSelectDinnerDate={handleSelectDinnerDate}
          onSkipPactUpdated={(nextView, nextStudent) => {
            setSkipPact(nextView);
            if (nextStudent) {
              setActiveStudent(nextStudent);
            }
            void fetchFoodPlan(selectedDate);
          }}
        />
      )}

      {/* Group Food Plan & Coordination Summary (Dinner-only) */}
      {selectedMeal === "dinner" && (
        <FoodIntentPanel
          activeStudent={activeStudent}
          selectedDate={selectedDate}
          availableDinnerDates={dinnerDates}
          foodPlan={foodPlan}
          catalog={foodCatalog}
          preselectedSelection={preselectedFoodSelection}
          isLoading={isLoadingFoodPlan}
          loadError={foodPlanLoadError}
          databaseUnavailable={databaseUnavailable}
          onRetry={() => void fetchFoodPlan(selectedDate)}
          onSelectDinnerDate={handleSelectDinnerDate}
          onFoodPlanUpdated={(nextFoodPlan, nextSkipPact, nextStudent) => {
            setFoodPlan(nextFoodPlan);
            if (nextSkipPact) {
              setSkipPact(nextSkipPact);
            }
            if (nextStudent) {
              setActiveStudent(nextStudent);
            }
          }}
        />
      )}
    </div>
  );
}
