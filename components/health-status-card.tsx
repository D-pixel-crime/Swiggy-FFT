"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Database, RefreshCw } from "lucide-react";

interface HealthPayload {
  status: "ok" | "degraded";
  service: string;
  environment: string;
  checks: {
    app: "ok";
    database: "ok" | "unconfigured" | "unavailable";
  };
  timestamp: string;
}

type FetchState =
  | { kind: "loading" }
  | { kind: "loaded"; httpStatus: number; data: HealthPayload }
  | { kind: "error" };

async function requestHealthProbe(signal?: AbortSignal): Promise<FetchState> {
  try {
    const response = await fetch("/api/health", {
      cache: "no-store",
      signal,
    });
    const json = (await response.json()) as HealthPayload;
    return { kind: "loaded", httpStatus: response.status, data: json };
  } catch {
    return { kind: "error" };
  }
}

export function HealthStatusCard() {
  const [state, setState] = useState<FetchState>({ kind: "loading" });

  const handleRecheck = useCallback(() => {
    setState({ kind: "loading" });
    void requestHealthProbe().then((next) => {
      setState(next);
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void requestHealthProbe(controller.signal).then((next) => {
      if (!controller.signal.aborted) {
        setState(next);
      }
    });
    return () => controller.abort();
  }, []);

  const dbStatus = state.kind === "loaded" ? state.data.checks.database : null;
  const appHealthy = state.kind === "loaded" && state.data.checks.app === "ok";

  return (
    <section
      aria-label="System health check"
      className="rounded-2xl border border-charcoal-800/10 bg-charcoal-900 p-5 text-cream-50 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-400">
            Foundation Health
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-cream-50">
            Application &amp; Database Probe
          </h2>
          <p className="mt-1 text-xs text-cream-400">
            Live read from{" "}
            <code className="rounded bg-charcoal-800 px-1.5 py-0.5 font-mono text-[11px] text-cream-200">
              /api/health
            </code>
            . No connection strings or database errors are exposed.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRecheck}
          disabled={state.kind === "loading"}
          className="inline-flex items-center gap-2 rounded-lg border border-charcoal-700 bg-charcoal-850 px-3 py-1.5 text-xs font-medium text-cream-100 transition-colors hover:bg-charcoal-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${state.kind === "loading" ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Re-check
        </button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-xl border border-charcoal-800 bg-charcoal-850 px-4 py-3">
          <span className="flex items-center gap-2.5 text-sm text-cream-200">
            <Activity className="h-4 w-4 text-cream-400" aria-hidden="true" />
            App Runtime
          </span>
          {state.kind === "loading" ? (
            <span className="h-5 w-16 animate-pulse rounded-full bg-charcoal-700" />
          ) : (
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                appHealthy
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-red-500/15 text-red-300"
              }`}
            >
              {appHealthy ? "OK" : "Error"}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between rounded-xl border border-charcoal-800 bg-charcoal-850 px-4 py-3">
          <span className="flex items-center gap-2.5 text-sm text-cream-200">
            <Database className="h-4 w-4 text-cream-400" aria-hidden="true" />
            PostgreSQL
          </span>
          {state.kind === "loading" ? (
            <span className="h-5 w-24 animate-pulse rounded-full bg-charcoal-700" />
          ) : dbStatus === "ok" ? (
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
              Connected
            </span>
          ) : dbStatus === "unconfigured" ? (
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
              Unconfigured
            </span>
          ) : (
            <span className="rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-medium text-red-300">
              Unavailable
            </span>
          )}
        </div>
      </div>

      {state.kind === "loaded" && dbStatus !== "ok" && (
        <p className="mt-4 text-xs text-cream-400">
          {dbStatus === "unconfigured"
            ? "Set DATABASE_URL in .env and run npm run db:migrate to verify database connectivity."
            : "PostgreSQL could not be reached. Confirm your database is running and TLS settings match your provider."}
        </p>
      )}
    </section>
  );
}
