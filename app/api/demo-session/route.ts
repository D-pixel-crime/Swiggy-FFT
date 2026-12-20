import { NextRequest, NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { DEMO_STUDENT_COOKIE_NAME } from "@/lib/domain";
import { findDemoStudentByCode } from "@/lib/server/demo-context";
import { switchDemoStudentSchema } from "@/lib/validators/mess-pulse";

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

  const parsed = switchDemoStudentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid student profile code." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const student = await findDemoStudentByCode(parsed.data.profileCode);
    if (!student) {
      return NextResponse.json(
        { error: "Demo student profile not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const response = NextResponse.json(
      { activeStudent: student },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    const isHttps =
      request.nextUrl.protocol === "https:" ||
      request.headers.get("x-forwarded-proto") === "https";

    response.cookies.set(DEMO_STUDENT_COOKIE_NAME, student.profileCode, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: isHttps,
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch {
    return NextResponse.json(
      { error: "Could not switch demo student." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
