import type { Metadata } from "next";
import Link from "next/link";
import { Utensils } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = {
  title: "Student",
};

export default function StudentPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-500">
          Workspace placeholder
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-charcoal-900">
          Student
        </h1>
        <p className="text-sm text-charcoal-500">
          Reserved shell route for future student-facing screens.
        </p>
      </header>

      <EmptyState
        icon={Utensils}
        eyebrow="No data loaded"
        title="Student workspace is not yet implemented"
        description="This foundation stage only sets up navigation, visual styling, and database readiness. No meal records, preferences, or order flows are active here."
        plannedItems={[
          "Daily mess menu view",
          "Meal participation toggles",
          "Order batching preferences",
          "Checkout handoff status",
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
