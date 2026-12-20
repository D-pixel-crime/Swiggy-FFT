import { DISH_CATEGORY_LABELS, type DishCategory } from "@/lib/domain";

export function DietBadge({ isVeg }: { isVeg: boolean }) {
  return (
    <span
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border ${
        isVeg ? "border-emerald-700 bg-emerald-50" : "border-red-700 bg-red-50"
      }`}
      title={isVeg ? "Vegetarian" : "Non-vegetarian"}
      aria-label={isVeg ? "Vegetarian" : "Non-vegetarian"}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isVeg ? "bg-emerald-700" : "bg-red-700"
        }`}
      />
    </span>
  );
}

export function CategoryTag({ category }: { category: DishCategory }) {
  return (
    <span className="inline-flex items-center rounded-full border border-cream-300 bg-cream-100 px-2 py-0.5 text-[11px] font-medium text-charcoal-700">
      {DISH_CATEGORY_LABELS[category]}
    </span>
  );
}

export function formatMenuSourceLabel(sourceLabel: string): {
  text: string;
  isLiveAi: boolean;
} {
  switch (sourceLabel) {
    case "gemini_vision":
      return { text: "Gemini Vision extraction", isLiveAi: true };
    case "openai_vision":
      return { text: "OpenAI Vision extraction", isLiveAi: true };
    case "demo_extraction":
      return { text: "Demo extraction", isLiveAi: false };
    case "demo_fixture":
      return { text: "Demo sample menu", isLiveAi: false };
    case "manual_review":
    default:
      return { text: "Reviewed & saved", isLiveAi: false };
  }
}
