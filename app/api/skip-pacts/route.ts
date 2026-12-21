import { NextRequest, NextResponse } from "next/server";
import { extractPgErrorCode, getPool, isDatabaseConfigured } from "@/lib/db";
import { resolveActiveDemoStudent } from "@/lib/server/demo-context";
import {
  getSkipPactViewFromClient,
  listAvailableDinnerDatesFromClient,
  NoPublishedDinnerMenuError,
  SkipPactBatchedError,
  upsertSkipPactInTransaction,
} from "@/lib/server/skip-pact-service";
import {
  parseSkipPactQueryParams,
  upsertSkipPactSchema,
} from "@/lib/validators/skip-pact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database is not configured on the server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsedQuery = parseSkipPactQueryParams(request.nextUrl.searchParams);

  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        error: parsedQuery.error,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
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
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const skipPact = await getSkipPactViewFromClient(pool, {
      studentUserId: activeStudent?.id ?? null,
      mealDate: selectedDate,
    });

    return NextResponse.json(
      {
        activeStudent,
        availableDinnerDates,
        skipPact,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error(`[skip-pacts] Load failed (${extractPgErrorCode(err)})`);
    return NextResponse.json(
      { error: "Failed to load Skip Pact data." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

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

  const parsed = upsertSkipPactSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Skip Pact validation failed.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Always derive user_id and hostel_block from server-validated active demo student.
  let student;
  try {
    student = await resolveActiveDemoStudent();
  } catch (err) {
    console.error(`[skip-pacts] Student resolution failed (${extractPgErrorCode(err)})`);
    return NextResponse.json(
      { error: "Could not resolve the active demo student profile." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!student) {
    return NextResponse.json(
      {
        error:
          "No active demo student profile found. Run the demo seed first.",
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await upsertSkipPactInTransaction(
      client,
      { id: student.id, hostelBlock: student.hostelBlock },
      parsed.data,
    );
    await client.query("COMMIT");

    return NextResponse.json(
      {
        action: result.action,
        pact: result.pact,
        skipPact: result.view,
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

    if (err instanceof NoPublishedDinnerMenuError) {
      return NextResponse.json(
        { error: err.message },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (err instanceof SkipPactBatchedError) {
      return NextResponse.json(
        { error: err.message },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }

    const pgCode = extractPgErrorCode(err);
    if (pgCode === "23505") {
      return NextResponse.json(
        {
          error:
            "A concurrent Skip Pact update occurred. Please refresh and try again.",
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }

    console.error(`[skip-pacts] Save failed (${pgCode})`);
    return NextResponse.json(
      { error: "Could not save your Skip Pact. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    client.release();
  }
}
