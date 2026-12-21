import type { Metadata } from "next";
import Link from "next/link";
import { Activity } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = {
  title: "MCP Activity",
};

export default function McpActivityPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-500">
          Workspace placeholder
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-charcoal-900">
          MCP Activity
        </h1>
        <p className="text-sm text-charcoal-500">
          Reserved shell route for future external integration event visibility.
        </p>
      </header>

      <section
        aria-label="Empty activity log frame"
        className="overflow-hidden rounded-2xl border border-cream-300 bg-cream-50"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-cream-300 bg-cream-200/60 text-xs font-semibold uppercase tracking-[0.1em] text-charcoal-700">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-5 py-3">Channel</th>
                <th className="px-5 py-3">Event</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td
                  colSpan={4}
                  className="px-5 py-10 text-center text-sm text-charcoal-500"
                >
                  No MCP integration events recorded. External MCP connections
                  are not configured in this prototype.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <EmptyState
        icon={Activity}
        eyebrow="No MCP connections"
        title="No external MCP connections configured"
        description="External MCP servers, OAuth flows, account linking, and live food-ordering connectors are not configured in this prototype. Local demo food discovery and optional server-side Menu Sync vision extraction are separate adapters."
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
