export default function Loading() {
  return (
    <div
      aria-label="Loading Objectives"
      aria-busy="true"
      className="w-full max-w-[1240px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-4 sm:gap-6"
    >
      <span className="sr-only">Loading Objectives...</span>

      {/* Header + New Goal CTA */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="sylf-shimmer h-7 sm:h-8 w-40 sm:w-52 rounded-lg" />
          <div className="sylf-shimmer h-3.5 w-28 sm:w-44 rounded-md opacity-80" />
        </div>
        <div className="sylf-shimmer h-9 w-28 rounded-full shrink-0" />
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-2 overflow-hidden">
        {[72, 88, 76, 92].map((w, i) => (
          <div
            key={i}
            className="sylf-shimmer h-8 rounded-full shrink-0"
            style={{ width: w }}
          />
        ))}
      </div>

      {/* Goals & Quests Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-5 flex flex-col gap-3.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="sylf-shimmer w-9 h-9 rounded-xl shrink-0" />
                <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                  <div className="sylf-shimmer h-4 w-4/5 rounded-md" />
                  <div className="sylf-shimmer h-3 w-1/2 rounded-md opacity-80" />
                </div>
              </div>
              <div className="sylf-shimmer h-5 w-14 rounded-full shrink-0" />
            </div>
            <div className="sylf-shimmer h-2 w-full rounded-full" />
            <div className="flex items-center justify-between">
              <div className="sylf-shimmer h-3 w-20 rounded" />
              <div className="sylf-shimmer h-3 w-12 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
