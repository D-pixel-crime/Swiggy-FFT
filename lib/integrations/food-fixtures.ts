import {
  formatPricePaiseToInr,
  type DietaryPref,
  type MenuCategory,
  type MenuItem,
  type Restaurant,
  type RestaurantMenu,
} from "@/lib/domain";

interface FixtureMenuItemRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly pricePaise: number;
  readonly dietary: DietaryPref;
  readonly tags: readonly string[];
  readonly isAvailable: boolean;
}

interface FixtureMenuCategoryRecord {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly items: readonly FixtureMenuItemRecord[];
}

interface FixtureRestaurantRecord {
  readonly id: string;
  readonly name: string;
  readonly cuisines: readonly string[];
  readonly tags: readonly string[];
  readonly description: string;
  readonly locality: string;
  readonly ratingLabel: string;
  readonly deliveryTimeLabel: string;
  readonly priceForTwoLabel: string;
  readonly isOpen: boolean;
  readonly categories: readonly FixtureMenuCategoryRecord[];
}

const DEMO_SOURCE = "demo_fixture" as const;
const DIETARY_ORDER: readonly DietaryPref[] = ["veg", "eggetarian", "non_veg"];

function assertServerContext(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "Demo food discovery fixtures must only be accessed in a server environment.",
    );
  }
}

/**
 * Deterministic local demo catalog for college-hostel food discovery.
 *
 * - Restaurants 1–5 and their seeded item IDs/names/prices stay aligned with
 *   `scripts/demo-seed-data.ts` (`food_intents`) so fixtures never drift.
 * - All entries are fictional demo data (`dataSource: "demo_fixture"`, `isDemoData: true`).
 * - Never represents live restaurant availability, pricing, or delivery estimates.
 */
const DEMO_RESTAURANT_RECORDS: readonly FixtureRestaurantRecord[] = [
  {
    id: "fixture-rest-001",
    name: "Campus Bowl Kitchen (Demo)",
    cuisines: ["North Indian", "Bowls", "Healthy"],
    tags: ["meal", "protein-rich", "hostel-favorite", "budget"],
    description:
      "One-bowl rice, khichdi, and quinoa meals tailored for quick hostel dinners and post-gym recovery.",
    locality: "North Gate Market",
    ratingLabel: "4.4",
    deliveryTimeLabel: "20–25 mins",
    priceForTwoLabel: "₹400 for two",
    isOpen: true,
    categories: [
      {
        id: "fixture-cat-101",
        name: "Signature Rice Bowls",
        description: "Filling single-serve dinner bowls with gravy and sides.",
        items: [
          {
            id: "fixture-item-101",
            name: "Paneer Tikka Rice Bowl",
            description:
              "Char-grilled paneer cubes tossed in spiced makhani gravy over jeera rice with mint chutney.",
            pricePaise: 21900,
            dietary: "veg",
            tags: ["meal", "bestseller", "high-protein"],
            isAvailable: true,
          },
          {
            id: "fixture-item-102",
            name: "Rajma Masala Khichdi Bowl",
            description:
              "Homestyle rajma paired with comforting moong dal khichdi and crisp papad.",
            pricePaise: 18900,
            dietary: "veg",
            tags: ["meal", "comfort", "budget"],
            isAvailable: true,
          },
          {
            id: "fixture-item-103",
            name: "Tandoori Chicken Quinoa Bowl",
            description:
              "Smoky tandoori chicken breast over herb quinoa, roasted veggies, and hung-curd dip.",
            pricePaise: 25900,
            dietary: "non_veg",
            tags: ["meal", "high-protein", "gym-pick"],
            isAvailable: true,
          },
        ],
      },
      {
        id: "fixture-cat-102",
        name: "Light Sides & Drinks",
        description: "Refreshing add-ons and crunchy evening snacks.",
        items: [
          {
            id: "fixture-item-104",
            name: "Masala Chaas Bottle",
            description: "Chilled spiced buttermilk with roasted cumin, mint, and black salt.",
            pricePaise: 4900,
            dietary: "veg",
            tags: ["beverage", "snack", "budget"],
            isAvailable: true,
          },
          {
            id: "fixture-item-105",
            name: "Peri-Peri Makhana Cup",
            description: "Dry-roasted fox nuts tossed in tangy peri-peri seasoning.",
            pricePaise: 6900,
            dietary: "veg",
            tags: ["snack", "light-bite"],
            isAvailable: true,
          },
        ],
      },
    ],
  },
  {
    id: "fixture-rest-002",
    name: "Deccan Biryani House (Demo)",
    cuisines: ["Biryani", "Hyderabadi"],
    tags: ["meal", "group-order", "hostel-favorite"],
    description:
      "Fragrant slow-cooked dum biryanis served with mirchi ka salan and onion raita for wing nights.",
    locality: "East Hostel Road",
    ratingLabel: "4.5",
    deliveryTimeLabel: "25–35 mins",
    priceForTwoLabel: "₹500 for two",
    isOpen: true,
    categories: [
      {
        id: "fixture-cat-201",
        name: "Dum Biryani Bowls",
        description: "Long-grain basmati biryanis sealed and steamed to order.",
        items: [
          {
            id: "fixture-item-201",
            name: "Boneless Chicken Biryani",
            description:
              "Spicy marinated boneless chicken layered with saffron basmati rice, salan, and raita.",
            pricePaise: 27900,
            dietary: "non_veg",
            tags: ["meal", "bestseller", "spicy"],
            isAvailable: true,
          },
          {
            id: "fixture-item-202",
            name: "Subz Dum Biryani",
            description:
              "Mixed seasonal vegetables and caramelized onions slow-cooked with whole spices.",
            pricePaise: 22900,
            dietary: "veg",
            tags: ["meal", "comfort"],
            isAvailable: true,
          },
          {
            id: "fixture-item-203",
            name: "Hyderabadi Paneer Biryani",
            description:
              "Marinated paneer tikka layered with spiced biryani rice and fried shallots.",
            pricePaise: 23900,
            dietary: "veg",
            tags: ["meal", "bestseller"],
            isAvailable: true,
          },
        ],
      },
      {
        id: "fixture-cat-202",
        name: "Mini Bowls & Sides",
        description: "Solo-sized biryani portions and extra accompaniments.",
        items: [
          {
            id: "fixture-item-204",
            name: "Double Egg Biryani Mini",
            description:
              "Two masala-seared boiled eggs served over fragrant Hyderabadi rice with raita.",
            pricePaise: 19900,
            dietary: "eggetarian",
            tags: ["meal", "budget"],
            isAvailable: true,
          },
          {
            id: "fixture-item-205",
            name: "Extra Raita & Salan Cup",
            description: "Cooling boondi-onion raita paired with nutty peanut mirchi salan.",
            pricePaise: 4500,
            dietary: "veg",
            tags: ["side", "snack"],
            isAvailable: true,
          },
        ],
      },
    ],
  },
  {
    id: "fixture-rest-003",
    name: "Tandoor Express (Demo)",
    cuisines: ["North Indian", "Mughlai", "Tandoor"],
    tags: ["meal", "combo", "comfort"],
    description:
      "Classic North Indian mini meals, smoky tandoori starters, and butter-naan dinner boxes.",
    locality: "Engineering Block Lane",
    ratingLabel: "4.2",
    deliveryTimeLabel: "25–30 mins",
    priceForTwoLabel: "₹450 for two",
    isOpen: true,
    categories: [
      {
        id: "fixture-cat-301",
        name: "Dinner Thalis & Combos",
        description: "Balanced curry, bread, and rice combos built for weeknights.",
        items: [
          {
            id: "fixture-item-301",
            name: "Dal Makhani Mini Meal",
            description:
              "Slow-simmered black lentils with two butter tandoori rotis and pickled onions.",
            pricePaise: 19900,
            dietary: "veg",
            tags: ["meal", "bestseller", "comfort"],
            isAvailable: true,
          },
          {
            id: "fixture-item-302",
            name: "Kadhai Paneer Combo",
            description:
              "Bell-pepper paneer gravy paired with jeera rice and flaky laccha paratha.",
            pricePaise: 24900,
            dietary: "veg",
            tags: ["meal", "spicy"],
            isAvailable: true,
          },
          {
            id: "fixture-item-303",
            name: "Butter Chicken Naan Box",
            description:
              "Creamy tomato chicken curry served with two garlic butter naan slices.",
            pricePaise: 26900,
            dietary: "non_veg",
            tags: ["meal", "bestseller"],
            isAvailable: true,
          },
        ],
      },
      {
        id: "fixture-cat-302",
        name: "Tandoori Starters",
        description: "Char-grilled evening bites with mint-coriander chutney.",
        items: [
          {
            id: "fixture-item-304",
            name: "Smoky Paneer Tikka (6 pcs)",
            description:
              "Yogurt-marinated paneer cubes roasted with capsicum and red onions.",
            pricePaise: 17900,
            dietary: "veg",
            tags: ["snack", "high-protein"],
            isAvailable: true,
          },
          {
            id: "fixture-item-305",
            name: "Malai Soya Chaap Skewers",
            description:
              "Cashew-cream marinated soya chaap finished in the clay oven.",
            pricePaise: 15900,
            dietary: "veg",
            tags: ["snack", "spicy"],
            isAvailable: false,
          },
        ],
      },
    ],
  },
  {
    id: "fixture-rest-004",
    name: "South Tiffin Point (Demo)",
    cuisines: ["South Indian", "Tiffins"],
    tags: ["meal", "snack", "budget", "pure-veg"],
    description:
      "Crisp dosas, fluffy idlis, hot sambar, and filter coffee for light dinners and study breaks.",
    locality: "Library Circle",
    ratingLabel: "4.6",
    deliveryTimeLabel: "15–20 mins",
    priceForTwoLabel: "₹280 for two",
    isOpen: true,
    categories: [
      {
        id: "fixture-cat-401",
        name: "Dosas & Platters",
        description: "Golden griddled dosas served with three chutneys and sambar.",
        items: [
          {
            id: "fixture-item-401",
            name: "Ghee Roast Dosa Platter",
            description:
              "Crisp cone-roasted dosa drizzled with ghee, paired with coconut, tomato, and mint chutneys.",
            pricePaise: 14900,
            dietary: "veg",
            tags: ["meal", "bestseller", "crispy"],
            isAvailable: true,
          },
          {
            id: "fixture-item-402",
            name: "Mysore Masala Dosa",
            description:
              "Spiced red-garlic chutney dosa stuffed with classic potato palya.",
            pricePaise: 12900,
            dietary: "veg",
            tags: ["meal", "spicy", "budget"],
            isAvailable: true,
          },
        ],
      },
      {
        id: "fixture-cat-402",
        name: "Quick Tiffin Snacks",
        description: "Light South Indian staples and evening brews.",
        items: [
          {
            id: "fixture-item-403",
            name: "Thatte Idli & Vada Combo",
            description:
              "Soft plate idli dusted with podi masala alongside one crispy medu vada.",
            pricePaise: 9900,
            dietary: "veg",
            tags: ["snack", "budget", "comfort"],
            isAvailable: true,
          },
          {
            id: "fixture-item-404",
            name: "Kumbakonam Filter Coffee",
            description: "Strong decoction filter coffee frothed with hot milk.",
            pricePaise: 4500,
            dietary: "veg",
            tags: ["beverage", "snack"],
            isAvailable: true,
          },
        ],
      },
    ],
  },
  {
    id: "fixture-rest-005",
    name: "Spice Route Tiffins (Demo)",
    cuisines: ["Rolls", "Street Food", "North Indian"],
    tags: ["meal", "snack", "quick-bite", "late-night"],
    description:
      "Griddled kathi rolls, stuffed kulcha packs, and chai-time snacks built for late lab nights.",
    locality: "South Campus Plaza",
    ratingLabel: "4.3",
    deliveryTimeLabel: "20–25 mins",
    priceForTwoLabel: "₹320 for two",
    isOpen: true,
    categories: [
      {
        id: "fixture-cat-501",
        name: "Rolls & Kulcha Packs",
        description: "Handheld wraps and warm kulcha meal boxes.",
        items: [
          {
            id: "fixture-item-501",
            name: "Egg Bhurji Roll Combo",
            description:
              "Spiced scrambled eggs wrapped in flaky paratha with onion slaw and masala fries.",
            pricePaise: 16900,
            dietary: "eggetarian",
            tags: ["meal", "snack", "bestseller", "late-night"],
            isAvailable: true,
          },
          {
            id: "fixture-item-502",
            name: "Paneer Bhurji Kulcha Pack",
            description:
              "Two buttered kulchas served with tangy grated paneer bhurji and green chutney.",
            pricePaise: 20900,
            dietary: "veg",
            tags: ["meal", "comfort"],
            isAvailable: true,
          },
          {
            id: "fixture-item-503",
            name: "Double Chicken Kathi Roll",
            description:
              "Charred chicken tikka wrapped tightly with pickled onions and spicy garlic mayo.",
            pricePaise: 17900,
            dietary: "non_veg",
            tags: ["snack", "high-protein", "late-night"],
            isAvailable: true,
          },
        ],
      },
      {
        id: "fixture-cat-502",
        name: "Tea-Time Bites",
        description: "Canteen-style evening snacks and chai pairings.",
        items: [
          {
            id: "fixture-item-504",
            name: "Bun Maska & Cutting Chai",
            description:
              "Soft toasted sweet bun slathered with salted butter alongside cardamom chai.",
            pricePaise: 7900,
            dietary: "veg",
            tags: ["snack", "beverage", "budget"],
            isAvailable: true,
          },
        ],
      },
    ],
  },
  {
    id: "fixture-rest-006",
    name: "Wok & Steam Corner (Demo)",
    cuisines: ["Indo-Chinese", "Asian", "Momos"],
    tags: ["meal", "snack", "late-night", "spicy"],
    description:
      "Fiery wok-tossed noodles, fried rice bowls, and piping-hot momos near the main canteen.",
    locality: "Main Canteen Annex",
    ratingLabel: "4.1",
    deliveryTimeLabel: "20–30 mins",
    priceForTwoLabel: "₹340 for two",
    isOpen: true,
    categories: [
      {
        id: "fixture-cat-601",
        name: "Noodles & Fried Rice",
        description: "High-flame Indo-Chinese dinner mains.",
        items: [
          {
            id: "fixture-item-601",
            name: "Veg Burnt Garlic Noodles",
            description:
              "Wok-tossed noodles with crisp vegetables, soy glaze, and roasted garlic flakes.",
            pricePaise: 15900,
            dietary: "veg",
            tags: ["meal", "late-night", "budget"],
            isAvailable: true,
          },
          {
            id: "fixture-item-602",
            name: "Chicken Schezwan Fried Rice",
            description:
              "Spicy schezwan rice tossed with diced chicken, scallions, and chili oil.",
            pricePaise: 18900,
            dietary: "non_veg",
            tags: ["meal", "spicy", "bestseller"],
            isAvailable: true,
          },
          {
            id: "fixture-item-603",
            name: "Egg Hakka Noodles",
            description:
              "Classic street-style noodles stir-fried with scrambled egg and crisp cabbage.",
            pricePaise: 16900,
            dietary: "eggetarian",
            tags: ["meal", "quick-bite"],
            isAvailable: true,
          },
        ],
      },
      {
        id: "fixture-cat-602",
        name: "Steamed & Fried Momos",
        description: "Shareable dumpling plates with fiery red chutney.",
        items: [
          {
            id: "fixture-item-604",
            name: "Steamed Veg Momos (8 pcs)",
            description:
              "Thin-wrapped vegetable dumplings served with roasted tomato-chili dip.",
            pricePaise: 11900,
            dietary: "veg",
            tags: ["snack", "budget"],
            isAvailable: true,
          },
          {
            id: "fixture-item-605",
            name: "Kurkure Chicken Momos (6 pcs)",
            description:
              "Crunchy crumb-coated chicken momos paired with spicy garlic mayo.",
            pricePaise: 14900,
            dietary: "non_veg",
            tags: ["snack", "crispy", "spicy"],
            isAvailable: true,
          },
        ],
      },
    ],
  },
  {
    id: "fixture-rest-007",
    name: "Midnight Toast & Shakes (Demo)",
    cuisines: ["Fast Food", "Sandwiches", "Beverages"],
    tags: ["snack", "late-night", "quick-bite", "budget"],
    description:
      "Grilled club sandwiches, loaded Maggi bowls, and thick cold coffee for all-nighters.",
    locality: "Hostel Square Arcade",
    ratingLabel: "4.0",
    deliveryTimeLabel: "15–20 mins",
    priceForTwoLabel: "₹260 for two",
    isOpen: true,
    categories: [
      {
        id: "fixture-cat-701",
        name: "Grilled Sandwiches & Maggi",
        description: "Warm, comforting snacks ready in minutes.",
        items: [
          {
            id: "fixture-item-701",
            name: "Bombay Masala Cheese Toast",
            description:
              "Toasted triple-decker sandwich layered with spiced potato, veggies, and cheddar.",
            pricePaise: 10900,
            dietary: "veg",
            tags: ["snack", "bestseller", "comfort"],
            isAvailable: true,
          },
          {
            id: "fixture-item-702",
            name: "Double Egg Cheese Maggi",
            description:
              "Masala noodles cooked with folded egg, green chilies, and melted cheese.",
            pricePaise: 9500,
            dietary: "eggetarian",
            tags: ["snack", "late-night", "budget"],
            isAvailable: true,
          },
          {
            id: "fixture-item-703",
            name: "BBQ Chicken Club Sandwich",
            description:
              "Grilled smoky BBQ chicken strips, lettuce, and coleslaw on multigrain toast.",
            pricePaise: 14900,
            dietary: "non_veg",
            tags: ["snack", "high-protein"],
            isAvailable: true,
          },
        ],
      },
      {
        id: "fixture-cat-702",
        name: "Cold Coffee & Thick Shakes",
        description: "Chilled blended drinks for exam prep sessions.",
        items: [
          {
            id: "fixture-item-704",
            name: "Classic Hostel Cold Coffee",
            description:
              "Frothy dark-roast cold coffee blended with chilled milk and vanilla scoop.",
            pricePaise: 8900,
            dietary: "veg",
            tags: ["beverage", "snack", "bestseller", "budget"],
            isAvailable: true,
          },
          {
            id: "fixture-item-705",
            name: "Oreo Brownie Thick Shake",
            description:
              "Rich chocolate shake spun with crushed cookies and fudgy brownie chunks.",
            pricePaise: 12900,
            dietary: "veg",
            tags: ["beverage", "dessert"],
            isAvailable: false,
          },
        ],
      },
    ],
  },
  {
    id: "fixture-rest-008",
    name: "Oven Crust Pizzeria (Demo)",
    cuisines: ["Pizza", "Italian", "Snacks"],
    tags: ["meal", "snack", "group-order", "late-night"],
    description:
      "Hand-stretched 8-inch pizzas and garlic breadsticks ideal for hostel floor hangouts.",
    locality: "West Gate Plaza",
    ratingLabel: "4.3",
    deliveryTimeLabel: "30–35 mins",
    priceForTwoLabel: "₹480 for two",
    isOpen: false,
    categories: [
      {
        id: "fixture-cat-801",
        name: "Personal & Sharing Pizzas",
        description: "Stone-baked 8-inch pizzas with blistered crusts.",
        items: [
          {
            id: "fixture-item-801",
            name: "Farmhouse Veg Pizza (8\")",
            description:
              "Mozzarella, bell peppers, sweet corn, olives, and mushrooms over herbed marinara.",
            pricePaise: 22900,
            dietary: "veg",
            tags: ["meal", "group-order", "bestseller"],
            isAvailable: true,
          },
          {
            id: "fixture-item-802",
            name: "Peri-Peri Chicken Pizza (8\")",
            description:
              "Spicy peri-peri chicken chunks, red paprika, onions, and molten cheese.",
            pricePaise: 26900,
            dietary: "non_veg",
            tags: ["meal", "spicy", "group-order"],
            isAvailable: true,
          },
        ],
      },
      {
        id: "fixture-cat-802",
        name: "Sides & Garlic Bread",
        description: "Crunchy baked starters made for sharing.",
        items: [
          {
            id: "fixture-item-803",
            name: "Cheesy Garlic Breadsticks",
            description:
              "Warm garlic-butter breadsticks brushed with oregano and baked with mozzarella.",
            pricePaise: 11900,
            dietary: "veg",
            tags: ["snack", "group-order", "budget"],
            isAvailable: true,
          },
        ],
      },
    ],
  },
];

function deriveDietaryOptions(
  categories: readonly FixtureMenuCategoryRecord[],
): DietaryPref[] {
  const present = new Set<DietaryPref>();
  for (const category of categories) {
    for (const item of category.items) {
      present.add(item.dietary);
    }
  }
  return DIETARY_ORDER.filter((diet) => present.has(diet));
}

function buildRestaurant(record: FixtureRestaurantRecord): Restaurant {
  return {
    id: record.id,
    name: record.name,
    cuisines: [...record.cuisines],
    tags: [...record.tags],
    description: record.description,
    locality: record.locality,
    ratingLabel: record.ratingLabel,
    deliveryTimeLabel: record.deliveryTimeLabel,
    priceForTwoLabel: record.priceForTwoLabel,
    dietaryOptions: deriveDietaryOptions(record.categories),
    isOpen: record.isOpen,
    dataSource: DEMO_SOURCE,
    isDemoData: true,
  };
}

function buildMenuItem(
  restaurantId: string,
  categoryId: string,
  item: FixtureMenuItemRecord,
): MenuItem {
  return {
    id: item.id,
    restaurantId,
    categoryId,
    name: item.name,
    description: item.description,
    pricePaise: item.pricePaise,
    priceLabel: formatPricePaiseToInr(item.pricePaise),
    dietary: item.dietary,
    tags: [...item.tags],
    isAvailable: item.isAvailable,
    dataSource: DEMO_SOURCE,
    isDemoData: true,
  };
}

function buildMenuCategories(
  record: FixtureRestaurantRecord,
): MenuCategory[] {
  return record.categories.map((category) => ({
    id: category.id,
    name: category.name,
    ...(category.description !== undefined
      ? { description: category.description }
      : {}),
    items: category.items.map((item) =>
      buildMenuItem(record.id, category.id, item),
    ),
  }));
}

/**
 * Returns freshly cloned, deterministically ordered demo restaurant menus.
 * Callers cannot mutate internal fixture state across requests.
 */
export function getDemoRestaurantMenus(): RestaurantMenu[] {
  assertServerContext();
  return [...DEMO_RESTAURANT_RECORDS]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((record) => ({
      restaurant: buildRestaurant(record),
      categories: buildMenuCategories(record),
      dataSource: DEMO_SOURCE,
      isDemoData: true,
    }));
}
