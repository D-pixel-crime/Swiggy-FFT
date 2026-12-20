import type { PoolClient, QueryResultRow } from "pg";
import {
  APP_DATASET_TAG,
  normalizePgDate,
  type DishCategory,
  type HostelBlock,
  type MealType,
  type MenuStatus,
} from "@/lib/domain";
import type { SaveMenuInput } from "@/lib/validators/menu-sync";

export interface MenuSummaryDTO {
  id: string;
  title: string;
  weekStartDate: string;
  hostelBlock: HostelBlock | null;
  status: MenuStatus;
  sourceLabel: string;
  datasetTag: string;
  uploadedByName: string | null;
  itemCount: number;
  updatedAt: string;
}

export interface MenuDishDTO {
  id: string;
  menuId: string;
  mealDate: string;
  mealType: MealType;
  dishName: string;
  category: DishCategory;
  isVeg: boolean;
  displayOrder: number;
}

export interface ActiveMenuDTO extends MenuSummaryDTO {
  dishes: MenuDishDTO[];
}

export type QueryableClient = Pick<PoolClient, "query">;

interface MenuRow extends QueryResultRow {
  id: string;
  title: string;
  week_start_date: string | Date;
  hostel_block: HostelBlock | null;
  status: MenuStatus;
  source_label: string;
  dataset_tag: string;
  uploaded_by_name: string | null;
  item_count: string;
  updated_at: string | Date;
}

interface MenuItemRow extends QueryResultRow {
  id: string;
  menu_id: string;
  meal_date: string | Date;
  meal_type: MealType;
  dish_name: string;
  category: DishCategory;
  is_veg: boolean;
  display_order: number;
}

function toIsoString(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapMenuRow(row: MenuRow): MenuSummaryDTO {
  return {
    id: row.id,
    title: row.title,
    weekStartDate: normalizePgDate(row.week_start_date),
    hostelBlock: row.hostel_block,
    status: row.status,
    sourceLabel: row.source_label,
    datasetTag: row.dataset_tag,
    uploadedByName: row.uploaded_by_name,
    itemCount: Number(row.item_count),
    updatedAt: toIsoString(row.updated_at),
  };
}

function mapDishRow(row: MenuItemRow): MenuDishDTO {
  return {
    id: row.id,
    menuId: row.menu_id,
    mealDate: normalizePgDate(row.meal_date),
    mealType: row.meal_type,
    dishName: row.dish_name,
    category: row.category,
    isVeg: row.is_veg,
    displayOrder: row.display_order,
  };
}

export async function listMenusFromClient(
  client: QueryableClient,
): Promise<MenuSummaryDTO[]> {
  const result = await client.query<MenuRow>(
    `
    SELECT
      m.id,
      m.title,
      m.week_start_date,
      m.hostel_block,
      m.status,
      m.source_label,
      m.dataset_tag,
      p.display_name AS uploaded_by_name,
      COUNT(i.id)::text AS item_count,
      m.updated_at
    FROM mess_menus m
    LEFT JOIN demo_profiles p ON p.id = m.uploaded_by
    LEFT JOIN mess_menu_items i ON i.menu_id = m.id
    WHERE m.status IN ('published', 'draft')
    GROUP BY m.id, p.display_name
    ORDER BY m.week_start_date DESC, m.updated_at DESC
    `,
  );
  return result.rows.map(mapMenuRow);
}

export async function getActiveMenuFromClient(
  client: QueryableClient,
  options?: { weekStartDate?: string; hostelBlock?: HostelBlock | null },
): Promise<ActiveMenuDTO | null> {
  const params: unknown[] = [];
  let whereClause = "WHERE m.status = 'published'";

  if (options?.weekStartDate) {
    params.push(options.weekStartDate);
    whereClause += ` AND m.week_start_date = $${params.length}`;
    if (options.hostelBlock === null) {
      whereClause += " AND m.hostel_block IS NULL";
    } else if (options.hostelBlock) {
      params.push(options.hostelBlock);
      whereClause += ` AND m.hostel_block = $${params.length}`;
    }
  }

  const menuResult = await client.query<MenuRow>(
    `
    SELECT
      m.id,
      m.title,
      m.week_start_date,
      m.hostel_block,
      m.status,
      m.source_label,
      m.dataset_tag,
      p.display_name AS uploaded_by_name,
      (SELECT COUNT(*) FROM mess_menu_items mi WHERE mi.menu_id = m.id)::text AS item_count,
      m.updated_at
    FROM mess_menus m
    LEFT JOIN demo_profiles p ON p.id = m.uploaded_by
    ${whereClause}
    ORDER BY
      (m.hostel_block IS NULL) DESC,
      m.updated_at DESC,
      m.week_start_date DESC
    LIMIT 1
    `,
    params,
  );

  const menuRow = menuResult.rows[0];
  if (!menuRow) {
    return null;
  }

  const itemsResult = await client.query<MenuItemRow>(
    `
    SELECT id, menu_id, meal_date, meal_type, dish_name, category, is_veg, display_order
    FROM mess_menu_items
    WHERE menu_id = $1
    ORDER BY
      meal_date ASC,
      CASE meal_type WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 WHEN 'dinner' THEN 3 ELSE 4 END,
      display_order ASC,
      created_at ASC
    `,
    [menuRow.id],
  );

  return {
    ...mapMenuRow(menuRow),
    dishes: itemsResult.rows.map(mapDishRow),
  };
}

export interface SaveMenuResult {
  action: "created" | "updated";
  menu: ActiveMenuDTO;
  removedDishCount: number;
}

export class MenuDishRatingsProtectedError extends Error {
  readonly protectedRatingCount: number;
  readonly protectedDishNames: readonly string[];

  constructor(protectedRatingCount: number, protectedDishNames: readonly string[]) {
    const uniqueDishes = [...new Set(protectedDishNames)];
    const dishList = uniqueDishes.slice(0, 5).join(", ");
    const moreSuffix =
      uniqueDishes.length > 5 ? ` and ${uniqueDishes.length - 5} more` : "";
    const noun = protectedRatingCount === 1 ? "rating" : "ratings";
    super(
      `Cannot remove dish(es) referenced by ${protectedRatingCount} existing ${noun} (${dishList}${moreSuffix}). Keep these dishes in the menu to preserve student feedback.`,
    );
    this.name = "MenuDishRatingsProtectedError";
    this.protectedRatingCount = protectedRatingCount;
    this.protectedDishNames = uniqueDishes;
  }
}

/**
 * Acquires row-level FOR UPDATE locks on existing menu items omitted from the
 * incoming natural-key list (meal_date, meal_type, dish_name), ordered by id
 * to avoid deadlocks, then checks for any referencing Mess Pulse ratings.
 * Uses NOT EXISTS without GROUP BY, aggregates, or outer joins so PostgreSQL
 * locks the omitted mess_menu_items rows directly and serializes against
 * concurrent rating inserts (which acquire FK FOR KEY SHARE locks).
 */
async function lockAndCheckOmittedDishRatings(
  client: QueryableClient,
  menuId: string,
  submittedDates: readonly string[],
  submittedMealTypes: readonly string[],
  submittedDishNames: readonly string[],
): Promise<void> {
  const lockedOmittedResult = await client.query<{ id: string }>(
    `
    SELECT mi.id
    FROM mess_menu_items mi
    WHERE mi.menu_id = $1
      AND NOT EXISTS (
        SELECT 1
        FROM unnest($2::date[], $3::text[], $4::text[]) AS s(meal_date, meal_type, dish_name)
        WHERE s.meal_date = mi.meal_date
          AND s.meal_type = mi.meal_type
          AND s.dish_name = mi.dish_name
      )
    ORDER BY mi.id ASC
    FOR UPDATE OF mi
    `,
    [menuId, submittedDates, submittedMealTypes, submittedDishNames],
  );

  const omittedItemIds = lockedOmittedResult.rows.map((row) => row.id);
  if (omittedItemIds.length === 0) {
    return;
  }

  const protectedResult = await client.query<{
    dish_name: string;
    rating_count: string;
  }>(
    `
    SELECT
      mi.dish_name,
      COUNT(r.id)::text AS rating_count
    FROM mess_menu_items mi
    JOIN mess_pulse_ratings r ON r.menu_item_id = mi.id
    WHERE mi.id = ANY($1::uuid[])
    GROUP BY mi.id, mi.dish_name
    ORDER BY mi.dish_name ASC
    `,
    [omittedItemIds],
  );

  if (protectedResult.rows.length > 0) {
    const protectedRatingCount = protectedResult.rows.reduce(
      (total, row) => total + Number(row.rating_count),
      0,
    );
    const protectedDishNames = protectedResult.rows.map((row) => row.dish_name);
    throw new MenuDishRatingsProtectedError(
      protectedRatingCount,
      protectedDishNames,
    );
  }
}

/**
 * Persists a validated weekly menu and its dishes inside the caller's transaction.
 * Ownership (uploadedByUserId) is always resolved server-side and never read from
 * client payloads. Any menu created or updated through the app is tagged with
 * APP_DATASET_TAG ('app'). Existing dish rows are upserted by natural key so IDs
 * and ratings are preserved, and omitted dishes with existing ratings abort the
 * update before any data is mutated or deleted.
 */
export async function saveMenuInTransaction(
  client: QueryableClient,
  input: SaveMenuInput,
  options: {
    uploadedByUserId: string | null;
    sourceLabel: string;
  },
): Promise<SaveMenuResult> {
  const submittedDates = input.dishes.map((d) => d.mealDate);
  const submittedMealTypes = input.dishes.map((d) => d.mealType);
  const submittedDishNames = input.dishes.map((d) => d.dishName.trim());

  // Preflight check: find any existing menu and refuse before mutating if omitted
  // dishes are referenced by dish-level or meal-level Mess Pulse ratings.
  const existingMenuResult =
    input.hostelBlock === null
      ? await client.query<{ id: string }>(
          `
          SELECT id
          FROM mess_menus
          WHERE week_start_date = $1 AND hostel_block IS NULL
          FOR UPDATE
          `,
          [input.weekStartDate],
        )
      : await client.query<{ id: string }>(
          `
          SELECT id
          FROM mess_menus
          WHERE week_start_date = $1 AND hostel_block = $2
          FOR UPDATE
          `,
          [input.weekStartDate, input.hostelBlock],
        );

  const existingMenuId = existingMenuResult.rows[0]?.id ?? null;

  if (existingMenuId) {
    await lockAndCheckOmittedDishRatings(
      client,
      existingMenuId,
      submittedDates,
      submittedMealTypes,
      submittedDishNames,
    );
  }

  const menuUpsertResult =
    input.hostelBlock === null
      ? await client.query<{ id: string; inserted: boolean }>(
          `
          INSERT INTO mess_menus (
            title, week_start_date, hostel_block, status,
            source_label, uploaded_by, dataset_tag
          )
          VALUES ($1, $2, NULL, 'published', $3, $4, $5)
          ON CONFLICT (week_start_date) WHERE hostel_block IS NULL
          DO UPDATE SET
            title = EXCLUDED.title,
            status = 'published',
            source_label = EXCLUDED.source_label,
            uploaded_by = COALESCE(EXCLUDED.uploaded_by, mess_menus.uploaded_by),
            dataset_tag = EXCLUDED.dataset_tag,
            updated_at = NOW()
          RETURNING id, (xmax = 0) AS inserted
          `,
          [
            input.title,
            input.weekStartDate,
            options.sourceLabel,
            options.uploadedByUserId,
            APP_DATASET_TAG,
          ],
        )
      : await client.query<{ id: string; inserted: boolean }>(
          `
          INSERT INTO mess_menus (
            title, week_start_date, hostel_block, status,
            source_label, uploaded_by, dataset_tag
          )
          VALUES ($1, $2, $3, 'published', $4, $5, $6)
          ON CONFLICT (week_start_date, hostel_block) WHERE hostel_block IS NOT NULL
          DO UPDATE SET
            title = EXCLUDED.title,
            status = 'published',
            source_label = EXCLUDED.source_label,
            uploaded_by = COALESCE(EXCLUDED.uploaded_by, mess_menus.uploaded_by),
            dataset_tag = EXCLUDED.dataset_tag,
            updated_at = NOW()
          RETURNING id, (xmax = 0) AS inserted
          `,
          [
            input.title,
            input.weekStartDate,
            input.hostelBlock,
            options.sourceLabel,
            options.uploadedByUserId,
            APP_DATASET_TAG,
          ],
        );

  const savedHeader = menuUpsertResult.rows[0];
  if (!savedHeader) {
    throw new Error("Failed to save weekly mess menu header.");
  }

  const menuId = savedHeader.id;

  // Mandatory post-upsert locking and rating-protection pass: even when the initial
  // SELECT ... FOR UPDATE returned no row (existingMenuId === null), a concurrent
  // request can create the menu before INSERT ... ON CONFLICT executes. Re-locking
  // omitted items against the actual returned menuId prevents deleting ratings
  // attached to dishes of that concurrently created menu.
  await lockAndCheckOmittedDishRatings(
    client,
    menuId,
    submittedDates,
    submittedMealTypes,
    submittedDishNames,
  );

  const keptItemIds: string[] = [];

  // Normalize display_order per (mealDate, mealType) in submission order.
  const mealOrderCounters = new Map<string, number>();

  for (const dish of input.dishes) {
    const mealKey = `${dish.mealDate}:${dish.mealType}`;
    const nextOrder = (mealOrderCounters.get(mealKey) ?? 0) + 1;
    mealOrderCounters.set(mealKey, nextOrder);
    const displayOrder = dish.displayOrder ?? nextOrder;

    const itemResult = await client.query<{ id: string }>(
      `
      INSERT INTO mess_menu_items (
        menu_id, meal_date, meal_type, dish_name, category, is_veg, display_order
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (menu_id, meal_date, meal_type, dish_name)
      DO UPDATE SET
        category = EXCLUDED.category,
        is_veg = EXCLUDED.is_veg,
        display_order = EXCLUDED.display_order,
        updated_at = NOW()
      RETURNING id
      `,
      [
        menuId,
        dish.mealDate,
        dish.mealType,
        dish.dishName.trim(),
        dish.category,
        dish.isVeg,
        displayOrder,
      ],
    );
    const itemId = itemResult.rows[0]?.id;
    if (itemId) {
      keptItemIds.push(itemId);
    }
  }

  // Re-verify omitted dishes right before DELETE in case a rating arrived concurrently.
  const ratedOmittedResult = await client.query<{
    dish_name: string;
    rating_count: string;
  }>(
    `
    SELECT
      mi.dish_name,
      COUNT(r.id)::text AS rating_count
    FROM mess_menu_items mi
    JOIN mess_pulse_ratings r ON r.menu_item_id = mi.id
    WHERE mi.menu_id = $1
      AND NOT (mi.id = ANY($2::uuid[]))
    GROUP BY mi.id, mi.dish_name
    ORDER BY mi.dish_name ASC
    `,
    [menuId, keptItemIds],
  );

  if (ratedOmittedResult.rows.length > 0) {
    const protectedRatingCount = ratedOmittedResult.rows.reduce(
      (total, row) => total + Number(row.rating_count),
      0,
    );
    const protectedDishNames = ratedOmittedResult.rows.map(
      (row) => row.dish_name,
    );
    throw new MenuDishRatingsProtectedError(
      protectedRatingCount,
      protectedDishNames,
    );
  }

  // Remove only unrated dishes dropped during review while keeping retained rows (and their IDs).
  const deleteResult = await client.query(
    `
    DELETE FROM mess_menu_items
    WHERE menu_id = $1
      AND NOT (id = ANY($2::uuid[]))
    `,
    [menuId, keptItemIds],
  );

  const fullMenu = await getActiveMenuFromClient(client, {
    weekStartDate: input.weekStartDate,
    hostelBlock: input.hostelBlock,
  });
  if (!fullMenu) {
    throw new Error("Saved menu could not be reloaded.");
  }

  return {
    action: savedHeader.inserted ? "created" : "updated",
    menu: fullMenu,
    removedDishCount: deleteResult.rowCount ?? 0,
  };
}
