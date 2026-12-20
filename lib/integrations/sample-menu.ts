import type { ExtractedMenuDraft } from "@/lib/validators/menu-sync";

/**
 * Bundled deterministic sample extraction returned when no live vision API key
 * is configured on the server, or when the user loads the sample preview before
 * uploading an image.
 */
export const DEMO_EXTRACTED_MENU_SAMPLE: ExtractedMenuDraft = {
  title: "Hostel Weekly Mess Menu (Demo Week)",
  weekStartDate: "2026-12-21",
  hostelBlock: null,
  dishes: [
    // Mon 2026-12-21
    { mealDate: "2026-12-21", mealType: "breakfast", dishName: "Kanda Poha", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-21", mealType: "breakfast", dishName: "Boiled Sprouts Salad", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-21", mealType: "breakfast", dishName: "Masala Chai", category: "beverage", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-21", mealType: "lunch", dishName: "Rajma Masala", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-21", mealType: "lunch", dishName: "Steamed Basmati Rice", category: "rice", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-21", mealType: "lunch", dishName: "Tawa Roti", category: "bread", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-21", mealType: "dinner", dishName: "Lauki Chana Dal", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-21", mealType: "dinner", dishName: "Plain Tawa Roti", category: "bread", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-21", mealType: "dinner", dishName: "Steamed Rice", category: "rice", isVeg: true, displayOrder: 3 },
    // Tue 2026-12-22
    { mealDate: "2026-12-22", mealType: "breakfast", dishName: "Idli Sambar", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-22", mealType: "breakfast", dishName: "Coconut Chutney", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-22", mealType: "breakfast", dishName: "Filter Coffee", category: "beverage", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-22", mealType: "lunch", dishName: "Kadhi Pakora", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-22", mealType: "lunch", dishName: "Aloo Jeera", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-22", mealType: "lunch", dishName: "Jeera Rice", category: "rice", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-22", mealType: "dinner", dishName: "Paneer Butter Masala", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-22", mealType: "dinner", dishName: "Butter Naan", category: "bread", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-22", mealType: "dinner", dishName: "Jeera Rice", category: "rice", isVeg: true, displayOrder: 3 },
    // Wed 2026-12-23
    { mealDate: "2026-12-23", mealType: "breakfast", dishName: "Aloo Paratha", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-23", mealType: "breakfast", dishName: "Fresh Curd & Pickle", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-23", mealType: "breakfast", dishName: "Ginger Tea", category: "beverage", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-23", mealType: "lunch", dishName: "Dal Tadka", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-23", mealType: "lunch", dishName: "Bhindi Masala", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-23", mealType: "lunch", dishName: "Phulka Roti", category: "bread", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-23", mealType: "dinner", dishName: "Tinda Masala", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-23", mealType: "dinner", dishName: "Watery Yellow Dal", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-23", mealType: "dinner", dishName: "Plain Roti", category: "bread", isVeg: true, displayOrder: 3 },
    // Thu 2026-12-24
    { mealDate: "2026-12-24", mealType: "breakfast", dishName: "Rava Upma", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-24", mealType: "breakfast", dishName: "Bread Omelette", category: "side", isVeg: false, displayOrder: 2 },
    { mealDate: "2026-12-24", mealType: "breakfast", dishName: "Masala Chai", category: "beverage", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-24", mealType: "lunch", dishName: "Chana Masala", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-24", mealType: "lunch", dishName: "Cabbage Poriyal", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-24", mealType: "lunch", dishName: "Vegetable Pulao", category: "rice", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-24", mealType: "dinner", dishName: "Aloo Matar", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-24", mealType: "dinner", dishName: "Tawa Paratha", category: "bread", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-24", mealType: "dinner", dishName: "Curd Rice", category: "rice", isVeg: true, displayOrder: 3 },
    // Fri 2026-12-25
    { mealDate: "2026-12-25", mealType: "breakfast", dishName: "Masala Dosa", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-25", mealType: "breakfast", dishName: "Tomato Chutney", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-25", mealType: "breakfast", dishName: "Filter Coffee", category: "beverage", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-25", mealType: "lunch", dishName: "Egg Curry", category: "main", isVeg: false, displayOrder: 1 },
    { mealDate: "2026-12-25", mealType: "lunch", dishName: "Palak Paneer", category: "main", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-25", mealType: "lunch", dishName: "Steamed Rice", category: "rice", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-25", mealType: "dinner", dishName: "Hyderabadi Veg Biryani", category: "rice", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-25", mealType: "dinner", dishName: "Mirchi Ka Salan", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-25", mealType: "dinner", dishName: "Onion Raita", category: "side", isVeg: true, displayOrder: 3 },
    // Sat 2026-12-26
    { mealDate: "2026-12-26", mealType: "breakfast", dishName: "Besan Chilla", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-26", mealType: "breakfast", dishName: "Mint Coriander Chutney", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-26", mealType: "breakfast", dishName: "Sweet Lassi", category: "beverage", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-26", mealType: "lunch", dishName: "Dal Makhani", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-26", mealType: "lunch", dishName: "Aloo Gobi", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-26", mealType: "lunch", dishName: "Tandoori Roti", category: "bread", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-26", mealType: "dinner", dishName: "Mixed Boiled Veg", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-26", mealType: "dinner", dishName: "Masoor Dal", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-26", mealType: "dinner", dishName: "Steamed Rice", category: "rice", isVeg: true, displayOrder: 3 },
    // Sun 2026-12-27
    { mealDate: "2026-12-27", mealType: "breakfast", dishName: "Chole Bhature", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-27", mealType: "breakfast", dishName: "Pickled Onion Salad", category: "side", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-27", mealType: "breakfast", dishName: "Masala Chai", category: "beverage", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-27", mealType: "lunch", dishName: "Chicken Curry", category: "main", isVeg: false, displayOrder: 1 },
    { mealDate: "2026-12-27", mealType: "lunch", dishName: "Matar Paneer", category: "main", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-27", mealType: "lunch", dishName: "Peas Pulao", category: "rice", isVeg: true, displayOrder: 3 },
    { mealDate: "2026-12-27", mealType: "dinner", dishName: "Chole Masala", category: "main", isVeg: true, displayOrder: 1 },
    { mealDate: "2026-12-27", mealType: "dinner", dishName: "Stuffed Kulcha", category: "bread", isVeg: true, displayOrder: 2 },
    { mealDate: "2026-12-27", mealType: "dinner", dishName: "Gulab Jamun", category: "dessert", isVeg: true, displayOrder: 3 },
  ],
};

export function cloneDemoExtractedSample(): ExtractedMenuDraft {
  return {
    title: DEMO_EXTRACTED_MENU_SAMPLE.title,
    weekStartDate: DEMO_EXTRACTED_MENU_SAMPLE.weekStartDate,
    hostelBlock: DEMO_EXTRACTED_MENU_SAMPLE.hostelBlock,
    dishes: DEMO_EXTRACTED_MENU_SAMPLE.dishes.map((d) => ({ ...d })),
  };
}
