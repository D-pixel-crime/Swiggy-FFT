"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { PRIMARY_NAVIGATION } from "@/lib/domain";

interface AppShellProps {
  environmentLabel: string;
  children: React.ReactNode;
}

export function AppShell({ environmentLabel, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === "/") {
      return pathname === "/";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-cream-100 text-charcoal-900">
      <header className="sticky top-0 z-40 border-b border-charcoal-800 bg-charcoal-900/95 text-cream-50 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-400"
            onClick={() => setMobileMenuOpen(false)}
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-charcoal-700 bg-charcoal-850"
            >
              <span className="h-2.5 w-2.5 rounded-full bg-accent-500" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-[15px] font-semibold tracking-tight text-cream-50">
                Mess Mode
              </span>
              <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-cream-400">
                Menu Sync &amp; Pulse
              </span>
            </span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 md:flex"
          >
            {PRIMARY_NAVIGATION.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "bg-charcoal-800 text-cream-50 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
                      : "text-cream-300 hover:bg-charcoal-850 hover:text-cream-50"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex items-center gap-2 rounded-full border border-accent-500/35 bg-charcoal-850 px-3 py-1 text-xs font-medium text-cream-100"
              title="Competition demo prototype environment"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-accent-500"
              />
              <span className="hidden sm:inline">{environmentLabel}</span>
              <span className="sm:hidden">Demo</span>
            </span>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-primary-nav"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-charcoal-700 bg-charcoal-850 text-cream-100 transition-colors hover:bg-charcoal-800 md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            id="mobile-primary-nav"
            aria-label="Mobile navigation"
            className="border-t border-charcoal-800 bg-charcoal-900 px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {PRIMARY_NAVIGATION.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-charcoal-800 text-cream-50"
                        : "text-cream-300 hover:bg-charcoal-850 hover:text-cream-50"
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="text-[11px] font-normal text-cream-400">
                      {item.statusLabel}
                    </span>
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {children}
      </main>

      <footer className="border-t border-cream-300/80 bg-cream-50/70">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-charcoal-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="font-medium text-charcoal-700">
            Mess Mode &mdash; Menu Sync &amp; Mess Pulse
          </p>
          <p>
            Prototype demo data only &mdash; live Swiggy MCP ordering, checkout, and warden analytics are not enabled in this stage.
          </p>
        </div>
      </footer>
    </div>
  );
}
