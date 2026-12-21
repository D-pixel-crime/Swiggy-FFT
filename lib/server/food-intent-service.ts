import type { QueryResultRow } from "pg";
import {
  APP_DATASET_TAG,
  DELIVERY_SLOTS,
  FOOD_GROUPING_RULE_DESCRIPTION,
  buildGroupSlotProposal,
  formatPricePaiseToInr,
  normalizePgDate,
  type BatchMemberStatus,
  type BatchStatus,
  type DataSource,
  type DeliverySlot,
  type FoodIntentDTO,
  type FoodProvider,
  type GroupBatchSummary,
  type GroupCoordinationItemInput,
  type GroupCoordinationSummary,
  type HostelBlock,
  type MenuItem,
  type Restaurant,
  type SkipPactStatus,
} from "@/lib/domain";
import type { UpsertFoodIntentInput } from "@/lib/validators/food-intent";
import {
  getSkipPactViewFromClient,
  hasPublishedDinnerMenuForDate,
  NoPublishedDinnerMenuError,
  upsertSkipPactInTransaction,
  type QueryableClient,
  type SkipPactViewDTO,
} from "./skip-pact-service";

export interface ValidatedFoodSelection {
  restaurant: Restaurant;
  item: MenuItem;
  dataSource: DataSource;
  providerId: string;
  isDemoData: boolean;
}

export interface FoodPlanViewDTO {
  mealDate: string;
  mealType: "dinner";
  hasPublishedDinnerMenu: boolean;
  intent: FoodIntentDTO | null;
  activeSkipPactSlot: DeliverySlot | null;
  activeSkipPactStatus: SkipPactStatus | null;
  groupSummary: GroupCoordinationSummary | null;
}

export class FoodItemUnavailableError extends Error {
  constructor(restaurantName: string, itemName: string) {
    super(
      `"${itemName}" from ${restaurantName} is currently marked unavailable in the demo fixture and cannot be selected.`,
    );
    this.name = "FoodItemUnavailableError";
  }
}

export class FoodIntentBatchedError extends Error {
  constructor(action: "modify" | "cancel" = "modify") {
    const verb = action === "cancel" ? "removed" : "modified";
    super(
      `This food intent is linked to an existing demo batch record and cannot be ${verb}.`,
    );
    this.name = "FoodIntentBatchedError";
  }
}

export class FoodIntentNotFoundError extends Error {
  constructor(mealDate: string) {
    super(`No saved food intent found for ${mealDate} dinner.`);
    this.name = "FoodIntentNotFoundError";
  }
}

export class FoodIntentSlotRequiredError extends Error {
  constructor(mealDate: string) {
    super(
      `Choose a delivery slot (7:45 PM or 8:30 PM) to save a food intent for ${mealDate} dinner.`,
    );
    this.name = "FoodIntentSlotRequiredError";
  }
}

interface FoodIntentRow extends QueryResultRow {
  id: string;
  skip_pact_id: string;
  skip_pact_status: SkipPactStatus;
  meal_date: string | Date;
  meal_type: "dinner";
  slot_time: DeliverySlot;
  hostel_block: HostelBlock;
  data_source: DataSource;
  swiggy_restaurant_id: string | null;
  restaurant_name: string;
  swiggy_item_id: string | null;
  item_name: string;
  quantity: number;
  unit_price_paise: number | null;
  currency: "INR";
  source_reference: string | null;
  has_batch_member_reference: boolean;
  linked_batch_member_status: BatchMemberStatus | null;
  linked_batch_status: BatchStatus | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface FoodIntentUpsertRow extends QueryResultRow {
  id: string;
  inserted: boolean;
}

interface GroupIntentRow extends QueryResultRow {
  hostel_block: HostelBlock;
  slot_time: DeliverySlot;
  skip_pact_status: Exclude<SkipPactStatus, "cancelled">;
  is_current_student: boolean;
  swiggy_restaurant_id: string | null;
  restaurant_name: string;
  swiggy_item_id: string | null;
  item_name: string;
  quantity: number;
  unit_price_paise: number | null;
  linked_batch_status: BatchStatus | null;
}

interface BatchSummaryRow extends QueryResultRow {
  slot_time: DeliverySlot;
  batch_code: string;
  status: BatchStatus;
  member_count: string;
  includes_current_student: boolean;
}

function toIsoString(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapFoodIntentRow(row: FoodIntentRow): FoodIntentDTO {
  const unitPricePaise = row.unit_price_paise;
  const lineTotalPaise =
    unitPricePaise !== null ? unitPricePaise * row.quantity : null;

  return {
    id: row.id,
    skipPactId: row.skip_pact_id,
    skipPactStatus: row.skip_pact_status,
    mealDate: normalizePgDate(row.meal_date),
    mealType: "dinner",
    slotTime: row.slot_time,
    hostelBlock: row.hostel_block,
    dataSource: row.data_source,
    restaurantId: row.swiggy_restaurant_id,
    restaurantName: row.restaurant_name,
    itemId: row.swiggy_item_id,
    itemName: row.item_name,
    quantity: row.quantity,
    unitPricePaise,
    unitPriceLabel:
      unitPricePaise !== null ? formatPricePaiseToInr(unitPricePaise) : null,
    lineTotalPaise,
    lineTotalLabel:
      lineTotalPaise !== null ? formatPricePaiseToInr(lineTotalPaise) : null,
    currency: row.currency,
    sourceReference: row.source_reference,
    hasBatchMemberReference: row.has_batch_member_reference,
    isLockedInBatch:
      row.skip_pact_status === "batched" || row.has_batch_member_reference,
    linkedBatchMemberStatus: row.linked_batch_member_status,
    linkedBatchStatus: row.linked_batch_status,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

/**
 * Validates restaurantId and itemId strictly against the configured FoodProvider
 * (DemoFoodProvider in this prototype). Rejects missing restaurants, missing items,
 * mismatched restaurant/item pairs, and unavailable items.
 */
export async function validateFoodSelectionWithProvider(
  provider: FoodProvider,
  input: {
    restaurantId: string;
    itemId: string;
  },
): Promise<ValidatedFoodSelection> {
  const restaurant = await provider.getRestaurantById(input.restaurantId);
  const item = await provider.getMenuItem({
    restaurantId: restaurant.id,
    itemId: input.itemId,
  });

  if (!item.isAvailable) {
    throw new FoodItemUnavailableError(restaurant.name, item.name);
  }

  return {
    restaurant,
    item,
    dataSource: provider.dataSource,
    providerId: provider.providerId,
    isDemoData: provider.isDemoData,
  };
}

export async function getStudentFoodIntentFromClient(
  client: QueryableClient,
  input: {
    studentUserId: string;
    mealDate: string;
  },
): Promise<FoodIntentDTO | null> {
  const result = await client.query<FoodIntentRow>(
    `
    SELECT
      fi.id,
      fi.skip_pact_id,
      sp.status AS skip_pact_status,
      sp.meal_date,
      sp.meal_type,
      sp.slot_time,
      sp.hostel_block,
      fi.data_source,
      fi.swiggy_restaurant_id,
      fi.restaurant_name,
      fi.swiggy_item_id,
      fi.item_name,
      fi.quantity,
      fi.unit_price_paise,
      fi.currency,
      fi.source_reference,
      EXISTS (
        SELECT 1
        FROM batch_members bm_ref
        WHERE bm_ref.food_intent_id = fi.id
      ) AS has_batch_member_reference,
      bm_batch.member_status AS linked_batch_member_status,
      bm_batch.batch_status AS linked_batch_status,
      fi.created_at,
      fi.updated_at
    FROM food_intents fi
    JOIN skip_pacts sp ON sp.id = fi.skip_pact_id
    LEFT JOIN LATERAL (
      SELECT
        bm.status AS member_status,
        br.status AS batch_status
      FROM batch_members bm
      JOIN batch_runs br ON br.id = bm.batch_id
      WHERE bm.food_intent_id = fi.id
      ORDER BY
        (bm.status <> 'cancelled' AND br.status <> 'cancelled') DESC,
        (bm.status <> 'cancelled') DESC,
        br.updated_at DESC
      LIMIT 1
    ) bm_batch ON TRUE
    WHERE sp.user_id = $1
      AND sp.meal_date = $2
      AND sp.meal_type = 'dinner'
    LIMIT 1
    `,
    [input.studentUserId, input.mealDate],
  );

  const row = result.rows[0];
  return row ? mapFoodIntentRow(row) : null;
}

/**
 * Loads anonymized, block-scoped group food coordination data from PostgreSQL.
 * Strictly avoids selecting private student columns (profile_code, display_name,
 * room_label, otp_hash, otp_expires_at, verified_at, skip_pact reason, or source_payload).
 */
export async function getGroupCoordinationSummaryFromClient(
  client: QueryableClient,
  input: {
    studentUserId: string;
    hostelBlock: HostelBlock;
    mealDate: string;
  },
): Promise<GroupCoordinationSummary> {
  const intentsResult = await client.query<GroupIntentRow>(
    `
    SELECT
      sp.hostel_block,
      sp.slot_time,
      sp.status AS skip_pact_status,
      (sp.user_id = $3) AS is_current_student,
      fi.swiggy_restaurant_id,
      fi.restaurant_name,
      fi.swiggy_item_id,
      fi.item_name,
      fi.quantity,
      fi.unit_price_paise,
      bm_batch.status AS linked_batch_status
    FROM food_intents fi
    JOIN skip_pacts sp ON sp.id = fi.skip_pact_id
    LEFT JOIN LATERAL (
      SELECT br.status
      FROM batch_members bm
      JOIN batch_runs br ON br.id = bm.batch_id
      WHERE bm.food_intent_id = fi.id
        AND bm.status <> 'cancelled'
        AND br.status <> 'cancelled'
      ORDER BY br.updated_at DESC
      LIMIT 1
    ) bm_batch ON TRUE
    WHERE sp.meal_date = $1
      AND sp.meal_type = 'dinner'
      AND sp.hostel_block = $2
      AND sp.status IN ('active', 'batched')
    `,
    [input.mealDate, input.hostelBlock, input.studentUserId],
  );

  const batchesResult = await client.query<BatchSummaryRow>(
    `
    SELECT DISTINCT ON (br.slot_time)
      br.slot_time,
      br.batch_code,
      br.status,
      COUNT(bm.id) FILTER (WHERE bm.status <> 'cancelled')::text AS member_count,
      COALESCE(BOOL_OR(bm.user_id = $3 AND bm.status <> 'cancelled'), FALSE) AS includes_current_student
    FROM batch_runs br
    LEFT JOIN batch_members bm ON bm.batch_id = br.id
    WHERE br.meal_date = $1
      AND br.meal_type = 'dinner'
      AND br.hostel_block = $2
      AND br.status <> 'cancelled'
    GROUP BY br.id, br.slot_time, br.batch_code, br.status, br.updated_at
    ORDER BY br.slot_time ASC, br.updated_at DESC
    `,
    [input.mealDate, input.hostelBlock, input.studentUserId],
  );

  const intents: GroupCoordinationItemInput[] = intentsResult.rows.map((row) => ({
    hostelBlock: row.hostel_block,
    slotTime: row.slot_time,
    skipPactStatus: row.skip_pact_status,
    isCurrentStudent: row.is_current_student,
    restaurantId: row.swiggy_restaurant_id,
    restaurantName: row.restaurant_name,
    itemId: row.swiggy_item_id,
    itemName: row.item_name,
    quantity: row.quantity,
    unitPricePaise: row.unit_price_paise,
    linkedBatchStatus: row.linked_batch_status,
  }));

  const batchBySlot = new Map<DeliverySlot, GroupBatchSummary>();
  for (const row of batchesResult.rows) {
    batchBySlot.set(row.slot_time, {
      batchCode: row.batch_code,
      status: row.status,
      memberCount: Number(row.member_count),
      includesCurrentStudent: row.includes_current_student,
    });
  }

  const slots = DELIVERY_SLOTS.map((slotTime) =>
    buildGroupSlotProposal({
      hostelBlock: input.hostelBlock,
      slotTime,
      intents,
      existingBatch: batchBySlot.get(slotTime) ?? null,
    }),
  );

  const totalCompatibleStudents = slots.reduce(
    (sum, slot) => sum + slot.totalStudents,
    0,
  );

  return {
    mealDate: input.mealDate,
    mealType: "dinner",
    hostelBlock: input.hostelBlock,
    groupingRule: FOOD_GROUPING_RULE_DESCRIPTION,
    totalCompatibleStudents,
    slots,
  };
}

export async function getFoodPlanViewFromClient(
  client: QueryableClient,
  input: {
    student: { id: string; hostelBlock: HostelBlock } | null;
    mealDate: string;
  },
): Promise<FoodPlanViewDTO> {
  const hasPublishedDinnerMenu = await hasPublishedDinnerMenuForDate(
    client,
    input.mealDate,
  );

  if (!input.student) {
    return {
      mealDate: input.mealDate,
      mealType: "dinner",
      hasPublishedDinnerMenu,
      intent: null,
      activeSkipPactSlot: null,
      activeSkipPactStatus: null,
      groupSummary: null,
    };
  }

  const pactRowResult = await client.query<{
    slot_time: DeliverySlot;
    status: SkipPactStatus;
  }>(
    `
    SELECT slot_time, status
    FROM skip_pacts
    WHERE user_id = $1
      AND meal_date = $2
      AND meal_type = 'dinner'
    LIMIT 1
    `,
    [input.student.id, input.mealDate],
  );
  const intent = await getStudentFoodIntentFromClient(client, {
    studentUserId: input.student.id,
    mealDate: input.mealDate,
  });
  const groupSummary = await getGroupCoordinationSummaryFromClient(client, {
    studentUserId: input.student.id,
    hostelBlock: input.student.hostelBlock,
    mealDate: input.mealDate,
  });

  const pactRow = pactRowResult.rows[0];

  return {
    mealDate: input.mealDate,
    mealType: "dinner",
    hasPublishedDinnerMenu,
    intent,
    activeSkipPactSlot: pactRow?.slot_time ?? null,
    activeSkipPactStatus: pactRow?.status ?? null,
    groupSummary,
  };
}

export interface UpsertFoodIntentResult {
  action: "created" | "updated";
  intent: FoodIntentDTO;
  foodPlan: FoodPlanViewDTO;
  skipPact: SkipPactViewDTO;
  skipPactAction: "created" | "updated" | "reactivated" | "unchanged";
}

/**
 * Atomically creates or updates the active student's food intent for a dinner
 * date inside the caller's PostgreSQL transaction.
 *
 * Security & correctness invariants:
 * - Restaurant/item IDs, names, prices, and data_source come from ValidatedFoodSelection
 *   (validated against DemoFoodProvider before starting the transaction).
 * - Identity (user_id) and hostel_block come strictly from server-resolved student.
 * - Acquires FOR UPDATE lock on the student's skip_pacts row when present.
 * - Rejects edits when the Skip Pact is 'batched' or referenced by batch_members.
 * - Creates/reactivates a Skip Pact atomically via upsertSkipPactInTransaction when
 *   missing or cancelled (requires slotTime) so Skip Pact invariants stay intact.
 * - Upserts food_intents via ON CONFLICT (skip_pact_id) to prevent duplicates.
 * - Always writes dataset_tag = APP_DATASET_TAG ('app') and currency = 'INR'.
 */
export async function upsertFoodIntentInTransaction(
  client: QueryableClient,
  student: {
    id: string;
    hostelBlock: HostelBlock;
  },
  input: UpsertFoodIntentInput,
  selection: ValidatedFoodSelection,
): Promise<UpsertFoodIntentResult> {
  const hasDinner = await hasPublishedDinnerMenuForDate(client, input.mealDate);
  if (!hasDinner) {
    throw new NoPublishedDinnerMenuError(input.mealDate);
  }

  const lockedPactResult = await client.query<{
    id: string;
    slot_time: DeliverySlot;
    status: SkipPactStatus;
    reason: string | null;
  }>(
    `
    SELECT id, slot_time, status, reason
    FROM skip_pacts
    WHERE user_id = $1
      AND meal_date = $2
      AND meal_type = 'dinner'
    FOR UPDATE
    `,
    [student.id, input.mealDate],
  );

  const existingPact = lockedPactResult.rows[0];
  let skipPactId: string;
  let skipPactAction: "created" | "updated" | "reactivated" | "unchanged";

  if (!existingPact || existingPact.status === "cancelled") {
    if (!input.slotTime) {
      throw new FoodIntentSlotRequiredError(input.mealDate);
    }

    const pactResult = await upsertSkipPactInTransaction(client, student, {
      mealDate: input.mealDate,
      mealType: "dinner",
      slotTime: input.slotTime,
      reason: existingPact?.reason ?? null,
    });
    skipPactId = pactResult.pact.id;
    skipPactAction = pactResult.action;
  } else if (existingPact.status === "batched") {
    throw new FoodIntentBatchedError("modify");
  } else {
    // Active Skip Pact exists; update its slot only if caller explicitly chose a different one.
    if (input.slotTime && input.slotTime !== existingPact.slot_time) {
      const pactResult = await upsertSkipPactInTransaction(client, student, {
        mealDate: input.mealDate,
        mealType: "dinner",
        slotTime: input.slotTime,
        reason: existingPact.reason,
      });
      skipPactId = pactResult.pact.id;
      skipPactAction = pactResult.action;
    } else {
      skipPactId = existingPact.id;
      skipPactAction = "unchanged";
    }
  }

  // Defense-in-depth: never mutate a food_intents row referenced by batch_members.
  const memberCheck = await client.query<{ exists_flag: number }>(
    `
    SELECT 1 AS exists_flag
    FROM batch_members
    WHERE skip_pact_id = $1
      AND food_intent_id IS NOT NULL
    LIMIT 1
    `,
    [skipPactId],
  );
  if (memberCheck.rows.length > 0) {
    throw new FoodIntentBatchedError("modify");
  }

  const sourceReference = `${selection.providerId}:${selection.restaurant.id}:${selection.item.id}`;
  const sourcePayload = {
    fixture: selection.isDemoData,
    providerId: selection.providerId,
    dietary: selection.item.dietary,
  };

  const upsertResult = await client.query<FoodIntentUpsertRow>(
    `
    INSERT INTO food_intents (
      skip_pact_id,
      data_source,
      swiggy_restaurant_id,
      restaurant_name,
      swiggy_item_id,
      item_name,
      quantity,
      unit_price_paise,
      currency,
      source_reference,
      source_payload,
      dataset_tag
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'INR', $9, $10::jsonb, $11)
    ON CONFLICT (skip_pact_id)
    DO UPDATE SET
      data_source = EXCLUDED.data_source,
      swiggy_restaurant_id = EXCLUDED.swiggy_restaurant_id,
      restaurant_name = EXCLUDED.restaurant_name,
      swiggy_item_id = EXCLUDED.swiggy_item_id,
      item_name = EXCLUDED.item_name,
      quantity = EXCLUDED.quantity,
      unit_price_paise = EXCLUDED.unit_price_paise,
      currency = 'INR',
      source_reference = EXCLUDED.source_reference,
      source_payload = EXCLUDED.source_payload,
      dataset_tag = EXCLUDED.dataset_tag,
      updated_at = NOW()
    RETURNING id, (xmax = 0) AS inserted
    `,
    [
      skipPactId,
      selection.dataSource,
      selection.restaurant.id,
      selection.restaurant.name,
      selection.item.id,
      selection.item.name,
      input.quantity,
      selection.item.pricePaise,
      sourceReference,
      JSON.stringify(sourcePayload),
      APP_DATASET_TAG,
    ],
  );

  const upsertedRow = upsertResult.rows[0];
  if (!upsertedRow) {
    throw new Error("Food intent upsert did not return a row.");
  }

  const intent = await getStudentFoodIntentFromClient(client, {
    studentUserId: student.id,
    mealDate: input.mealDate,
  });
  const foodPlan = await getFoodPlanViewFromClient(client, {
    student,
    mealDate: input.mealDate,
  });
  const skipPact = await getSkipPactViewFromClient(client, {
    studentUserId: student.id,
    mealDate: input.mealDate,
  });

  if (!intent) {
    throw new Error("Failed to reload saved food intent.");
  }

  return {
    action: upsertedRow.inserted ? "created" : "updated",
    intent,
    foodPlan,
    skipPact,
    skipPactAction,
  };
}

export interface CancelFoodIntentResult {
  action: "cancelled";
  deletedIntentId: string;
  foodPlan: FoodPlanViewDTO;
}

/**
 * Deletes the active student's food_intents row for the given dinner date while
 * leaving the linked Skip Pact intact. Rejects batched commitments or rows
 * referenced by batch_members (HTTP 409).
 */
export async function cancelFoodIntentInTransaction(
  client: QueryableClient,
  student: {
    id: string;
    hostelBlock: HostelBlock;
  },
  input: {
    mealDate: string;
  },
): Promise<CancelFoodIntentResult> {
  const lockedPactResult = await client.query<{
    id: string;
    status: SkipPactStatus;
  }>(
    `
    SELECT id, status
    FROM skip_pacts
    WHERE user_id = $1
      AND meal_date = $2
      AND meal_type = 'dinner'
    FOR UPDATE
    `,
    [student.id, input.mealDate],
  );

  const existingPact = lockedPactResult.rows[0];
  if (!existingPact) {
    throw new FoodIntentNotFoundError(input.mealDate);
  }

  if (existingPact.status === "batched") {
    throw new FoodIntentBatchedError("cancel");
  }

  const lockedIntentResult = await client.query<{ id: string }>(
    `
    SELECT id
    FROM food_intents
    WHERE skip_pact_id = $1
    FOR UPDATE
    `,
    [existingPact.id],
  );

  const existingIntent = lockedIntentResult.rows[0];
  if (!existingIntent) {
    throw new FoodIntentNotFoundError(input.mealDate);
  }

  const memberCheck = await client.query<{ exists_flag: number }>(
    `
    SELECT 1 AS exists_flag
    FROM batch_members
    WHERE food_intent_id = $1
    LIMIT 1
    `,
    [existingIntent.id],
  );
  if (memberCheck.rows.length > 0) {
    throw new FoodIntentBatchedError("cancel");
  }

  await client.query(
    `
    DELETE FROM food_intents
    WHERE id = $1
      AND skip_pact_id = $2
    `,
    [existingIntent.id, existingPact.id],
  );

  const foodPlan = await getFoodPlanViewFromClient(client, {
    student,
    mealDate: input.mealDate,
  });

  return {
    action: "cancelled",
    deletedIntentId: existingIntent.id,
    foodPlan,
  };
}
