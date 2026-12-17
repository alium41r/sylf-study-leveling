export default function Loading() {
  return (
    <div
      aria-label="Opening Channel"
      aria-busy="true"
      className="h-[100dvh] w-full flex flex-col bg-[var(--aloft-ground,var(--app-canvas))] text-[var(--aloft-ink,var(--text-primary))] md:p-3 md:gap-3"
    >
      {/* ─── 52px Mobile / Rounded Desktop Chat Header Shimmer ─── */}
      <header className="min-h-[52px] px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] md:px-4 md:py-3 rounded-none md:rounded-2xl border-b md:border border-[var(--aloft-line,var(--border-subtle))] bg-[var(--aloft-plane,var(--surface-1))] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="sylf-shimmer md:hidden w-8 h-8 rounded-full shrink-0" />
          <div className="sylf-shimmer w-9 h-9 rounded-full shrink-0" />
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="sylf-shimmer h-3.5 w-28 sm:w-36 rounded-md" />
            <div className="sylf-shimmer h-2.5 w-16 sm:w-20 rounded" />
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="sylf-shimmer w-8 h-8 rounded-full" />
          <div className="sylf-shimmer w-8 h-8 rounded-full" />
        </div>
      </header>

      {/* ─── Alternating Incoming / Outgoing Message Stream Shimmer ─── */}
      <div className="flex-1 min-h-0 flex flex-col justify-end gap-3.5 px-3 py-4 md:px-5 md:rounded-2xl md:border md:border-[var(--aloft-line,var(--border-subtle))] md:bg-[var(--aloft-plane,var(--surface-1))] overflow-hidden">
        {/* Date divider pill */}
        <div className="flex justify-center my-1">
          <div className="sylf-shimmer h-5 w-20 rounded-full" />
        </div>

        {/* Incoming message group */}
        <div className="flex items-end gap-2.5 max-w-[82%] sm:max-w-[65%]">
          <div className="sylf-shimmer w-8 h-8 rounded-full shrink-0" />
          <div className="flex flex-col gap-1.5">
            <div className="sylf-shimmer h-10 w-48 sm:w-64 rounded-[18px] rounded-bl-md" />
            <div className="sylf-shimmer h-8 w-36 sm:w-44 rounded-[18px] rounded-tl-md" />
          </div>
        </div>

        {/* Outgoing message */}
        <div className="flex justify-end">
          <div className="sylf-shimmer h-11 w-44 sm:w-60 rounded-[18px] rounded-br-md" />
        </div>

        {/* Incoming message */}
        <div className="flex items-end gap-2.5 max-w-[82%] sm:max-w-[65%]">
          <div className="sylf-shimmer w-8 h-8 rounded-full shrink-0" />
          <div className="sylf-shimmer h-14 w-56 sm:w-72 rounded-[18px] rounded-bl-md" />
        </div>

        {/* Outgoing message group */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="sylf-shimmer h-9 w-32 sm:w-44 rounded-[18px] rounded-br-md" />
          <div className="sylf-shimmer h-10 w-52 sm:w-68 rounded-[18px] rounded-tr-md" />
        </div>
      </div>

      {/* ─── Bottom Pill Composer Shimmer ─── */}
      <div className="px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] md:px-0 md:pb-0 shrink-0">
        <div className="flex items-center gap-2 p-1.5 rounded-full border border-[var(--aloft-line,var(--border-subtle))] bg-[var(--aloft-plane,var(--surface-1))]">
          <div className="sylf-shimmer w-8 h-8 rounded-full shrink-0" />
          <div className="sylf-shimmer h-8 flex-1 rounded-full" />
          <div className="sylf-shimmer w-9 h-9 rounded-full shrink-0" />
        </div>
      </div>
    </div>
  );
}
