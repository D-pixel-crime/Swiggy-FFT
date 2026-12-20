import { Pool } from "pg";
import { buildPoolConfig, DatabaseConfigError } from "../lib/db/config";
import { DEMO_DATASET_TAG } from "../lib/domain/constants";
import { loadLocalEnv } from "./load-env";

const TABLES = [
  "demo_profiles",
  "mess_menus",
  "mess_menu_items",
  "mess_pulse_ratings",
  "skip_pacts",
  "food_intents",
  "batch_runs",
  "batch_members",
  "mcp_call_logs",
] as const;

async function main(): Promise<void> {
  loadLocalEnv();

  const pool = new Pool(buildPoolConfig());
  try {
    const result = await pool.query<{
      table_name: string;
      total_count: string;
      demo_count: string;
    }>(
      `
      SELECT 'demo_profiles' AS table_name,
        COUNT(*) AS total_count,
        COUNT(*) FILTER (WHERE dataset_tag = $1) AS demo_count
      FROM demo_profiles
      UNION ALL
      SELECT 'mess_menus',
        COUNT(*),
        COUNT(*) FILTER (WHERE dataset_tag = $1)
      FROM mess_menus
      UNION ALL
      SELECT 'mess_menu_items',
        COUNT(*),
        COUNT(*) FILTER (
          WHERE EXISTS (
            SELECT 1 FROM mess_menus m
            WHERE m.id = mess_menu_items.menu_id AND m.dataset_tag = $1
          )
        )
      FROM mess_menu_items
      UNION ALL
      SELECT 'mess_pulse_ratings',
        COUNT(*),
        COUNT(*) FILTER (WHERE dataset_tag = $1)
      FROM mess_pulse_ratings
      UNION ALL
      SELECT 'skip_pacts',
        COUNT(*),
        COUNT(*) FILTER (WHERE dataset_tag = $1)
      FROM skip_pacts
      UNION ALL
      SELECT 'food_intents',
        COUNT(*),
        COUNT(*) FILTER (WHERE dataset_tag = $1)
      FROM food_intents
      UNION ALL
      SELECT 'batch_runs',
        COUNT(*),
        COUNT(*) FILTER (WHERE dataset_tag = $1)
      FROM batch_runs
      UNION ALL
      SELECT 'batch_members',
        COUNT(*),
        COUNT(*) FILTER (
          WHERE EXISTS (
            SELECT 1 FROM batch_runs b
            WHERE b.id = batch_members.batch_id AND b.dataset_tag = $1
          )
        )
      FROM batch_members
      UNION ALL
      SELECT 'mcp_call_logs',
        COUNT(*),
        COUNT(*) FILTER (WHERE dataset_tag = $1)
      FROM mcp_call_logs
      `,
      [DEMO_DATASET_TAG],
    );

    const byName = new Map(result.rows.map((r) => [r.table_name, r]));
    console.log(`Table counts (demo tag: ${DEMO_DATASET_TAG}):`);
    for (const table of TABLES) {
      const row = byName.get(table);
      const total = row ? Number(row.total_count) : 0;
      const demo = row ? Number(row.demo_count) : 0;
      console.log(`  ${table.padEnd(20)} total=${total}  demo=${demo}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  if (err instanceof DatabaseConfigError) {
    console.error(`Count check failed: ${err.message}`);
  } else if (err instanceof Error) {
    console.error(`Count check failed: ${err.message}`);
  } else {
    console.error("Count check failed due to an unexpected error.");
  }
  process.exit(1);
});
