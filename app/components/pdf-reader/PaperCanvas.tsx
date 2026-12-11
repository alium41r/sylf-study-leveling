"use client";
// A notebook page's paper, for the part of the page on screen: its colour, then rules, grid or dots from the shared paper geometry
// (lib/notes/ink-outline `paperGeometry`), as Sylf Native's InkView draws it under the strokes. It sits under the page's text and
// pictures, and the ink surface draws the strokes above them. Drawn again only when the paper, the slice or the zoom changes.
import { memo, useEffect, useRef } from "react";
import { paperGeometry, paperLabelColor } from "@/lib/notes/ink-outline";
import type { InkPaper } from "@/lib/notes/ink";
import type { InkCamera } from "@/lib/notes/reader";

export interface PaperCanvasProps {
  paper: InkPaper;
  pageWidth: number;
  pageHeight: number;
  camera: InkCamera;
  width: number;
  height: number;
}

function PaperCanvas({ paper, pageWidth, pageHeight, camera, width, height }: PaperCanvasProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(camera.zoom * dpr, 0, 0, camera.zoom * dpr, -camera.x * camera.zoom * dpr, -camera.y * camera.zoom * dpr);
    ctx.fillStyle = paper.color;
    ctx.fillRect(0, 0, pageWidth, pageHeight);
    // Rules closer than three pixels are a grey wash, not lines: the paper's colour is enough.
    if (paper.spacing * camera.zoom < 3) return;
    const view = { x: camera.x, y: camera.y, width: width / camera.zoom, height: height / camera.zoom };
    const { lines, dots, labels } = paperGeometry(paper, pageWidth, pageHeight, view);
    ctx.strokeStyle = paper.rule; ctx.fillStyle = paper.rule; ctx.lineWidth = Math.max(0.65, 0.6 / camera.zoom);
    ctx.beginPath();
    for (const [x, y, x2, y2] of lines) { ctx.moveTo(x, y); ctx.lineTo(x2, y2); }
    ctx.stroke();
    ctx.beginPath();
    const r = Math.max(0.9, 1 / camera.zoom);
    for (const [x, y] of dots) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
    ctx.fill();
    ctx.fillStyle = paperLabelColor(paper);
    ctx.font = "500 13px system-ui, sans-serif";
    for (const [text, x, y] of labels) ctx.fillText(text, x, y);
  }, [paper.color, paper.rule, paper.spacing, paper.template, paper, pageWidth, pageHeight, camera.x, camera.y, camera.zoom, width, height, dpr]);
  return <canvas ref={canvas} aria-hidden style={{ position: "absolute", left: 0, top: 0, width, height, pointerEvents: "none" }} />;
}

export default memo(PaperCanvas);
