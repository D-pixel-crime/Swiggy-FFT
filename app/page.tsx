import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CalendarSync,
  ClipboardList,
  Compass,
  Star,
} from "lucide-react";
import { HealthStatusCard } from "@/components/health-status-card";
import { PRIMARY_NAVIGATION, type WorkspaceKey } from "@/lib/domain";

const WORKSPACE_ICONS: Record<
  Exclude<WorkspaceKey, "overview">,
  typeof CalendarSync
> = {
  "menu-sync": CalendarSync,
  student: Star,
  discover: Compass,
  warden: ClipboardList,
  "mcp-activity": Activity,
};

export default function OverviewPage() {
  const workspaces = PRIMARY_NAVIGATION.filter(
    (
      item,
    ): item is (typeof PRIMARY_NAVIGATION)[number] & {
      key: Exclude<WorkspaceKey, "overview">;
    } => item.key !== "overview",
  );

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-cream-300 bg-cream-50 px-3 py-1 text-xs font-medium text-charcoal-700">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-accent-500"
          />
          Hackathon prototype &middot; Demo data only
        </span>
        <h1 className="text-3xl font-semibold tracking-tight text-charcoal-900 sm:text-4xl">
          Mess Mode workspace
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-charcoal-500 sm:text-base">
          Sync the weekly hostel mess menu with review-before-save validation,
          collect student 1–5 sentiment in Mess Pulse, commit dinner delivery
          slots with Skip Pact, browse prototype demo restaurants, and propose
          shared dinner plans. Demo only &mdash; no order is placed, and live
          external food-delivery ordering is not connected.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link
            href="/student"
            className="inline-flex items-center gap-2 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-accent-600"
          >
            Open Mess Pulse
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/discover"
            className="inline-flex items-center gap-2 rounded-xl border border-cream-300 bg-cream-50 px-4 py-2.5 text-sm font-semibold text-charcoal-900 transition-colors hover:border-charcoal-500 hover:bg-cream-200"
          >
            Discover Demo Menus
          </Link>
          <Link
            href="/menu-sync"
            className="inline-flex items-center gap-2 rounded-xl border border-cream-300 bg-cream-50 px-4 py-2.5 text-sm font-semibold text-charcoal-900 transition-colors hover:border-charcoal-500 hover:bg-cream-200"
          >
            Open Menu Sync
          </Link>
        </div>
      </section>

      <HealthStatusCard />

      <section aria-label="Workspace modules" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-charcoal-900">
              Modules
            </h2>
            <p className="mt-0.5 text-sm text-charcoal-500">
              Menu Sync, Mess Pulse (with Skip Pact &amp; Food Plan), and Discover (prototype demo data) are active; Warden and MCP Activity remain placeholders.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {workspaces.map((item) => {
            const Icon = WORKSPACE_ICONS[item.key];
            const isActive = item.statusLabel === "Active";
            return (
              <Link
                key={item.key}
                href={item.href}
                className="group flex flex-col justify-between rounded-2xl border border-cream-300 bg-cream-50 p-5 transition-all hover:border-accent-400/70 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cream-300 bg-cream-100 text-charcoal-700 transition-colors group-hover:border-accent-400/50 group-hover:bg-accent-soft group-hover:text-accent-600">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        isActive
                          ? "border-accent-400/50 bg-accent-soft text-accent-600"
                          : "border-cream-300 bg-cream-100 text-charcoal-500"
                      }`}
                    >
                      {item.statusLabel}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold tracking-tight text-charcoal-900">
                    {item.label}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-charcoal-500">
                    {item.shortDescription}
                  </p>
                </div>

                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-accent-600 transition-transform group-hover:translate-x-0.5">
                  {isActive ? "Open workspace" : "Open placeholder"}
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
