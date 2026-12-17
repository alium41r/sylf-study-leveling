export default function Loading() {
  return (
    <div
      aria-label="Loading System Data"
      aria-busy="true"
      className="w-full max-w-[1240px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-4 sm:gap-6"
    >
      <span className="sr-only">Loading System Data...</span>

      {/* Top Greeting / Quick Action Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="sylf-shimmer h-6 sm:h-7 w-40 sm:w-56 rounded-lg" />
          <div className="sylf-shimmer h-3.5 w-28 sm:w-40 rounded-md opacity-80" />
        </div>
        <div className="sylf-shimmer h-9 w-24 sm:w-32 rounded-full shrink-0" />
      </div>

      {/* Hero Grid: Mobile = Vertical-Left Profile Card + Right-Side XP/HP & Stat Tiles */}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:grid-cols-12 gap-3 sm:gap-5 items-stretch">
        {/* Left: Portrait Profile Identity Card Shimmer */}
        <div className="md:col-span-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] overflow-hidden flex flex-col justify-between">
          <div>
            <div className="sylf-shimmer h-16 sm:h-24 w-full" />
            <div className="px-3 pb-3 sm:px-5 sm:pb-5 flex flex-col items-center text-center">
              <div className="-mt-8 sm:-mt-11 mb-2 p-1 rounded-full bg-[var(--surface-1)] border border-[var(--border-subtle)]">
                <div className="sylf-shimmer w-14 h-14 sm:w-20 sm:h-20 rounded-full" />
              </div>
              <div className="sylf-shimmer h-4 sm:h-5 w-24 sm:w-32 rounded-md mb-1.5" />
              <div className="sylf-shimmer h-3 w-16 sm:w-24 rounded-md mb-2" />
              <div className="sylf-shimmer h-5 w-20 sm:w-28 rounded-full" />
            </div>
          </div>
          <div className="px-3 pb-3 sm:px-5 sm:pb-5 flex justify-center">
            <div className="sylf-shimmer h-8 w-24 sm:w-32 rounded-full" />
          </div>
        </div>

        {/* Right: Stacked XP/HP Bars + Stat Tiles */}
        <div className="md:col-span-8 flex flex-col gap-3 sm:gap-4 min-w-0">
          {/* XP & HP Progress Card */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-3 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="sylf-shimmer h-4 w-20 sm:w-28 rounded-md" />
              <div className="sylf-shimmer h-4 w-14 sm:w-20 rounded-md" />
            </div>
            <div className="sylf-shimmer h-2.5 w-full rounded-full" />
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="sylf-shimmer h-3.5 w-16 sm:w-24 rounded-md" />
              <div className="sylf-shimmer h-3.5 w-12 sm:w-16 rounded-md" />
            </div>
            <div className="sylf-shimmer h-2 w-full rounded-full" />
          </div>

          {/* 2x2 Mobile / 4-up Desktop Stat Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 flex-1">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-3 sm:p-4 flex flex-col justify-between gap-2"
              >
                <div className="sylf-shimmer h-3 w-12 sm:w-16 rounded" />
                <div className="sylf-shimmer h-5 sm:h-6 w-14 sm:w-20 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Secondary Grid: Companion / Quests + Today's Focus */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-5">
        <div className="md:col-span-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="sylf-shimmer h-4 w-32 rounded-md" />
            <div className="sylf-shimmer h-6 w-16 rounded-full" />
          </div>
          <div className="sylf-shimmer h-28 sm:h-36 w-full rounded-xl" />
        </div>

        <div className="md:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="sylf-shimmer h-4 w-36 rounded-md" />
            <div className="sylf-shimmer h-6 w-20 rounded-full" />
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="sylf-shimmer h-12 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
