// Light physics for glass. A touch presses light into the glass: it blooms from the exact point of contact, spreads
// with the material's spring, and drains away when the finger lifts. On desktop a pointer carries a soft highlight across
// whatever glass it is over. Both exist only while they are visible: a control at rest holds no animation state at all,
// which keeps Press free of worklets on tablets (the Phase 7 speed work depends on that).
import { useEffect, type RefObject } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTheme } from "../theme/context";
import { fade, move } from "../runtime/motion";

export interface TouchPoint { x: number; y: number; width: number; height: number; key: number; released: boolean }

/** How long the light takes to drain after release, and how long the bloom stays mounted for it. */
export const TOUCH_LIGHT_FADE_MS = 360;

export function GlassTouch({ point, radius, onDone }: { point: TouchPoint; radius: number; onDone: () => void }) {
  const { glass, motion } = useTheme();
  const grow = useSharedValue(motion.amount === 0 ? 1 : 0);
  const glow = useSharedValue(0);
  // Shared values are stable, so this runs once: the bloom starts from where it was born and is not restarted by a theme change.
  useEffect(() => {
    grow.value = move(1, motion, "lift");
    glow.value = fade(1, motion);
  }, [grow, glow]);
  useEffect(() => {
    if (!point.released) return;
    glow.value = withTiming(0, { duration: TOUCH_LIGHT_FADE_MS, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never });
    const timer = setTimeout(onDone, TOUCH_LIGHT_FADE_MS + 40);
    return () => clearTimeout(timer);
  }, [point.released, glow, onDone]);
  const style = useAnimatedStyle(() => ({ opacity: glow.value, transform: [{ scale: 0.3 + 0.7 * grow.value }] }));
  if (!glass) return null;
  // Large enough that the light reaches every edge from any point of contact.
  const size = Math.hypot(point.width, point.height) * 1.25 + 24;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      <Animated.View
        style={[{ position: "absolute", left: point.x - size / 2, top: point.y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundImage: `radial-gradient(circle, ${glass.touch} 0%, transparent 64%)` }, style]}
      />
    </View>
  );
}

/**
 * Where the pointer is over a control, written on every move without a render. The control keeps this in a plain ref,
 * so a control at rest owns no shared values for it; GlassHover listens only while it is mounted.
 */
export interface PointerTrack { x: number; y: number; listen: ((x: number, y: number) => void) | null }

/** Desktop: a soft highlight that follows the pointer across glass. Position is written straight to the layer. */
export function GlassHover({ track, leaving, radius }: { track: RefObject<PointerTrack>; leaving: boolean; radius: number }) {
  const { glass, motion } = useTheme();
  const shown = useSharedValue(0);
  const x = useSharedValue(track.current.x);
  const y = useSharedValue(track.current.y);
  useEffect(() => { shown.value = fade(leaving ? 0 : 1, motion, "base"); }, [leaving, motion, shown]);
  useEffect(() => {
    const pointer = track.current;
    pointer.listen = (px, py) => { x.value = px; y.value = py; };
    return () => { pointer.listen = null; };
  }, [track, x, y]);
  const size = 180;
  const style = useAnimatedStyle(() => ({ opacity: shown.value * 0.75, transform: [{ translateX: x.value - size / 2 }, { translateY: y.value - size / 2 }] }));
  if (!glass) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: size, height: size, borderRadius: size / 2, backgroundImage: `radial-gradient(circle, ${glass.touch} 0%, transparent 60%)` }, style]} />
    </View>
  );
}

/**
 * The selection lens: a raised glass capsule that slides behind the chosen item. Its two ends are separate springs, the
 * leading one quicker than the trailing one, so it draws out like a drop pulled across a surface and gathers itself back
 * on arrival; as it stretches it thins, keeping its volume. Themes without liquid motion move both ends together.
 * Width animates (a capsule cannot be scaled without flattening its ends), so the lens keeps only a small, cheap shadow.
 */
export function LiquidLens({ x, width, top, height }: { x: number; width: number; top: number; height: number }) {
  const { glass, motion, palette, surface } = useTheme();
  const left = useSharedValue(x);
  const right = useSharedValue(x + width);
  useEffect(() => {
    const rightward = x >= left.value;
    const trail = motion.liquid > 0 ? "glide" : "settle";
    left.value = move(x, motion, rightward ? trail : "settle");
    right.value = move(x + width, motion, rightward ? "settle" : trail);
  }, [x, width, motion, left, right]);
  const liquid = motion.liquid * motion.amount;
  const style = useAnimatedStyle(() => {
    const span = Math.max(height, right.value - left.value);
    const stretch = width > 0 ? Math.max(0, span / width - 1) : 0;
    return { width: span, transform: [{ translateX: left.value }, { scaleY: 1 - Math.min(0.14, stretch * 0.3) * liquid }] };
  });
  if (!glass) return null;
  const body = surface("raised", "full");
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: "absolute", left: 0, top, height, ...body, borderRadius: height / 2, boxShadow: [palette.shadow.low, glass.ring].filter(Boolean).join(", ") }, style]}
    />
  );
}
