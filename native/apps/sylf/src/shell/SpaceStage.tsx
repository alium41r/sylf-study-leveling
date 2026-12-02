// Holds visited Spaces alive once opened. Leaving a Space fades it out and then hides it (display: "none",
// pointerEvents: "none", accessibility hidden) instead of unmounting it, preserving scroll state, windows,
// and component trees across Home <-> Workspace <-> World switches. Account switches still remount the
// whole stage cleanly via SpacesShell's key in AccountGate. Each Space's code loads only the first time it is needed.
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { fade, move, useTheme } from "@sylf/design-system";
import { SPACE_IDS, transitionDirection, type SpaceId } from "@sylf/spaces";
import { useSpaces, useSpacesStore } from "./context";
import { DEV_TOOLS } from "./dev-surface";
import { isShellPerfEnabled, markSpaceMounted, markSpaceReady, markSpaceSwitchStart } from "./perf";
import { createSpaceStageState, finishLeavingSpace, transitionSpaceStage } from "./space-stage-state";

type SpaceModule = { default: ComponentType };
const LOADERS: Record<SpaceId, () => Promise<SpaceModule>> = {
  home: () => import("../spaces/home/HomeSpace"),
  workspace: () => import("../spaces/workspace/WorkspaceSpace"),
  world: () => import("../spaces/world/WorldSpace"),
};
const VIEWS: Record<SpaceId, ComponentType> = {
  home: lazy(LOADERS.home),
  workspace: lazy(LOADERS.workspace),
  world: lazy(LOADERS.world),
};

const HIDDEN_STYLE = { display: "none" } as const;
// On mobile/tablet native, unmount World once its exit fade completes to free GPU art textures and the Lobby tree.
// Home and Workspace stay keep-alive (Workspace suspends its heavy WebView tools while hidden).
const UNMOUNT_ON_LEAVE: readonly SpaceId[] = Platform.OS === "web" ? [] : ["world"];

/** Pre-warms a single Space's lazy JS chunk without mounting it or triggering network reads. */
export function preloadSpace(id: SpaceId) {
  void LOADERS[id]();
}

/** Called when the switcher opens, so a chosen Space can start its entrance on the next frame. */
export function preloadSpaces() {
  SPACE_IDS.forEach((id) => void LOADERS[id]());
}

function SpaceReadyProbe({ id }: { id: SpaceId }) {
  useEffect(() => {
    markSpaceReady(id);
  }, [id]);
  return null;
}

function SpaceLayer({
  id,
  active,
  leaving,
  direction,
  onGone,
}: {
  id: SpaceId;
  active: boolean;
  leaving: boolean;
  direction: number;
  onGone: (id: SpaceId) => void;
}) {
  const { motion } = useTheme();
  const entered = useSharedValue(active && direction === 0 ? 1 : 0);
  const left = useSharedValue(0);
  const wasHidden = useRef(!active);
  const travel = motion.enterTravel * 3 * motion.amount;
  // Workspace slides in without scaling. Its dock and windows carry blurred shadows, and scaling one redraws it at every size,
  // which the GPU keeps: 135 MB after two entrances on the tablet, for good.
  const scale = id === "workspace" ? 1 : 1 - (1 - motion.enterScale) * motion.amount;
  const View_ = VIEWS[id];
  const hidden = !active && !leaving;

  useEffect(() => {
    if (DEV_TOOLS) console.log(`SYLF_SPACE_MOUNT ${id}`);
    markSpaceMounted(id);
    return () => { if (DEV_TOOLS) console.log(`SYLF_SPACE_UNMOUNT ${id}`); };
  }, [id]);

  useEffect(() => {
    if (active) {
      if (wasHidden.current && direction !== 0) {
        entered.value = 0;
      }
      wasHidden.current = false;
      left.value = fade(0, motion);
      entered.value = move(1, motion, "glide");
      return;
    }
    if (leaving) {
      wasHidden.current = true;
      left.value = fade(1, motion, "base");
      const timer = setTimeout(() => onGone(id), motion.fade.base + 40);
      return () => clearTimeout(timer);
    }
    wasHidden.current = true;
    left.value = 1;
  }, [active, leaving, direction, id, motion, entered, left, onGone]);

  const animated = useAnimatedStyle(() => ({
    opacity: Math.min(1, entered.value * 1.6) * (1 - left.value),
    transform: [
      { translateX: direction * travel * (1 - entered.value) - direction * travel * 0.5 * left.value },
      { scale: scale + (1 - scale) * entered.value },
    ],
  }));

  return (
    <Animated.View
      testID={`space-${id}`}
      pointerEvents={active ? "auto" : "none"}
      aria-hidden={!active || undefined}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
      style={[
        StyleSheet.absoluteFill,
        animated,
        { zIndex: active ? 2 : leaving ? 1 : 0 },
        hidden ? HIDDEN_STYLE : null,
      ]}
    >
      <Suspense fallback={null}>
        <View_ />
        {active && isShellPerfEnabled() ? <SpaceReadyProbe id={id} /> : null}
      </Suspense>
    </Animated.View>
  );
}

export function SpaceStage() {
  const store = useSpacesStore();
  const {
    state: { activeSpace },
  } = useSpaces();
  const [stage, setStage] = useState(() => createSpaceStageState(activeSpace));
  if (stage.current !== activeSpace) {
    markSpaceSwitchStart(stage.current, activeSpace);
    const direction = transitionDirection(store.available(), stage.current, activeSpace);
    setStage((prev) => transitionSpaceStage(prev, activeSpace, direction));
  }
  const onGone = useCallback((id: SpaceId) => {
    setStage((prev) => finishLeavingSpace(prev, id, { unmount: UNMOUNT_ON_LEAVE }));
  }, []);

  return (
    <View style={{ flex: 1 }}>
      {stage.visited.map((id) => (
        <SpaceLayer
          key={id}
          id={id}
          active={id === stage.current}
          leaving={id === stage.leaving}
          direction={stage.direction}
          onGone={onGone}
        />
      ))}
    </View>
  );
}
