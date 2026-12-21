import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { getEnvironmentBadgeLabel } from "@/lib/validators/env";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Mess Mode — Hostel Meal Prototype",
    template: "%s | Mess Mode",
  },
  description:
    "Food For Thought hackathon prototype for Mess Mode: Menu Sync, Mess Pulse, Skip Pact, prototype demo food discovery, and group meal proposals.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const environmentLabel = getEnvironmentBadgeLabel();

  return (
    <html lang="en">
      <body>
        <AppShell environmentLabel={environmentLabel}>{children}</AppShell>
      </body>
    </html>
  );
}
