import { useEffect } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { BUILTIN_SCENE_MAP, type BuiltinSceneId } from "./catalog";

export function BuiltinSceneCanvas({
  sceneId,
  reducedMotion,
}: {
  sceneId: BuiltinSceneId;
  reducedMotion: boolean;
}) {
  const meta = BUILTIN_SCENE_MAP.get(sceneId);
  const drift = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion || meta?.kind === "photo") {
      drift.value = 0;
      return;
    }
    drift.value = withRepeat(
      withTiming(1, { duration: 16_000, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
  }, [drift, meta?.kind, reducedMotion, sceneId]);

  const orbStyle = useAnimatedStyle(() => ({
    transform: reducedMotion
      ? []
      : [
          { translateX: (drift.value - 0.5) * 28 },
          { translateY: (0.5 - drift.value) * 20 },
          { scale: 1 + drift.value * 0.06 },
        ],
  }));

  if (meta?.kind === "photo" && meta.photoSource) {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: meta.previewColors[0] }]}>
        <Image source={meta.photoSource} resizeMode="cover" style={StyleSheet.absoluteFill} />
      </View>
    );
  }

  const [base, glow] = meta?.previewColors ?? ["#12131c", "#24283b"];

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base }]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`scene-${sceneId}-a`} cx="28%" cy="24%" rx="65%" ry="60%">
            <Stop offset="0%" stopColor={glow} stopOpacity="0.88" />
            <Stop offset="100%" stopColor={base} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={`scene-${sceneId}-b`} cx="78%" cy="82%" rx="55%" ry="55%">
            <Stop offset="0%" stopColor={glow} stopOpacity="0.62" />
            <Stop offset="100%" stopColor={base} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={base} />
        <Rect width="100%" height="100%" fill={`url(#scene-${sceneId}-a)`} />
        <Rect width="100%" height="100%" fill={`url(#scene-${sceneId}-b)`} />
      </Svg>
      {sceneId === "aurora-drift" || sceneId === "rain-glass" || sceneId === "daybreak" ? (
        <Animated.View
          style={[
            {
              position: "absolute",
              top: "-10%",
              left: "-10%",
              right: "-10%",
              bottom: "-10%",
              backgroundColor: glow,
              opacity: 0.14,
            },
            orbStyle,
          ]}
        />
      ) : null}
    </View>
  );
}
