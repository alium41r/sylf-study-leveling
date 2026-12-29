export default function Loading() {
  return (
    <div
      aria-label="Opening Notes"
      aria-busy="true"
      className="flex flex-col flex-1 min-h-0 w-full px-4 sm:px-8 pt-5 pb-9"
    >
      <span className="sr-only">Opening Notes...</span>

      <div className="flex flex-col flex-1 w-full max-w-[1280px] mx-auto min-w-0">
        {/* Unified Page Header */}
        <div className="flex items-center justify-between gap-3 pb-4 md:pr-14">
          <div className="flex items-baseline gap-3">
            <div className="sylf-shimmer h-8 w-24 sm:w-28 rounded-lg" />
            <div className="sylf-shimmer h-4 w-14 rounded" />
          </div>
          <div className="flex items-center gap-2.5">
            <div className="sylf-shimmer h-9 w-32 sm:w-44 rounded-full" />
            <div className="sylf-shimmer h-9 w-28 sm:w-32 rounded-xl" />
          </div>
        </div>

        {/* Unified Navigation Tabs + Search/Filter Toolbar */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-3.5 mb-5 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-1.5 overflow-hidden">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="sylf-shimmer h-9 w-24 rounded-xl shrink-0"
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="sylf-shimmer h-9 flex-1 md:w-56 md:flex-none rounded-full" />
            <div className="sylf-shimmer h-9 w-24 rounded-lg hidden sm:block" />
            <div className="sylf-shimmer h-9 w-16 rounded-lg" />
          </div>
        </div>

        {/* Open-Canvas Card Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-6">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="flex flex-col gap-2.5">
              <div className="sylf-shimmer h-44 sm:h-52 w-full rounded-2xl border border-[var(--border-subtle)]" />
              <div className="sylf-shimmer h-4 w-3/4 rounded" />
              <div className="sylf-shimmer h-3 w-1/2 rounded opacity-75" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
