export default function Loading() {
  return (
    <div
      aria-label="Opening Notes"
      aria-busy="true"
      className="flex flex-col flex-1 min-h-0 w-full px-3 sm:px-6 pt-4 pb-6 gap-4"
    >
      <span className="sr-only">Opening Notes...</span>

      {/* Notes Page Title */}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <div className="sylf-shimmer h-7 sm:h-8 w-28 sm:w-32 rounded-lg" />
        <div className="sylf-shimmer h-7 w-20 rounded-full sm:hidden" />
      </div>

      {/* Workspace Container: Sidebar + Main Pane */}
      <div className="flex-1 min-h-[calc(100dvh-120px)] grid grid-cols-1 md:grid-cols-[232px_minmax(0,1fr)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] overflow-hidden">
        {/* Sidebar Skeleton (desktop) */}
        <div
          aria-hidden="true"
          className="hidden md:flex flex-col gap-2 p-4 bg-[var(--surface-2)] border-r border-[var(--border-subtle)]"
        >
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sylf-shimmer h-10 w-full rounded-xl" />
          ))}
          <div className="sylf-shimmer h-4 w-16 rounded mt-4 mb-1" />
          <div className="sylf-shimmer h-9 w-full rounded-xl" />
          <div className="mt-auto sylf-shimmer h-14 w-full rounded-xl" />
        </div>

        {/* Main Pane Skeleton */}
        <div className="flex flex-col gap-5 p-4 sm:p-7 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="sylf-shimmer h-7 w-32 rounded-lg" />
              <div className="sylf-shimmer h-3.5 w-16 rounded" />
            </div>
            <div className="sylf-shimmer h-10 w-32 rounded-xl shrink-0" />
          </div>

          <div className="flex items-center gap-3">
            <div className="sylf-shimmer h-10 flex-1 max-w-[400px] rounded-xl" />
            <div className="sylf-shimmer h-9 w-24 rounded-lg hidden sm:block" />
            <div className="sylf-shimmer h-9 w-16 rounded-lg ml-auto" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex flex-col gap-2.5">
                <div className="sylf-shimmer h-44 sm:h-52 w-full rounded-2xl border border-[var(--border-subtle)]" />
                <div className="sylf-shimmer h-4 w-3/4 rounded" />
                <div className="sylf-shimmer h-3 w-1/2 rounded opacity-75" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
