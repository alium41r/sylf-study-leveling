// What a note looks like while it opens: the bar, then pages, in the places they will be, so nothing jumps when they arrive. Quiet
// for a moment first (the shared deferred-loading rule), so a fast open never flashes; still under prefers-reduced-motion.
"use client";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import r from "@/app/components/pdf-reader/Reader.module.css";
import s from "./Workspace.module.css";

export default function WorkspaceSkeleton({ label = "Opening your note" }: { label?: string }) {
  const { showSkeleton } = useDeferredLoading(true);
  return (
    <section className={s.workspace} role="status" aria-live="polite" aria-label={label} aria-busy="true" data-testid="notes-workspace-skeleton">
      <span className="sr-only">{label}</span>
      <div className={r.toolbar} aria-hidden />
      <div className={r.area}>
        {showSkeleton ? (
          <div className={s.skeleton} aria-hidden>
            <div className={s.skeletonPage} /><div className={s.skeletonPage} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
