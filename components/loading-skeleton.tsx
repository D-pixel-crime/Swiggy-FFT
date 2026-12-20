export function PageHeaderSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      <div className="skeleton-shimmer h-3.5 w-28 rounded-full" />
      <div className="skeleton-shimmer h-9 w-72 max-w-full rounded-lg" />
      <div className="skeleton-shimmer h-4 w-[32rem] max-w-full rounded-md" />
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div
      className="rounded-2xl border border-cream-300 bg-cream-50 p-6 sm:p-8"
      aria-hidden="true"
    >
      <div className="skeleton-shimmer h-11 w-11 rounded-xl" />
      <div className="mt-5 space-y-2.5">
        <div className="skeleton-shimmer h-3 w-24 rounded-full" />
        <div className="skeleton-shimmer h-7 w-64 max-w-full rounded-lg" />
        <div className="skeleton-shimmer h-4 w-full max-w-xl rounded-md" />
        <div className="skeleton-shimmer h-4 w-3/4 max-w-md rounded-md" />
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="skeleton-shimmer h-12 rounded-xl" />
        <div className="skeleton-shimmer h-12 rounded-xl" />
      </div>
    </div>
  );
}

export function WorkspaceGridSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-3" aria-hidden="true">
      {[0, 1, 2].map((key) => (
        <div
          key={key}
          className="rounded-2xl border border-cream-300 bg-cream-50 p-6"
        >
          <div className="flex items-center justify-between">
            <div className="skeleton-shimmer h-9 w-9 rounded-lg" />
            <div className="skeleton-shimmer h-5 w-20 rounded-full" />
          </div>
          <div className="mt-5 space-y-2">
            <div className="skeleton-shimmer h-5 w-32 rounded-md" />
            <div className="skeleton-shimmer h-4 w-full rounded-md" />
            <div className="skeleton-shimmer h-4 w-2/3 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}
