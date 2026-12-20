export default function Loading() {
  return (
    <div
      aria-label="Loading Calendar"
      aria-busy="true"
      className="w-full max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-5 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-12 flex flex-col gap-3 sm:gap-4"
    >
      <span className="sr-only">Loading Calendar...</span>

      {/* Row 1: Compact Calendar Header & View Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 md:pr-[60px]">
        <div className="flex items-center gap-2.5">
          <div className="sylf-shimmer h-7 sm:h-8 w-40 sm:w-48 rounded-lg" />
          <div className="sylf-shimmer h-9 w-24 rounded-lg" />
          <div className="sylf-shimmer h-9 w-16 rounded-lg" />
        </div>
        <div className="flex items-center gap-2">
          <div className="sylf-shimmer h-9 w-40 rounded-lg" />
          <div className="sylf-shimmer h-9 w-28 rounded-lg" />
          <div className="sylf-shimmer h-9 w-9 rounded-lg" />
        </div>
      </div>

      {/* Row 2: Quick Add Input Well */}
      <div className="sylf-shimmer h-12 w-full rounded-xl" />

      {/* Mobile Compact Month + Inspector Skeleton (< 768px) */}
      <div className="flex md:hidden flex-col gap-3">
        <div className="rounded-xl border border-[var(--aloft-border-color,var(--border-subtle))] bg-[var(--surface-1)] p-2.5 grid grid-cols-7 gap-1">
          {Array.from({ length: 35 }, (_, i) => (
            <div
              key={i}
              className="h-12 rounded-lg flex flex-col items-center justify-center gap-1"
            >
              <div className="sylf-shimmer h-3.5 w-5 rounded" />
              {i % 4 === 0 && <div className="sylf-shimmer h-1.5 w-1.5 rounded-full" />}
            </div>
          ))}
        </div>
        <div className="rounded-xl border border-[var(--aloft-border-color,var(--border-subtle))] bg-[var(--surface-1)] p-4 flex flex-col gap-3">
          <div className="sylf-shimmer h-5 w-2/5 rounded-md" />
          <div className="sylf-shimmer h-11 w-full rounded-lg" />
          <div className="sylf-shimmer h-11 w-4/5 rounded-lg" />
        </div>
      </div>

      {/* Desktop 7-Day Grid + Right Inspector Skeleton (>= 768px) */}
      <div className="hidden md:grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_312px] gap-4 items-start">
        <div className="flex flex-col rounded-xl border border-[var(--aloft-border-color,var(--border-subtle))] bg-[var(--surface-1)] overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[var(--aloft-border-color,var(--border-subtle))] bg-[var(--aloft-sunken,var(--surface-2))] p-2.5 gap-2">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="flex justify-start px-1.5">
                <div className="sylf-shimmer h-3 w-8 rounded" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px bg-[var(--aloft-border-color,var(--border-subtle))]">
            {Array.from({ length: 35 }, (_, i) => (
              <div
                key={i}
                className="h-24 bg-[var(--surface-1)] p-2 flex flex-col gap-1.5"
              >
                <div className="sylf-shimmer h-3.5 w-6 rounded" />
                {i % 3 === 0 && <div className="sylf-shimmer h-4 w-full rounded" />}
                {i % 5 === 0 && <div className="sylf-shimmer h-4 w-4/5 rounded" />}
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--aloft-border-color,var(--border-subtle))] bg-[var(--surface-1)] p-5 flex flex-col gap-4">
          <div className="sylf-shimmer h-6 w-3/5 rounded-md" />
          <div className="sylf-shimmer h-12 w-full rounded-lg" />
          <div className="sylf-shimmer h-16 w-full rounded-lg" />
          <div className="sylf-shimmer h-12 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
