import { FoodPlanProvider } from "@/components/food-plan-context";

export default function DiscoverLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <FoodPlanProvider>{children}</FoodPlanProvider>;
}
