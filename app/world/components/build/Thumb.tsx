"use client";

import { memo, useEffect, useRef, useState } from "react";
import { thumbnail, type Cells, type Thumbnail } from "@/lib/world/ui/thumbs";

const cache = new Map<string, Thumbnail>();

/** A voxel picture, drawn once per key and only when it is on screen and the browser has a moment. */
export const Thumb = memo(function Thumb({ id, cells }: { id: string; cells: () => Cells | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [, setDrawn] = useState("");
  const picture = cache.get(id);

  useEffect(() => {
    if (cache.has(id)) return;
    let idle: number | undefined;
    let cancelled = false;
    const draw = () => {
      if (cancelled) return;
      const model = cells();
      if (!model) return;
      cache.set(id, thumbnail(model));
      setDrawn(id);
    };
    const schedule = () => {
      idle = window.requestIdleCallback ? window.requestIdleCallback(draw, { timeout: 400 }) : window.setTimeout(draw, 0);
    };
    const watcher = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        watcher!.disconnect();
        schedule();
      }
    });
    if (watcher) watcher.observe(ref.current!);
    else schedule();
    return () => {
      cancelled = true;
      watcher?.disconnect();
      if (idle !== undefined) (window.cancelIdleCallback ?? window.clearTimeout)(idle);
    };
  }, [id, cells]);

  return (
    <span ref={ref} aria-hidden="true">
      {picture ? (
        <svg viewBox={picture.viewBox} width="100%" height="100%">
          {picture.paths.map((path) => <path key={path.fill} d={path.d} fill={path.fill} stroke={path.fill} strokeWidth={0.06} strokeLinejoin="round" />)}
        </svg>
      ) : null}
    </span>
  );
});
