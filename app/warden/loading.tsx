import { CardSkeleton, PageHeaderSkeleton } from "@/components/loading-skeleton";

export default function WardenLoading() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading warden view">
      <PageHeaderSkeleton />
      <CardSkeleton />
    </div>
  );
}
