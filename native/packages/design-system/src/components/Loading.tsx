// Shared loading vocabulary: deferred visibility (no flash on fast reads, no flicker once shown), shaped skeletons,
// calm content reveal, and subtle background-refresh indicators. Reuses design-system tokens and respects reduced motion.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { Marker } from "../primitives/Marker";
import { Plane } from "../primitives/Plane";
import { Text } from "../primitives/Text";
import type { Elevation, ShapeTokens } from "../theme/axes";
import { useTheme } from "../theme/context";

/** Wait before showing a skeleton so fast local/cached reads never flash. */
export const LOADING_DELAY_MS = 150;
/** Once a skeleton appears, keep it visible at least this long so it never flickers. */
export const LOADING_MIN_SHOW_MS = 300;
/** Threshold past which a wait is considered slow and may surface a calm hint or escape hatch. */
export const LOADING_LONG_WAIT_MS = 1500;

export interface DeferredLoadingOptions {
  delayMs?: number;
  minShowMs?: number;
  longWaitMs?: number;
  /** When true, data is already present on screen so the loading skeleton must never appear. */
  hasData?: boolean;
}

export interface DeferredLoadingState {
  visible: boolean;
  slow: boolean;
}

export interface DeferredLoadingClock {
  now(): number;
  setTimeout(callback: () => void, ms: number): ReturnType<typeof setTimeout>;
  clearTimeout(timer: ReturnType<typeof setTimeout>): void;
}

export interface DeferredLoadingController {
  getSnapshot(): DeferredLoadingState;
  subscribe(listener: () => void): () => void;
  update(loading: boolean, options?: DeferredLoadingOptions): void;
  dispose(): void;
}

const DEFAULT_CLOCK: DeferredLoadingClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (timer) => clearTimeout(timer),
};

/**
 * Pure timer-driven state machine for deferred loading visibility and slow-wait detection.
 * - Never shows for reads finishing before `delayMs` (default 150 ms).
 * - Holds a visible loader for at least `minShowMs` (default 300 ms) once shown, unless `hasData` is true.
 * - `hasData: true` always keeps `visible` false so ready content is never held back.
 * - Sets `slow: true` once loading continues past `longWaitMs` (default 1500 ms).
 */
export function createDeferredLoadingController(
  initialOptions: DeferredLoadingOptions = {},
  clock: DeferredLoadingClock = DEFAULT_CLOCK,
): DeferredLoadingController {
  let state: DeferredLoadingState = { visible: false, slow: false };
  let shownAt: number | null = null;
  let loadStartedAt: number | null = null;
  let delayTimer: ReturnType<typeof setTimeout> | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  let lastOptions: DeferredLoadingOptions = initialOptions;
  const listeners = new Set<() => void>();

  const emit = (next: DeferredLoadingState) => {
    if (next.visible === state.visible && next.slow === state.slow) return;
    state = next;
    listeners.forEach((listener) => listener());
  };

  const clearDelay = () => {
    if (delayTimer !== null) {
      clock.clearTimeout(delayTimer);
      delayTimer = null;
    }
  };

  const clearHold = () => {
    if (holdTimer !== null) {
      clock.clearTimeout(holdTimer);
      holdTimer = null;
    }
  };

  const clearSlow = () => {
    if (slowTimer !== null) {
      clock.clearTimeout(slowTimer);
      slowTimer = null;
    }
  };

  const clearAllTimers = () => {
    clearDelay();
    clearHold();
    clearSlow();
  };

  const update = (loading: boolean, options: DeferredLoadingOptions = lastOptions) => {
    lastOptions = options;
    const delayMs = Math.max(0, options.delayMs ?? LOADING_DELAY_MS);
    const minShowMs = Math.max(0, options.minShowMs ?? LOADING_MIN_SHOW_MS);
    const longWaitMs = Math.max(0, options.longWaitMs ?? LOADING_LONG_WAIT_MS);
    const hasData = Boolean(options.hasData);

    // Ready content is never held back behind a skeleton.
    if (hasData) {
      clearAllTimers();
      shownAt = null;
      loadStartedAt = null;
      emit({ visible: false, slow: false });
      return;
    }

    if (loading) {
      clearHold();
      const now = clock.now();
      if (loadStartedAt === null) loadStartedAt = now;

      if (!state.visible && delayTimer === null) {
        const elapsed = now - loadStartedAt;
        const remainingDelay = delayMs - elapsed;
        if (remainingDelay <= 0) {
          shownAt = now;
          emit({ visible: true, slow: state.slow });
        } else {
          delayTimer = clock.setTimeout(() => {
            delayTimer = null;
            shownAt = clock.now();
            emit({ visible: true, slow: state.slow });
          }, remainingDelay);
        }
      }

      if (!state.slow && slowTimer === null) {
        const elapsed = now - loadStartedAt;
        const remainingSlow = longWaitMs - elapsed;
        if (remainingSlow <= 0) {
          emit({ visible: state.visible, slow: true });
        } else {
          slowTimer = clock.setTimeout(() => {
            slowTimer = null;
            emit({ visible: state.visible, slow: true });
          }, remainingSlow);
        }
      }
      return;
    }

    // Loading ended (without hasData override).
    clearDelay();
    clearSlow();
    loadStartedAt = null;

    if (!state.visible) {
      clearHold();
      shownAt = null;
      emit({ visible: false, slow: false });
      return;
    }

    // Loader is currently visible: honor minShowMs so it never flickers off immediately.
    const elapsedShown = shownAt === null ? minShowMs : clock.now() - shownAt;
    const remainingHold = minShowMs - elapsedShown;

    if (remainingHold <= 0) {
      clearHold();
      shownAt = null;
      emit({ visible: false, slow: false });
      return;
    }

    if (state.slow) emit({ visible: true, slow: false });
    if (holdTimer === null) {
      holdTimer = clock.setTimeout(() => {
        holdTimer = null;
        shownAt = null;
        emit({ visible: false, slow: false });
      }, remainingHold);
    }
  };

  const dispose = () => {
    clearAllTimers();
    shownAt = null;
    loadStartedAt = null;
    state = { visible: false, slow: false };
    listeners.clear();
  };

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update,
    dispose,
  };
}

/**
 * Defers loading indicator visibility by `LOADING_DELAY_MS` (150 ms) and holds a shown indicator
 * for at least `LOADING_MIN_SHOW_MS` (300 ms). `hasData: true` always keeps `visible` false.
 */
export function useDeferredLoading(loading: boolean, options?: DeferredLoadingOptions): DeferredLoadingState {
  const delayMs = options?.delayMs;
  const minShowMs = options?.minShowMs;
  const longWaitMs = options?.longWaitMs;
  const hasData = options?.hasData;

  const controllerRef = useRef<DeferredLoadingController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createDeferredLoadingController({ delayMs, minShowMs, longWaitMs, hasData });
  }

  const [state, setState] = useState<DeferredLoadingState>(() => controllerRef.current!.getSnapshot());

  useEffect(() => {
    const controller = controllerRef.current!;
    const unsubscribe = controller.subscribe(() => setState(controller.getSnapshot()));
    return () => {
      unsubscribe();
      controller.dispose();
    };
  }, []);

  useEffect(() => {
    controllerRef.current!.update(loading, { delayMs, minShowMs, longWaitMs, hasData });
  }, [loading, delayMs, minShowMs, longWaitMs, hasData]);

  if (hasData) return { visible: false, slow: false };
  return state;
}

export interface SkeletonBoxProps {
  width?: number | `${number}%`;
  height: number;
  radius?: keyof ShapeTokens["radius"] | number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function PulsingSkeletonBox({
  width,
  height,
  borderRadius,
  backgroundColor,
  style,
  testID,
}: {
  width: number | `${number}%`;
  height: number;
  borderRadius: number;
  backgroundColor: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const opacity = useSharedValue(0.85);

  useEffect(() => {
    opacity.value = 0.85;
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.4, { duration: 900, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.Never }),
        withTiming(0.85, { duration: 900, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.Never }),
      ),
      -1,
    );
    return () => {
      cancelAnimation(opacity);
    };
  }, [opacity]);

  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      aria-hidden
      testID={testID}
      style={[{ width, height, borderRadius, backgroundColor }, animated, style]}
    />
  );
}

/** Shaped placeholder block using semantic surface tokens. Static tint on native and under reduced motion, gentle pulse on web. */
export function SkeletonBox({ width = "100%", height, radius = "sm", style, testID }: SkeletonBoxProps) {
  const { color, motion, shape } = useTheme();
  const borderRadius =
    typeof radius === "number"
      ? radius
      : radius === "full"
        ? shape.radius.full
        : Math.min(shape.radius[radius], height / 2);

  if (Platform.OS !== "web" || motion.reduced || motion.amount === 0) {
    return (
      <View
        aria-hidden
        testID={testID}
        style={[{ width, height, borderRadius, backgroundColor: color.line, opacity: 0.72 }, style]}
      />
    );
  }

  return (
    <PulsingSkeletonBox
      width={width}
      height={height}
      borderRadius={borderRadius}
      backgroundColor={color.line}
      style={style}
      testID={testID}
    />
  );
}

const LINE_HEIGHTS = {
  title: 24,
  heading: 18,
  body: 13,
  caption: 10,
} as const;

export interface SkeletonLineProps {
  width?: number | `${number}%`;
  height?: number;
  variant?: keyof typeof LINE_HEIGHTS;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Single text-proportioned skeleton line. */
export function SkeletonLine({ width = "100%", height, variant = "body", style, testID }: SkeletonLineProps) {
  return <SkeletonBox width={width} height={height ?? LINE_HEIGHTS[variant]} radius="xs" style={style} testID={testID} />;
}

export interface SkeletonRowProps {
  avatar?: boolean;
  avatarSize?: number;
  lines?: number;
  trailing?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const ROW_LINE_WIDTHS = ["58%", "40%", "72%"] as const;

/** Shaped list-row skeleton matching Avatar + stacked text + optional trailing badge/timestamp. */
export function SkeletonRow({ avatar = false, avatarSize = 36, lines = 2, trailing = false, style, testID }: SkeletonRowProps) {
  const { space } = useTheme();
  const count = Math.max(1, Math.min(3, lines));
  return (
    <View
      aria-hidden
      testID={testID}
      style={[{ flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.xs }, style]}
    >
      {avatar ? <SkeletonBox width={avatarSize} height={avatarSize} radius="md" /> : null}
      <View style={{ flex: 1, minWidth: 0, gap: space.xs + 2 }}>
        {Array.from({ length: count }, (_, index) => (
          <SkeletonLine
            key={index}
            width={ROW_LINE_WIDTHS[index] ?? "50%"}
            variant={index === 0 ? "body" : "caption"}
          />
        ))}
      </View>
      {trailing ? <SkeletonBox width={40} height={14} radius="xs" /> : null}
    </View>
  );
}

export interface SkeletonCardProps {
  lines?: number;
  header?: boolean;
  level?: Elevation;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const CARD_LINE_WIDTHS = ["100%", "84%", "62%", "74%"] as const;

/** Shaped surface card skeleton using the theme's Plane material and radii. */
export function SkeletonCard({ lines = 3, header = false, level = "plane", style, testID }: SkeletonCardProps) {
  const { space } = useTheme();
  const count = Math.max(0, Math.min(4, lines));
  return (
    <Plane aria-hidden level={level} pad="lg" testID={testID} style={[{ gap: space.md }, style]}>
      {header ? <SkeletonLine width="42%" variant="heading" /> : null}
      {count > 0 ? (
        <View style={{ gap: space.sm }}>
          {Array.from({ length: count }, (_, index) => (
            <SkeletonLine key={index} width={CARD_LINE_WIDTHS[index] ?? "70%"} variant="body" />
          ))}
        </View>
      ) : null}
    </Plane>
  );
}

export interface ContentRevealProps {
  children: ReactNode;
  /** Skip entrance animation when data was already ready on mount (0 ms wait). */
  immediate?: boolean;
  /** Optional stagger delay in ms (ignored when `immediate` or reduced motion is active). */
  delay?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Calm entrance reveal for arriving content using `theme.motion.fade.quick` and `enterTravel`.
 * Renders immediately with zero delay or transform when `immediate` is true or reduced motion is enabled.
 */
export function ContentReveal({ children, immediate = false, delay = 0, style, testID }: ContentRevealProps) {
  const { motion } = useTheme();
  const skip = immediate || motion.reduced || motion.amount === 0;
  const travel = skip ? 0 : Math.min(10, Math.round(motion.enterTravel * motion.amount));
  const opacity = useSharedValue(skip ? 1 : 0);
  const offset = useSharedValue(travel);

  useEffect(() => {
    if (skip) {
      cancelAnimation(opacity);
      cancelAnimation(offset);
      opacity.value = 1;
      offset.value = 0;
      return;
    }
    const config = { duration: motion.fade.quick, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never };
    const fadeIn = withTiming(1, config);
    const settle = withTiming(0, config);
    opacity.value = delay > 0 ? withDelay(delay, fadeIn) : fadeIn;
    offset.value = delay > 0 ? withDelay(delay, settle) : settle;
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(offset);
    };
  }, [skip, delay, motion.fade.quick, opacity, offset]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: offset.value }],
  }));

  if (skip) {
    return (
      <View testID={testID} style={style}>
        {children}
      </View>
    );
  }

  return (
    <Animated.View testID={testID} style={[animated, style]}>
      {children}
    </Animated.View>
  );
}

export interface StaleIndicatorProps {
  stale: boolean;
  label?: string;
  showLabel?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Subtle non-intrusive indicator shown while cached/stale data refreshes in the background. */
export function StaleIndicator({ stale, label = "Updating", showLabel = true, style, testID = "stale-indicator" }: StaleIndicatorProps) {
  const { color, space } = useTheme();
  if (!stale) return null;
  return (
    <View
      accessible
      role="status"
      aria-label={label}
      testID={testID}
      style={[{ flexDirection: "row", alignItems: "center", gap: space.xs }, style]}
    >
      <Marker scale={0.85} color={color.accent.mote} style={{ opacity: 0.78 }} />
      {showLabel ? (
        <Text variant="caption" tone="soft" numberOfLines={1}>
          {label}
        </Text>
      ) : null}
    </View>
  );
}
