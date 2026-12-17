export default function Loading() {
  return (
    <div
      aria-label="Opening Social Rooms"
      aria-busy="true"
      className="h-full min-h-[100dvh] w-full flex flex-col bg-[var(--aloft-ground,var(--app-canvas))] text-[var(--aloft-ink,var(--text-primary))]"
    >
      {/* ─── Mobile (< 768px): Discord-Inspired Mobile Browse Hub Skeleton ─── */}
      <div className="flex md:hidden flex-1 min-h-0 w-full pt-[env(safe-area-inset-top,0px)] overflow-hidden">
        {/* Left 62px Server / DM Rail */}
        <aside className="w-[62px] shrink-0 flex flex-col items-center py-2.5 gap-2 bg-[var(--aloft-ground,var(--app-canvas))]">
          <div className="sylf-shimmer w-[44px] h-[44px] rounded-[14px] border border-[var(--aloft-line,var(--border-subtle))]" />
          <div className="w-7 h-[1px] bg-[var(--aloft-line,var(--border-subtle))] my-0.5" />
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="sylf-shimmer w-[44px] h-[44px] rounded-full border border-[var(--aloft-line,var(--border-subtle))]"
            />
          ))}
        </aside>

        {/* Elevated Rounded-Top-Left Messages / Channels Panel */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col gap-4 p-4 rounded-tl-[20px] bg-[var(--aloft-plane,var(--surface-1))] border-t border-l border-[var(--aloft-line,var(--border-subtle))] overflow-hidden">
          {/* Header Row */}
          <div className="flex items-center justify-between gap-3">
            <div className="sylf-shimmer h-6 w-28 rounded-lg" />
            <div className="flex items-center gap-2">
              <div className="sylf-shimmer w-8 h-8 rounded-full" />
              <div className="sylf-shimmer w-8 h-8 rounded-full" />
            </div>
          </div>

          {/* Story Circles Row */}
          <div className="flex items-center gap-3 overflow-hidden">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex flex-col items-center gap-1.5 shrink-0">
                <div className="sylf-shimmer w-14 h-14 rounded-full border border-[var(--aloft-line,var(--border-subtle))]" />
                <div className="sylf-shimmer h-2.5 w-11 rounded" />
              </div>
            ))}
          </div>

          {/* Segmented Pill Switcher */}
          <div className="p-1 rounded-full bg-[var(--surface-1)] border border-[var(--aloft-line,var(--border-subtle))] grid grid-cols-2 gap-1.5">
            <div className="sylf-shimmer h-8 rounded-full" />
            <div className="h-8 rounded-full bg-[var(--surface-2)] opacity-45" />
          </div>

          {/* Chat Rows */}
          <div className="flex flex-col gap-3 flex-1 min-h-0">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-3 py-1">
                <div className="sylf-shimmer w-11 h-11 rounded-full shrink-0" />
                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="sylf-shimmer h-3.5 rounded-md"
                      style={{ width: i % 2 === 0 ? "52%" : "40%" }}
                    />
                    <div className="sylf-shimmer h-2.5 w-10 rounded" />
                  </div>
                  <div
                    className="sylf-shimmer h-3 rounded-md opacity-80"
                    style={{ width: i % 3 === 0 ? "78%" : "64%" }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* ─── Desktop (>= 768px): Channels Sidebar + Main Stage ─── */}
      <div className="hidden md:flex flex-1 min-h-0 flex-col p-3 gap-3">
        {/* Top chrome row */}
        <div className="flex items-center justify-between px-1 h-10 shrink-0">
          <div className="sylf-shimmer w-7 h-7 rounded-lg" />
          <div className="flex items-center gap-2">
            <div className="sylf-shimmer w-28 h-8 rounded-full border border-[var(--aloft-line,var(--border-subtle))]" />
            <div className="sylf-shimmer w-8 h-8 rounded-full" />
          </div>
        </div>

        {/* Main Rooms workspace: Channels + Main Stage */}
        <div className="flex-1 min-h-0 flex gap-3">
          <aside className="flex w-[248px] shrink-0 flex-col gap-3 p-3 rounded-[var(--aloft-radius-lg,16px)] bg-[var(--aloft-plane,var(--surface-1))] border border-[var(--aloft-line,var(--border-subtle))]">
            <div className="sylf-shimmer h-6 w-28 rounded-md" />
            <div className="sylf-shimmer h-9 w-full rounded-xl" />
            <div className="sylf-shimmer h-9 w-full rounded-xl" />
            <div className="sylf-shimmer h-4 w-20 mt-2 rounded" />
            <div className="sylf-shimmer h-8 w-full rounded-lg" />
            <div className="sylf-shimmer h-8 w-4/5 rounded-lg" />
            <div className="sylf-shimmer h-8 w-11/12 rounded-lg" />
          </aside>

          <section className="flex-1 min-w-0 min-h-0 flex flex-col gap-5 p-5 rounded-[var(--aloft-radius-lg,16px)] bg-[var(--aloft-plane,var(--surface-1))] border border-[var(--aloft-line,var(--border-subtle))]">
            <div className="flex items-center justify-between">
              <div className="sylf-shimmer h-6 w-36 rounded-md" />
              <div className="sylf-shimmer h-8 w-24 rounded-full" />
            </div>
            <div className="flex items-center gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="sylf-shimmer w-12 h-12 rounded-full" />
              ))}
            </div>
            <div className="sylf-shimmer h-28 w-full rounded-2xl border border-[var(--aloft-line,var(--border-subtle))]" />
            <div className="flex flex-col gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="sylf-shimmer w-10 h-10 rounded-full shrink-0" />
                  <div className="flex-1 flex flex-col gap-1.5">
                    <div className="sylf-shimmer h-3.5 w-40 rounded" />
                    <div className="sylf-shimmer h-3 w-64 rounded" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Bottom Dock Pill */}
        <div className="flex justify-center pb-1 shrink-0">
          <div className="sylf-shimmer h-12 w-32 rounded-full border border-[var(--aloft-line,var(--border-subtle))] shadow-lg" />
        </div>
      </div>
    </div>
  );
}
