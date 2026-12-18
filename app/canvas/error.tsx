"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useOptionalUser } from "@/app/components/AuthProvider";
import { resetWorkspaceEngine } from "@/app/canvas/components/engine";

const buttonBase = "px-5 py-2.5 rounded-lg text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer";

export default function CanvasError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const user = useOptionalUser();
  useEffect(() => {
    console.error("[CanvasError]", error);
  }, [error]);

  function resetLayout() {
    if (!window.confirm("Reset the canvas layout? Your windows go back to their default places. Your notes are not affected.")) return;
    // Drops the in-memory engine as well as the saved record, so nothing writes the bad layout back.
    resetWorkspaceEngine(user?.id);
    reset();
  }

  return (
    <section
      className="relative flex h-full min-h-dvh w-full items-center justify-center px-6 py-12"
      style={{
        backgroundColor: "var(--aloft-ground)",
        backgroundImage: "radial-gradient(circle at center, var(--aloft-line-strong) 1.3px, transparent 1.6px)",
        backgroundSize: "28px 28px",
        color: "var(--aloft-ink)",
        fontFamily: "var(--aloft-font-interface)",
      }}
    >
      <section
        role="alert"
        className="w-full max-w-md rounded-2xl p-8 text-center shadow-xl"
        style={{ backgroundColor: "var(--aloft-float)", border: "var(--aloft-border-float) solid var(--aloft-border-color)", borderRadius: "var(--aloft-radius-xl)", boxShadow: "var(--aloft-shadow-float)" }}
      >
        <h1 className="mb-3 text-2xl font-bold tracking-tight">The canvas hit a problem</h1>
        <p className="mb-6 text-sm leading-relaxed" style={{ color: "var(--aloft-ink-soft)" }}>
          Something interrupted the canvas while it was opening. Your notes and study data are safe. Trying again often
          works, and resetting the layout clears a saved arrangement that may be the cause.
        </p>
        {error.digest && (
          <p className="mb-6 font-mono text-xs" style={{ color: "var(--aloft-ink-faint)" }}>
            Reference: {error.digest}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className={buttonBase}
            style={{ backgroundColor: "var(--aloft-accent)", color: "var(--aloft-accent-on)" }}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={resetLayout}
            className={buttonBase}
            style={{ backgroundColor: "var(--aloft-raised)", color: "var(--aloft-ink)", border: "1px solid var(--aloft-line)" }}
          >
            Reset canvas layout
          </button>
          <Link
            href="/notes"
            className="rounded-lg px-5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90"
            style={{ color: "var(--aloft-ink-soft)" }}
          >
            Open Notes instead
          </Link>
        </div>
      </section>
    </section>
  );
}
