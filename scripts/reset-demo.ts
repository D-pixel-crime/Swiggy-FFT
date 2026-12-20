import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";
import { buildPoolConfig, DatabaseConfigError } from "../lib/db/config";
import {
  DEMO_DATASET_TAG,
  DEMO_RESET_CONFIRM_TOKEN,
} from "../lib/domain/constants";
import { loadLocalEnv } from "./load-env";

export type ResetBlockerAction = "CASCADE" | "SET NULL" | "RESTRICT";

export interface DemoResetBlocker {
  key: string;
  description: string;
  action: ResetBlockerAction;
  count: number;
}

export class DemoResetBlockedError extends Error {
  readonly datasetTag: string;
  readonly blockers: readonly DemoResetBlocker[];

  constructor(datasetTag: string, blockers: readonly DemoResetBlocker[]) {
    const lines = [
      `Cannot reset demo dataset '${datasetTag}': found non-demo record(s) that depend on demo-owned rows.`,
      "Resolve these dependencies explicitly before retrying:",
      ...blockers.map(
        (b) => `  - ${b.description} (ON DELETE ${b.action}): ${b.count}`,
      ),
      "No records were deleted or modified.",
    ];
    super(lines.join("\n"));
    this.name = "DemoResetBlockedError";
    this.datasetTag = datasetTag;
    this.blockers = blockers;
  }
}

export interface DemoResetSummary {
  dataset_tag: string;
  deleted: {
    mcp_call_logs: number;
    batch_members: number;
    batch_runs: number;
    food_intents: number;
    skip_pacts: number;
    mess_pulse_ratings: number;
    mess_menu_items: number;
    mess_menus: number;
    demo_profiles: number;
  };
}

/**
 * Inspects every foreign-key relationship in migration 0002 where deleting
 * demo-owned rows (tagged with datasetTag, plus untagged child rows whose
 * parent carries datasetTag: mess_menu_items and batch_members) would delete,
 * mutate (SET NULL), or be blocked by (RESTRICT) non-demo records.
 */
export async function checkDemoResetBlockers(
  client: PoolClient,
  datasetTag: string = DEMO_DATASET_TAG,
): Promise<DemoResetBlocker[]> {
  if (datasetTag !== DEMO_DATASET_TAG) {
    throw new Error(
      `Refusing to inspect unexpected dataset tag "${datasetTag}". Only "${DEMO_DATASET_TAG}" is permitted.`,
    );
  }

  const result = await client.query<{
    blocker_key: string;
    description: string;
    fk_action: ResetBlockerAction;
    row_count: string;
  }>(
    `
    SELECT
      'mess_pulse_ratings_demo_menu_item' AS blocker_key,
      'mess_pulse_ratings referencing demo menu items' AS description,
      'CASCADE' AS fk_action,
      COUNT(*) AS row_count
    FROM mess_pulse_ratings r
    JOIN mess_menu_items mi ON mi.id = r.menu_item_id
    JOIN mess_menus m ON m.id = mi.menu_id
    WHERE r.dataset_tag <> $1
      AND m.dataset_tag = $1

    UNION ALL

    SELECT
      'mess_pulse_ratings_demo_profile',
      'mess_pulse_ratings referencing demo profiles',
      'CASCADE',
      COUNT(*)
    FROM mess_pulse_ratings r
    JOIN demo_profiles p ON p.id = r.user_id
    WHERE r.dataset_tag <> $1
      AND p.dataset_tag = $1

    UNION ALL

    SELECT
      'food_intents_demo_skip_pact',
      'food_intents referencing demo skip_pacts',
      'CASCADE',
      COUNT(*)
    FROM food_intents fi
    JOIN skip_pacts sp ON sp.id = fi.skip_pact_id
    WHERE fi.dataset_tag <> $1
      AND sp.dataset_tag = $1

    UNION ALL

    SELECT
      'skip_pacts_demo_profile',
      'skip_pacts referencing demo profiles',
      'RESTRICT',
      COUNT(*)
    FROM skip_pacts sp
    JOIN demo_profiles p ON p.id = sp.user_id
    WHERE sp.dataset_tag <> $1
      AND p.dataset_tag = $1

    UNION ALL

    SELECT
      'mess_menus_demo_uploader',
      'mess_menus referencing demo profiles via uploaded_by',
      'SET NULL',
      COUNT(*)
    FROM mess_menus m
    JOIN demo_profiles p ON p.id = m.uploaded_by
    WHERE m.dataset_tag <> $1
      AND p.dataset_tag = $1

    UNION ALL

    SELECT
      'batch_runs_demo_captain',
      'batch_runs referencing demo profiles via captain_user_id',
      'SET NULL',
      COUNT(*)
    FROM batch_runs b
    JOIN demo_profiles p ON p.id = b.captain_user_id
    WHERE b.dataset_tag <> $1
      AND p.dataset_tag = $1

    UNION ALL

    SELECT
      'mcp_call_logs_demo_profile',
      'mcp_call_logs referencing demo profiles',
      'SET NULL',
      COUNT(*)
    FROM mcp_call_logs l
    JOIN demo_profiles p ON p.id = l.user_id
    WHERE l.dataset_tag <> $1
      AND p.dataset_tag = $1

    UNION ALL

    SELECT
      'mcp_call_logs_demo_skip_pact',
      'mcp_call_logs referencing demo skip_pacts',
      'SET NULL',
      COUNT(*)
    FROM mcp_call_logs l
    JOIN skip_pacts sp ON sp.id = l.skip_pact_id
    WHERE l.dataset_tag <> $1
      AND sp.dataset_tag = $1

    UNION ALL

    SELECT
      'mcp_call_logs_demo_batch',
      'mcp_call_logs referencing demo batch_runs',
      'SET NULL',
      COUNT(*)
    FROM mcp_call_logs l
    JOIN batch_runs b ON b.id = l.batch_id
    WHERE l.dataset_tag <> $1
      AND b.dataset_tag = $1

    UNION ALL

    SELECT
      'batch_members_demo_profile',
      'batch_members in non-demo batches referencing demo profiles',
      'RESTRICT',
      COUNT(*)
    FROM batch_members bm
    JOIN batch_runs b ON b.id = bm.batch_id
    JOIN demo_profiles p ON p.id = bm.user_id
    WHERE b.dataset_tag <> $1
      AND p.dataset_tag = $1

    UNION ALL

    SELECT
      'batch_members_demo_skip_pact',
      'batch_members in non-demo batches referencing demo skip_pacts',
      'RESTRICT',
      COUNT(*)
    FROM batch_members bm
    JOIN batch_runs b ON b.id = bm.batch_id
    JOIN skip_pacts sp ON sp.id = bm.skip_pact_id
    WHERE b.dataset_tag <> $1
      AND sp.dataset_tag = $1

    UNION ALL

    SELECT
      'batch_members_demo_food_intent',
      'batch_members in non-demo batches referencing demo food_intents',
      'RESTRICT',
      COUNT(*)
    FROM batch_members bm
    JOIN batch_runs b ON b.id = bm.batch_id
    JOIN food_intents fi ON fi.id = bm.food_intent_id
    WHERE b.dataset_tag <> $1
      AND fi.dataset_tag = $1
    `,
    [datasetTag],
  );

  return result.rows
    .map((row) => ({
      key: row.blocker_key,
      description: row.description,
      action: row.fk_action,
      count: Number(row.row_count),
    }))
    .filter((blocker) => blocker.count > 0);
}

/**
 * Deletes ONLY rows tagged with DEMO_DATASET_TAG (and untagged child rows
 * owned by demo parents: batch_members and mess_menu_items) in reverse
 * foreign-key order. Aborts before any DELETE if non-demo rows depend on
 * demo-owned records via CASCADE, SET NULL, or RESTRICT foreign keys.
 */
export async function resetDemoData(
  client: PoolClient,
  datasetTag: string = DEMO_DATASET_TAG,
): Promise<DemoResetSummary> {
  if (datasetTag !== DEMO_DATASET_TAG) {
    throw new Error(
      `Refusing to reset unexpected dataset tag "${datasetTag}". Only "${DEMO_DATASET_TAG}" is permitted.`,
    );
  }

  const blockers = await checkDemoResetBlockers(client, datasetTag);
  if (blockers.length > 0) {
    throw new DemoResetBlockedError(datasetTag, blockers);
  }

  const mcpLogs = await client.query(
    "DELETE FROM mcp_call_logs WHERE dataset_tag = $1",
    [datasetTag],
  );
  const batchMembers = await client.query(
    `
    DELETE FROM batch_members bm
    USING batch_runs b
    WHERE bm.batch_id = b.id AND b.dataset_tag = $1
    `,
    [datasetTag],
  );
  const batchRuns = await client.query(
    "DELETE FROM batch_runs WHERE dataset_tag = $1",
    [datasetTag],
  );
  const foodIntents = await client.query(
    "DELETE FROM food_intents WHERE dataset_tag = $1",
    [datasetTag],
  );
  const skipPacts = await client.query(
    "DELETE FROM skip_pacts WHERE dataset_tag = $1",
    [datasetTag],
  );
  const pulseRatings = await client.query(
    "DELETE FROM mess_pulse_ratings WHERE dataset_tag = $1",
    [datasetTag],
  );
  const menuItems = await client.query(
    `
    DELETE FROM mess_menu_items i
    USING mess_menus m
    WHERE i.menu_id = m.id AND m.dataset_tag = $1
    `,
    [datasetTag],
  );
  const menus = await client.query(
    "DELETE FROM mess_menus WHERE dataset_tag = $1",
    [datasetTag],
  );
  const profiles = await client.query(
    "DELETE FROM demo_profiles WHERE dataset_tag = $1",
    [datasetTag],
  );

  return {
    dataset_tag: datasetTag,
    deleted: {
      mcp_call_logs: mcpLogs.rowCount ?? 0,
      batch_members: batchMembers.rowCount ?? 0,
      batch_runs: batchRuns.rowCount ?? 0,
      food_intents: foodIntents.rowCount ?? 0,
      skip_pacts: skipPacts.rowCount ?? 0,
      mess_pulse_ratings: pulseRatings.rowCount ?? 0,
      mess_menu_items: menuItems.rowCount ?? 0,
      mess_menus: menus.rowCount ?? 0,
      demo_profiles: profiles.rowCount ?? 0,
    },
  };
}

function readConfirmationToken(args: readonly string[]): string | undefined {
  const confirmIndex = args.indexOf("--confirm");
  if (confirmIndex !== -1) {
    return args[confirmIndex + 1];
  }
  const inline = args.find((arg) => arg.startsWith("--confirm="));
  if (inline) {
    return inline.slice("--confirm=".length);
  }
  return process.env.CONFIRM_DEMO_RESET;
}

async function run(): Promise<void> {
  const token = readConfirmationToken(process.argv.slice(2));
  if (token !== DEMO_RESET_CONFIRM_TOKEN) {
    console.error(
      [
        "Refusing to reset demo data without explicit confirmation.",
        `Run with: npm run db:reset:demo -- --confirm ${DEMO_RESET_CONFIRM_TOKEN}`,
        `Or set:   CONFIRM_DEMO_RESET=${DEMO_RESET_CONFIRM_TOKEN}`,
        `Only rows with dataset_tag = '${DEMO_DATASET_TAG}' (and their untagged child rows) are deleted.`,
      ].join("\n"),
    );
    process.exit(1);
  }

  loadLocalEnv();

  const pool = new Pool(buildPoolConfig());
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const summary = await resetDemoData(client, DEMO_DATASET_TAG);
    await client.query("COMMIT");

    console.log(`Demo reset completed (${summary.dataset_tag}):`);
    for (const [table, count] of Object.entries(summary.deleted)) {
      console.log(`  ${table.padEnd(20)} ${count} deleted`);
    }
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  run().catch((err: unknown) => {
    if (err instanceof DemoResetBlockedError) {
      console.error(`Demo reset aborted:\n${err.message}`);
    } else if (err instanceof DatabaseConfigError) {
      console.error(`Demo reset failed: ${err.message}`);
    } else if (err instanceof Error) {
      console.error(`Demo reset failed: ${err.message}`);
    } else {
      console.error("Demo reset failed due to an unexpected error.");
    }
    process.exit(1);
  });
}
