import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  description: string;
  plannedItems?: readonly string[];
  action?: React.ReactNode;
}

export function EmptyState({
  icon: Icon,
  eyebrow,
  title,
  description,
  plannedItems,
  action,
}: EmptyStateProps) {
  return (
    <section className="rounded-2xl border border-cream-300 bg-cream-50 p-6 shadow-xs sm:p-10">
      <div className="max-w-2xl">
        <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-cream-300 bg-accent-soft text-accent-600">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>

        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-600">
          {eyebrow}
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-charcoal-900">
          {title}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-charcoal-500 sm:text-base">
          {description}
        </p>

        {plannedItems && plannedItems.length > 0 && (
          <div className="mt-6 rounded-xl border border-dashed border-cream-300 bg-cream-100/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-charcoal-700">
              Deferred beyond foundation stage
            </p>
            <ul className="mt-2.5 grid gap-2 text-sm text-charcoal-500 sm:grid-cols-2">
              {plannedItems.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-cream-400"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {action && <div className="mt-6">{action}</div>}
      </div>
    </section>
  );
}
