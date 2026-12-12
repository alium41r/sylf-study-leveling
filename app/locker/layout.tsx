import type { ReactNode } from "react";
import { WorldGate } from "@/app/components/world/WorldGate";

// Sylf World page: shows the in-development screen while World is switched off (lib/sylf-world.ts).
export default function LockerLayout({ children }: { children: ReactNode }) {
  return <WorldGate>{children}</WorldGate>;
}
