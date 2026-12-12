import type { ReactNode } from "react";
import { WORLD_ENABLED } from "@/lib/sylf-world";
import { WorldInDevelopment } from "./WorldInDevelopment";

/**
 * Wraps every Sylf World page (the route layouts on the web, the route table on mobile). While World is switched off it
 * shows the in-development screen in place of the page, so the page is never rendered and fetches nothing.
 */
export function WorldGate({ children, enabled = WORLD_ENABLED }: { children: ReactNode; enabled?: boolean }) {
  return enabled ? <>{children}</> : <WorldInDevelopment />;
}

export default WorldGate;
