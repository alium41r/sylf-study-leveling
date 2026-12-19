"use client";

import { useHydrated } from "@/app/components/aloft/AloftProvider";
import { HubPage, HubSkeleton } from "../../components/hub";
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
          <SuperSimpleCard />
        </>
      ) : <HubSkeleton variant="hero" />}
    </HubPage>
  );
}
