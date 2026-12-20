import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { getEnvironmentBadgeLabel } from "@/lib/validators/env";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Mess Mode — Foundation Shell",
    template: "%s | Mess Mode",
  },
  description:
    "Foundation prototype shell for Swiggy Mess Mode (demo environment).",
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
