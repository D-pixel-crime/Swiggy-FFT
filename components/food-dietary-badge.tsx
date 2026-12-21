import { FlaskConical } from "lucide-react";
import type { DietaryPref } from "@/lib/domain";

const DIETARY_META: Record<
  DietaryPref,
  {
    label: string;
    shortLabel: string;
    borderClass: string;
    bgClass: string;
    dotClass: string;
    pillClass: string;
  }
> = {
  veg: {
    label: "Vegetarian",
    shortLabel: "Veg",
    borderClass: "border-emerald-700",
    bgClass: "bg-emerald-50",
    dotClass: "bg-emerald-700",
    pillClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  eggetarian: {
    label: "Eggetarian",
    shortLabel: "Egg",
    borderClass: "border-amber-600",
    bgClass: "bg-amber-50",
    dotClass: "bg-amber-600",
    pillClass: "border-amber-200 bg-amber-50 text-amber-900",
  },
  non_veg: {
    label: "Non-vegetarian",
    shortLabel: "Non-veg",
    borderClass: "border-red-700",
    bgClass: "bg-red-50",
    dotClass: "bg-red-700",
    pillClass: "border-red-200 bg-red-50 text-red-800",
  },
};

export function FoodDietaryMarker({
  dietary,
  showLabel = false,
}: {
  dietary: DietaryPref;
  showLabel?: boolean;
}) {
  const meta = DIETARY_META[dietary];

  if (showLabel) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.pillClass}`}
      >
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
        />
        {meta.shortLabel}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border ${meta.borderClass} ${meta.bgClass}`}
      title={meta.label}
      aria-label={meta.label}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
      />
    </span>
  );
}

export function formatDietaryLabel(dietary: DietaryPref): string {
  return DIETARY_META[dietary].label;
}

export function PrototypeDemoBanner({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-400/50 bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent-600">
        <FlaskConical className="h-3 w-3 shrink-0" aria-hidden="true" />
        Prototype demo data
      </span>
    );
  }

  return (
    <div
      role="note"
      className="flex flex-wrap items-start gap-2.5 rounded-xl border border-accent-400/45 bg-accent-soft/80 px-4 py-3 text-xs leading-relaxed text-charcoal-800 sm:items-center"
    >
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-accent-400/60 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-accent-600">
        <FlaskConical className="h-3 w-3" aria-hidden="true" />
        Prototype demo data
      </span>
      <span>
        Served from local fixture data via{" "}
        <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px] text-charcoal-900">
          DemoFoodProvider
        </code>
        . Listings, prices, availability, and delivery times are fictional and do
        not represent live restaurants or checkout.
      </span>
    </div>
  );
}
