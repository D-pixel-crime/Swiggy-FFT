import "server-only";
import { Pool, type QueryResult, type QueryResultRow } from "pg";
import { buildPoolConfig, isDatabaseConfigured } from "./config";

declare global {
  var __messModePgPool: Pool | undefined;
}

/**
 * Returns the shared server-only PostgreSQL pool.
 * Cached on globalThis in non-production environments to prevent unbounded pools
 * across Next.js hot reloads.
 */
export function getPool(): Pool {
  if (globalThis.__messModePgPool) {
    return globalThis.__messModePgPool;
  }

  const pool = new Pool(buildPoolConfig());

  pool.on("error", (err) => {
    // Log only the error name/code so connection strings are never leaked.
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "UNKNOWN";
    console.error(`[db] Idle client error (${code}): ${err.name}`);
  });

  // Reuse a single pool per server process (survives Next.js dev hot reloads).
  globalThis.__messModePgPool = pool;

  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values?: readonly unknown[],
): Promise<QueryResult<T>> {
  const pool = getPool();
  return values ? pool.query<T>(text, [...values]) : pool.query<T>(text);
}

export type DatabaseHealthStatus = "ok" | "unconfigured" | "unavailable";

export async function checkDatabaseHealth(): Promise<DatabaseHealthStatus> {
  if (!isDatabaseConfigured()) {
    return "unconfigured";
  }

  try {
    await query("SELECT 1 AS ok");
    return "ok";
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "UNKNOWN";
    console.error(`[db] Health probe failed (${code})`);
    return "unavailable";
  }
}

export async function closePool(): Promise<void> {
  const pool = globalThis.__messModePgPool;
  if (!pool) {
    return;
  }
  globalThis.__messModePgPool = undefined;
  await pool.end();
}
