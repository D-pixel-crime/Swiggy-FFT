import {
  CardSkeleton,
  PageHeaderSkeleton,
  WorkspaceGridSkeleton,
} from "@/components/loading-skeleton";

export default function OverviewLoading() {
  return (
    <div className="space-y-8" role="status" aria-label="Loading overview">
      <PageHeaderSkeleton />
      <CardSkeleton />
      <WorkspaceGridSkeleton />
    </div>
  );
}
