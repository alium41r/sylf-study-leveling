"use client";

import { useHydrated } from "@/app/components/aloft/AloftProvider";
import { AppearanceHubLayout } from "../../components/AppearanceHubLayout";
import { SuperSimpleCard } from "./SuperSimpleCard";
import { ThemeStudio } from "./ThemeStudio";

/**
 * System Hub → Appearance is the Theme Studio: the same seven themes, fifteen axes, saved themes and accessibility
 * preferences as Sylf Native. The engine is shared (lib/aloft), and a change applies to the whole app at once.
 */
export function AppearanceSettingsScreen() {
  const ready = useHydrated();
  return (
    <AppearanceHubLayout title="Appearance">
      {ready ? (
        <div style={{ display: "grid", gap: 24 }}>
          <SuperSimpleCard />
          <ThemeStudio />
        </div>
      ) : <div aria-busy="true" aria-label="Loading appearance" style={{ minHeight: 480 }} />}
    </AppearanceHubLayout>
  );
}
