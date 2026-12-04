// The lens on floating glass, for surfaces that hold still long enough to be looked through: popovers, notices, the
// dock. Desktop only (runtime/glass-lens.web.ts); elsewhere, and for themes without glass, it returns nothing and costs a
// single state hook.
import { useCallback, useEffect, useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import { useTheme } from "../theme/context";
import { lensStyle, retainLens } from "../runtime/glass-lens";

export interface GlassLens {
  /** Attach to the glass surface itself, so the lens matches its size. Undefined when there is no lens to fit. */
  onLayout?: (event: LayoutChangeEvent) => void;
  /** Spread after the surface style: replaces its backdrop filter and tint. Null until measured, or with no lens. */
  style: { backdropFilter: string; backgroundColor: string; backgroundImage: string } | null;
}

/** `known` skips measuring, for surfaces whose size their owner already sets. */
export function useGlassLens(radius: number, known?: { width: number; height: number } | null): GlassLens {
  const { glass } = useTheme();
  const live = !!glass?.lens;
  const [measured, setSize] = useState<{ width: number; height: number } | null>(null);
  const size = known ?? measured;
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const width = Math.round(event.nativeEvent.layout.width);
    const height = Math.round(event.nativeEvent.layout.height);
    setSize((current) => (current?.width === width && current.height === height ? current : { width, height }));
  }, []);
  const lens = live && size ? lensStyle(size.width, size.height, radius, glass!) : null;
  const key = lens?.key ?? null;
  useEffect(() => retainLens(key), [key]);
  if (!live) return { style: null };
  return { onLayout: known ? undefined : onLayout, style: lens ? { backdropFilter: lens.backdropFilter, backgroundColor: lens.backgroundColor, backgroundImage: lens.backgroundImage } : null };
}
