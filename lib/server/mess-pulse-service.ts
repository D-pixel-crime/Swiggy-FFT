import type { PoolClient, QueryResultRow } from "pg";
import {
  APP_DATASET_TAG,
  normalizePgDate,
  PULSE_REASONS,
  type DishCategory,
  type HostelBlock,
  type MealType,
  type PulseReason,
} from "@/lib/domain";
import type { SubmitPulseRatingInput } from "@/lib/validators/mess-pulse";

export type QueryableClient = Pick<PoolClient, "query">;

export interface PulseDishDTO {
  id: string;
  dishName: string;
  category: DishCategory;
  isVeg: boolean;
  displayOrder: number;
}

export interface StudentMealRatingDTO {
  id: string;
  rating: number;
  reason: PulseReason | null;
  comment: string | null;
  ratingScope: "meal" | "dish";
  dishName: string | null;
  updatedAt: string;
}

export interface PulseCommentDTO {
  id: string;
  studentName: string;
  hostelBlock: HostelBlock | null;
  rating: number;
  reason: PulseReason | null;
  comment: string;
  ratingScope: "meal" | "dish";
  updatedAt: string;
}

export interface MealPulseSummaryDTO {
  totalStudentsRated: number;
  averageRating: number | null;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  reasonCounts: Record<PulseReason, number>;
  recentComments: PulseCommentDTO[];
}

export interface MealPulseViewDTO {
  menuId: string | null;
  menuTitle: string | null;
  weekStartDate: string | null;
  mealDate: string;
  mealType: MealType;
  dishes: PulseDishDTO[];
  studentRating: StudentMealRatingDTO | null;
  summary: MealPulseSummaryDTO;
}

export class NoMealDishesError extends Error {
  constructor(mealDate: string, mealType: MealType) {
    super(`No menu dishes found for ${mealDate} (${mealType}). Sync a menu first.`);
    this.name = "NoMealDishesError";
  }
}

function toIsoString(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function emptyDistribution(): Record<1 | 2 | 3 | 4 | 5, number> {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
}

function emptyReasonCounts(): Record<PulseReason, number> {
  return {
    repetitive: 0,
    too_oily: 0,
    taste: 0,
    portion_size: 0,
    other: 0,
  };
}

interface EffectiveRatingRow extends QueryResultRow {
  id: string;
  user_id: string;
  student_name: string;
  hostel_block: HostelBlock | null;
  rating: number;
  reason: PulseReason | null;
  comment: string | null;
  rating_scope: "meal" | "dish";
  dish_name: string | null;
  updated_at: string | Date;
}

/**
 * Loads dishes for a meal, the active demo student's current rating (preferring
 * the student's meal-level submission over seeded dish ratings), and an aggregate
 * sentiment summary counting each student once per date/meal.
 */
export async function getMealPulseFromClient(
  client: QueryableClient,
  input: {
    studentUserId: string | null;
    mealDate: string;
    mealType: MealType;
  },
): Promise<MealPulseViewDTO> {
  const dishResult = await client.query<{
    id: string;
    menu_id: string;
    menu_title: string;
    week_start_date: string | Date;
    dish_name: string;
    category: DishCategory;
    is_veg: boolean;
    display_order: number;
  }>(
    `
    SELECT
      i.id,
      i.menu_id,
      m.title AS menu_title,
      m.week_start_date,
      i.dish_name,
      i.category,
      i.is_veg,
      i.display_order
    FROM mess_menu_items i
    JOIN mess_menus m ON m.id = i.menu_id
    WHERE m.status = 'published'
      AND i.meal_date = $1
      AND i.meal_type = $2
    ORDER BY
      (m.hostel_block IS NULL) DESC,
      m.updated_at DESC,
      i.display_order ASC,
      i.created_at ASC
    `,
    [input.mealDate, input.mealType],
  );

  // Pick dishes belonging to the top-ranked published menu for this date/meal.
  const primaryMenu = dishResult.rows[0];
  const filteredDishRows = primaryMenu
    ? dishResult.rows.filter((r) => r.menu_id === primaryMenu.menu_id)
    : [];

  const dishes: PulseDishDTO[] = filteredDishRows.map((row) => ({
    id: row.id,
    dishName: row.dish_name,
    category: row.category,
    isVeg: row.is_veg,
    displayOrder: row.display_order,
  }));

  // Deduplicate to one effective rating per student for this date/meal:
  // meal-level ratings take precedence over seeded dish-level ratings.
  const ratingsResult = await client.query<EffectiveRatingRow>(
    `
    SELECT DISTINCT ON (r.user_id)
      r.id,
      r.user_id,
      p.display_name AS student_name,
      p.hostel_block,
      r.rating,
      r.reason,
      r.comment,
      r.rating_scope,
      mi.dish_name,
      r.updated_at
    FROM mess_pulse_ratings r
    JOIN demo_profiles p ON p.id = r.user_id
    JOIN mess_menu_items mi ON mi.id = r.menu_item_id
    WHERE COALESCE(r.meal_date, mi.meal_date) = $1
      AND COALESCE(r.meal_type, mi.meal_type) = $2
    ORDER BY
      r.user_id,
      CASE WHEN r.rating_scope = 'meal' THEN 0 ELSE 1 END,
      r.updated_at DESC
    `,
    [input.mealDate, input.mealType],
  );

  const distribution = emptyDistribution();
  const reasonCounts = emptyReasonCounts();
  let sum = 0;
  let studentRating: StudentMealRatingDTO | null = null;

  const comments: PulseCommentDTO[] = [];

  for (const row of ratingsResult.rows) {
    const score = Number(row.rating);
    sum += score;
    if (score === 1 || score === 2 || score === 3 || score === 4 || score === 5) {
      distribution[score] += 1;
    }

    if (row.reason && (PULSE_REASONS as readonly string[]).includes(row.reason)) {
      reasonCounts[row.reason] += 1;
    }

    if (input.studentUserId && row.user_id === input.studentUserId) {
      studentRating = {
        id: row.id,
        rating: score,
        reason: row.reason,
        comment: row.comment,
        ratingScope: row.rating_scope,
        dishName: row.dish_name,
        updatedAt: toIsoString(row.updated_at),
      };
    }

    if (row.comment && row.comment.trim().length > 0) {
      comments.push({
        id: row.id,
        studentName: row.student_name,
        hostelBlock: row.hostel_block,
        rating: score,
        reason: row.reason,
        comment: row.comment.trim(),
        ratingScope: row.rating_scope,
        updatedAt: toIsoString(row.updated_at),
      });
    }
  }

  comments.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const totalStudentsRated = ratingsResult.rows.length;
  const averageRating =
    totalStudentsRated > 0 ? Math.round((sum / totalStudentsRated) * 10) / 10 : null;

  return {
    menuId: primaryMenu?.menu_id ?? null,
    menuTitle: primaryMenu?.menu_title ?? null,
    weekStartDate: primaryMenu ? normalizePgDate(primaryMenu.week_start_date) : null,
    mealDate: input.mealDate,
    mealType: input.mealType,
    dishes,
    studentRating,
    summary: {
      totalStudentsRated,
      averageRating,
      distribution,
      reasonCounts,
      recentComments: comments.slice(0, 6),
    },
  };
}

export interface UpsertPulseRatingResult {
  action: "created" | "updated";
  rating: StudentMealRatingDTO;
  view: MealPulseViewDTO;
}

/**
 * Inserts or updates a single meal-level rating for (studentUserId, mealDate, mealType).
 * Relies on the partial unique index uq_mess_pulse_ratings_user_meal so concurrent or
 * accidental duplicate submissions update in place instead of creating duplicates.
 */
export async function upsertMealPulseRatingInTransaction(
  client: QueryableClient,
  studentUserId: string,
  input: SubmitPulseRatingInput,
): Promise<UpsertPulseRatingResult> {
  const anchorDishResult = await client.query<{ id: string }>(
    `
    SELECT i.id
    FROM mess_menu_items i
    JOIN mess_menus m ON m.id = i.menu_id
    WHERE m.status = 'published'
      AND i.meal_date = $1
      AND i.meal_type = $2
    ORDER BY
      (m.hostel_block IS NULL) DESC,
      m.updated_at DESC,
      i.display_order ASC,
      i.created_at ASC
    LIMIT 1
    `,
    [input.mealDate, input.mealType],
  );

  const anchorDish = anchorDishResult.rows[0];
  if (!anchorDish) {
    throw new NoMealDishesError(input.mealDate, input.mealType);
  }

  const normalizedComment =
    input.comment && input.comment.trim().length > 0 ? input.comment.trim() : null;
  const normalizedReason = input.reason ?? null;

  const upsertResult = await client.query<{
    id: string;
    rating: number;
    reason: PulseReason | null;
    comment: string | null;
    updated_at: string | Date;
    inserted: boolean;
  }>(
    `
    INSERT INTO mess_pulse_ratings (
      user_id, menu_item_id, meal_date, meal_type, rating_scope,
      rating, reason, comment, dataset_tag
    )
    VALUES ($1, $2, $3, $4, 'meal', $5, $6, $7, $8)
    ON CONFLICT (user_id, meal_date, meal_type) WHERE rating_scope = 'meal'
    DO UPDATE SET
      menu_item_id = EXCLUDED.menu_item_id,
      rating = EXCLUDED.rating,
      reason = EXCLUDED.reason,
      comment = EXCLUDED.comment,
      updated_at = NOW()
    RETURNING id, rating, reason, comment, updated_at, (xmax = 0) AS inserted
    `,
    [
      studentUserId,
      anchorDish.id,
      input.mealDate,
      input.mealType,
      input.rating,
      normalizedReason,
      normalizedComment,
      APP_DATASET_TAG,
    ],
  );

  const saved = upsertResult.rows[0];
  if (!saved) {
    throw new Error("Failed to persist meal pulse rating.");
  }

  const view = await getMealPulseFromClient(client, {
    studentUserId,
    mealDate: input.mealDate,
    mealType: input.mealType,
  });

  return {
    action: saved.inserted ? "created" : "updated",
    rating: {
      id: saved.id,
      rating: Number(saved.rating),
      reason: saved.reason,
      comment: saved.comment,
      ratingScope: "meal",
      dishName: null,
      updatedAt: toIsoString(saved.updated_at),
    },
    view,
  };
}
