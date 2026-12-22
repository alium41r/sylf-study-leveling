import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WORLD_GAME_ENABLED } from "@/lib/sylf-world";
import WorldScreen from "./WorldScreen";

export const metadata: Metadata = { title: "Sylf World", robots: { index: false, follow: false } };

export default function WorldPage() {
  if (!WORLD_GAME_ENABLED) notFound();
  return <WorldScreen />;
}
