import { CANONICAL_CLASSIC_SLUG, type FocusBackgroundClient } from "@/lib/focus-background-client";
import {
  normalizeBackdropViewport,
  normalizeLayoutKey,
  type FocusBackgroundViewport,
  type FocusTimerLayoutKey,
  type FocusTimerPosition,
  type UserFocusBackgroundClient,
} from "@/lib/focus-background-types";
import {
  applyPresetOverride,
  type BackdropComposition,
  type FocusTimerCustomization,
  type TimerAlign,
  type TimerHeight,
} from "@/lib/focus-timer-customization";
import type { UseFocusBackgroundReturn } from "@/app/focus/hooks/useFocusBackground";

/** One backdrop as the screen lists it, with the person's preset overrides applied. */
export interface BackdropChoice {
  key: string;
  name: string;
  source: "classic" | "official" | "custom";
  viewport: FocusBackgroundViewport | "any";
  category: string;
  categorySlug: string;
  url: string | null;
  layout: FocusTimerLayoutKey;
  position: FocusTimerPosition;
  focalX: number;
  focalY: number;
  width?: number;
  height?: number;
  official?: FocusBackgroundClient;
  custom?: UserFocusBackgroundClient;
  /** Built-in backdrops: Sylf's own composition, before the person's override. */
  original?: BackdropComposition;
  customised?: boolean;
}

function builtIn(
  customization: FocusTimerCustomization,
  key: string,
  original: BackdropComposition
): Pick<BackdropChoice, "layout" | "position" | "focalX" | "focalY" | "original" | "customised"> {
  const override = customization.presets[key];
  const current = applyPresetOverride(
    { layoutKey: original.layoutKey, position: original.position, focalX: original.focalX, focalY: original.focalY },
    override
  );
  return {
    layout: current.layoutKey,
    position: current.position,
    focalX: current.focalX,
    focalY: current.focalY,
    original,
    customised: Boolean(override),
  };
}

export interface BackdropLists {
  classic: BackdropChoice;
  official: BackdropChoice[];
  personal: BackdropChoice[];
  choices: BackdropChoice[];
  activeKey: string;
}

export function buildBackdropLists(
  environment: UseFocusBackgroundReturn,
  customization: FocusTimerCustomization
): BackdropLists {
  const classic: BackdropChoice = {
    key: "classic",
    name: "Classic Sylf",
    source: "classic",
    viewport: "any",
    category: "Sylf original",
    categorySlug: CANONICAL_CLASSIC_SLUG,
    url: null,
    ...builtIn(customization, "classic", { layoutKey: "classic", position: "center", focalX: 0.5, focalY: 0.5 }),
  };
  const official: BackdropChoice[] = environment.catalog.categories.flatMap((group) =>
    group.backgrounds.map((background) => ({
      key: `official:${background.id}`,
      name: background.name,
      source: "official" as const,
      viewport: normalizeBackdropViewport(background.viewport),
      category: group.name,
      categorySlug: group.slug,
      url: background.publicUrl,
      ...builtIn(customization, `official:${background.id}`, {
        layoutKey: normalizeLayoutKey(group.layoutKey),
        position: background.timerPosition,
        focalX: background.focalX,
        focalY: background.focalY,
      }),
      width: background.width,
      height: background.height,
      official: background,
    }))
  );
  const personal: BackdropChoice[] = environment.customBackgrounds.map((background) => ({
    key: `custom:${background.id}`,
    name: background.name,
    source: "custom" as const,
    viewport: normalizeBackdropViewport(background.viewport),
    category: "Your library",
    categorySlug: "custom",
    url: background.signedUrl,
    layout: normalizeLayoutKey(background.layoutKey),
    position: background.timerPosition,
    focalX: background.focalX ?? 0.5,
    focalY: background.focalY ?? 0.5,
    width: background.width,
    height: background.height,
    custom: background,
  }));
  const activeKey =
    environment.activeSource === "custom"
      ? `custom:${environment.activeCustomBackground?.id}`
      : environment.activeSource === "official"
        ? `official:${environment.activeBackground?.id}`
        : "classic";
  return { classic, official, personal, choices: [classic, ...official, ...personal], activeKey };
}

export const HEIGHT_ROWS: readonly TimerHeight[] = ["top", "middle", "bottom"];
export const ALIGN_COLUMNS: readonly TimerAlign[] = ["left", "center", "right"];

const ROW_LABEL: Record<TimerHeight, string> = { top: "Top", middle: "Middle", bottom: "Bottom" };
const COLUMN_LABEL: Record<TimerAlign, string> = { left: "left", center: "centre", right: "right" };

/** "Top left", "Centre", "Bottom right": the accessible name of a placement cell. */
export function placementName(height: TimerHeight, align: TimerAlign): string {
  if (height === "middle" && align === "center") return "Centre";
  return `${ROW_LABEL[height]} ${COLUMN_LABEL[align]}`;
}
