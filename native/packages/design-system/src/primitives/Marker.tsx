// The Marker is the system's signature: one small mark that says "this is alive now". Every theme gives it a different
// body and flight, but it always means the same thing, so selection reads identically in every personality.
import { useEffect, useState } from "react";
import { AppState, View, type ViewStyle } from "react-native";
import Animated, { Easing, ReduceMotion, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useTheme } from "../theme/context";
import { move } from "../runtime/motion";

/** A glossy Marker catches light on its upper left, like a bead of water. Painted once; it costs nothing to keep. */
const glossImage = (gloss: string | null) => (gloss ? { backgroundImage: `radial-gradient(circle at 34% 28%, ${gloss} 0%, transparent 58%)` } : null);

function BreathingMarker({ fill, scale, style }: { fill: string; scale: number; style?: ViewStyle }) {
  const { marker, motion, gloss } = useTheme();
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => sub.remove();
  }, []);
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!foreground || motion.reduced || motion.amount === 0) {
      cancelAnimation(opacity);
      opacity.value = 1;
      return;
    }
    opacity.value = withRepeat(withSequence(withTiming(0.35, { duration: 1400, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.Never }), withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.Never })), -1);
    return () => { cancelAnimation(opacity); };
  }, [foreground, motion.reduced, motion.amount, opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ width: marker.width * scale, height: marker.height * scale, borderRadius: marker.radius * scale, backgroundColor: fill, transform: [{ rotate: `${marker.rotate}deg` }] }, marker.glow ? { boxShadow: `0px 0px 8px ${fill}` } : null, glossImage(gloss), animated, style]}
    />
  );
}

export function Marker({ color, breathing, scale = 1, style }: { color?: string; breathing?: boolean; scale?: number; style?: ViewStyle }) {
  const { marker, color: palette, motion, gloss } = useTheme();
  const fill = color ?? palette.accent.mote;
  if (breathing && !motion.reduced && motion.amount > 0) {
    return <BreathingMarker fill={fill} scale={scale} style={style} />;
  }
  return (
    <View
      pointerEvents="none"
      style={[{ width: marker.width * scale, height: marker.height * scale, borderRadius: marker.radius * scale, backgroundColor: fill, transform: [{ rotate: `${marker.rotate}deg` }] }, marker.glow ? { boxShadow: `0px 0px 8px ${fill}` } : null, glossImage(gloss), style]}
    />
  );
}

/**
 * A Marker that travels between measured positions. Interruptible: retargeting starts from wherever it is now. Along the
 * "y" axis `x` and `width` become the position and length on that axis, and `baseline` is the distance from the leading edge.
 *
 * The "flow" flight moves like a bead of water: it draws out along its path in proportion to how far it is going, thins as
 * it does so its volume holds, leans into the direction of travel, and squashes against its stop when the spring carries
 * it past. All of it is transform-only, so it never triggers layout.
 */
export function TravellingMarker({ x, width, baseline = 0, visible = true, axis = "x" }: { x: number; width: number; baseline?: number; visible?: boolean; axis?: "x" | "y" }) {
  const { marker, color, motion, gloss } = useTheme();
  const vertical = axis === "y";
  const flow = marker.flight === "flow" ? motion.liquid * motion.amount : 0;
  const length = vertical ? marker.height : marker.width;
  const naturalLength = marker.stretch ? width : length;
  const target = marker.stretch ? x : x + width / 2 - length / 2;
  const position = useSharedValue(target);
  const from = useSharedValue(target);
  const to = useSharedValue(target);
  const size = useSharedValue(naturalLength);
  const opacity = useSharedValue(visible ? 1 : 0);
  const lift = marker.flight === "arc" ? 12 : marker.flight === "hop" ? 16 : 0;
  const breadth = marker.stretch ? marker.height : marker.width;

  useEffect(() => {
    from.value = position.value;
    to.value = target;
    position.value = move(target, motion, marker.flight === "drift" ? "lift" : "settle");
    size.value = move(naturalLength, motion);
    opacity.value = move(visible ? 1 : 0, motion);
    return () => {
      cancelAnimation(position);
      cancelAnimation(size);
      cancelAnimation(opacity);
    };
  }, [target, naturalLength, visible, motion, marker.flight, from, to, position, size, opacity]);

  const animated = useAnimatedStyle(() => {
    const span = to.value - from.value;
    const progress = span === 0 ? 1 : Math.min(1, Math.max(0, (position.value - from.value) / span));
    const travel = Math.min(1, Math.abs(span) / 80);
    const arc = lift * travel * 4 * progress * (1 - progress) * motion.amount;
    // Water: drawn out mid-flight, squashed by any overshoot, volume kept by thinning across the path.
    let along = 1;
    let lean = 0;
    if (flow > 0 && span !== 0) {
      const raw = (position.value - from.value) / span;
      const stretch = Math.min(1.5, Math.abs(span) / 36) * 4 * progress * (1 - progress) * flow;
      const squash = raw > 1 ? Math.min(0.35, (raw - 1) * 5) * flow : 0;
      along = (1 + stretch) * (1 - squash);
      lean = Math.sign(span) * stretch * length * 0.3;
    }
    const across = 1 / Math.sqrt(along);
    if (vertical) return { height: size.value, opacity: opacity.value, transform: [{ translateY: position.value + lean }, { translateX: arc }, { rotate: `${marker.rotate}deg` }, { scaleY: along }, { scaleX: across }] };
    return { width: size.value, opacity: opacity.value, transform: [{ translateX: position.value + lean }, { translateY: -arc }, { rotate: `${marker.rotate}deg` }, { scaleX: along }, { scaleY: across }] };
  });

  const body = { position: "absolute" as const, borderRadius: marker.radius, backgroundColor: color.accent.mote };
  const glow = [marker.glow ? { boxShadow: `0px 0px 8px ${color.accent.mote}` } : null, glossImage(gloss)];
  if (vertical) {
    return (
      <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: baseline, width: breadth }}>
        <Animated.View style={[body, { width: breadth }, ...glow, animated]} />
      </View>
    );
  }
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: baseline, height: marker.height }}>
      <Animated.View style={[body, { height: marker.height }, ...glow, animated]} />
    </View>
  );
}
