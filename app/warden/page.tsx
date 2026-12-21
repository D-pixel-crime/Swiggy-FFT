import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = {
  title: "Warden",
};

export default function WardenPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-500">
          Workspace placeholder
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-charcoal-900">
          Warden
        </h1>
        <p className="text-sm text-charcoal-500">
          Reserved shell route for future hostel mess administration screens.
        </p>
      </header>

      <EmptyState
        icon={ClipboardList}
        eyebrow="Not implemented"
        title="Warden workspace is not implemented"
        description="Warden-specific operational tools, forecasting, and analytics views are not implemented in this prototype. Menu uploading and publishing are available in Menu Sync."
        plannedItems={[
          "Headcount forecast summaries",
          "Batch window configuration",
          "Operational analytics views",
          "Audit overview panels",
        ]}
        action={
          <Link
            href="/"
            className="inline-flex items-center rounded-lg border border-cream-300 bg-cream-100 px-4 py-2 text-sm font-medium text-charcoal-900 transition-colors hover:border-charcoal-500 hover:bg-cream-200"
          >
            Back to overview
          </Link>
        }
      />
    </div>
  );
}
