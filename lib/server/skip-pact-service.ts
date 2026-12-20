import type { PoolClient, QueryResultRow } from "pg";
import {
  APP_DATASET_TAG,
  DELIVERY_SLOTS,
  HOSTEL_BLOCKS,
  normalizePgDate,
  type DeliverySlot,
  type HostelBlock,
  type SkipPactStatus,
} from "@/lib/domain";
import type { UpsertSkipPactInput } from "@/lib/validators/skip-pact";

export type QueryableClient = Pick<PoolClient, "query">;

export interface SkipPactDTO {
  id: string;
  mealDate: string;
  mealType: "dinner";
  slotTime: DeliverySlot;
  hostelBlock: HostelBlock;
  status: SkipPactStatus;
  reason: string | null;
  cancelledAt: string | null;
  datasetTag: string;
  createdAt: string;
  updatedAt: string;
}

export interface HostelSlotCommitmentDTO {
  hostelBlock: HostelBlock;
  slotTime: DeliverySlot;
  activeCount: number;
  batchedCount: number;
  totalCount: number;
}

export interface HostelCommitmentSummaryDTO {
  mealDate: string;
  mealType: "dinner";
  totalCommitted: number;
  slots: HostelSlotCommitmentDTO[];
}

export interface SkipPactViewDTO {
  mealDate: string;
  mealType: "dinner";
  hasPublishedDinnerMenu: boolean;
  pact: SkipPactDTO | null;
  commitmentSummary: HostelCommitmentSummaryDTO;
}

export class NoPublishedDinnerMenuError extends Error {
  constructor(mealDate: string) {
    super(
      `No published dinner menu exists for ${mealDate}. Choose a dinner date from the active weekly menu.`,
    );
    this.name = "NoPublishedDinnerMenuError";
  }
}

export class SkipPactBatchedError extends Error {
  constructor(action: "modify" | "cancel" = "modify") {
    const verb = action === "cancel" ? "cancelled" : "modified";
    super(
      `This Skip Pact has already been batched and cannot be ${verb}. Batched commitments are locked.`,
    );
    this.name = "SkipPactBatchedError";
  }
}

export class SkipPactNotFoundError extends Error {
  constructor(mealDate: string) {
    super(`No Skip Pact found for ${mealDate} dinner to cancel.`);
    this.name = "SkipPactNotFoundError";
  }
}

interface SkipPactRow extends QueryResultRow {
  id: string;
  meal_date: string | Date;
  meal_type: "dinner";
  slot_time: DeliverySlot;
  hostel_block: HostelBlock;
  status: SkipPactStatus;
  reason: string | null;
  cancelled_at: string | Date | null;
  dataset_tag: string;
  created_at: string | Date;
  updated_at: string | Date;
}

interface SkipPactUpsertRow extends SkipPactRow {
  inserted: boolean;
}

interface CommitmentRow extends QueryResultRow {
  hostel_block: HostelBlock;
  slot_time: DeliverySlot;
  active_count: string;
  batched_count: string;
  total_count: string;
}

function toIsoString(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapSkipPactRow(row: SkipPactRow): SkipPactDTO {
  return {
    id: row.id,
    mealDate: normalizePgDate(row.meal_date),
    mealType: "dinner",
    slotTime: row.slot_time,
    hostelBlock: row.hostel_block,
    status: row.status,
    reason: row.reason,
    cancelledAt: row.cancelled_at ? toIsoString(row.cancelled_at) : null,
    datasetTag: row.dataset_tag,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function normalizeReason(reason: string | null | undefined): string | null {
  if (!reason) {
    return null;
  }
  const trimmed = reason.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Returns sorted dinner dates present in the currently active published weekly menu.
 * Ensures Skip Pact only exposes dates backed by a published dinner menu.
 */
export async function listAvailableDinnerDatesFromClient(
  client: QueryableClient,
): Promise<string[]> {
  const activeMenuResult = await client.query<{ id: string }>(
    `
    SELECT m.id
    FROM mess_menus m
    WHERE m.status = 'published'
    ORDER BY
      (m.hostel_block IS NULL) DESC,
      m.updated_at DESC,
      m.week_start_date DESC
    LIMIT 1
    `,
  );

  const menuId = activeMenuResult.rows[0]?.id;
  if (!menuId) {
    return [];
  }

  const datesResult = await client.query<{ meal_date: string | Date }>(
    `
    SELECT DISTINCT i.meal_date
    FROM mess_menu_items i
    WHERE i.menu_id = $1
      AND i.meal_type = 'dinner'
    ORDER BY i.meal_date ASC
    `,
    [menuId],
  );

  return datesResult.rows.map((row) => normalizePgDate(row.meal_date));
}

export async function hasPublishedDinnerMenuForDate(
  client: QueryableClient,
  mealDate: string,
): Promise<boolean> {
  const result = await client.query<{ exists_flag: number }>(
    `
    SELECT 1 AS exists_flag
    FROM mess_menu_items i
    JOIN mess_menus m ON m.id = i.menu_id
    WHERE m.status = 'published'
      AND i.meal_date = $1
      AND i.meal_type = 'dinner'
    LIMIT 1
    `,
    [mealDate],
  );
  return result.rows.length > 0;
}

/**
 * Fetches the active student's dinner Skip Pact for the specified meal date,
 * or null when no pact exists.
 */
export async function getStudentSkipPactFromClient(
  client: QueryableClient,
  input: {
    studentUserId: string;
    mealDate: string;
  },
): Promise<SkipPactDTO | null> {
  const result = await client.query<SkipPactRow>(
    `
    SELECT
      id, meal_date, meal_type, slot_time, hostel_block,
      status, reason, cancelled_at, dataset_tag, created_at, updated_at
    FROM skip_pacts
    WHERE user_id = $1
      AND meal_date = $2
      AND meal_type = 'dinner'
    LIMIT 1
    `,
    [input.studentUserId, input.mealDate],
  );

  const row = result.rows[0];
  return row ? mapSkipPactRow(row) : null;
}

/**
 * Computes PostgreSQL-backed hostel commitment counts by block (A, B, C) and
 * slot (19:45, 20:30) for the selected dinner date. Includes active and batched
 * commitments and excludes cancelled pacts.
 */
export async function getHostelCommitmentSummaryFromClient(
  client: QueryableClient,
  mealDate: string,
): Promise<HostelCommitmentSummaryDTO> {
  const result = await client.query<CommitmentRow>(
    `
    SELECT
      hostel_block,
      slot_time,
      COUNT(*) FILTER (WHERE status = 'active')::text AS active_count,
      COUNT(*) FILTER (WHERE status = 'batched')::text AS batched_count,
      COUNT(*)::text AS total_count
    FROM skip_pacts
    WHERE meal_date = $1
      AND meal_type = 'dinner'
      AND status IN ('active', 'batched')
    GROUP BY hostel_block, slot_time
    ORDER BY hostel_block ASC, slot_time ASC
    `,
    [mealDate],
  );

  const countMap = new Map<
    string,
    { activeCount: number; batchedCount: number; totalCount: number }
  >();
  for (const row of result.rows) {
    countMap.set(`${row.hostel_block}:${row.slot_time}`, {
      activeCount: Number(row.active_count),
      batchedCount: Number(row.batched_count),
      totalCount: Number(row.total_count),
    });
  }

  const slots: HostelSlotCommitmentDTO[] = [];
  let totalCommitted = 0;

  for (const hostelBlock of HOSTEL_BLOCKS) {
    for (const slotTime of DELIVERY_SLOTS) {
      const counts = countMap.get(`${hostelBlock}:${slotTime}`) ?? {
        activeCount: 0,
        batchedCount: 0,
        totalCount: 0,
      };
      totalCommitted += counts.totalCount;
      slots.push({
        hostelBlock,
        slotTime,
        activeCount: counts.activeCount,
        batchedCount: counts.batchedCount,
        totalCount: counts.totalCount,
      });
    }
  }

  return {
    mealDate,
    mealType: "dinner",
    totalCommitted,
    slots,
  };
}

export async function getSkipPactViewFromClient(
  client: QueryableClient,
  input: {
    studentUserId: string | null;
    mealDate: string;
  },
): Promise<SkipPactViewDTO> {
  const hasPublishedDinnerMenu = await hasPublishedDinnerMenuForDate(
    client,
    input.mealDate,
  );
  const pact = input.studentUserId
    ? await getStudentSkipPactFromClient(client, {
        studentUserId: input.studentUserId,
        mealDate: input.mealDate,
      })
    : null;
  const commitmentSummary = await getHostelCommitmentSummaryFromClient(
    client,
    input.mealDate,
  );

  return {
    mealDate: input.mealDate,
    mealType: "dinner",
    hasPublishedDinnerMenu,
    pact,
    commitmentSummary,
  };
}

export interface UpsertSkipPactResult {
  action: "created" | "updated" | "reactivated";
  pact: SkipPactDTO;
  view: SkipPactViewDTO;
}

/**
 * Creates, updates, or reactivates a dinner Skip Pact for the authenticated demo
 * student inside the caller's PostgreSQL transaction.
 *
 * Concurrency & batched protection:
 * - Acquires a FOR UPDATE row lock when a pact already exists.
 * - Refuses to modify batched pacts (throws SkipPactBatchedError -> HTTP 409).
 * - Uses INSERT ... ON CONFLICT (user_id, meal_date, meal_type) DO UPDATE ...
 *   WHERE skip_pacts.status <> 'batched' so concurrent first-time requests
 *   serialize cleanly without duplicates and never overwrite a batched row.
 * - Preserves the existing pact UUID on updates and reactivations.
 * - Always writes dataset_tag = APP_DATASET_TAG ('app') and cancelled_at = NULL.
 */
export async function upsertSkipPactInTransaction(
  client: QueryableClient,
  student: {
    id: string;
    hostelBlock: HostelBlock;
  },
  input: UpsertSkipPactInput,
): Promise<UpsertSkipPactResult> {
  const hasDinner = await hasPublishedDinnerMenuForDate(client, input.mealDate);
  if (!hasDinner) {
    throw new NoPublishedDinnerMenuError(input.mealDate);
  }

  const normalizedReason = normalizeReason(input.reason);

  const lockedResult = await client.query<{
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

  const existing = lockedResult.rows[0];
  let action: "created" | "updated" | "reactivated";
  let savedRow: SkipPactRow | undefined;

  if (existing) {
    if (existing.status === "batched") {
      throw new SkipPactBatchedError("modify");
    }

    const updatedResult = await client.query<SkipPactRow>(
      `
      UPDATE skip_pacts
      SET
        slot_time = $2,
        hostel_block = $3,
        status = 'active',
        reason = $4,
        cancelled_at = NULL,
        dataset_tag = $5,
        updated_at = NOW()
      WHERE id = $1
        AND status IN ('active', 'cancelled')
      RETURNING
        id, meal_date, meal_type, slot_time, hostel_block,
        status, reason, cancelled_at, dataset_tag, created_at, updated_at
      `,
      [
        existing.id,
        input.slotTime,
        student.hostelBlock,
        normalizedReason,
        APP_DATASET_TAG,
      ],
    );

    savedRow = updatedResult.rows[0];
    if (!savedRow) {
      throw new SkipPactBatchedError("modify");
    }
    action = existing.status === "cancelled" ? "reactivated" : "updated";
  } else {
    const upsertResult = await client.query<SkipPactUpsertRow>(
      `
      INSERT INTO skip_pacts (
        user_id, meal_date, meal_type, slot_time, hostel_block,
        status, reason, cancelled_at, dataset_tag
      )
      VALUES ($1, $2, 'dinner', $3, $4, 'active', $5, NULL, $6)
      ON CONFLICT (user_id, meal_date, meal_type)
      DO UPDATE SET
        slot_time = EXCLUDED.slot_time,
        hostel_block = EXCLUDED.hostel_block,
        status = 'active',
        reason = EXCLUDED.reason,
        cancelled_at = NULL,
        dataset_tag = EXCLUDED.dataset_tag,
        updated_at = NOW()
      WHERE skip_pacts.status <> 'batched'
      RETURNING
        id, meal_date, meal_type, slot_time, hostel_block,
        status, reason, cancelled_at, dataset_tag, created_at, updated_at,
        (xmax = 0) AS inserted
      `,
      [
        student.id,
        input.mealDate,
        input.slotTime,
        student.hostelBlock,
        normalizedReason,
        APP_DATASET_TAG,
      ],
    );

    const row = upsertResult.rows[0];
    if (!row) {
      // A concurrent request committed a batched row on the unique key.
      throw new SkipPactBatchedError("modify");
    }
    savedRow = row;
    action = row.inserted ? "created" : "updated";
  }

  const pact = mapSkipPactRow(savedRow);
  const commitmentSummary = await getHostelCommitmentSummaryFromClient(
    client,
    input.mealDate,
  );

  return {
    action,
    pact,
    view: {
      mealDate: input.mealDate,
      mealType: "dinner",
      hasPublishedDinnerMenu: true,
      pact,
      commitmentSummary,
    },
  };
}

export interface CancelSkipPactResult {
  action: "cancelled" | "already_cancelled";
  pact: SkipPactDTO;
  view: SkipPactViewDTO;
}

/**
 * Cancels an active dinner Skip Pact in place (status = 'cancelled', cancelled_at = NOW()).
 * Idempotent if already cancelled; rejects batched pacts with SkipPactBatchedError (HTTP 409).
 */
export async function cancelSkipPactInTransaction(
  client: QueryableClient,
  student: {
    id: string;
  },
  input: {
    mealDate: string;
  },
): Promise<CancelSkipPactResult> {
  const lockedResult = await client.query<SkipPactRow>(
    `
    SELECT
      id, meal_date, meal_type, slot_time, hostel_block,
      status, reason, cancelled_at, dataset_tag, created_at, updated_at
    FROM skip_pacts
    WHERE user_id = $1
      AND meal_date = $2
      AND meal_type = 'dinner'
    FOR UPDATE
    `,
    [student.id, input.mealDate],
  );

  const existing = lockedResult.rows[0];
  if (!existing) {
    throw new SkipPactNotFoundError(input.mealDate);
  }

  if (existing.status === "batched") {
    throw new SkipPactBatchedError("cancel");
  }

  let action: "cancelled" | "already_cancelled";
  let resultRow: SkipPactRow;

  if (existing.status === "cancelled") {
    action = "already_cancelled";
    resultRow = existing;
  } else {
    const updateResult = await client.query<SkipPactRow>(
      `
      UPDATE skip_pacts
      SET
        status = 'cancelled',
        cancelled_at = NOW(),
        dataset_tag = $2,
        updated_at = NOW()
      WHERE id = $1
        AND status = 'active'
      RETURNING
        id, meal_date, meal_type, slot_time, hostel_block,
        status, reason, cancelled_at, dataset_tag, created_at, updated_at
      `,
      [existing.id, APP_DATASET_TAG],
    );

    const updated = updateResult.rows[0];
    if (!updated) {
      throw new SkipPactBatchedError("cancel");
    }
    action = "cancelled";
    resultRow = updated;
  }

  const hasPublishedDinnerMenu = await hasPublishedDinnerMenuForDate(
    client,
    input.mealDate,
  );
  const commitmentSummary = await getHostelCommitmentSummaryFromClient(
    client,
    input.mealDate,
  );

  const pact = mapSkipPactRow(resultRow);

  return {
    action,
    pact,
    view: {
      mealDate: input.mealDate,
      mealType: "dinner",
      hasPublishedDinnerMenu,
      pact,
      commitmentSummary,
    },
  };
}
