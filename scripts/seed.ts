import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";
import { buildPoolConfig, DatabaseConfigError } from "../lib/db/config";
import { buildDemoSeedBundle } from "./demo-seed-data";
import { loadLocalEnv } from "./load-env";

export interface DemoSeedSummary {
  dataset_tag: string;
  demo_profiles: number;
  mess_menus: number;
  mess_menu_items: number;
  mess_pulse_ratings: number;
  skip_pacts: number;
  food_intents: number;
  batch_runs: number;
  batch_members: number;
  mcp_call_logs: number;
}

/**
 * Seeds the deterministic synthetic campus dataset inside the caller's transaction.
 * Uses natural-key ON CONFLICT guards scoped to dataset_tag so repeated runs are
 * idempotent and real/unrelated records are never overwritten.
 */
export async function seedDemoData(client: PoolClient): Promise<DemoSeedSummary> {
  const bundle = buildDemoSeedBundle();
  const tag = bundle.datasetTag;

  for (const profile of bundle.profiles) {
    await client.query(
      `
      INSERT INTO demo_profiles (
        id, profile_code, display_name, role, hostel_block,
        room_label, preferred_slot, dietary_pref, dataset_tag
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (profile_code) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        role = EXCLUDED.role,
        hostel_block = EXCLUDED.hostel_block,
        room_label = EXCLUDED.room_label,
        preferred_slot = EXCLUDED.preferred_slot,
        dietary_pref = EXCLUDED.dietary_pref
      WHERE demo_profiles.dataset_tag = $9
      `,
      [
        profile.id,
        profile.profile_code,
        profile.display_name,
        profile.role,
        profile.hostel_block,
        profile.room_label,
        profile.preferred_slot,
        profile.dietary_pref,
        tag,
      ],
    );
  }

  for (const menu of bundle.menus) {
    if (menu.hostel_block === null) {
      await client.query(
        `
        INSERT INTO mess_menus (
          id, title, week_start_date, hostel_block, status,
          source_label, uploaded_by, dataset_tag
        )
        VALUES ($1, $2, $3, NULL, $4, $5, $6, $7)
        ON CONFLICT (week_start_date) WHERE hostel_block IS NULL DO UPDATE SET
          title = EXCLUDED.title,
          status = EXCLUDED.status,
          source_label = EXCLUDED.source_label,
          uploaded_by = EXCLUDED.uploaded_by
        WHERE mess_menus.dataset_tag = $7
        `,
        [
          menu.id,
          menu.title,
          menu.week_start_date,
          menu.status,
          menu.source_label,
          menu.uploaded_by,
          tag,
        ],
      );
    } else {
      await client.query(
        `
        INSERT INTO mess_menus (
          id, title, week_start_date, hostel_block, status,
          source_label, uploaded_by, dataset_tag
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (week_start_date, hostel_block) WHERE hostel_block IS NOT NULL DO UPDATE SET
          title = EXCLUDED.title,
          status = EXCLUDED.status,
          source_label = EXCLUDED.source_label,
          uploaded_by = EXCLUDED.uploaded_by
        WHERE mess_menus.dataset_tag = $8
        `,
        [
          menu.id,
          menu.title,
          menu.week_start_date,
          menu.hostel_block,
          menu.status,
          menu.source_label,
          menu.uploaded_by,
          tag,
        ],
      );
    }
  }

  // Only insert/update dishes when the target menu belongs to the demo dataset.
  for (const item of bundle.menuItems) {
    await client.query(
      `
      INSERT INTO mess_menu_items (
        id, menu_id, meal_date, meal_type, dish_name,
        category, is_veg, display_order
      )
      SELECT $1, $2, $3, $4, $5, $6, $7, $8
      WHERE EXISTS (
        SELECT 1 FROM mess_menus m WHERE m.id = $2 AND m.dataset_tag = $9
      )
      ON CONFLICT (menu_id, meal_date, meal_type, dish_name) DO UPDATE SET
        category = EXCLUDED.category,
        is_veg = EXCLUDED.is_veg,
        display_order = EXCLUDED.display_order
      `,
      [
        item.id,
        item.menu_id,
        item.meal_date,
        item.meal_type,
        item.dish_name,
        item.category,
        item.is_veg,
        item.display_order,
        tag,
      ],
    );
  }

  for (const rating of bundle.pulseRatings) {
    await client.query(
      `
      INSERT INTO mess_pulse_ratings (
        id, user_id, menu_item_id, rating, comment, dataset_tag
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (user_id, menu_item_id) DO UPDATE SET
        rating = EXCLUDED.rating,
        comment = EXCLUDED.comment
      WHERE mess_pulse_ratings.dataset_tag = $6
      `,
      [
        rating.id,
        rating.user_id,
        rating.menu_item_id,
        rating.rating,
        rating.comment,
        tag,
      ],
    );
  }

  for (const pact of bundle.skipPacts) {
    await client.query(
      `
      INSERT INTO skip_pacts (
        id, user_id, meal_date, meal_type, slot_time, hostel_block,
        status, reason, cancelled_at, dataset_tag
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (user_id, meal_date, meal_type) DO UPDATE SET
        slot_time = EXCLUDED.slot_time,
        hostel_block = EXCLUDED.hostel_block,
        status = EXCLUDED.status,
        reason = EXCLUDED.reason,
        cancelled_at = EXCLUDED.cancelled_at
      WHERE skip_pacts.dataset_tag = $10
      `,
      [
        pact.id,
        pact.user_id,
        pact.meal_date,
        pact.meal_type,
        pact.slot_time,
        pact.hostel_block,
        pact.status,
        pact.reason,
        pact.cancelled_at,
        tag,
      ],
    );
  }

  for (const intent of bundle.foodIntents) {
    await client.query(
      `
      INSERT INTO food_intents (
        id, skip_pact_id, data_source, swiggy_restaurant_id, restaurant_name,
        swiggy_item_id, item_name, quantity, unit_price_paise, currency,
        source_reference, source_payload, dataset_tag
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13)
      ON CONFLICT (skip_pact_id) DO UPDATE SET
        data_source = EXCLUDED.data_source,
        swiggy_restaurant_id = EXCLUDED.swiggy_restaurant_id,
        restaurant_name = EXCLUDED.restaurant_name,
        swiggy_item_id = EXCLUDED.swiggy_item_id,
        item_name = EXCLUDED.item_name,
        quantity = EXCLUDED.quantity,
        unit_price_paise = EXCLUDED.unit_price_paise,
        currency = EXCLUDED.currency,
        source_reference = EXCLUDED.source_reference,
        source_payload = EXCLUDED.source_payload
      WHERE food_intents.dataset_tag = $13
      `,
      [
        intent.id,
        intent.skip_pact_id,
        intent.data_source,
        intent.swiggy_restaurant_id,
        intent.restaurant_name,
        intent.swiggy_item_id,
        intent.item_name,
        intent.quantity,
        intent.unit_price_paise,
        intent.currency,
        intent.source_reference,
        JSON.stringify(intent.source_payload),
        tag,
      ],
    );
  }

  for (const batch of bundle.batchRuns) {
    await client.query(
      `
      INSERT INTO batch_runs (
        id, batch_code, meal_date, meal_type, hostel_block, slot_time,
        captain_user_id, status, delivery_fee_paise, estimated_savings_paise,
        notes, dataset_tag
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (batch_code) DO UPDATE SET
        meal_date = EXCLUDED.meal_date,
        meal_type = EXCLUDED.meal_type,
        hostel_block = EXCLUDED.hostel_block,
        slot_time = EXCLUDED.slot_time,
        captain_user_id = EXCLUDED.captain_user_id,
        status = EXCLUDED.status,
        delivery_fee_paise = EXCLUDED.delivery_fee_paise,
        estimated_savings_paise = EXCLUDED.estimated_savings_paise,
        notes = EXCLUDED.notes
      WHERE batch_runs.dataset_tag = $12
      `,
      [
        batch.id,
        batch.batch_code,
        batch.meal_date,
        batch.meal_type,
        batch.hostel_block,
        batch.slot_time,
        batch.captain_user_id,
        batch.status,
        batch.delivery_fee_paise,
        batch.estimated_savings_paise,
        batch.notes,
        tag,
      ],
    );
  }

  for (const member of bundle.batchMembers) {
    await client.query(
      `
      INSERT INTO batch_members (
        id, batch_id, user_id, skip_pact_id, food_intent_id,
        status, otp_hash, otp_expires_at, verified_at
      )
      SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9
      WHERE EXISTS (
        SELECT 1 FROM batch_runs b WHERE b.id = $2 AND b.dataset_tag = $10
      )
      ON CONFLICT (batch_id, user_id) DO UPDATE SET
        skip_pact_id = EXCLUDED.skip_pact_id,
        food_intent_id = EXCLUDED.food_intent_id,
        status = EXCLUDED.status,
        otp_hash = EXCLUDED.otp_hash,
        otp_expires_at = EXCLUDED.otp_expires_at,
        verified_at = EXCLUDED.verified_at
      `,
      [
        member.id,
        member.batch_id,
        member.user_id,
        member.skip_pact_id,
        member.food_intent_id,
        member.status,
        member.otp_hash,
        member.otp_expires_at,
        member.verified_at,
        tag,
      ],
    );
  }

  for (const log of bundle.mcpCallLogs) {
    await client.query(
      `
      INSERT INTO mcp_call_logs (
        id, user_id, skip_pact_id, batch_id, tool_name, data_source,
        status, latency_ms, request_summary, response_summary,
        error_code, dataset_tag
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12)
      ON CONFLICT (id) DO NOTHING
      `,
      [
        log.id,
        log.user_id,
        log.skip_pact_id,
        log.batch_id,
        log.tool_name,
        log.data_source,
        log.status,
        log.latency_ms,
        JSON.stringify(log.request_summary),
        JSON.stringify(log.response_summary),
        log.error_code,
        tag,
      ],
    );
  }

  return queryDemoCounts(client, tag);
}

export async function queryDemoCounts(
  client: PoolClient,
  tag: string,
): Promise<DemoSeedSummary> {
  const result = await client.query<{
    demo_profiles: string;
    mess_menus: string;
    mess_menu_items: string;
    mess_pulse_ratings: string;
    skip_pacts: string;
    food_intents: string;
    batch_runs: string;
    batch_members: string;
    mcp_call_logs: string;
  }>(
    `
    SELECT
      (SELECT COUNT(*) FROM demo_profiles WHERE dataset_tag = $1) AS demo_profiles,
      (SELECT COUNT(*) FROM mess_menus WHERE dataset_tag = $1) AS mess_menus,
      (SELECT COUNT(*) FROM mess_menu_items i JOIN mess_menus m ON m.id = i.menu_id WHERE m.dataset_tag = $1) AS mess_menu_items,
      (SELECT COUNT(*) FROM mess_pulse_ratings WHERE dataset_tag = $1) AS mess_pulse_ratings,
      (SELECT COUNT(*) FROM skip_pacts WHERE dataset_tag = $1) AS skip_pacts,
      (SELECT COUNT(*) FROM food_intents WHERE dataset_tag = $1) AS food_intents,
      (SELECT COUNT(*) FROM batch_runs WHERE dataset_tag = $1) AS batch_runs,
      (SELECT COUNT(*) FROM batch_members bm JOIN batch_runs b ON b.id = bm.batch_id WHERE b.dataset_tag = $1) AS batch_members,
      (SELECT COUNT(*) FROM mcp_call_logs WHERE dataset_tag = $1) AS mcp_call_logs
    `,
    [tag],
  );
  const row = result.rows[0];
  return {
    dataset_tag: tag,
    demo_profiles: Number(row?.demo_profiles ?? 0),
    mess_menus: Number(row?.mess_menus ?? 0),
    mess_menu_items: Number(row?.mess_menu_items ?? 0),
    mess_pulse_ratings: Number(row?.mess_pulse_ratings ?? 0),
    skip_pacts: Number(row?.skip_pacts ?? 0),
    food_intents: Number(row?.food_intents ?? 0),
    batch_runs: Number(row?.batch_runs ?? 0),
    batch_members: Number(row?.batch_members ?? 0),
    mcp_call_logs: Number(row?.mcp_call_logs ?? 0),
  };
}

async function run(): Promise<void> {
  loadLocalEnv();

  const pool = new Pool(buildPoolConfig());
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const summary = await seedDemoData(client);
    await client.query("COMMIT");

    console.log(`Demo seed completed (${summary.dataset_tag}):`);
    console.log(`  demo_profiles:      ${summary.demo_profiles}`);
    console.log(`  mess_menus:         ${summary.mess_menus}`);
    console.log(`  mess_menu_items:    ${summary.mess_menu_items}`);
    console.log(`  mess_pulse_ratings: ${summary.mess_pulse_ratings}`);
    console.log(`  skip_pacts:         ${summary.skip_pacts}`);
    console.log(`  food_intents:       ${summary.food_intents}`);
    console.log(`  batch_runs:         ${summary.batch_runs}`);
    console.log(`  batch_members:      ${summary.batch_members}`);
    console.log(`  mcp_call_logs:      ${summary.mcp_call_logs}`);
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
    if (err instanceof DatabaseConfigError) {
      console.error(`Seed failed: ${err.message}`);
    } else if (err instanceof Error) {
      console.error(`Seed failed: ${err.message}`);
    } else {
      console.error("Seed failed due to an unexpected error.");
    }
    process.exit(1);
  });
}
