export default function Loading() {
  return (
    <div
      aria-label="Opening Notes"
      aria-busy="true"
      className="w-full max-w-[1240px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-4 sm:gap-5"
    >
      <span className="sr-only">Opening Notes...</span>

      {/* Notes Header + Create Note CTA */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="sylf-shimmer h-7 sm:h-8 w-36 sm:w-44 rounded-lg" />
          <div className="sylf-shimmer h-3.5 w-28 sm:w-40 rounded-md opacity-80" />
        </div>
        <div className="sylf-shimmer h-9 w-28 rounded-full shrink-0" />
      </div>

      {/* Search Bar & Folder Pills */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="sylf-shimmer h-10 flex-1 rounded-xl" />
        <div className="flex items-center gap-2 overflow-hidden">
          {[68, 84, 74].map((w, i) => (
            <div
              key={i}
              className="sylf-shimmer h-8 rounded-full shrink-0"
              style={{ width: w }}
            />
          ))}
        </div>
      </div>

      {/* Note Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-5 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="sylf-shimmer h-5 w-20 rounded-full" />
              <div className="sylf-shimmer h-3 w-12 rounded" />
            </div>
            <div className="sylf-shimmer h-5 w-3/4 rounded-md" />
            <div className="flex flex-col gap-1.5">
              <div className="sylf-shimmer h-3 w-full rounded" />
              <div className="sylf-shimmer h-3 w-5/6 rounded" />
              <div className="sylf-shimmer h-3 w-2/3 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
