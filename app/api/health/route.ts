import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/lib/db";
import { getAppEnvironment } from "@/lib/validators/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const databaseStatus = await checkDatabaseHealth();
  const isHealthy = databaseStatus === "ok";

  return NextResponse.json(
    {
      status: isHealthy ? "ok" : "degraded",
      service: "swiggy-mess-mode",
      environment: getAppEnvironment(),
      checks: {
        app: "ok" as const,
        database: databaseStatus,
      },
      timestamp: new Date().toISOString(),
    },
    {
      status: isHealthy ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    },
  );
}
