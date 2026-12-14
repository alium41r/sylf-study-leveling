"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[AppError]", error);
  }, [error]);

  return (
    <main
      className="min-h-screen w-full flex items-center justify-center px-6 py-12"
      style={{
        backgroundColor: "var(--app-canvas, #000000)",
        color: "var(--text-primary, #e2e8f0)",
      }}
    >
      <section
        role="alert"
        className="w-full max-w-md rounded-2xl p-8 text-center shadow-xl"
        style={{
          backgroundColor: "var(--surface-1, #070707)",
          border: "1px solid var(--sub-border, rgba(255, 255, 255, 0.08))",
        }}
      >
        <p
          className="text-xs font-semibold uppercase tracking-[0.2em] mb-3"
          style={{ color: "var(--status-red, #ef4444)" }}
        >
          Unexpected Error
        </p>
        <h1
          className="text-2xl font-bold tracking-tight mb-3"
          style={{ color: "var(--text-primary, #e2e8f0)" }}
        >
          Something went wrong
        </h1>
        <p
          className="text-sm leading-relaxed mb-6"
          style={{ color: "var(--text-secondary, #94a3b8)" }}
        >
          We hit an unexpected interruption while loading this view. Your study
          data is safe — try reloading this section or returning to your
          dashboard.
        </p>
        {error.digest && (
          <p
            className="text-xs font-mono mb-6"
            style={{ color: "var(--text-muted, #64748b)" }}
          >
            Reference: {error.digest}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer"
            style={{
              backgroundColor: "var(--accent-primary, #7c3aed)",
              color: "var(--accent-contrast, #ffffff)",
            }}
          >
            Try again
          </button>
          <Link
            href="/dashboard"
            className="px-5 py-2.5 rounded-lg text-sm font-medium transition-opacity hover:opacity-90"
            style={{
              backgroundColor: "var(--surface-2, #0e0e0e)",
              color: "var(--text-primary, #e2e8f0)",
              border: "1px solid var(--sub-border, rgba(255, 255, 255, 0.08))",
            }}
          >
            Go to Dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}
