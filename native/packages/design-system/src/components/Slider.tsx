// A needle on a fine rule, not a knob in a groove: it reads like an instrument and leaves the value visible under a finger.
// On glass it becomes a capsule of glass on a capsule track that swells and clears into a lens while held, and draws out
// with the speed of a drag. All tracking runs on the UI thread. Keyboard and screen-reader adjustment share the step logic.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { FocusRing } from "../primitives/Press";
import { Text } from "../primitives/Text";
import { useTheme } from "../theme/context";
import { useInputMode } from "../runtime/input";
import { move } from "../runtime/motion";
import { clampToStep, snapValue } from "../logic/geometry";

export interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  /** Fires once when a drag ends, or on each discrete keyboard or tap change. */
  onCommit?: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label: string;
  format?: (value: number) => string;
  ticks?: boolean;
  /** Replaces the rule, for color tracks. */
  track?: ReactNode;
  disabled?: boolean;
  hideValue?: boolean;
}

const TRACK_HEIGHT = 32;
const KNOB_WIDTH = 34;
const KNOB_HEIGHT = 22;
const RAIL = 6;

export function Slider({ value, onChange, onCommit, min = 0, max = 1, step = 0.01, label, format, ticks, track, disabled, hideValue }: SliderProps) {
  const { color, motion, space, glass, palette } = useTheme();
  // The glass thumb stays inside the slider, so values map onto the span its center can reach.
  const inset = glass ? KNOB_WIDTH / 2 : 0;
  const liquid = motion.liquid * motion.amount;
  const inputMode = useInputMode();
  const [width, setWidth] = useState(0);
  const [focused, setFocused] = useState(false);
  const ratio = max === min ? 0 : (value - min) / (max - min);
  const position = useSharedValue(ratio);
  const active = useSharedValue(0);
  const dragging = useSharedValue(false);
  const lastSent = useSharedValue(value);
  const trackWidth = useSharedValue(0);
  const stretch = useSharedValue(0);

  useEffect(() => { if (!dragging.value) position.value = move(ratio, motion); }, [ratio, motion, position, dragging]);

  const emit = (next: number) => { lastSent.value = next; onChange(next); };
  const commit = (next: number) => onCommit?.(next);

  const pan = usePanGesture({
    enabled: !disabled,
    activeOffsetX: [-4, 4],
    failOffsetY: [-20, 20],
    onBegin: () => { "worklet"; active.value = move(1, motion); },
    onActivate: () => { "worklet"; dragging.value = true; },
    onUpdate: (event) => {
      "worklet";
      if (trackWidth.value <= inset * 2) return;
      const next = Math.min(1, Math.max(0, (event.x - inset) / (trackWidth.value - inset * 2)));
      position.value = next;
      if (liquid > 0) stretch.value = move(Math.min(0.4, Math.abs(event.velocityX) / 2600) * liquid, motion);
      const snapped = snapValue(min + next * (max - min), min, max, step);
      if (snapped !== lastSent.value) scheduleOnRN(emit, snapped);
    },
    onFinalize: () => {
      "worklet";
      active.value = move(0, motion);
      stretch.value = move(0, motion);
      if (dragging.value) { dragging.value = false; scheduleOnRN(commit, lastSent.value); }
    },
  });
  const tap = useTapGesture({
    enabled: !disabled,
    onDeactivate: (event) => {
      "worklet";
      if (event.canceled || trackWidth.value <= inset * 2) return;
      const next = Math.min(1, Math.max(0, (event.x - inset) / (trackWidth.value - inset * 2)));
      const snapped = snapValue(min + next * (max - min), min, max, step);
      scheduleOnRN(emit, snapped);
      scheduleOnRN(commit, snapped);
    },
  });
  const gesture = useSimultaneousGestures(pan, tap);

  const adjust = (direction: number, large = false) => {
    const next = clampToStep(value + direction * step * (large ? 10 : 1), min, max, step);
    if (next !== value) { emit(next); commit(next); }
  };

  const needle = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * trackWidth.value - 1.5 }, { scaleY: 1 + active.value * 0.25 }] }));
  const fill = useAnimatedStyle(() => ({ width: inset + position.value * (trackWidth.value - inset * 2) }));
  const thumb = useAnimatedStyle(() => {
    const swell = 1 + active.value * 0.2;
    return { transform: [{ translateX: position.value * (trackWidth.value - inset * 2) }, { scaleX: swell * (1 + stretch.value) }, { scaleY: swell / Math.sqrt(1 + stretch.value) }] };
  });
  const thumbBody = useAnimatedStyle(() => ({ opacity: 1 - active.value * 0.72 }));
  const onLayout = (event: LayoutChangeEvent) => { const w = event.nativeEvent.layout.width; setWidth(w); trackWidth.value = w; };
  const tickList = useMemo(() => (ticks ? Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => i) : []), [ticks, max, min, step]);
  const text = format ? format(value) : String(Math.round(value * 100) / 100);

  const webProps = Platform.OS === "web" ? {
    tabIndex: disabled ? -1 : 0,
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
    onKeyDown: (event: { key: string; shiftKey: boolean; preventDefault(): void }) => {
      const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
      if (dir) { event.preventDefault(); adjust(dir, event.shiftKey); }
      if (event.key === "Home") { event.preventDefault(); emit(min); commit(min); }
      if (event.key === "End") { event.preventDefault(); emit(max); commit(max); }
    },
  } : {};

  return (
    <View style={{ gap: space.xs, opacity: disabled ? 0.5 : 1 }}>
      {hideValue ? null : (
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.md }}>
          <Text variant="caption" tone="soft">{label}</Text>
          <Text variant="micro" tone="soft">{text}</Text>
        </View>
      )}
      <GestureDetector gesture={gesture}>
        <View
          {...webProps as object}
          accessible
          role="slider"
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={text}
          aria-disabled={disabled || undefined}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) => adjust(event.nativeEvent.actionName === "increment" ? 1 : -1)}
          onLayout={onLayout}
          style={[{ height: TRACK_HEIGHT, justifyContent: "center" }, Platform.select({ web: { outlineStyle: "none", cursor: disabled ? "not-allowed" : "ew-resize", touchAction: "pan-y" } as object, default: {} })]}
        >
          {glass ? (
            <>
              {track ? <View style={{ marginHorizontal: inset }}>{track}</View> : <View style={{ height: RAIL, borderRadius: RAIL / 2, backgroundColor: color.sunken, borderWidth: 1, borderColor: color.line }} />}
              {!track ? <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, height: RAIL, borderRadius: RAIL / 2, backgroundColor: color.accent.fill, backgroundImage: glass.sheenOnFill || undefined }, fill]} /> : null}
              {ticks && width > 0 ? tickList.map((i) => <View key={i} pointerEvents="none" style={{ position: "absolute", left: inset + (i / (tickList.length - 1)) * (width - inset * 2) - 0.5, width: 1, height: 5, top: TRACK_HEIGHT / 2 + 6, backgroundColor: color.lineStrong }} />) : null}
              <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: (TRACK_HEIGHT - KNOB_HEIGHT) / 2, width: KNOB_WIDTH, height: KNOB_HEIGHT, borderRadius: KNOB_HEIGHT / 2, borderWidth: 0.5, borderColor: glass.specular, boxShadow: [palette.shadow.low, glass.ring].filter(Boolean).join(", "), overflow: "hidden" }, thumb]}>
                <Animated.View style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: glass.knob }, thumbBody]} />
                <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundImage: glass.sheen }} />
              </Animated.View>
            </>
          ) : (
            <>
              {track ?? <View style={{ height: 1, backgroundColor: color.lineStrong }} />}
              {!track ? <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, height: 2, backgroundColor: color.accent.fill }, fill]} /> : null}
              {ticks && width > 0 ? tickList.map((i) => <View key={i} pointerEvents="none" style={{ position: "absolute", left: (i / (tickList.length - 1)) * width - 0.5, width: 1, height: 7, top: TRACK_HEIGHT / 2 + 3, backgroundColor: color.lineStrong }} />) : null}
              <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 6, height: 20, width: 3, backgroundColor: track ? color.ink : color.accent.ink, boxShadow: track ? `0px 0px 0px 1.5px ${color.ground}` : undefined }, needle]} />
            </>
          )}
          {focused && inputMode === "keyboard" ? <FocusRing radius={2} inset={-1} /> : null}
        </View>
      </GestureDetector>
    </View>
  );
}
