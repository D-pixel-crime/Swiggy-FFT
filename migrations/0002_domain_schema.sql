-- Domain schema migration for Swiggy Mess Mode.
-- Creates the 9 core domain tables with UUID primary keys, strict relational
-- constraints, provenance tracking, OTP hash-only storage, and updated_at triggers.

-- Shared trigger helper to keep updated_at current on row mutations.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. demo_profiles: pseudonymous student and warden accounts for the demo campus.
CREATE TABLE demo_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  hostel_block TEXT,
  room_label TEXT,
  preferred_slot TEXT,
  dietary_pref TEXT NOT NULL DEFAULT 'veg',
  dataset_tag TEXT NOT NULL DEFAULT 'app',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT demo_profiles_profile_code_not_blank CHECK (btrim(profile_code) <> ''),
  CONSTRAINT demo_profiles_display_name_not_blank CHECK (btrim(display_name) <> ''),
  CONSTRAINT demo_profiles_role_check CHECK (role IN ('student', 'warden')),
  CONSTRAINT demo_profiles_hostel_block_check CHECK (
    hostel_block IS NULL OR hostel_block IN ('A', 'B', 'C')
  ),
  CONSTRAINT demo_profiles_student_requires_block CHECK (
    (role = 'student' AND hostel_block IS NOT NULL) OR role = 'warden'
  ),
  CONSTRAINT demo_profiles_preferred_slot_check CHECK (
    preferred_slot IS NULL OR preferred_slot IN ('19:45', '20:30')
  ),
  CONSTRAINT demo_profiles_dietary_pref_check CHECK (
    dietary_pref IN ('veg', 'non_veg', 'eggetarian')
  ),
  CONSTRAINT demo_profiles_dataset_tag_not_blank CHECK (btrim(dataset_tag) <> '')
);

CREATE INDEX idx_demo_profiles_role_block ON demo_profiles (role, hostel_block);
CREATE INDEX idx_demo_profiles_dataset_tag ON demo_profiles (dataset_tag);

CREATE TRIGGER trg_demo_profiles_updated_at
  BEFORE UPDATE ON demo_profiles
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 2. mess_menus: weekly hostel mess menu headers (campus-wide or per block).
CREATE TABLE mess_menus (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  week_start_date DATE NOT NULL,
  hostel_block TEXT,
  status TEXT NOT NULL DEFAULT 'published',
  source_label TEXT NOT NULL DEFAULT 'manual',
  uploaded_by UUID REFERENCES demo_profiles(id) ON DELETE SET NULL,
  dataset_tag TEXT NOT NULL DEFAULT 'app',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mess_menus_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT mess_menus_hostel_block_check CHECK (
    hostel_block IS NULL OR hostel_block IN ('A', 'B', 'C')
  ),
  CONSTRAINT mess_menus_status_check CHECK (
    status IN ('draft', 'published', 'archived')
  ),
  CONSTRAINT mess_menus_source_label_not_blank CHECK (btrim(source_label) <> ''),
  CONSTRAINT mess_menus_dataset_tag_not_blank CHECK (btrim(dataset_tag) <> '')
);

CREATE UNIQUE INDEX uq_mess_menus_campus_week
  ON mess_menus (week_start_date)
  WHERE hostel_block IS NULL;

CREATE UNIQUE INDEX uq_mess_menus_block_week
  ON mess_menus (week_start_date, hostel_block)
  WHERE hostel_block IS NOT NULL;

CREATE INDEX idx_mess_menus_dataset_tag ON mess_menus (dataset_tag);

CREATE TRIGGER trg_mess_menus_updated_at
  BEFORE UPDATE ON mess_menus
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 3. mess_menu_items: individual dishes inside a weekly menu.
CREATE TABLE mess_menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_id UUID NOT NULL REFERENCES mess_menus(id) ON DELETE CASCADE,
  meal_date DATE NOT NULL,
  meal_type TEXT NOT NULL,
  dish_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'main',
  is_veg BOOLEAN NOT NULL DEFAULT TRUE,
  display_order SMALLINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mess_menu_items_meal_type_check CHECK (
    meal_type IN ('breakfast', 'lunch', 'dinner')
  ),
  CONSTRAINT mess_menu_items_dish_name_not_blank CHECK (btrim(dish_name) <> ''),
  CONSTRAINT mess_menu_items_category_check CHECK (
    category IN ('main', 'side', 'bread', 'rice', 'beverage', 'dessert')
  ),
  CONSTRAINT mess_menu_items_display_order_non_negative CHECK (display_order >= 0),
  CONSTRAINT uq_mess_menu_items_dish UNIQUE (menu_id, meal_date, meal_type, dish_name)
);

CREATE INDEX idx_mess_menu_items_date_meal ON mess_menu_items (meal_date, meal_type);

CREATE TRIGGER trg_mess_menu_items_updated_at
  BEFORE UPDATE ON mess_menu_items
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 4. mess_pulse_ratings: student 1-5 sentiment ratings per mess dish.
CREATE TABLE mess_pulse_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES demo_profiles(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES mess_menu_items(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL,
  comment TEXT,
  dataset_tag TEXT NOT NULL DEFAULT 'app',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mess_pulse_ratings_rating_range CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT mess_pulse_ratings_comment_length CHECK (
    comment IS NULL OR char_length(comment) <= 280
  ),
  CONSTRAINT mess_pulse_ratings_dataset_tag_not_blank CHECK (btrim(dataset_tag) <> ''),
  CONSTRAINT uq_mess_pulse_ratings_user_item UNIQUE (user_id, menu_item_id)
);

CREATE INDEX idx_mess_pulse_ratings_menu_item ON mess_pulse_ratings (menu_item_id);
CREATE INDEX idx_mess_pulse_ratings_dataset_tag ON mess_pulse_ratings (dataset_tag);

CREATE TRIGGER trg_mess_pulse_ratings_updated_at
  BEFORE UPDATE ON mess_pulse_ratings
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 5. skip_pacts: one Skip Pact per (user_id, meal_date, meal_type); update/cancel in place.
-- Slot values use 24-hour canonical strings: '19:45' (7:45 PM) and '20:30' (8:30 PM).
CREATE TABLE skip_pacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES demo_profiles(id) ON DELETE RESTRICT,
  meal_date DATE NOT NULL,
  meal_type TEXT NOT NULL,
  slot_time TEXT NOT NULL,
  hostel_block TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  reason TEXT,
  cancelled_at TIMESTAMPTZ,
  dataset_tag TEXT NOT NULL DEFAULT 'app',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT skip_pacts_meal_type_check CHECK (
    meal_type IN ('breakfast', 'lunch', 'dinner')
  ),
  CONSTRAINT skip_pacts_slot_time_check CHECK (slot_time IN ('19:45', '20:30')),
  CONSTRAINT skip_pacts_hostel_block_check CHECK (hostel_block IN ('A', 'B', 'C')),
  CONSTRAINT skip_pacts_status_check CHECK (
    status IN ('active', 'batched', 'cancelled')
  ),
  CONSTRAINT skip_pacts_reason_length CHECK (
    reason IS NULL OR char_length(reason) <= 280
  ),
  CONSTRAINT skip_pacts_cancelled_at_consistency CHECK (
    (status = 'cancelled' AND cancelled_at IS NOT NULL)
    OR (status <> 'cancelled' AND cancelled_at IS NULL)
  ),
  CONSTRAINT skip_pacts_dataset_tag_not_blank CHECK (btrim(dataset_tag) <> ''),
  CONSTRAINT uq_skip_pacts_user_meal UNIQUE (user_id, meal_date, meal_type),
  CONSTRAINT uq_skip_pacts_id_user UNIQUE (id, user_id)
);

CREATE INDEX idx_skip_pacts_meal_block_slot
  ON skip_pacts (meal_date, meal_type, hostel_block, slot_time);
CREATE INDEX idx_skip_pacts_status ON skip_pacts (status);
CREATE INDEX idx_skip_pacts_dataset_tag ON skip_pacts (dataset_tag);

CREATE TRIGGER trg_skip_pacts_updated_at
  BEFORE UPDATE ON skip_pacts
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 6. food_intents: one alternative food selection per Skip Pact with provenance tracking.
CREATE TABLE food_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  skip_pact_id UUID NOT NULL REFERENCES skip_pacts(id) ON DELETE CASCADE,
  data_source TEXT NOT NULL,
  swiggy_restaurant_id TEXT,
  restaurant_name TEXT NOT NULL,
  swiggy_item_id TEXT,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price_paise INTEGER,
  currency TEXT NOT NULL DEFAULT 'INR',
  source_reference TEXT,
  source_payload JSONB,
  dataset_tag TEXT NOT NULL DEFAULT 'app',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT food_intents_data_source_check CHECK (
    data_source IN ('swiggy_mcp', 'demo_fixture')
  ),
  CONSTRAINT food_intents_swiggy_restaurant_id_not_blank CHECK (
    swiggy_restaurant_id IS NULL OR btrim(swiggy_restaurant_id) <> ''
  ),
  CONSTRAINT food_intents_restaurant_name_not_blank CHECK (btrim(restaurant_name) <> ''),
  CONSTRAINT food_intents_swiggy_item_id_not_blank CHECK (
    swiggy_item_id IS NULL OR btrim(swiggy_item_id) <> ''
  ),
  CONSTRAINT food_intents_item_name_not_blank CHECK (btrim(item_name) <> ''),
  CONSTRAINT food_intents_mcp_requires_ids CHECK (
    data_source <> 'swiggy_mcp'
    OR (swiggy_restaurant_id IS NOT NULL AND swiggy_item_id IS NOT NULL)
  ),
  CONSTRAINT food_intents_quantity_positive CHECK (quantity > 0),
  CONSTRAINT food_intents_unit_price_non_negative CHECK (
    unit_price_paise IS NULL OR unit_price_paise >= 0
  ),
  CONSTRAINT food_intents_currency_check CHECK (currency = 'INR'),
  CONSTRAINT food_intents_dataset_tag_not_blank CHECK (btrim(dataset_tag) <> ''),
  CONSTRAINT uq_food_intents_skip_pact UNIQUE (skip_pact_id),
  CONSTRAINT uq_food_intents_id_pact UNIQUE (id, skip_pact_id)
);

CREATE INDEX idx_food_intents_data_source ON food_intents (data_source);
CREATE INDEX idx_food_intents_swiggy_restaurant ON food_intents (swiggy_restaurant_id);
CREATE INDEX idx_food_intents_dataset_tag ON food_intents (dataset_tag);

CREATE TRIGGER trg_food_intents_updated_at
  BEFORE UPDATE ON food_intents
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 7. batch_runs: hostel block + delivery slot batch groupings.
CREATE TABLE batch_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT NOT NULL UNIQUE,
  meal_date DATE NOT NULL,
  meal_type TEXT NOT NULL,
  hostel_block TEXT NOT NULL,
  slot_time TEXT NOT NULL,
  captain_user_id UUID REFERENCES demo_profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'forming',
  delivery_fee_paise INTEGER NOT NULL DEFAULT 0,
  estimated_savings_paise INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  dataset_tag TEXT NOT NULL DEFAULT 'app',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT batch_runs_batch_code_not_blank CHECK (btrim(batch_code) <> ''),
  CONSTRAINT batch_runs_meal_type_check CHECK (
    meal_type IN ('breakfast', 'lunch', 'dinner')
  ),
  CONSTRAINT batch_runs_hostel_block_check CHECK (hostel_block IN ('A', 'B', 'C')),
  CONSTRAINT batch_runs_slot_time_check CHECK (slot_time IN ('19:45', '20:30')),
  CONSTRAINT batch_runs_status_check CHECK (
    status IN ('forming', 'ready', 'placed', 'completed', 'cancelled')
  ),
  CONSTRAINT batch_runs_delivery_fee_non_negative CHECK (delivery_fee_paise >= 0),
  CONSTRAINT batch_runs_estimated_savings_non_negative CHECK (estimated_savings_paise >= 0),
  CONSTRAINT batch_runs_dataset_tag_not_blank CHECK (btrim(dataset_tag) <> '')
);

CREATE INDEX idx_batch_runs_meal_block_slot
  ON batch_runs (meal_date, meal_type, hostel_block, slot_time);
CREATE INDEX idx_batch_runs_status ON batch_runs (status);
CREATE INDEX idx_batch_runs_dataset_tag ON batch_runs (dataset_tag);

CREATE TRIGGER trg_batch_runs_updated_at
  BEFORE UPDATE ON batch_runs
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 8. batch_members: links profiles, Skip Pacts, and food intents inside a batch.
-- Stores OTP hashes only; plaintext OTPs are strictly prohibited.
CREATE TABLE batch_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES batch_runs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES demo_profiles(id) ON DELETE RESTRICT,
  skip_pact_id UUID NOT NULL,
  food_intent_id UUID,
  status TEXT NOT NULL DEFAULT 'joined',
  otp_hash TEXT,
  otp_expires_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT batch_members_status_check CHECK (
    status IN ('joined', 'verified', 'picked_up', 'cancelled')
  ),
  -- Reject blank, short, or digits-only values to prevent accidental plaintext OTP storage.
  CONSTRAINT batch_members_otp_hash_format CHECK (
    otp_hash IS NULL
    OR (
      length(otp_hash) >= 32
      AND otp_hash !~ '^[0-9]+$'
      AND btrim(otp_hash) = otp_hash
    )
  ),
  CONSTRAINT batch_members_verified_at_status CHECK (
    verified_at IS NULL OR status IN ('verified', 'picked_up')
  ),
  CONSTRAINT uq_batch_members_batch_user UNIQUE (batch_id, user_id),
  CONSTRAINT uq_batch_members_batch_pact UNIQUE (batch_id, skip_pact_id),
  CONSTRAINT fk_batch_members_skip_pact_owner
    FOREIGN KEY (skip_pact_id, user_id)
    REFERENCES skip_pacts(id, user_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_batch_members_food_intent_pact
    FOREIGN KEY (food_intent_id, skip_pact_id)
    REFERENCES food_intents(id, skip_pact_id)
    ON DELETE RESTRICT
);

CREATE INDEX idx_batch_members_user_id ON batch_members (user_id);
CREATE INDEX idx_batch_members_skip_pact_id ON batch_members (skip_pact_id);
CREATE INDEX idx_batch_members_food_intent_id ON batch_members (food_intent_id);

CREATE TRIGGER trg_batch_members_updated_at
  BEFORE UPDATE ON batch_members
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 9. mcp_call_logs: append-only observability log for Swiggy MCP or demo_fixture calls.
-- Never store OAuth tokens, API secrets, cookies, or plaintext OTPs in summaries.
CREATE TABLE mcp_call_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES demo_profiles(id) ON DELETE SET NULL,
  skip_pact_id UUID REFERENCES skip_pacts(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES batch_runs(id) ON DELETE SET NULL,
  tool_name TEXT NOT NULL,
  data_source TEXT NOT NULL,
  status TEXT NOT NULL,
  latency_ms INTEGER,
  request_summary JSONB,
  response_summary JSONB,
  error_code TEXT,
  dataset_tag TEXT NOT NULL DEFAULT 'app',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mcp_call_logs_tool_name_not_blank CHECK (btrim(tool_name) <> ''),
  CONSTRAINT mcp_call_logs_data_source_check CHECK (
    data_source IN ('swiggy_mcp', 'demo_fixture')
  ),
  CONSTRAINT mcp_call_logs_status_check CHECK (
    status IN ('success', 'error', 'timeout')
  ),
  CONSTRAINT mcp_call_logs_latency_non_negative CHECK (
    latency_ms IS NULL OR latency_ms >= 0
  ),
  CONSTRAINT mcp_call_logs_dataset_tag_not_blank CHECK (btrim(dataset_tag) <> '')
);

CREATE INDEX idx_mcp_call_logs_created_at ON mcp_call_logs (created_at DESC);
CREATE INDEX idx_mcp_call_logs_tool_status ON mcp_call_logs (tool_name, status);
CREATE INDEX idx_mcp_call_logs_batch_id ON mcp_call_logs (batch_id);
CREATE INDEX idx_mcp_call_logs_user_id ON mcp_call_logs (user_id);
CREATE INDEX idx_mcp_call_logs_dataset_tag ON mcp_call_logs (dataset_tag);
