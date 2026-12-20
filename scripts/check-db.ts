import { Pool } from "pg";
import { buildPoolConfig, DatabaseConfigError } from "../lib/db/config";
import { loadLocalEnv } from "./load-env";

async function main(): Promise<void> {
  loadLocalEnv();

  const pool = new Pool(buildPoolConfig());
  try {
    const result = await pool.query<{ ok: number }>("SELECT 1 AS ok");
    if (result.rows[0]?.ok !== 1) {
      throw new Error("Unexpected database health query result.");
    }
    console.log("Database connectivity check passed (SELECT 1).");
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  if (err instanceof DatabaseConfigError) {
    console.error(`Database check failed: ${err.message}`);
  } else if (err instanceof Error) {
    const code =
      "code" in err && err.code !== undefined ? ` (${String(err.code)})` : "";
    console.error(`Database check failed${code}. Verify host, credentials, and TLS settings.`);
  } else {
    console.error("Database check failed due to an unexpected error.");
  }
  process.exit(1);
});
