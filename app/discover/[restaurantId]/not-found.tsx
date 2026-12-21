import Link from "next/link";
import { UtensilsCrossed } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

export default function RestaurantNotFound() {
  return (
    <EmptyState
      icon={UtensilsCrossed}
      eyebrow="Demo Restaurant Not Found"
      title="We couldn't find that demo restaurant"
      description="The restaurant ID in this link does not match any listing in the prototype demo catalog. It may be misspelled or invalid."
      action={
        <div className="flex flex-wrap gap-3">
          <Link
            href="/discover"
            className="inline-flex items-center rounded-xl bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-600"
          >
            Browse demo restaurants
          </Link>
          <Link
            href="/student"
            className="inline-flex items-center rounded-xl border border-cream-300 bg-white px-4 py-2 text-sm font-semibold text-charcoal-800 transition-colors hover:bg-cream-100"
          >
            Back to Mess Pulse
          </Link>
        </div>
      }
    />
  );
}
