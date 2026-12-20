import type { PoolConfig } from "pg";
import { z } from "zod";

export class DatabaseConfigError extends Error {
  readonly code: "DATABASE_URL_MISSING" | "DATABASE_CONFIG_INVALID";

  constructor(
    code: "DATABASE_URL_MISSING" | "DATABASE_CONFIG_INVALID",
    message: string,
  ) {
    super(message);
    this.name = "DatabaseConfigError";
    this.code = code;
  }
}

const positiveIntFromEnv = (fallback: number, max: number) =>
  z.preprocess(
    (value) => (value === undefined || value === "" ? fallback : value),
    z.coerce.number().int().positive().max(max),
  );

const poolEnvSchema = z.object({
  DATABASE_POOL_MAX: positiveIntFromEnv(10, 100),
  DATABASE_IDLE_TIMEOUT_MS: positiveIntFromEnv(30_000, 300_000),
  DATABASE_CONNECTION_TIMEOUT_MS: positiveIntFromEnv(5_000, 60_000),
  DATABASE_SSL: z.enum(["true", "false", "require", "disable"]).optional(),
  DATABASE_SSL_REJECT_UNAUTHORIZED: z.enum(["true", "false"]).optional(),
});

function assertServerContext(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "Database configuration must only be accessed in a server environment.",
    );
  }
}

function getValidatedDatabaseUrl(rawUrl: string | undefined): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    throw new DatabaseConfigError(
      "DATABASE_URL_MISSING",
      "DATABASE_URL is not set. Copy .env.example to .env and configure a PostgreSQL connection string.",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new DatabaseConfigError(
      "DATABASE_CONFIG_INVALID",
      "DATABASE_URL is not a valid URL. Expected a postgresql:// connection string.",
    );
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new DatabaseConfigError(
      "DATABASE_CONFIG_INVALID",
      "DATABASE_URL must use the postgres:// or postgresql:// protocol.",
    );
  }

  return trimmed;
}

function resolveSslOption(
  connectionString: string,
  databaseSsl: "true" | "false" | "require" | "disable" | undefined,
  rejectUnauthorizedOverride: "true" | "false" | undefined,
): PoolConfig["ssl"] {
  const parsedUrl = new URL(connectionString);
  const urlSslMode = parsedUrl.searchParams.get("sslmode")?.toLowerCase();
  const urlSslFlag = parsedUrl.searchParams.get("ssl")?.toLowerCase();
  const hasUrlSslParams = Boolean(
    urlSslMode ||
      urlSslFlag ||
      parsedUrl.searchParams.get("sslrootcert") ||
      parsedUrl.searchParams.get("sslcert") ||
      parsedUrl.searchParams.get("sslkey"),
  );

  // Explicit env override takes precedence over connection-string heuristics.
  if (databaseSsl === "false" || databaseSsl === "disable") {
    return false;
  }

  if (databaseSsl === "true" || databaseSsl === "require") {
    return {
      rejectUnauthorized: rejectUnauthorizedOverride !== "false",
    };
  }

  // If the URL disables TLS explicitly, honor it.
  if (urlSslMode === "disable" || urlSslFlag === "0" || urlSslFlag === "false") {
    return false;
  }

  // Only set an explicit ssl object when the caller explicitly overrides certificate verification;
  // otherwise leave undefined so pg-connection-string honors provider URL params natively.
  if (rejectUnauthorizedOverride === "false" && hasUrlSslParams) {
    return { rejectUnauthorized: false };
  }

  return undefined;
}

export function isDatabaseConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  assertServerContext();
  return Boolean(env.DATABASE_URL?.trim());
}

export function buildPoolConfig(
  env: Record<string, string | undefined> = process.env,
): PoolConfig {
  assertServerContext();

  const connectionString = getValidatedDatabaseUrl(env.DATABASE_URL);

  const normalizedEnv = {
    DATABASE_POOL_MAX: env.DATABASE_POOL_MAX,
    DATABASE_IDLE_TIMEOUT_MS: env.DATABASE_IDLE_TIMEOUT_MS,
    DATABASE_CONNECTION_TIMEOUT_MS: env.DATABASE_CONNECTION_TIMEOUT_MS,
    DATABASE_SSL: env.DATABASE_SSL?.trim().toLowerCase() || undefined,
    DATABASE_SSL_REJECT_UNAUTHORIZED:
      env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() || undefined,
  };

  const parsedOptions = poolEnvSchema.safeParse(normalizedEnv);
  if (!parsedOptions.success) {
    const fields = parsedOptions.error.issues
      .map((issue) => issue.path.join("."))
      .filter(Boolean)
      .join(", ");
    throw new DatabaseConfigError(
      "DATABASE_CONFIG_INVALID",
      `Invalid database environment settings: ${fields || "unknown option"}.`,
    );
  }

  const ssl = resolveSslOption(
    connectionString,
    parsedOptions.data.DATABASE_SSL,
    parsedOptions.data.DATABASE_SSL_REJECT_UNAUTHORIZED,
  );

  const config: PoolConfig = {
    connectionString,
    max: parsedOptions.data.DATABASE_POOL_MAX,
    idleTimeoutMillis: parsedOptions.data.DATABASE_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: parsedOptions.data.DATABASE_CONNECTION_TIMEOUT_MS,
  };

  if (ssl !== undefined) {
    config.ssl = ssl;
  }

  return config;
}
