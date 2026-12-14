"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[GlobalError]", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          fontFamily:
            'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          backgroundColor: "var(--app-canvas, #000000)",
          color: "var(--text-primary, #e2e8f0)",
        }}
      >
        <section
          role="alert"
          style={{
            width: "100%",
            maxWidth: "420px",
            borderRadius: "16px",
            padding: "32px",
            textAlign: "center",
            backgroundColor: "var(--surface-1, #070707)",
            border: "1px solid var(--sub-border, rgba(255, 255, 255, 0.1))",
          }}
        >
          <p
            style={{
              margin: "0 0 12px",
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: "var(--status-red, #ef4444)",
            }}
          >
            Application Recovery
          </p>
          <h1
            style={{
              margin: "0 0 12px",
              fontSize: "22px",
              fontWeight: 700,
              color: "var(--text-primary, #e2e8f0)",
            }}
          >
            Something went wrong
          </h1>
          <p
            style={{
              margin: "0 0 24px",
              fontSize: "14px",
              lineHeight: 1.6,
              color: "var(--text-secondary, #94a3b8)",
            }}
          >
            Sylf encountered a critical error while rendering the page. Try
            reloading to restore your session.
          </p>
          {error.digest && (
            <p
              style={{
                margin: "0 0 20px",
                fontSize: "12px",
                fontFamily: "monospace",
                color: "var(--text-muted, #64748b)",
              }}
            >
              Reference: {error.digest}
            </p>
          )}
          <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: "10px 20px",
                borderRadius: "8px",
                border: "none",
                fontSize: "14px",
                fontWeight: 600,
                cursor: "pointer",
                backgroundColor: "var(--accent-primary, #7c3aed)",
                color: "var(--accent-contrast, #ffffff)",
              }}
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = "/";
              }}
              style={{
                padding: "10px 20px",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 500,
                cursor: "pointer",
                backgroundColor: "var(--surface-2, #0e0e0e)",
                color: "var(--text-primary, #e2e8f0)",
                border: "1px solid var(--sub-border, rgba(255, 255, 255, 0.1))",
              }}
            >
              Return Home
            </button>
          </div>
        </section>
      </body>
    </html>
  );
}
