import Link from "next/link";
import { ArrowRight, Activity, ClipboardList, Utensils } from "lucide-react";
import { HealthStatusCard } from "@/components/health-status-card";
import { PRIMARY_NAVIGATION, type WorkspaceKey } from "@/lib/domain";

const WORKSPACE_ICONS: Record<Exclude<WorkspaceKey, "overview">, typeof Utensils> = {
  student: Utensils,
  warden: ClipboardList,
  "mcp-activity": Activity,
};

export default function OverviewPage() {
  const workspaces = PRIMARY_NAVIGATION.filter(
    (item): item is (typeof PRIMARY_NAVIGATION)[number] & { key: Exclude<WorkspaceKey, "overview"> } =>
      item.key !== "overview",
  );

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-cream-300 bg-cream-50 px-3 py-1 text-xs font-medium text-charcoal-700">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-accent-500"
          />
          Foundation stage &middot; No workflows enabled
        </span>
        <h1 className="text-3xl font-semibold tracking-tight text-charcoal-900 sm:text-4xl">
          Mess Mode workspace shell
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-charcoal-500 sm:text-base">
          This repository contains the core Next.js App Router, Tailwind CSS,
          server-only PostgreSQL pool, SQL migration runner, and health probe
          for the Swiggy Mess Mode demo prototype. Product workflows will be
          added in subsequent stages.
        </p>
      </section>

      <HealthStatusCard />

      <section aria-label="Placeholder workspaces" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-charcoal-900">
              Navigation placeholders
            </h2>
            <p className="mt-0.5 text-sm text-charcoal-500">
              Each section below currently renders an empty-state shell and loading skeleton.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {workspaces.map((item) => {
            const Icon = WORKSPACE_ICONS[item.key];
            return (
              <Link
                key={item.key}
                href={item.href}
                className="group flex flex-col justify-between rounded-2xl border border-cream-300 bg-cream-50 p-6 transition-all hover:border-accent-400/70 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cream-300 bg-cream-100 text-charcoal-700 transition-colors group-hover:border-accent-400/50 group-hover:bg-accent-soft group-hover:text-accent-600">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <span className="rounded-full border border-cream-300 bg-cream-100 px-2.5 py-0.5 text-[11px] font-medium text-charcoal-500">
                      {item.statusLabel}
                    </span>
                  </div>
                  <h3 className="mt-5 text-base font-semibold tracking-tight text-charcoal-900">
                    {item.label}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-charcoal-500">
                    {item.shortDescription}
                  </p>
                </div>

                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-accent-600 transition-transform group-hover:translate-x-0.5">
                  Open placeholder
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
