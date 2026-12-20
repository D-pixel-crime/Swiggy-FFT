import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";
import { buildPoolConfig, DatabaseConfigError } from "../lib/db/config";
import { loadLocalEnv } from "./load-env";

const MIGRATION_FILE_PATTERN = /^(\d+)_[a-z0-9_]+\.sql$/;
// Stable arbitrary key for pg_advisory_lock to prevent concurrent migration runs.
const MIGRATION_LOCK_KEY = 73914021;

export interface MigrationFile {
  version: string;
  filename: string;
  fullPath: string;
  sql: string;
  checksum: string;
}

export function loadMigrations(migrationsDir: string): MigrationFile[] {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const entries = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, "en"));

  const seenVersions = new Set<string>();
  const migrations: MigrationFile[] = [];

  for (const filename of entries) {
    const match = MIGRATION_FILE_PATTERN.exec(filename);
    if (!match || !match[1]) {
      throw new Error(
        `Invalid migration filename "${filename}". Expected format: NNNN_description.sql (lowercase snake_case).`,
      );
    }

    const version = filename.replace(/\.sql$/, "");
    if (seenVersions.has(version)) {
      throw new Error(`Duplicate migration version detected: ${version}`);
    }
    seenVersions.add(version);

    const fullPath = path.join(migrationsDir, filename);
    const sql = fs.readFileSync(fullPath, "utf8");
    const checksum = crypto.createHash("sha256").update(sql, "utf8").digest("hex");

    migrations.push({ version, filename, fullPath, sql, checksum });
  }

  return migrations;
}

async function ensureMigrationsTable(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function readAppliedMigrations(
  client: PoolClient,
): Promise<Map<string, string>> {
  const result = await client.query<{ version: string; checksum: string }>(
    "SELECT version, checksum FROM schema_migrations ORDER BY version ASC",
  );
  const map = new Map<string, string>();
  for (const row of result.rows) {
    map.set(row.version, row.checksum);
  }
  return map;
}

async function run(): Promise<void> {
  loadLocalEnv();

  const statusOnly = process.argv.includes("--status");
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const migrationsDir = path.resolve(scriptDir, "..", "migrations");
  const migrations = loadMigrations(migrationsDir);

  if (migrations.length === 0) {
    console.log("No SQL migrations found.");
    return;
  }

  const pool = new Pool(buildPoolConfig());
  const client = await pool.connect();

  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);

    if (statusOnly) {
      const tableCheck = await client.query<{ exists: boolean }>(
        "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists",
      );
      const applied = tableCheck.rows[0]?.exists
        ? await readAppliedMigrations(client)
        : new Map<string, string>();

      console.log("Migration status:");
      for (const migration of migrations) {
        const recordedChecksum = applied.get(migration.version);
        if (!recordedChecksum) {
          console.log(`  [pending]  ${migration.filename}`);
        } else if (recordedChecksum !== migration.checksum) {
          console.log(`  [mismatch] ${migration.filename} (file edited after apply)`);
        } else {
          console.log(`  [applied]  ${migration.filename}`);
        }
      }
      return;
    }

    await ensureMigrationsTable(client);
    const applied = await readAppliedMigrations(client);

    let appliedCount = 0;

    for (const migration of migrations) {
      const recordedChecksum = applied.get(migration.version);
      if (recordedChecksum) {
        if (recordedChecksum !== migration.checksum) {
          throw new Error(
            `Checksum mismatch for already-applied migration "${migration.filename}". Create a new migration instead of editing applied files.`,
          );
        }
        console.log(`[skip]  ${migration.filename} (already applied)`);
        continue;
      }

      console.log(`[apply] ${migration.filename}`);
      await client.query("BEGIN");
      try {
        await client.query(migration.sql);
        await client.query(
          "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)",
          [migration.version, migration.checksum],
        );
        await client.query("COMMIT");
        appliedCount += 1;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }

    console.log(
      appliedCount === 0
        ? "Database is already up to date."
        : `Applied ${appliedCount} migration(s) successfully.`,
    );
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]);
    } catch {
      // Ignore unlock errors on broken connections.
    }
    client.release();
    await pool.end();
  }
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  run().catch((err: unknown) => {
    if (err instanceof DatabaseConfigError) {
      console.error(`Migration failed: ${err.message}`);
    } else if (err instanceof Error) {
      console.error(`Migration failed: ${err.message}`);
    } else {
      console.error("Migration failed due to an unexpected error.");
    }
    process.exit(1);
  });
}
