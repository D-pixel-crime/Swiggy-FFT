import { FoodPlanProvider } from "@/components/food-plan-context";
import { FoodPlanLayoutChrome } from "@/components/food-plan-summary";

export default function DiscoverLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <FoodPlanProvider>
      <FoodPlanLayoutChrome>{children}</FoodPlanLayoutChrome>
    </FoodPlanProvider>
  );
}
