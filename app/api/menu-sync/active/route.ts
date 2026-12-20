import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { HOSTEL_BLOCKS, isValidIsoDate, type HostelBlock } from "@/lib/domain";
import { getExtractionCapability } from "@/lib/integrations/menu-extractor";
import { cloneDemoExtractedSample } from "@/lib/integrations/sample-menu";
import {
  getActiveMenuFromClient,
  listMenusFromClient,
} from "@/lib/server/menu-sync-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const capability = getExtractionCapability();
  const sampleDraft = cloneDemoExtractedSample();

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error: "Database is not configured on the server.",
        capability,
        sampleDraft,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const weekParam = request.nextUrl.searchParams.get("week")?.trim() || undefined;
  const blockParam = request.nextUrl.searchParams.get("block")?.trim() || undefined;

  if (weekParam && !isValidIsoDate(weekParam)) {
    return NextResponse.json(
      { error: "Invalid week parameter. Expected YYYY-MM-DD." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  let hostelBlock: HostelBlock | null | undefined;
  if (blockParam === "campus") {
    hostelBlock = null;
  } else if (blockParam) {
    if (!(HOSTEL_BLOCKS as readonly string[]).includes(blockParam)) {
      return NextResponse.json(
        { error: "Invalid block parameter. Expected campus, A, B, or C." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    hostelBlock = blockParam as HostelBlock;
  }

  try {
    const pool = getPool();
    const [activeMenu, menus] = await Promise.all([
      getActiveMenuFromClient(pool, {
        weekStartDate: weekParam,
        hostelBlock,
      }),
      listMenusFromClient(pool),
    ]);

    return NextResponse.json(
      {
        activeMenu,
        menus,
        capability,
        sampleDraft,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "UNKNOWN";
    console.error(`[menu-sync] Failed to load active menu (${code})`);
    return NextResponse.json(
      { error: "Failed to load the active weekly menu." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
