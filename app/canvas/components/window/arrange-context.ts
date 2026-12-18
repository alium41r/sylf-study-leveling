// How a tiled window's title bar hands its drag to the tiling layer (native's FillArrangeContext): in a tiled layout, dragging a
// title bar rearranges tiles instead of moving the window. The tiling owner provides this; WindowView consumes it.
import { createContext } from "react";

export interface FillArrange {
  move(id: string, clientX: number, clientY: number): void;
  end(id: string, cancelled: boolean): void;
}

export const FillArrangeContext = createContext<FillArrange | null>(null);
