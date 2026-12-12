"use client";
// A place in a Focus tool window's title bar that the tool inside can fill with its own few controls, so a tool needs no second
// bar of its own (Sylvie's new-chat and history buttons sit there). Outside a tool window there is no slot, and a tool keeps its
// own header.
import { createContext, useContext } from "react";
import { createPortal } from "react-dom";

export const ToolHeaderSlotContext = createContext<HTMLElement | null>(null);

/** Whether this tool is inside a window whose title bar can hold its controls. */
export function useToolHeaderSlot(): HTMLElement | null {
  return useContext(ToolHeaderSlotContext);
}

/** Renders the controls into the window's title bar. */
export function ToolHeaderActions({ slot, children }: { slot: HTMLElement; children: React.ReactNode }) {
  return createPortal(children, slot);
}
