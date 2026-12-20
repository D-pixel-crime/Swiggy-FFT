import { CardSkeleton, PageHeaderSkeleton } from "@/components/loading-skeleton";

export default function MenuSyncLoading() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading Menu Sync">
      <PageHeaderSkeleton />
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
