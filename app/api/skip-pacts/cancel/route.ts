import { NextRequest, NextResponse } from "next/server";
import { extractPgErrorCode, getPool, isDatabaseConfigured } from "@/lib/db";
import { resolveActiveDemoStudent } from "@/lib/server/demo-context";
import {
  cancelSkipPactInTransaction,
  SkipPactBatchedError,
  SkipPactNotFoundError,
} from "@/lib/server/skip-pact-service";
import { cancelSkipPactSchema } from "@/lib/validators/skip-pact";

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

  const parsed = cancelSkipPactSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Skip Pact cancellation invalid.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Always derive user_id from the server-validated active demo student.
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
    const result = await cancelSkipPactInTransaction(
      client,
      { id: student.id },
      { mealDate: parsed.data.mealDate },
    );
    await client.query("COMMIT");

    return NextResponse.json(
      {
        action: result.action,
        pact: result.pact,
        skipPact: result.view,
        activeStudent: student,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection dropped.
    }

    if (err instanceof SkipPactNotFoundError) {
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

    console.error(`[skip-pacts] Cancel failed (${extractPgErrorCode(err)})`);
    return NextResponse.json(
      { error: "Could not cancel your Skip Pact. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    client.release();
  }
}
