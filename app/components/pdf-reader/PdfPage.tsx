"use client";
// One PDF page as pixels, under its ink. Rendered by pdf.js at the size it is shown (capped), and again after the zoom settles; the
// old pixels stay until the new ones are ready. Ported from Sylf Native's PdfPageImage.web.tsx.
import { useEffect, useRef, useState } from "react";
import type { PdfSource } from "./pdf-engine";

export default function PdfPage({ source, index, width, height }: { source: PdfSource; index: number; width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const painted = useRef(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [dpr, setDpr] = useState(() => (typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1)));

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    const update = () => setDpr(Math.min(2, window.devicePixelRatio || 1));
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, [dpr]);

  useEffect(() => {
    const target = canvas.current;
    if (!target || width <= 0 || height <= 0) return;
    const pixels = Math.min(2400, Math.max(1, Math.round(width * dpr)));
    let live = true;
    const delay = painted.current ? 140 : 0;
    const timer = setTimeout(() => {
      void source.render(index, target, pixels, () => live).then(
        () => { if (live) { painted.current = true; setFailed(false); } },
        () => { if (live) setFailed(true); },
      );
    }, delay);
    return () => { live = false; clearTimeout(timer); };
  }, [source, index, width, height, dpr, attempt]);

  // Free GPU/canvas backing store promptly when a page scrolls out of the render window.
  useEffect(() => () => {
    painted.current = false;
    const target = canvas.current;
    if (target) { target.width = 0; target.height = 0; }
  }, []);

  return (
    <div style={{ position: "absolute", left: 0, top: 0, width, height, background: "#ffffff", zIndex: 1 }}>
      <canvas ref={canvas} aria-hidden style={{ width, height, display: failed ? "none" : "block" }} />
      {failed ? (
        <div
          role="alert"
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: 16,
            color: "#475569",
            fontSize: 13,
            textAlign: "center",
          }}
        >
          <span>This PDF page could not be rendered.</span>
          <button
            type="button"
            onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: "#f8fafc",
              color: "#0f172a",
              font: "inherit",
              cursor: "pointer",
            }}
          >
            Retry page
          </button>
        </div>
      ) : null}
    </div>
  );
}
