export type WorkspaceKey =
  | "overview"
  | "menu-sync"
  | "student"
  | "discover"
  | "warden"
  | "mcp-activity";

export interface NavigationItem {
  key: WorkspaceKey;
  label: string;
  href: string;
  shortDescription: string;
  statusLabel: string;
}

export const PRIMARY_NAVIGATION: readonly NavigationItem[] = [
  {
    key: "overview",
    label: "Overview",
    href: "/",
    shortDescription: "Workspace status, database probe, and active Mess Mode flows.",
    statusLabel: "Ready",
  },
  {
    key: "menu-sync",
    label: "Menu Sync",
    href: "/menu-sync",
    shortDescription: "Upload, extract, review, save, and browse the weekly mess menu.",
    statusLabel: "Active",
  },
  {
    key: "student",
    label: "Mess Pulse",
    href: "/student",
    shortDescription: "Inspect the selected meal, submit a 1–5 rating, and view sentiment.",
    statusLabel: "Active",
  },
  {
    key: "discover",
    label: "Discover",
    href: "/discover",
    shortDescription: "Search prototype demo restaurants, browse menus, and build a planning selection.",
    statusLabel: "Active",
  },
  {
    key: "warden",
    label: "Warden",
    href: "/warden",
    shortDescription: "Reserved placeholder for future mess oversight workflows.",
    statusLabel: "Placeholder",
  },
  {
    key: "mcp-activity",
    label: "MCP Activity",
    href: "/mcp-activity",
    shortDescription: "Reserved placeholder for future integration event logs.",
    statusLabel: "Placeholder",
  },
] as const;
