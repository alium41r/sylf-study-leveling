export default function Loading() {
  return (
    <div
      aria-label="Opening Social Rooms"
      aria-busy="true"
      className="h-full min-h-[100dvh] w-full flex flex-col p-3 gap-3 bg-[var(--aloft-ground,var(--app-canvas))] text-[var(--aloft-ink,var(--text-primary))]"
    >
      {/* Top chrome row */}
      <div className="flex items-center justify-between px-1 h-10 shrink-0">
        <div className="w-7 h-7 rounded-lg bg-[var(--aloft-raised,var(--surface-2))] opacity-70" />
        <div className="flex items-center gap-2">
          <div className="w-28 h-8 rounded-full bg-[var(--aloft-plane,var(--surface-1))] border border-[var(--aloft-line,var(--sub-border))]" />
          <div className="w-8 h-8 rounded-full bg-[var(--aloft-raised,var(--surface-2))]" />
        </div>
      </div>

      {/* Main Rooms workspace: Channels + Main Stage */}
      <div className="flex-1 min-h-0 flex gap-3">
        <aside className="hidden md:flex w-[248px] shrink-0 flex-col gap-3 p-3 rounded-[var(--aloft-radius-lg,16px)] bg-[var(--aloft-plane,var(--surface-1))] border border-[var(--aloft-line,var(--sub-border))]">
          <div className="h-6 w-28 rounded-md bg-[var(--aloft-raised,var(--surface-2))]" />
          <div className="h-9 w-full rounded-xl bg-[var(--aloft-sunken,var(--surface-2))]" />
          <div className="h-9 w-full rounded-xl bg-[var(--aloft-raised,var(--surface-2))]" />
          <div className="h-4 w-20 mt-2 rounded bg-[var(--aloft-sunken,var(--surface-2))]" />
          <div className="h-8 w-full rounded-lg bg-[var(--aloft-sunken,var(--surface-2))] opacity-60" />
          <div className="h-8 w-4/5 rounded-lg bg-[var(--aloft-sunken,var(--surface-2))] opacity-50" />
        </aside>

        <section className="flex-1 min-w-0 min-h-0 flex flex-col gap-5 p-5 rounded-[var(--aloft-radius-lg,16px)] bg-[var(--aloft-plane,var(--surface-1))] border border-[var(--aloft-line,var(--sub-border))]">
          <div className="flex items-center justify-between">
            <div className="h-6 w-36 rounded-md bg-[var(--aloft-raised,var(--surface-2))]" />
            <div className="h-8 w-24 rounded-full bg-[var(--aloft-raised,var(--surface-2))]" />
          </div>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-[var(--aloft-raised,var(--surface-2))]" />
            <div className="w-12 h-12 rounded-full bg-[var(--aloft-sunken,var(--surface-2))] opacity-70" />
          </div>
          <div className="h-28 w-full rounded-2xl border border-dashed border-[var(--aloft-line,var(--sub-border))] bg-[var(--aloft-sunken,var(--surface-2))] opacity-60" />
        </section>
      </div>

      {/* Bottom Dock Pill */}
      <div className="flex justify-center pb-1 shrink-0">
        <div className="h-12 w-32 rounded-full bg-[var(--aloft-float,var(--surface-raised))] border border-[var(--aloft-line,var(--sub-border))] shadow-lg" />
      </div>
    </div>
  );
}
