export type WorkspaceKey = "overview" | "student" | "warden" | "mcp-activity";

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
    shortDescription: "Foundation shell, environment status, and workspace map.",
    statusLabel: "Ready",
  },
  {
    key: "student",
    label: "Student",
    href: "/student",
    shortDescription: "Placeholder surface for future student meal preferences.",
    statusLabel: "Placeholder",
  },
  {
    key: "warden",
    label: "Warden",
    href: "/warden",
    shortDescription: "Placeholder surface for future mess schedule oversight.",
    statusLabel: "Placeholder",
  },
  {
    key: "mcp-activity",
    label: "MCP Activity",
    href: "/mcp-activity",
    shortDescription: "Placeholder surface for future integration event logs.",
    statusLabel: "Placeholder",
  },
] as const;
