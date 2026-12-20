import { CardSkeleton, PageHeaderSkeleton } from "@/components/loading-skeleton";

export default function McpActivityLoading() {
  return (
    <div
      className="space-y-6"
      role="status"
      aria-label="Loading MCP activity view"
    >
      <PageHeaderSkeleton />
      <CardSkeleton />
    </div>
  );
}
