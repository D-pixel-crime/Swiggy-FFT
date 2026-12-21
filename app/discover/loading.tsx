import {
  CardSkeleton,
  PageHeaderSkeleton,
} from "@/components/loading-skeleton";

export default function DiscoverLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Loading demo restaurants"
    >
      <PageHeaderSkeleton />
      <CardSkeleton />
      <div className="grid gap-4 md:grid-cols-2">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </div>
  );
}
