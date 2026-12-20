import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { getWeekDates, type MealType } from "@/lib/domain";
import {
  listDemoStudents,
  resolveActiveDemoStudent,
} from "@/lib/server/demo-context";
import { getActiveMenuFromClient } from "@/lib/server/menu-sync-service";
import { getMealPulseFromClient } from "@/lib/server/mess-pulse-service";
import { messPulseQuerySchema } from "@/lib/validators/mess-pulse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database is not configured on the server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsedQuery = messPulseQuerySchema.safeParse({
    date: request.nextUrl.searchParams.get("date") ?? undefined,
    meal: request.nextUrl.searchParams.get("meal") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: parsedQuery.error.issues[0]?.message ?? "Invalid query parameters." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const pool = getPool();
    const [activeStudent, students, activeMenu] = await Promise.all([
      resolveActiveDemoStudent(),
      listDemoStudents(),
      getActiveMenuFromClient(pool),
    ]);

    const availableDates = activeMenu
      ? getWeekDates(activeMenu.weekStartDate)
      : ["2026-12-21"];
    const selectedDate =
      parsedQuery.data.date ?? availableDates[0] ?? "2026-12-21";
    const selectedMeal: MealType = parsedQuery.data.meal ?? "dinner";

    const pulse = await getMealPulseFromClient(pool, {
      studentUserId: activeStudent?.id ?? null,
      mealDate: selectedDate,
      mealType: selectedMeal,
    });

    return NextResponse.json(
      {
        activeStudent,
        students,
        availableDates,
        pulse,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "UNKNOWN";
    console.error(`[mess-pulse] Load failed (${code})`);
    return NextResponse.json(
      { error: "Failed to load Mess Pulse data." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
