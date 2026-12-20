import type { Metadata } from "next";
import { MessPulseClient } from "@/components/mess-pulse-client";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  MEAL_TYPES,
  getWeekDates,
  isValidIsoDate,
  type MealType,
} from "@/lib/domain";
import {
  listDemoStudents,
  resolveActiveDemoStudent,
  type DemoStudentProfile,
} from "@/lib/server/demo-context";
import { getActiveMenuFromClient } from "@/lib/server/menu-sync-service";
import {
  getMealPulseFromClient,
  type MealPulseViewDTO,
} from "@/lib/server/mess-pulse-service";
import {
  getSkipPactViewFromClient,
  listAvailableDinnerDatesFromClient,
  type SkipPactViewDTO,
} from "@/lib/server/skip-pact-service";

export const metadata: Metadata = {
  title: "Mess Pulse",
};

export const dynamic = "force-dynamic";

interface StudentPageProps {
  searchParams: Promise<{ date?: string; meal?: string }>;
}

export default async function StudentPage({ searchParams }: StudentPageProps) {
  const params = await searchParams;

  const fallbackDates = getWeekDates("2026-12-21");
  const requestedDate =
    params.date && isValidIsoDate(params.date.trim())
      ? params.date.trim()
      : undefined;
  const requestedMeal =
    params.meal && (MEAL_TYPES as readonly string[]).includes(params.meal.trim())
      ? (params.meal.trim() as MealType)
      : "dinner";

  let activeStudent: DemoStudentProfile | null = null;
  let students: DemoStudentProfile[] = [];
  let availableDates: string[] = fallbackDates;
  let availableDinnerDates: string[] = [];
  let databaseUnavailable = false;

  const defaultDate = requestedDate ?? fallbackDates[0] ?? "2026-12-21";

  let initialPulse: MealPulseViewDTO = {
    menuId: null,
    menuTitle: null,
    weekStartDate: null,
    mealDate: defaultDate,
    mealType: requestedMeal,
    dishes: [],
    studentRating: null,
    summary: {
      totalStudentsRated: 0,
      averageRating: null,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      reasonCounts: {
        repetitive: 0,
        too_oily: 0,
        taste: 0,
        portion_size: 0,
        other: 0,
      },
      recentComments: [],
    },
  };

  let initialSkipPact: SkipPactViewDTO = {
    mealDate: defaultDate,
    mealType: "dinner",
    hasPublishedDinnerMenu: false,
    pact: null,
    commitmentSummary: {
      mealDate: defaultDate,
      mealType: "dinner",
      totalCommitted: 0,
      slots: [],
    },
  };

  if (isDatabaseConfigured()) {
    try {
      const pool = getPool();
      const [student, allStudents, activeMenu, dinnerDates] = await Promise.all([
        resolveActiveDemoStudent(),
        listDemoStudents(),
        getActiveMenuFromClient(pool),
        listAvailableDinnerDatesFromClient(pool),
      ]);

      activeStudent = student;
      students = allStudents;
      availableDates = activeMenu
        ? getWeekDates(activeMenu.weekStartDate)
        : fallbackDates;
      availableDinnerDates = dinnerDates;

      const selectedDate =
        requestedDate ?? availableDates[0] ?? "2026-12-21";

      const [pulseView, skipPactView] = await Promise.all([
        getMealPulseFromClient(pool, {
          studentUserId: activeStudent?.id ?? null,
          mealDate: selectedDate,
          mealType: requestedMeal,
        }),
        getSkipPactViewFromClient(pool, {
          studentUserId: activeStudent?.id ?? null,
          mealDate: selectedDate,
        }),
      ]);

      initialPulse = pulseView;
      initialSkipPact = skipPactView;
    } catch {
      databaseUnavailable = true;
    }
  } else {
    databaseUnavailable = true;
  }

  return (
    <MessPulseClient
      initialStudent={activeStudent}
      students={students}
      availableDates={availableDates}
      availableDinnerDates={availableDinnerDates}
      initialPulse={initialPulse}
      initialSkipPact={initialSkipPact}
      databaseUnavailable={databaseUnavailable}
    />
  );
}
