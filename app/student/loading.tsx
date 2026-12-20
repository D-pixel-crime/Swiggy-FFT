import { CardSkeleton, PageHeaderSkeleton } from "@/components/loading-skeleton";

export default function StudentLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Mess Pulse">
      <PageHeaderSkeleton />
      <CardSkeleton />
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </div>
  );
}
