import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { isLiveSourceLabelAllowed } from "@/lib/integrations/menu-extractor";
import { resolveActiveDemoWarden } from "@/lib/server/demo-context";
import {
  listMenusFromClient,
  MenuDishRatingsProtectedError,
  saveMenuInTransaction,
} from "@/lib/server/menu-sync-service";
import { saveMenuSchema } from "@/lib/validators/menu-sync";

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

  const parsed = saveMenuSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Menu validation failed.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Prevent clients from claiming live AI vision provenance when no key is configured.
  const effectiveSourceLabel = isLiveSourceLabelAllowed(parsed.data.sourceLabel)
    ? parsed.data.sourceLabel
    : "manual_review";

  const pool = getPool();
  const client = await pool.connect();

  try {
    // Resolve menu ownership strictly on the server — never trust client-supplied uploadedBy.
    const warden = await resolveActiveDemoWarden();

    await client.query("BEGIN");
    const saved = await saveMenuInTransaction(client, parsed.data, {
      uploadedByUserId: warden?.id ?? null,
      sourceLabel: effectiveSourceLabel,
    });
    const menus = await listMenusFromClient(client);
    await client.query("COMMIT");

    return NextResponse.json(
      {
        action: saved.action,
        menu: saved.menu,
        removedDishCount: saved.removedDishCount,
        menus,
      },
      {
        status: saved.action === "created" ? 201 : 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection dropped.
    }
    if (err instanceof MenuDishRatingsProtectedError) {
      return NextResponse.json(
        {
          error: err.message,
          code: "PROTECTED_RATINGS_EXIST",
          protectedRatingCount: err.protectedRatingCount,
          protectedDishNames: err.protectedDishNames,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "UNKNOWN";
    console.error(`[menu-sync] Save menu failed (${code})`);
    return NextResponse.json(
      { error: "Could not save the weekly menu. Please review your entries and retry." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    client.release();
  }
}
