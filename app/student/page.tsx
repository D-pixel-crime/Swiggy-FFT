import type { Metadata } from "next";
import { MessPulseClient } from "@/components/mess-pulse-client";
import type { FoodPlanCatalogRestaurant } from "@/components/food-intent-panel";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  MEAL_TYPES,
  getWeekDates,
  isValidIsoDate,
  type MealType,
} from "@/lib/domain";
import { getFoodProvider } from "@/lib/integrations/food-provider";
import {
  listDemoStudents,
  resolveActiveDemoStudent,
  type DemoStudentProfile,
} from "@/lib/server/demo-context";
import {
  getFoodPlanViewFromClient,
  validateFoodSelectionWithProvider,
  type FoodPlanViewDTO,
} from "@/lib/server/food-intent-service";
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
  searchParams: Promise<{
    date?: string;
    meal?: string;
    restaurantId?: string;
    itemId?: string;
  }>;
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

  const provider = getFoodProvider();
  let foodCatalog: FoodPlanCatalogRestaurant[] = [];
  let preselectedSelection: { restaurantId: string; itemId: string } | null =
    null;

  try {
    const searchResult = await provider.searchRestaurants({});
    const menus = await Promise.all(
      searchResult.restaurants.map((rest) =>
        provider.getRestaurantMenu(rest.id),
      ),
    );
    foodCatalog = menus
      .map((menu) => ({
        id: menu.restaurant.id,
        name: menu.restaurant.name,
        items: menu.categories.flatMap((category) =>
          category.items
            .filter((item) => item.isAvailable)
            .map((item) => ({
              id: item.id,
              name: item.name,
              pricePaise: item.pricePaise,
              priceLabel: item.priceLabel,
              dietary: item.dietary,
            })),
        ),
      }))
      .filter((entry) => entry.items.length > 0);
  } catch {
    foodCatalog = [];
  }

  if (
    typeof params.restaurantId === "string" &&
    typeof params.itemId === "string"
  ) {
    try {
      const validated = await validateFoodSelectionWithProvider(provider, {
        restaurantId: params.restaurantId.trim(),
        itemId: params.itemId.trim(),
      });
      preselectedSelection = {
        restaurantId: validated.restaurant.id,
        itemId: validated.item.id,
      };
    } catch {
      preselectedSelection = null;
    }
  }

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

  let initialFoodPlan: FoodPlanViewDTO = {
    mealDate: defaultDate,
    mealType: "dinner",
    hasPublishedDinnerMenu: false,
    intent: null,
    activeSkipPactSlot: null,
    activeSkipPactStatus: null,
    groupSummary: null,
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

      const [pulseView, skipPactView, foodPlanView] = await Promise.all([
        getMealPulseFromClient(pool, {
          studentUserId: activeStudent?.id ?? null,
          mealDate: selectedDate,
          mealType: requestedMeal,
        }),
        getSkipPactViewFromClient(pool, {
          studentUserId: activeStudent?.id ?? null,
          mealDate: selectedDate,
        }),
        getFoodPlanViewFromClient(pool, {
          student: activeStudent
            ? { id: activeStudent.id, hostelBlock: activeStudent.hostelBlock }
            : null,
          mealDate: selectedDate,
        }),
      ]);

      initialPulse = pulseView;
      initialSkipPact = skipPactView;
      initialFoodPlan = foodPlanView;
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
      initialFoodPlan={initialFoodPlan}
      foodCatalog={foodCatalog}
      preselectedFoodSelection={preselectedSelection}
      databaseUnavailable={databaseUnavailable}
    />
  );
}
