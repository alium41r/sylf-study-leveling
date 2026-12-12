import type { ReactNode } from "react";
import { WorldGate } from "@/app/components/world/WorldGate";

// Sylf World page (the Shop's older address): shows the in-development screen while World is switched off (lib/sylf-world.ts).
export default function InventoryLayout({ children }: { children: ReactNode }) {
  return <WorldGate>{children}</WorldGate>;
}
