"use client";
// One PDF page as pixels, under its ink. Rendered by pdf.js at the size it is shown (capped), and again after the zoom settles; the
// old pixels stay until the new ones are ready. Ported from Sylf Native's PdfPageImage.web.tsx.
import { useEffect, useRef, useState } from "react";
import type { PdfSource } from "./pdf-engine";

export default function PdfPage({ source, index, width, height }: { source: PdfSource; index: number; width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const pixels = Math.min(2400, Math.round(width * Math.min(2, window.devicePixelRatio || 1)));
    let live = true;
    const timer = setTimeout(() => {
      void source.render(index, target, pixels, () => live).then(() => { if (live) setFailed(false); }, () => { if (live) setFailed(true); });
    }, target.width ? 140 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [source, index, width]);
  return (
    <div aria-hidden style={{ position: "absolute", left: 0, top: 0, width, height, background: "#ffffff" }}>
      <canvas ref={canvas} style={{ width, height, display: failed ? "none" : "block" }} />
    </div>
  );
}
