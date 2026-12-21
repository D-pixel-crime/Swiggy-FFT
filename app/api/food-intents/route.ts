import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  FoodProviderValidationError,
  MenuItemNotFoundError,
  RestaurantNotFoundError,
} from "@/lib/domain";
import { getFoodProvider } from "@/lib/integrations/food-provider";
import { resolveActiveDemoStudent } from "@/lib/server/demo-context";
import {
  FoodIntentBatchedError,
  FoodIntentSlotRequiredError,
  FoodItemUnavailableError,
  getFoodPlanViewFromClient,
  upsertFoodIntentInTransaction,
  validateFoodSelectionWithProvider,
} from "@/lib/server/food-intent-service";
import {
  listAvailableDinnerDatesFromClient,
  NoPublishedDinnerMenuError,
  SkipPactBatchedError,
} from "@/lib/server/skip-pact-service";
import {
  parseFoodIntentQueryParams,
  upsertFoodIntentSchema,
} from "@/lib/validators/food-intent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

function extractPgCode(err: unknown): string {
  return typeof err === "object" && err !== null && "code" in err
    ? String((err as { code?: unknown }).code)
    : "UNKNOWN";
}

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database is not configured on the server." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const parsedQuery = parseFoodIntentQueryParams(request.nextUrl.searchParams);
  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: parsedQuery.error },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const pool = getPool();
    const [activeStudent, availableDinnerDates] = await Promise.all([
      resolveActiveDemoStudent(),
      listAvailableDinnerDatesFromClient(pool),
    ]);

    const selectedDate = parsedQuery.data.date ?? availableDinnerDates[0];
    if (!selectedDate) {
      return NextResponse.json(
        {
          error:
            "No published weekly dinner menu found. Publish a menu in Menu Sync first.",
        },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    const foodPlan = await getFoodPlanViewFromClient(pool, {
      student: activeStudent
        ? { id: activeStudent.id, hostelBlock: activeStudent.hostelBlock }
        : null,
      mealDate: selectedDate,
    });

    return NextResponse.json(
      {
        activeStudent,
        availableDinnerDates,
        foodPlan,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    console.error(`[food-intents] Load failed (${extractPgCode(err)})`);
    return NextResponse.json(
      { error: "Failed to load food plan data." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database is not configured on the server." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = upsertFoodIntentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Food intent validation failed.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  // Validate restaurantId and itemId strictly against DemoFoodProvider before opening a DB tx.
  let selection;
  try {
    selection = await validateFoodSelectionWithProvider(getFoodProvider(), {
      restaurantId: parsed.data.restaurantId,
      itemId: parsed.data.itemId,
    });
  } catch (err) {
    if (err instanceof FoodProviderValidationError) {
      return NextResponse.json(
        { error: err.message },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    if (
      err instanceof RestaurantNotFoundError ||
      err instanceof MenuItemNotFoundError
    ) {
      return NextResponse.json(
        { error: err.message },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    if (err instanceof FoodItemUnavailableError) {
      return NextResponse.json(
        { error: err.message },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    console.error("[food-intents] Provider validation failed");
    return NextResponse.json(
      { error: "Could not validate the selected restaurant or menu item." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }

  // Always derive user_id and hostel_block strictly from the server-resolved student.
  let student;
  try {
    student = await resolveActiveDemoStudent();
  } catch (err) {
    console.error(`[food-intents] Student resolution failed (${extractPgCode(err)})`);
    return NextResponse.json(
      { error: "Could not resolve the active demo student profile." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }

  if (!student) {
    return NextResponse.json(
      {
        error:
          "No active demo student profile found. Run the demo seed first.",
      },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await upsertFoodIntentInTransaction(
      client,
      { id: student.id, hostelBlock: student.hostelBlock },
      parsed.data,
      selection,
    );
    await client.query("COMMIT");

    return NextResponse.json(
      {
        action: result.action,
        intent: result.intent,
        foodPlan: result.foodPlan,
        skipPact: result.skipPact,
        skipPactAction: result.skipPactAction,
        activeStudent: student,
      },
      {
        status: result.action === "created" ? 201 : 200,
        headers: NO_STORE_HEADERS,
      },
    );
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection dropped.
    }

    if (err instanceof FoodIntentSlotRequiredError) {
      return NextResponse.json(
        { error: err.message },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (err instanceof NoPublishedDinnerMenuError) {
      return NextResponse.json(
        { error: err.message },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    if (
      err instanceof FoodIntentBatchedError ||
      err instanceof SkipPactBatchedError
    ) {
      return NextResponse.json(
        { error: err.message },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }

    const pgCode = extractPgCode(err);
    if (pgCode === "23505") {
      return NextResponse.json(
        {
          error:
            "A concurrent food intent update occurred. Please refresh and try again.",
        },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }

    console.error(`[food-intents] Save failed (${pgCode})`);
    return NextResponse.json(
      { error: "Could not save your food intent. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  } finally {
    client.release();
  }
}
