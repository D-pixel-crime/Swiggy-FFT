import { NextRequest, NextResponse } from "next/server";
import { extractPgErrorCode, getPool, isDatabaseConfigured } from "@/lib/db";
import { resolveActiveDemoStudent } from "@/lib/server/demo-context";
import {
  NoMealDishesError,
  upsertMealPulseRatingInTransaction,
} from "@/lib/server/mess-pulse-service";
import { submitPulseRatingSchema } from "@/lib/validators/mess-pulse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database is not configured on the server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = submitPulseRatingSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Rating validation failed.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Always resolve the active demo student on the server — never trust client userId.
  let student;
  try {
    student = await resolveActiveDemoStudent();
  } catch (err) {
    console.error(`[mess-pulse] Student resolution failed (${extractPgErrorCode(err)})`);
    return NextResponse.json(
      { error: "Could not resolve the active demo student profile." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!student) {
    return NextResponse.json(
      { error: "No active demo student profile found. Run the demo seed first." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await upsertMealPulseRatingInTransaction(
      client,
      student.id,
      parsed.data,
    );
    await client.query("COMMIT");

    return NextResponse.json(
      {
        action: result.action,
        rating: result.rating,
        pulse: result.view,
        activeStudent: student,
      },
      {
        status: result.action === "created" ? 201 : 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection dropped.
    }

    if (err instanceof NoMealDishesError) {
      return NextResponse.json(
        { error: err.message },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    console.error(`[mess-pulse] Save rating failed (${extractPgErrorCode(err)})`);
    return NextResponse.json(
      { error: "Could not save your rating. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    client.release();
  }
}
