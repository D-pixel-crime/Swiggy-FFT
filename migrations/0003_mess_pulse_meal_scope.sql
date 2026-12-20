-- Migration 0003: Extend mess_pulse_ratings for meal-level ratings and optional feedback reason.
-- Preserves all existing dish-level demo seed ratings (rating_scope = 'dish') while enforcing
-- at most one meal-level rating per (user_id, meal_date, meal_type).

ALTER TABLE mess_pulse_ratings
  ADD COLUMN IF NOT EXISTS rating_scope TEXT NOT NULL DEFAULT 'dish',
  ADD COLUMN IF NOT EXISTS meal_date DATE,
  ADD COLUMN IF NOT EXISTS meal_type TEXT,
  ADD COLUMN IF NOT EXISTS reason TEXT;

-- Backfill meal_date and meal_type from mess_menu_items for existing rows.
UPDATE mess_pulse_ratings r
SET
  meal_date = mi.meal_date,
  meal_type = mi.meal_type
FROM mess_menu_items mi
WHERE r.menu_item_id = mi.id
  AND (r.meal_date IS NULL OR r.meal_type IS NULL);

-- Add constraints idempotently.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mess_pulse_ratings_scope_check'
  ) THEN
    ALTER TABLE mess_pulse_ratings
      ADD CONSTRAINT mess_pulse_ratings_scope_check
      CHECK (rating_scope IN ('dish', 'meal'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mess_pulse_ratings_meal_type_check'
  ) THEN
    ALTER TABLE mess_pulse_ratings
      ADD CONSTRAINT mess_pulse_ratings_meal_type_check
      CHECK (meal_type IS NULL OR meal_type IN ('breakfast', 'lunch', 'dinner'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mess_pulse_ratings_reason_check'
  ) THEN
    ALTER TABLE mess_pulse_ratings
      ADD CONSTRAINT mess_pulse_ratings_reason_check
      CHECK (
        reason IS NULL OR reason IN ('repetitive', 'too_oily', 'taste', 'portion_size', 'other')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mess_pulse_ratings_meal_scope_fields'
  ) THEN
    ALTER TABLE mess_pulse_ratings
      ADD CONSTRAINT mess_pulse_ratings_meal_scope_fields
      CHECK (
        rating_scope <> 'meal'
        OR (meal_date IS NOT NULL AND meal_type IS NOT NULL)
      );
  END IF;
END;
$$;

-- Keep meal_date and meal_type consistent with the linked mess_menu_items row.
CREATE OR REPLACE FUNCTION sync_mess_pulse_rating_meal_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_meal_date DATE;
  v_meal_type TEXT;
BEGIN
  SELECT mi.meal_date, mi.meal_type
  INTO v_meal_date, v_meal_type
  FROM mess_menu_items mi
  WHERE mi.id = NEW.menu_item_id;

  IF v_meal_date IS NOT NULL AND v_meal_type IS NOT NULL THEN
    NEW.meal_date := v_meal_date;
    NEW.meal_type := v_meal_type;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_mess_pulse_ratings_sync_meal ON mess_pulse_ratings;
CREATE TRIGGER trg_mess_pulse_ratings_sync_meal
  BEFORE INSERT OR UPDATE OF menu_item_id, meal_date, meal_type
  ON mess_pulse_ratings
  FOR EACH ROW
  EXECUTE FUNCTION sync_mess_pulse_rating_meal_fields();

-- Prevent duplicate meal-level ratings for the same student, date, and meal.
CREATE UNIQUE INDEX IF NOT EXISTS uq_mess_pulse_ratings_user_meal
  ON mess_pulse_ratings (user_id, meal_date, meal_type)
  WHERE rating_scope = 'meal';

CREATE INDEX IF NOT EXISTS idx_mess_pulse_ratings_date_meal
  ON mess_pulse_ratings (meal_date, meal_type);
