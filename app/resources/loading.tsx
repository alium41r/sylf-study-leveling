export default function Loading() {
  return (
    <div
      aria-label="Loading Resources"
      aria-busy="true"
      className="w-full max-w-[1240px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-4 sm:gap-6"
    >
      <span className="sr-only">Loading Resources...</span>

      {/* Resources Page Header */}
      <div className="flex items-center gap-3.5">
        <div className="sylf-shimmer w-11 h-11 sm:w-12 sm:h-12 rounded-2xl shrink-0" />
        <div className="flex flex-col gap-2 min-w-0 flex-1">
          <div className="sylf-shimmer h-7 w-48 sm:w-64 rounded-lg" />
          <div className="sylf-shimmer h-3.5 w-36 sm:w-52 rounded-md opacity-80" />
        </div>
      </div>

      {/* Search / Filter Bar */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-3 sm:p-4 flex flex-wrap items-center gap-2.5">
        <div className="sylf-shimmer h-9 flex-1 min-w-[180px] rounded-xl" />
        <div className="sylf-shimmer h-9 w-28 rounded-xl" />
        <div className="sylf-shimmer h-9 w-24 rounded-xl" />
      </div>

      {/* Resource Sections Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-5 flex items-start gap-3.5"
          >
            <div className="sylf-shimmer w-11 h-11 rounded-xl shrink-0" />
            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <div className="sylf-shimmer h-4 w-3/4 rounded-md" />
              <div className="sylf-shimmer h-3 w-full rounded-md opacity-80" />
              <div className="sylf-shimmer h-3 w-2/5 rounded-md opacity-70" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
