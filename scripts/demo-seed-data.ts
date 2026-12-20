import crypto from "node:crypto";
import {
  DEMO_DATASET_TAG,
  type BatchMemberStatus,
  type BatchStatus,
  type DeliverySlot,
  type DietaryPref,
  type HostelBlock,
  type McpLogStatus,
  type MealType,
  type ProfileRole,
} from "../lib/domain/constants";

const DEMO_UUID_NAMESPACE = "swiggy-mess-mode:demo_seed_v1";

/**
 * Generates a deterministic RFC 4122-shaped UUID from a stable logical key
 * using SHA-256 so repeated seeds reference the exact same IDs without extra deps.
 */
export function deterministicUuid(logicalKey: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(`${DEMO_UUID_NAMESPACE}:${logicalKey}`, "utf8")
    .digest();

  const bytes = Buffer.from(hash.subarray(0, 16));
  // Set version nibble to 5 (deterministic name-based UUID).
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  // Set RFC 4122 variant bits (10xxxxxx).
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}

/**
 * Produces a deterministic, non-reversible salted scrypt hash for demo batch members.
 * No plaintext OTP is ever stored in the database or returned in seed payloads.
 */
function createSyntheticOtpHash(memberKey: string): string {
  const salt = crypto
    .createHash("sha256")
    .update(`salt:${DEMO_UUID_NAMESPACE}:${memberKey}`, "utf8")
    .digest()
    .subarray(0, 16);
  const derivedInput = crypto
    .createHash("sha256")
    .update(`otp-material:${DEMO_UUID_NAMESPACE}:${memberKey}`, "utf8")
    .digest("hex");
  const key = crypto.scryptSync(derivedInput, salt, 32);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export interface DemoProfileSeed {
  id: string;
  profile_code: string;
  display_name: string;
  role: ProfileRole;
  hostel_block: HostelBlock | null;
  room_label: string | null;
  preferred_slot: DeliverySlot | null;
  dietary_pref: DietaryPref;
  dataset_tag: string;
}

export interface DemoMenuSeed {
  id: string;
  title: string;
  week_start_date: string;
  hostel_block: HostelBlock | null;
  status: "published";
  source_label: string;
  uploaded_by: string;
  dataset_tag: string;
}

export type DishCategory =
  | "main"
  | "side"
  | "bread"
  | "rice"
  | "beverage"
  | "dessert";

export interface DemoMenuItemSeed {
  id: string;
  menu_id: string;
  meal_date: string;
  meal_type: MealType;
  dish_name: string;
  category: DishCategory;
  is_veg: boolean;
  display_order: number;
}

export interface DemoPulseRatingSeed {
  id: string;
  user_id: string;
  menu_item_id: string;
  rating: number;
  comment: string | null;
  dataset_tag: string;
}

export interface DemoSkipPactSeed {
  id: string;
  user_id: string;
  meal_date: string;
  meal_type: MealType;
  slot_time: DeliverySlot;
  hostel_block: HostelBlock;
  status: "active" | "batched" | "cancelled";
  reason: string | null;
  cancelled_at: string | null;
  dataset_tag: string;
}

export interface DemoFoodIntentSeed {
  id: string;
  skip_pact_id: string;
  data_source: "demo_fixture";
  swiggy_restaurant_id: string;
  restaurant_name: string;
  swiggy_item_id: string;
  item_name: string;
  quantity: number;
  unit_price_paise: number;
  currency: "INR";
  source_reference: string;
  source_payload: Record<string, unknown>;
  dataset_tag: string;
}

export interface DemoBatchRunSeed {
  id: string;
  batch_code: string;
  meal_date: string;
  meal_type: MealType;
  hostel_block: HostelBlock;
  slot_time: DeliverySlot;
  captain_user_id: string;
  status: BatchStatus;
  delivery_fee_paise: number;
  estimated_savings_paise: number;
  notes: string;
  dataset_tag: string;
}

export interface DemoBatchMemberSeed {
  id: string;
  batch_id: string;
  user_id: string;
  skip_pact_id: string;
  food_intent_id: string;
  status: BatchMemberStatus;
  otp_hash: string | null;
  otp_expires_at: string | null;
  verified_at: string | null;
}

export interface DemoMcpLogSeed {
  id: string;
  user_id: string | null;
  skip_pact_id: string | null;
  batch_id: string | null;
  tool_name: string;
  data_source: "demo_fixture";
  status: McpLogStatus;
  latency_ms: number;
  request_summary: Record<string, unknown>;
  response_summary: Record<string, unknown>;
  error_code: string | null;
  dataset_tag: string;
}

export interface DemoSeedBundle {
  datasetTag: string;
  profiles: DemoProfileSeed[];
  menus: DemoMenuSeed[];
  menuItems: DemoMenuItemSeed[];
  pulseRatings: DemoPulseRatingSeed[];
  skipPacts: DemoSkipPactSeed[];
  foodIntents: DemoFoodIntentSeed[];
  batchRuns: DemoBatchRunSeed[];
  batchMembers: DemoBatchMemberSeed[];
  mcpCallLogs: DemoMcpLogSeed[];
}

const STUDENT_NAMES_BY_BLOCK: Record<HostelBlock, readonly string[]> = {
  A: [
    "Aarav Kulkarni",
    "Diya Nair",
    "Rohan Verma",
    "Sneha Iyer",
    "Karthik Reddy",
    "Ananya Deshmukh",
    "Vikram Joshi",
    "Pooja Sharma",
    "Nikhil Rao",
    "Meghna Pillai",
    "Siddharth Mehta",
  ],
  B: [
    "Ishaan Gupta",
    "Tanvi Kapoor",
    "Arjun Malhotra",
    "Riya Banerjee",
    "Devansh Patel",
    "Neha Chatterjee",
    "Pranav Tiwari",
    "Aditi Mishra",
    "Harshvardhan Singh",
    "Kritika Jain",
    "Saurabh Dubey",
  ],
  C: [
    "Manav Bhat",
    "Shruti Menon",
    "Aditya Saxena",
    "Kavya Hegde",
    "Varun Khanna",
    "Bhavna Agarwal",
    "Akash Tripathi",
    "Divya Subramanian",
    "Tushar Pandey",
    "Nandini Ghosh",
    "Raghavendra Gowda",
  ],
};

interface DishSpec {
  dish_name: string;
  category: DishCategory;
  is_veg: boolean;
}

interface DayMenuSpec {
  meal_date: string;
  breakfast: readonly DishSpec[];
  lunch: readonly DishSpec[];
  dinner: readonly DishSpec[];
}

const WEEKLY_MENU: readonly DayMenuSpec[] = [
  {
    meal_date: "2026-12-21",
    breakfast: [
      { dish_name: "Kanda Poha", category: "main", is_veg: true },
      { dish_name: "Boiled Sprouts Salad", category: "side", is_veg: true },
      { dish_name: "Masala Chai", category: "beverage", is_veg: true },
    ],
    lunch: [
      { dish_name: "Rajma Masala", category: "main", is_veg: true },
      { dish_name: "Steamed Basmati Rice", category: "rice", is_veg: true },
      { dish_name: "Tawa Roti", category: "bread", is_veg: true },
    ],
    dinner: [
      { dish_name: "Lauki Chana Dal", category: "main", is_veg: true },
      { dish_name: "Plain Tawa Roti", category: "bread", is_veg: true },
      { dish_name: "Steamed Rice", category: "rice", is_veg: true },
    ],
  },
  {
    meal_date: "2026-12-22",
    breakfast: [
      { dish_name: "Idli Sambar", category: "main", is_veg: true },
      { dish_name: "Coconut Chutney", category: "side", is_veg: true },
      { dish_name: "Filter Coffee", category: "beverage", is_veg: true },
    ],
    lunch: [
      { dish_name: "Kadhi Pakora", category: "main", is_veg: true },
      { dish_name: "Aloo Jeera", category: "side", is_veg: true },
      { dish_name: "Jeera Rice", category: "rice", is_veg: true },
    ],
    dinner: [
      { dish_name: "Paneer Butter Masala", category: "main", is_veg: true },
      { dish_name: "Butter Naan", category: "bread", is_veg: true },
      { dish_name: "Jeera Rice", category: "rice", is_veg: true },
    ],
  },
  {
    meal_date: "2026-12-23",
    breakfast: [
      { dish_name: "Aloo Paratha", category: "main", is_veg: true },
      { dish_name: "Fresh Curd & Pickle", category: "side", is_veg: true },
      { dish_name: "Ginger Tea", category: "beverage", is_veg: true },
    ],
    lunch: [
      { dish_name: "Dal Tadka", category: "main", is_veg: true },
      { dish_name: "Bhindi Masala", category: "side", is_veg: true },
      { dish_name: "Phulka Roti", category: "bread", is_veg: true },
    ],
    dinner: [
      { dish_name: "Tinda Masala", category: "main", is_veg: true },
      { dish_name: "Watery Yellow Dal", category: "side", is_veg: true },
      { dish_name: "Plain Roti", category: "bread", is_veg: true },
    ],
  },
  {
    meal_date: "2026-12-24",
    breakfast: [
      { dish_name: "Rava Upma", category: "main", is_veg: true },
      { dish_name: "Bread Omelette", category: "side", is_veg: false },
      { dish_name: "Masala Chai", category: "beverage", is_veg: true },
    ],
    lunch: [
      { dish_name: "Chana Masala", category: "main", is_veg: true },
      { dish_name: "Cabbage Poriyal", category: "side", is_veg: true },
      { dish_name: "Vegetable Pulao", category: "rice", is_veg: true },
    ],
    dinner: [
      { dish_name: "Aloo Matar", category: "main", is_veg: true },
      { dish_name: "Tawa Paratha", category: "bread", is_veg: true },
      { dish_name: "Curd Rice", category: "rice", is_veg: true },
    ],
  },
  {
    meal_date: "2026-12-25",
    breakfast: [
      { dish_name: "Masala Dosa", category: "main", is_veg: true },
      { dish_name: "Tomato Chutney", category: "side", is_veg: true },
      { dish_name: "Filter Coffee", category: "beverage", is_veg: true },
    ],
    lunch: [
      { dish_name: "Egg Curry", category: "main", is_veg: false },
      { dish_name: "Palak Paneer", category: "main", is_veg: true },
      { dish_name: "Steamed Rice", category: "rice", is_veg: true },
    ],
    dinner: [
      { dish_name: "Hyderabadi Veg Biryani", category: "rice", is_veg: true },
      { dish_name: "Mirchi Ka Salan", category: "side", is_veg: true },
      { dish_name: "Onion Raita", category: "side", is_veg: true },
    ],
  },
  {
    meal_date: "2026-12-26",
    breakfast: [
      { dish_name: "Besan Chilla", category: "main", is_veg: true },
      { dish_name: "Mint Coriander Chutney", category: "side", is_veg: true },
      { dish_name: "Sweet Lassi", category: "beverage", is_veg: true },
    ],
    lunch: [
      { dish_name: "Dal Makhani", category: "main", is_veg: true },
      { dish_name: "Aloo Gobi", category: "side", is_veg: true },
      { dish_name: "Tandoori Roti", category: "bread", is_veg: true },
    ],
    dinner: [
      { dish_name: "Mixed Boiled Veg", category: "main", is_veg: true },
      { dish_name: "Masoor Dal", category: "side", is_veg: true },
      { dish_name: "Steamed Rice", category: "rice", is_veg: true },
    ],
  },
  {
    meal_date: "2026-12-27",
    breakfast: [
      { dish_name: "Chole Bhature", category: "main", is_veg: true },
      { dish_name: "Pickled Onion Salad", category: "side", is_veg: true },
      { dish_name: "Masala Chai", category: "beverage", is_veg: true },
    ],
    lunch: [
      { dish_name: "Chicken Curry", category: "main", is_veg: false },
      { dish_name: "Matar Paneer", category: "main", is_veg: true },
      { dish_name: "Peas Pulao", category: "rice", is_veg: true },
    ],
    dinner: [
      { dish_name: "Chole Masala", category: "main", is_veg: true },
      { dish_name: "Stuffed Kulcha", category: "bread", is_veg: true },
      { dish_name: "Gulab Jamun", category: "dessert", is_veg: true },
    ],
  },
];

export function buildDemoSeedBundle(): DemoSeedBundle {
  const datasetTag = DEMO_DATASET_TAG;

  // A. Profiles: 33 students (11 per block A/B/C) + 1 warden = 34 total.
  const profiles: DemoProfileSeed[] = [];
  const profileByCode = new Map<string, DemoProfileSeed>();

  const blocks: readonly HostelBlock[] = ["A", "B", "C"];
  const dietCycle: readonly DietaryPref[] = [
    "veg",
    "veg",
    "non_veg",
    "eggetarian",
  ];

  for (const block of blocks) {
    const names = STUDENT_NAMES_BY_BLOCK[block];
    names.forEach((displayName, index) => {
      const seq = String(index + 1).padStart(2, "0");
      const profileCode = `STU-${block}${seq}`;
      const roomNum = `${block}-${101 + index}`;
      const preferredSlot: DeliverySlot = index % 2 === 0 ? "19:45" : "20:30";
      const dietaryPref = dietCycle[index % dietCycle.length] ?? "veg";

      const profile: DemoProfileSeed = {
        id: deterministicUuid(`profile:${profileCode}`),
        profile_code: profileCode,
        display_name: displayName,
        role: "student",
        hostel_block: block,
        room_label: roomNum,
        preferred_slot: preferredSlot,
        dietary_pref: dietaryPref,
        dataset_tag: datasetTag,
      };
      profiles.push(profile);
      profileByCode.set(profileCode, profile);
    });
  }

  const warden: DemoProfileSeed = {
    id: deterministicUuid("profile:WRD-001"),
    profile_code: "WRD-001",
    display_name: "Dr. Kavita Menon",
    role: "warden",
    hostel_block: null,
    room_label: "Mess Office",
    preferred_slot: null,
    dietary_pref: "veg",
    dataset_tag: datasetTag,
  };
  profiles.push(warden);
  profileByCode.set(warden.profile_code, warden);

  const requireProfile = (code: string): DemoProfileSeed => {
    const found = profileByCode.get(code);
    if (!found) {
      throw new Error(`Missing demo profile code: ${code}`);
    }
    return found;
  };

  // B. Weekly Mess Menu: 1 menu header + 63 dishes (7 days x 3 meals x 3 dishes).
  const menuId = deterministicUuid("menu:2026-12-21:campus");
  const menus: DemoMenuSeed[] = [
    {
      id: menuId,
      title: "Hostel Weekly Mess Menu (Demo Week)",
      week_start_date: "2026-12-21",
      hostel_block: null,
      status: "published",
      source_label: "demo_fixture",
      uploaded_by: warden.id,
      dataset_tag: datasetTag,
    },
  ];

  const menuItems: DemoMenuItemSeed[] = [];
  const itemByKey = new Map<string, DemoMenuItemSeed>();

  for (const day of WEEKLY_MENU) {
    const meals: readonly [MealType, readonly DishSpec[]][] = [
      ["breakfast", day.breakfast],
      ["lunch", day.lunch],
      ["dinner", day.dinner],
    ];
    for (const [mealType, dishes] of meals) {
      dishes.forEach((dish, index) => {
        const key = `${day.meal_date}:${mealType}:${dish.dish_name}`;
        const item: DemoMenuItemSeed = {
          id: deterministicUuid(`menu_item:${key}`),
          menu_id: menuId,
          meal_date: day.meal_date,
          meal_type: mealType,
          dish_name: dish.dish_name,
          category: dish.category,
          is_veg: dish.is_veg,
          display_order: index + 1,
        };
        menuItems.push(item);
        itemByKey.set(key, item);
      });
    }
  }

  const requireDish = (
    mealDate: string,
    mealType: MealType,
    dishName: string,
  ): DemoMenuItemSeed => {
    const key = `${mealDate}:${mealType}:${dishName}`;
    const found = itemByKey.get(key);
    if (!found) {
      throw new Error(`Missing demo dish: ${key}`);
    }
    return found;
  };

  // C. Mess Pulse ratings: plausible spread with clear low-rated dinner dishes.
  const ratingSpecs: readonly {
    dish: [string, MealType, string];
    ratings: readonly [string, number, string | null][];
  }[] = [
    // Low-rated Monday dinner (skip trigger)
    {
      dish: ["2026-12-21", "dinner", "Lauki Chana Dal"],
      ratings: [
        ["STU-A01", 1, "Very bland and watery tonight."],
        ["STU-A02", 2, "Skip night for most of Block A."],
        ["STU-A03", 1, "Lauki again without enough seasoning."],
        ["STU-B01", 2, "Need more spice or a side dish."],
        ["STU-B02", 1, "Hardly touched my plate."],
        ["STU-C03", 2, "Too repetitive on Mondays."],
        ["STU-C04", 1, "Definitely ordering in next week."],
        ["STU-A05", 2, null],
      ],
    },
    // Low-rated Wednesday dinner (skip trigger)
    {
      dish: ["2026-12-23", "dinner", "Tinda Masala"],
      ratings: [
        ["STU-C01", 1, "Nobody likes tinda on exam week."],
        ["STU-C02", 1, "Under-cooked again."],
        ["STU-A04", 2, "Skipping dinner for sure."],
        ["STU-B04", 1, "Please swap this out of the menu."],
        ["STU-B05", 2, "Not filling at all."],
        ["STU-C05", 2, null],
        ["STU-A06", 1, "Strong skip signal."],
      ],
    },
    {
      dish: ["2026-12-23", "dinner", "Watery Yellow Dal"],
      ratings: [
        ["STU-C01", 2, "Needs thicker tadka."],
        ["STU-C02", 1, "Basically salted water."],
        ["STU-B06", 2, "Paired poorly with plain roti."],
        ["STU-A07", 2, null],
      ],
    },
    // Low-rated Saturday dinner (skip trigger)
    {
      dish: ["2026-12-26", "dinner", "Mixed Boiled Veg"],
      ratings: [
        ["STU-A08", 1, "Zero flavor."],
        ["STU-B07", 2, "Fine if sick, bad for Saturday night."],
        ["STU-C06", 2, "Everyone orders out on Saturdays."],
        ["STU-B08", 1, null],
      ],
    },
    // Well-rated dinners
    {
      dish: ["2026-12-22", "dinner", "Paneer Butter Masala"],
      ratings: [
        ["STU-A01", 5, "Best dinner of the week."],
        ["STU-B01", 5, "Fresh paneer and rich gravy."],
        ["STU-C01", 4, "Really good with butter naan."],
        ["STU-A09", 5, null],
        ["STU-B09", 4, "Worth staying in the mess for."],
      ],
    },
    {
      dish: ["2026-12-25", "dinner", "Hyderabadi Veg Biryani"],
      ratings: [
        ["STU-A02", 5, "Great aroma and portion size."],
        ["STU-B02", 4, "Salan made it awesome."],
        ["STU-C02", 5, "No skips tonight!"],
        ["STU-C07", 5, null],
      ],
    },
    {
      dish: ["2026-12-27", "dinner", "Gulab Jamun"],
      ratings: [
        ["STU-A03", 5, "Warm and soft."],
        ["STU-B03", 5, "Sunday treat never misses."],
        ["STU-C08", 4, null],
      ],
    },
    // Moderate Thursday dinner
    {
      dish: ["2026-12-24", "dinner", "Aloo Matar"],
      ratings: [
        ["STU-A10", 3, "Average, decent for a quick meal."],
        ["STU-B10", 3, null],
        ["STU-C09", 4, "Warm paratha helped."],
      ],
    },
    // Breakfast ratings
    {
      dish: ["2026-12-21", "breakfast", "Kanda Poha"],
      ratings: [
        ["STU-A01", 4, "Fresh lime and peanuts."],
        ["STU-B01", 3, "Good start."],
        ["STU-C01", 4, null],
      ],
    },
    {
      dish: ["2026-12-22", "breakfast", "Idli Sambar"],
      ratings: [
        ["STU-A04", 4, "Soft idlis."],
        ["STU-B04", 4, null],
        ["STU-C10", 3, "Sambar could be hotter."],
      ],
    },
    {
      dish: ["2026-12-25", "breakfast", "Masala Dosa"],
      ratings: [
        ["STU-A05", 5, "Crispy and tasty."],
        ["STU-B07", 5, "Worth waking up early."],
        ["STU-C03", 4, null],
      ],
    },
    {
      dish: ["2026-12-27", "breakfast", "Chole Bhature"],
      ratings: [
        ["STU-A11", 5, "Sunday classic."],
        ["STU-B11", 4, null],
      ],
    },
    // Lunch ratings
    {
      dish: ["2026-12-21", "lunch", "Rajma Masala"],
      ratings: [
        ["STU-A02", 5, "Comfort food."],
        ["STU-B02", 4, null],
        ["STU-C04", 4, "Pairs great with rice."],
      ],
    },
    {
      dish: ["2026-12-22", "lunch", "Kadhi Pakora"],
      ratings: [
        ["STU-A06", 3, "A bit too sour."],
        ["STU-B06", 4, "Liked the pakoras."],
      ],
    },
    {
      dish: ["2026-12-23", "lunch", "Bhindi Masala"],
      ratings: [
        ["STU-A07", 4, "Crispy and dry."],
        ["STU-C05", 3, null],
      ],
    },
    {
      dish: ["2026-12-25", "lunch", "Palak Paneer"],
      ratings: [
        ["STU-A08", 4, "Creamy gravy."],
        ["STU-B08", 4, null],
      ],
    },
    {
      dish: ["2026-12-27", "lunch", "Chicken Curry"],
      ratings: [
        ["STU-A03", 5, "Well spiced."],
        ["STU-B03", 4, "Good gravy."],
        ["STU-C11", 5, null],
      ],
    },
  ];

  const pulseRatings: DemoPulseRatingSeed[] = [];
  for (const spec of ratingSpecs) {
    const [mealDate, mealType, dishName] = spec.dish;
    const item = requireDish(mealDate, mealType, dishName);
    for (const [profileCode, rating, comment] of spec.ratings) {
      const user = requireProfile(profileCode);
      pulseRatings.push({
        id: deterministicUuid(`pulse:${profileCode}:${item.id}`),
        user_id: user.id,
        menu_item_id: item.id,
        rating,
        comment,
        dataset_tag: datasetTag,
      });
    }
  }

  // D. Skip Pacts: 12 pacts across blocks A/B/C and both 19:45 & 20:30 slots.
  interface SkipPactSpec {
    code: string;
    profileCode: string;
    mealDate: string;
    mealType: MealType;
    slotTime: DeliverySlot;
    status: "active" | "batched" | "cancelled";
    reason: string;
    cancelledAt: string | null;
    food: {
      restaurantId: string;
      restaurantName: string;
      itemId: string;
      itemName: string;
      quantity: number;
      unitPricePaise: number;
    } | null;
  }

  const skipPactSpecs: readonly SkipPactSpec[] = [
    // Block A - Mon dinner (19:45, batched)
    {
      code: "PACT-2026-12-21-STU-A01",
      profileCode: "STU-A01",
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "19:45",
      status: "batched",
      reason: "Skipping Lauki Chana Dal dinner.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-101",
        itemName: "Paneer Tikka Rice Bowl",
        quantity: 1,
        unitPricePaise: 21900,
      },
    },
    {
      code: "PACT-2026-12-21-STU-A02",
      profileCode: "STU-A02",
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "19:45",
      status: "batched",
      reason: "Prefer protein bowl over Monday dinner.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-102",
        itemName: "Rajma Masala Khichdi Bowl",
        quantity: 1,
        unitPricePaise: 18900,
      },
    },
    {
      code: "PACT-2026-12-21-STU-A03",
      profileCode: "STU-A03",
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "19:45",
      status: "batched",
      reason: "Late lab + low-rated mess menu.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-002",
        restaurantName: "Deccan Biryani House (Demo)",
        itemId: "fixture-item-201",
        itemName: "Boneless Chicken Biryani",
        quantity: 1,
        unitPricePaise: 27900,
      },
    },
    // Block A - Wed dinner (20:30, active unbatched)
    {
      code: "PACT-2026-12-23-STU-A04",
      profileCode: "STU-A04",
      mealDate: "2026-12-23",
      mealType: "dinner",
      slotTime: "20:30",
      status: "active",
      reason: "Skipping Tinda Masala night.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-003",
        restaurantName: "Tandoor Express (Demo)",
        itemId: "fixture-item-301",
        itemName: "Dal Makhani Mini Meal",
        quantity: 1,
        unitPricePaise: 19900,
      },
    },
    // Block B - Mon dinner (20:30, batched)
    {
      code: "PACT-2026-12-21-STU-B01",
      profileCode: "STU-B01",
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "20:30",
      status: "batched",
      reason: "Ordering with Block B floor mates.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-003",
        restaurantName: "Tandoor Express (Demo)",
        itemId: "fixture-item-302",
        itemName: "Kadhai Paneer Combo",
        quantity: 1,
        unitPricePaise: 24900,
      },
    },
    {
      code: "PACT-2026-12-21-STU-B02",
      profileCode: "STU-B02",
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "20:30",
      status: "batched",
      reason: "Low pulse score on Monday dinner.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-002",
        restaurantName: "Deccan Biryani House (Demo)",
        itemId: "fixture-item-202",
        itemName: "Subz Dum Biryani",
        quantity: 1,
        unitPricePaise: 22900,
      },
    },
    {
      code: "PACT-2026-12-21-STU-B03",
      profileCode: "STU-B03",
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "20:30",
      status: "batched",
      reason: "Gym session finishes around 8 PM.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-001",
        restaurantName: "Campus Bowl Kitchen (Demo)",
        itemId: "fixture-item-103",
        itemName: "Tandoori Chicken Quinoa Bowl",
        quantity: 2,
        unitPricePaise: 25900,
      },
    },
    // Block B - Wed dinner (19:45, active unbatched)
    {
      code: "PACT-2026-12-23-STU-B04",
      profileCode: "STU-B04",
      mealDate: "2026-12-23",
      mealType: "dinner",
      slotTime: "19:45",
      status: "active",
      reason: "Skipping Wednesday watery dal dinner.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-004",
        restaurantName: "South Tiffin Point (Demo)",
        itemId: "fixture-item-401",
        itemName: "Ghee Roast Dosa Platter",
        quantity: 1,
        unitPricePaise: 14900,
      },
    },
    // Block C - Wed dinner (19:45, batched)
    {
      code: "PACT-2026-12-23-STU-C01",
      profileCode: "STU-C01",
      mealDate: "2026-12-23",
      mealType: "dinner",
      slotTime: "19:45",
      status: "batched",
      reason: "Exam prep group order.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-005",
        restaurantName: "Spice Route Tiffins (Demo)",
        itemId: "fixture-item-501",
        itemName: "Egg Bhurji Roll Combo",
        quantity: 2,
        unitPricePaise: 16900,
      },
    },
    {
      code: "PACT-2026-12-23-STU-C02",
      profileCode: "STU-C02",
      mealDate: "2026-12-23",
      mealType: "dinner",
      slotTime: "19:45",
      status: "batched",
      reason: "Skipping Tinda Masala.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-005",
        restaurantName: "Spice Route Tiffins (Demo)",
        itemId: "fixture-item-502",
        itemName: "Paneer Bhurji Kulcha Pack",
        quantity: 1,
        unitPricePaise: 20900,
      },
    },
    // Block C - Sat dinner (20:30, active unbatched)
    {
      code: "PACT-2026-12-26-STU-C06",
      profileCode: "STU-C06",
      mealDate: "2026-12-26",
      mealType: "dinner",
      slotTime: "20:30",
      status: "active",
      reason: "Skipping Saturday mixed boiled veg.",
      cancelledAt: null,
      food: {
        restaurantId: "fixture-rest-002",
        restaurantName: "Deccan Biryani House (Demo)",
        itemId: "fixture-item-203",
        itemName: "Hyderabadi Paneer Biryani",
        quantity: 1,
        unitPricePaise: 23900,
      },
    },
    // Block C - Mon dinner (20:30, cancelled in place)
    {
      code: "PACT-2026-12-21-STU-C03",
      profileCode: "STU-C03",
      mealDate: "2026-12-21",
      mealType: "dinner",
      slotTime: "20:30",
      status: "cancelled",
      reason: "Decided to eat in the mess with visiting friends.",
      cancelledAt: "2026-12-21T11:30:00.000Z",
      food: null,
    },
  ];

  const skipPacts: DemoSkipPactSeed[] = [];
  const foodIntents: DemoFoodIntentSeed[] = [];
  const pactByProfileAndDate = new Map<string, DemoSkipPactSeed>();
  const intentByPactId = new Map<string, DemoFoodIntentSeed>();

  for (const spec of skipPactSpecs) {
    const user = requireProfile(spec.profileCode);
    if (!user.hostel_block) {
      throw new Error(`Student profile ${spec.profileCode} missing hostel_block`);
    }
    const pactId = deterministicUuid(`skip_pact:${spec.code}`);
    const pact: DemoSkipPactSeed = {
      id: pactId,
      user_id: user.id,
      meal_date: spec.mealDate,
      meal_type: spec.mealType,
      slot_time: spec.slotTime,
      hostel_block: user.hostel_block,
      status: spec.status,
      reason: spec.reason,
      cancelled_at: spec.cancelledAt,
      dataset_tag: datasetTag,
    };
    skipPacts.push(pact);
    pactByProfileAndDate.set(`${spec.profileCode}:${spec.mealDate}`, pact);

    if (spec.food) {
      const intentId = deterministicUuid(`food_intent:${spec.code}`);
      const intent: DemoFoodIntentSeed = {
        id: intentId,
        skip_pact_id: pactId,
        data_source: "demo_fixture",
        swiggy_restaurant_id: spec.food.restaurantId,
        restaurant_name: spec.food.restaurantName,
        swiggy_item_id: spec.food.itemId,
        item_name: spec.food.itemName,
        quantity: spec.food.quantity,
        unit_price_paise: spec.food.unitPricePaise,
        currency: "INR",
        source_reference: `demo_fixture:${spec.code}`,
        source_payload: {
          fixture: true,
          note: "Synthetic demo fixture; not a live Swiggy MCP result.",
          seeded_at_week: "2026-12-21",
        },
        dataset_tag: datasetTag,
      };
      foodIntents.push(intent);
      intentByPactId.set(pactId, intent);
    }
  }

  // F. Sample Batches & Members
  const batchSpecs: readonly {
    batchCode: string;
    mealDate: string;
    mealType: MealType;
    hostelBlock: HostelBlock;
    slotTime: DeliverySlot;
    captainCode: string;
    status: BatchStatus;
    deliveryFeePaise: number;
    estimatedSavingsPaise: number;
    notes: string;
    members: readonly {
      profileCode: string;
      status: BatchMemberStatus;
      generateOtpHash: boolean;
      otpExpiresAt: string | null;
      verifiedAt: string | null;
    }[];
  }[] = [
    {
      batchCode: "BATCH-2026-12-21-A-1945",
      mealDate: "2026-12-21",
      mealType: "dinner",
      hostelBlock: "A",
      slotTime: "19:45",
      captainCode: "STU-A01",
      status: "ready",
      deliveryFeePaise: 3900,
      estimatedSavingsPaise: 7800,
      notes: "Demo Block A dinner batch ready for handoff verification.",
      members: [
        {
          profileCode: "STU-A01",
          status: "verified",
          generateOtpHash: true,
          otpExpiresAt: "2026-12-21T15:30:00.000Z",
          verifiedAt: "2026-12-21T14:20:00.000Z",
        },
        {
          profileCode: "STU-A02",
          status: "verified",
          generateOtpHash: true,
          otpExpiresAt: "2026-12-21T15:30:00.000Z",
          verifiedAt: "2026-12-21T14:22:00.000Z",
        },
        {
          profileCode: "STU-A03",
          status: "joined",
          generateOtpHash: true,
          otpExpiresAt: "2026-12-21T15:30:00.000Z",
          verifiedAt: null,
        },
      ],
    },
    {
      batchCode: "BATCH-2026-12-21-B-2030",
      mealDate: "2026-12-21",
      mealType: "dinner",
      hostelBlock: "B",
      slotTime: "20:30",
      captainCode: "STU-B01",
      status: "forming",
      deliveryFeePaise: 4500,
      estimatedSavingsPaise: 9000,
      notes: "Demo Block B batch forming; OTP hashes deferred to workflow.",
      members: [
        {
          profileCode: "STU-B01",
          status: "joined",
          generateOtpHash: false,
          otpExpiresAt: null,
          verifiedAt: null,
        },
        {
          profileCode: "STU-B02",
          status: "joined",
          generateOtpHash: false,
          otpExpiresAt: null,
          verifiedAt: null,
        },
        {
          profileCode: "STU-B03",
          status: "joined",
          generateOtpHash: false,
          otpExpiresAt: null,
          verifiedAt: null,
        },
      ],
    },
    {
      batchCode: "BATCH-2026-12-23-C-1945",
      mealDate: "2026-12-23",
      mealType: "dinner",
      hostelBlock: "C",
      slotTime: "19:45",
      captainCode: "STU-C01",
      status: "completed",
      deliveryFeePaise: 3500,
      estimatedSavingsPaise: 3500,
      notes: "Demo Block C completed batch for Wednesday dinner.",
      members: [
        {
          profileCode: "STU-C01",
          status: "picked_up",
          generateOtpHash: true,
          otpExpiresAt: "2026-12-23T15:30:00.000Z",
          verifiedAt: "2026-12-23T14:25:00.000Z",
        },
        {
          profileCode: "STU-C02",
          status: "picked_up",
          generateOtpHash: true,
          otpExpiresAt: "2026-12-23T15:30:00.000Z",
          verifiedAt: "2026-12-23T14:27:00.000Z",
        },
      ],
    },
  ];

  const batchRuns: DemoBatchRunSeed[] = [];
  const batchMembers: DemoBatchMemberSeed[] = [];
  const batchIdByCode = new Map<string, string>();

  for (const spec of batchSpecs) {
    const captain = requireProfile(spec.captainCode);
    const batchId = deterministicUuid(`batch_run:${spec.batchCode}`);
    batchIdByCode.set(spec.batchCode, batchId);

    batchRuns.push({
      id: batchId,
      batch_code: spec.batchCode,
      meal_date: spec.mealDate,
      meal_type: spec.mealType,
      hostel_block: spec.hostelBlock,
      slot_time: spec.slotTime,
      captain_user_id: captain.id,
      status: spec.status,
      delivery_fee_paise: spec.deliveryFeePaise,
      estimated_savings_paise: spec.estimatedSavingsPaise,
      notes: spec.notes,
      dataset_tag: datasetTag,
    });

    for (const memberSpec of spec.members) {
      const user = requireProfile(memberSpec.profileCode);
      const pact = pactByProfileAndDate.get(
        `${memberSpec.profileCode}:${spec.mealDate}`,
      );
      if (!pact) {
        throw new Error(
          `Missing skip pact for batch member ${memberSpec.profileCode} on ${spec.mealDate}`,
        );
      }
      const intent = intentByPactId.get(pact.id);
      if (!intent) {
        throw new Error(
          `Missing food intent for batch member ${memberSpec.profileCode} on ${spec.mealDate}`,
        );
      }

      const memberKey = `${spec.batchCode}:${memberSpec.profileCode}`;
      batchMembers.push({
        id: deterministicUuid(`batch_member:${memberKey}`),
        batch_id: batchId,
        user_id: user.id,
        skip_pact_id: pact.id,
        food_intent_id: intent.id,
        status: memberSpec.status,
        otp_hash: memberSpec.generateOtpHash
          ? createSyntheticOtpHash(memberKey)
          : null,
        otp_expires_at: memberSpec.otpExpiresAt,
        verified_at: memberSpec.verifiedAt,
      });
    }
  }

  // G. Synthetic MCP call logs marked strictly as demo_fixture.
  const stuA01 = requireProfile("STU-A01");
  const stuB01 = requireProfile("STU-B01");
  const pactA01 = pactByProfileAndDate.get("STU-A01:2026-12-21") ?? null;
  const pactB01 = pactByProfileAndDate.get("STU-B01:2026-12-21") ?? null;
  const batchA = batchIdByCode.get("BATCH-2026-12-21-A-1945") ?? null;
  const batchB = batchIdByCode.get("BATCH-2026-12-21-B-2030") ?? null;
  const batchC = batchIdByCode.get("BATCH-2026-12-23-C-1945") ?? null;

  const mcpCallLogs: DemoMcpLogSeed[] = [
    {
      id: deterministicUuid("mcp_log:001"),
      user_id: stuA01.id,
      skip_pact_id: pactA01?.id ?? null,
      batch_id: batchA,
      tool_name: "fixture_search_restaurants",
      data_source: "demo_fixture",
      status: "success",
      latency_ms: 42,
      request_summary: { fixture: true, query: "rice bowl", block: "A" },
      response_summary: { fixture: true, matched_restaurants: 3 },
      error_code: null,
      dataset_tag: datasetTag,
    },
    {
      id: deterministicUuid("mcp_log:002"),
      user_id: stuA01.id,
      skip_pact_id: pactA01?.id ?? null,
      batch_id: batchA,
      tool_name: "fixture_get_menu",
      data_source: "demo_fixture",
      status: "success",
      latency_ms: 58,
      request_summary: { fixture: true, restaurant_id: "fixture-rest-001" },
      response_summary: { fixture: true, items_returned: 3 },
      error_code: null,
      dataset_tag: datasetTag,
    },
    {
      id: deterministicUuid("mcp_log:003"),
      user_id: stuB01.id,
      skip_pact_id: pactB01?.id ?? null,
      batch_id: batchB,
      tool_name: "fixture_estimate_batch_fee",
      data_source: "demo_fixture",
      status: "success",
      latency_ms: 35,
      request_summary: { fixture: true, member_count: 3, slot: "20:30" },
      response_summary: { fixture: true, delivery_fee_paise: 4500 },
      error_code: null,
      dataset_tag: datasetTag,
    },
    {
      id: deterministicUuid("mcp_log:004"),
      user_id: null,
      skip_pact_id: null,
      batch_id: batchC,
      tool_name: "fixture_sync_batch_status",
      data_source: "demo_fixture",
      status: "timeout",
      latency_ms: 2500,
      request_summary: { fixture: true, batch_code: "BATCH-2026-12-23-C-1945" },
      response_summary: { fixture: true, note: "Simulated timeout log entry" },
      error_code: "FIXTURE_TIMEOUT",
      dataset_tag: datasetTag,
    },
  ];

  return {
    datasetTag,
    profiles,
    menus,
    menuItems,
    pulseRatings,
    skipPacts,
    foodIntents,
    batchRuns,
    batchMembers,
    mcpCallLogs,
  };
}
