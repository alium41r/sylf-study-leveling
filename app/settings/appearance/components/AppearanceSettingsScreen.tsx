"use client";

import { useHydrated } from "@/app/components/aloft/AloftProvider";
import { HubPage, HubSkeleton } from "../../components/hub";
import { CelebrationCard } from "./CelebrationCard";
import { CompanionCard } from "./CompanionCard";
import { StudioActions } from "./StudioActions";
import { SuperSimpleCard } from "./SuperSimpleCard";
import { ThemeStudio } from "./ThemeStudio";

/**
 * System Hub → Appearance is the Theme Studio: the same seven themes, fifteen axes, saved themes and accessibility
 * preferences as Sylf Native. The engine is shared (lib/aloft). Swiping previews a theme on the stage; "Use" applies it.
 */
export function AppearanceSettingsScreen() {
  const ready = useHydrated();
  return (
    <HubPage title="Appearance" action={ready ? <StudioActions /> : undefined}>
      {ready ? (
        <>
          <ThemeStudio />
          <CelebrationCard />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
            <SuperSimpleCard />
            <CompanionCard />
          </div>
        </>
      ) : <HubSkeleton variant="hero" />}
    </HubPage>
  );
}
