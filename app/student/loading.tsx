import { CardSkeleton, PageHeaderSkeleton } from "@/components/loading-skeleton";

export default function StudentLoading() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading student view">
      <PageHeaderSkeleton />
      <CardSkeleton />
    </div>
  );
}
