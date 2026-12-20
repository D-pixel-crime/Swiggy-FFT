import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { getEnvironmentBadgeLabel } from "@/lib/validators/env";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Mess Mode — Menu Sync & Mess Pulse",
    template: "%s | Mess Mode",
  },
  description:
    "Swiggy Mess Mode demo prototype: Menu Sync and Mess Pulse.",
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
