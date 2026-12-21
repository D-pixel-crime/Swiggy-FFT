import {
  CardSkeleton,
  PageHeaderSkeleton,
} from "@/components/loading-skeleton";

export default function RestaurantMenuLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Loading restaurant menu"
    >
      <PageHeaderSkeleton />
      <CardSkeleton />
      <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-4">
          <CardSkeleton />
          <CardSkeleton />
        </div>
        <CardSkeleton />
      </div>
    </div>
  );
}
