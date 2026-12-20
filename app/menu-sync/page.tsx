import type { Metadata } from "next";
import { MenuSyncClient } from "@/components/menu-sync-client";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { getExtractionCapability } from "@/lib/integrations/menu-extractor";
import { cloneDemoExtractedSample } from "@/lib/integrations/sample-menu";
import {
  getActiveMenuFromClient,
  listMenusFromClient,
  type ActiveMenuDTO,
  type MenuSummaryDTO,
} from "@/lib/server/menu-sync-service";

export const metadata: Metadata = {
  title: "Menu Sync",
};

export const dynamic = "force-dynamic";

export default async function MenuSyncPage() {
  const capability = getExtractionCapability();
  const sampleDraft = cloneDemoExtractedSample();

  let activeMenu: ActiveMenuDTO | null = null;
  let menus: MenuSummaryDTO[] = [];
  let databaseUnavailable = false;

  if (isDatabaseConfigured()) {
    try {
      const pool = getPool();
      [activeMenu, menus] = await Promise.all([
        getActiveMenuFromClient(pool),
        listMenusFromClient(pool),
      ]);
    } catch {
      databaseUnavailable = true;
    }
  } else {
    databaseUnavailable = true;
  }

  return (
    <MenuSyncClient
      initialActiveMenu={activeMenu}
      initialMenus={menus}
      initialCapability={capability}
      sampleDraft={sampleDraft}
      databaseUnavailable={databaseUnavailable}
    />
  );
}
