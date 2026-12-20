export default function Loading() {
  return (
    <div
      aria-label="Loading Calendar"
      aria-busy="true"
      className="w-full max-w-[1240px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-4 sm:gap-5"
    >
      <span className="sr-only">Loading Calendar...</span>

      {/* Calendar Header & View Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="sylf-shimmer h-7 sm:h-8 w-36 sm:w-48 rounded-lg" />
          <div className="sylf-shimmer h-8 w-20 rounded-full" />
        </div>
        <div className="flex items-center gap-2">
          <div className="sylf-shimmer h-8 w-28 sm:w-36 rounded-full" />
          <div className="sylf-shimmer h-8 w-24 rounded-full" />
        </div>
      </div>

      {/* Mobile Compact Agenda Skeleton (< 768px) */}
      <div className="flex md:hidden flex-col gap-3">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-3 flex justify-between gap-1.5">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex flex-col items-center gap-1.5 flex-1">
              <div className="sylf-shimmer h-3 w-5 rounded" />
              <div className="sylf-shimmer h-8 w-8 rounded-full" />
            </div>
          ))}
        </div>
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-3.5 flex items-center gap-3"
          >
            <div className="sylf-shimmer h-10 w-1.5 rounded-full shrink-0" />
            <div className="flex-1 flex flex-col gap-1.5">
              <div className="sylf-shimmer h-4 w-3/5 rounded-md" />
              <div className="sylf-shimmer h-3 w-2/5 rounded-md opacity-80" />
            </div>
            <div className="sylf-shimmer h-6 w-14 rounded-full shrink-0" />
          </div>
        ))}
      </div>

      {/* Desktop 7-Day Grid Skeleton (>= 768px) */}
      <div className="hidden md:flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] overflow-hidden">
        <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] p-3 gap-2">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex justify-center">
              <div className="sylf-shimmer h-4 w-12 rounded-md" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-2 p-3">
          {Array.from({ length: 21 }, (_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-[var(--border-subtle)] p-2 flex flex-col gap-2"
            >
              <div className="sylf-shimmer h-3.5 w-6 rounded" />
              {i % 3 === 0 && <div className="sylf-shimmer h-5 w-full rounded-md" />}
              {i % 5 === 0 && <div className="sylf-shimmer h-5 w-4/5 rounded-md" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
