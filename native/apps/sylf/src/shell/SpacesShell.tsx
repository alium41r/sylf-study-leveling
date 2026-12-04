// The application shell. Each Space owns everything inside it; the shell adds the switcher and the timer dock, and both sit above the
// Spaces, so neither moves when a Space changes. Both step aside for the game, whose own flow holds the screen.
import { Activity, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { IconButton, Tooltip, useTheme, type ViewHandle } from "@sylf/design-system";
import { worldHoldsNavigation } from "@sylf/spaces";
import { useHomeNavigation, useShellMetrics, useSpaces, useWorkspaceState } from "./context";
import { useChromeRevealed } from "../spaces/workspace/chrome-reveal";
import { conversationRequest } from "./profile/store";
import { ProfileSheet } from "./profile/ProfileSheet";
import { DEV_TOOLS, openShowcase } from "./dev-surface";
import { SpaceStage } from "./SpaceStage";
import { SpacesSwitcher } from "./SpacesSwitcher";
import { TimerDock } from "./TimerDock";
import { focusEnvironment, useFocusEnvironmentCovering, useFocusEnvironmentOpen } from "./focus/environment";
import { LevelNotice } from "./LevelNotice";
import { AppearanceSeed } from "./AppearanceSeed";
import { commandPalette, useCommandPaletteOpen } from "./palette/palette";
import { PALETTE_SHORTCUT, usePaletteKeys } from "./shell-keys";
import { isShellPerfEnabled, markLifecycle, markScreenReady } from "./perf";

const FocusEnvironment = lazy(() => import("./focus/FocusEnvironment"));
const CommandPalette = lazy(() => import("./palette/CommandPalette"));

/** The way into the command palette, in the top-right corner of every Space, beside the development entry when there is one. */
function PaletteEntry() {
  const { space } = useTheme();
  const { control, edge, insets, top } = useShellMetrics();
  return (
    <View style={{ position: "absolute", top, right: insets.right + edge + (DEV_TOOLS ? control + space.sm : 0), zIndex: 10 }}>
      <Tooltip text="Search Sylf" shortcut={PALETTE_SHORTCUT}>
        {(tip) => <IconButton icon="search" label="Search Sylf" testID="palette-open" onPress={() => commandPalette.open()} onHover={tip.onHover} onFocusChange={tip.onFocusChange} onLongPress={tip.onLongPress} />}
      </Tooltip>
    </View>
  );
}

function DevEntry() {
  const { edge, insets, top } = useShellMetrics();
  return <View style={{ position: "absolute", top, right: insets.right + edge, zIndex: 10 }}><IconButton icon="palette" size="small" label="Design System (development only)" testID="dev-showcase" onPress={() => openShowcase()} /></View>;
}

export function SpacesShell() {
  const { color } = useTheme();
  const { world, state } = useSpaces();
  const workspace = useWorkspaceState();
  const focusing = useFocusEnvironmentOpen();
  // While the Focus environment fills the screen, the Space beneath it sleeps: React keeps its state but takes it off
  // the screen and stops its effects, so its reads, polls, readouts and animations all rest until the person comes
  // back, and the device spends its energy on the timer alone. A hidden screen reads nothing (R17).
  const resting = useFocusEnvironmentCovering() && !worldHoldsNavigation(world);
  const stage = useRef<ViewHandle>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !stage.current) return;
    const element = stage.current as unknown as HTMLElement;
    const before = focusing ? document.activeElement as HTMLElement | null : null;
    element.inert = focusing;
    return () => {
      element.inert = false;
      if (before && element.contains(before)) requestAnimationFrame(() => before.focus({ preventScroll: true }));
    };
  }, [focusing]);
  useEffect(() => () => focusEnvironment.close(), []);
  // Workspace in full screen keeps the whole screen for its tools: no Spaces icon, no timer, no development entry.
  const chrome = useChromeRevealed();
  const filling = state.activeSpace === "workspace" && workspace.layout === "fill" && workspace.windows.some((w) => !w.minimized) && !chrome;
  const free = !worldHoldsNavigation(world) && !focusing && !filling;
  const [barReach, setBarReach] = useState<number | null>(null);
  const navigation = useHomeNavigation();
  useEffect(() => {
    if (!isShellPerfEnabled()) return;
    let cancelled = false;
    let rafId: number | null = null;
    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(() => { if (!cancelled) markLifecycle("firstMeaningfulPaint"); });
    } else {
      markLifecycle("firstMeaningfulPaint");
    }
    let lastDestination = navigation.destination();
    const unsub = navigation.subscribe(() => {
      const next = navigation.destination();
      if (next !== lastDestination) {
        lastDestination = next;
        markScreenReady(`home:${next}`);
      }
    });
    return () => {
      cancelled = true;
      if (rafId !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
      unsub();
    };
  }, [navigation]);
  const openMessages = (id: number) => { conversationRequest.ask(id); navigation.setView("circle", "messages"); navigation.select("circle"); };
  // The palette mounts the first time it is asked for and stays, so its next opening is instant.
  const paletteOpen = useCommandPaletteOpen();
  const [paletteUsed, setPaletteUsed] = useState(false);
  if (paletteOpen && !paletteUsed) setPaletteUsed(true);
  const reachable = !worldHoldsNavigation(world) && !focusing;
  usePaletteKeys(() => { if (reachable) commandPalette.toggle(); });
  return (
    <View style={{ flex: 1, backgroundColor: color.ground }}>
      {/* Reading order is tab order: the Spaces icon, then the timer, then the Space. */}
      {free ? <SpacesSwitcher onReach={setBarReach} /> : null}
      {free ? <TimerDock barReach={barReach} /> : null}
      <View
        ref={stage}
        style={{ flex: 1 }}
        aria-hidden={focusing || undefined}
        pointerEvents={focusing ? "none" : "auto"}
        importantForAccessibility={focusing ? "no-hide-descendants" : "auto"}
      >
        <Activity mode={resting ? "hidden" : "visible"}>
          <SpaceStage />
        </Activity>
      </View>
      <ProfileSheet onMessage={openMessages} />
      <LevelNotice />
      <AppearanceSeed />
      {free && DEV_TOOLS ? <DevEntry /> : null}
      {free ? <PaletteEntry /> : null}
      {paletteUsed && reachable ? <Suspense fallback={null}><CommandPalette open={paletteOpen} /></Suspense> : null}
      {focusing && !worldHoldsNavigation(world) ? <Suspense fallback={null}><FocusEnvironment /></Suspense> : null}
    </View>
  );
}
