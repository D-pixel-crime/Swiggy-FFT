import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { resolveActiveDemoStudent } from "@/lib/server/demo-context";
import {
  cancelFoodIntentInTransaction,
  FoodIntentBatchedError,
  FoodIntentNotFoundError,
} from "@/lib/server/food-intent-service";
import { cancelFoodIntentSchema } from "@/lib/validators/food-intent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

function extractPgCode(err: unknown): string {
  return typeof err === "object" && err !== null && "code" in err
    ? String((err as { code?: unknown }).code)
    : "UNKNOWN";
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

  const parsed = cancelFoodIntentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Food intent cancellation invalid.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: NO_STORE_HEADERS },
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
    const result = await cancelFoodIntentInTransaction(
      client,
      { id: student.id, hostelBlock: student.hostelBlock },
      { mealDate: parsed.data.mealDate },
    );
    await client.query("COMMIT");

    return NextResponse.json(
      {
        action: result.action,
        deletedIntentId: result.deletedIntentId,
        foodPlan: result.foodPlan,
        activeStudent: student,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection dropped.
    }

    if (err instanceof FoodIntentNotFoundError) {
      return NextResponse.json(
        { error: err.message },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    if (err instanceof FoodIntentBatchedError) {
      return NextResponse.json(
        { error: err.message },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }

    const pgCode = extractPgCode(err);
    if (pgCode === "23503") {
      return NextResponse.json(
        {
          error:
            "This food intent is referenced by an existing demo batch and cannot be removed.",
        },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }

    console.error(`[food-intents] Cancel failed (${pgCode})`);
    return NextResponse.json(
      { error: "Could not remove your food intent. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  } finally {
    client.release();
  }
}
