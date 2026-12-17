export default function Loading() {
  return (
    <div
      aria-label="Loading Focus Timer"
      aria-busy="true"
      className="w-full max-w-[1140px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-4 sm:gap-6"
    >
      <span className="sr-only">Loading Focus Timer...</span>

      {/* Top Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="sylf-shimmer h-6 sm:h-7 w-36 sm:w-48 rounded-lg" />
          <div className="sylf-shimmer h-3.5 w-24 sm:w-36 rounded-md opacity-80" />
        </div>
        <div className="sylf-shimmer h-9 w-28 rounded-full shrink-0" />
      </div>

      {/* Compact Daily Focus Hero Card */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-7 flex flex-col items-center gap-4 sm:gap-5">
        {/* Mode Switcher Pills */}
        <div className="p-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 flex items-center gap-1.5">
          <div className="sylf-shimmer h-7 sm:h-8 w-20 sm:w-24 rounded-full" />
          <div className="sylf-shimmer h-7 sm:h-8 w-20 sm:w-24 rounded-full opacity-70" />
          <div className="sylf-shimmer h-7 sm:h-8 w-20 sm:w-24 rounded-full opacity-70" />
        </div>

        {/* Timer Readout */}
        <div className="sylf-shimmer h-14 sm:h-20 w-44 sm:w-64 rounded-2xl" />

        {/* Subject Pill + Start Action */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <div className="sylf-shimmer h-9 w-36 rounded-full" />
          <div className="sylf-shimmer h-10 w-32 rounded-full" />
        </div>
      </section>

      {/* Stacked on Mobile, 2-Column on Desktop: Subjects & Quests */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5">
        {/* Subjects Panel */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="sylf-shimmer h-4 w-28 rounded-md" />
            <div className="sylf-shimmer h-7 w-20 rounded-full" />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="sylf-shimmer h-16 rounded-xl" />
            ))}
          </div>
        </div>

        {/* Active Quests / Sessions Panel */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="sylf-shimmer h-4 w-32 rounded-md" />
            <div className="sylf-shimmer h-7 w-16 rounded-full" />
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="sylf-shimmer h-12 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
