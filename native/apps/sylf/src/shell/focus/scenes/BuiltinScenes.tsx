import { useEffect, useState } from "react";
import { AppState, Image, Platform, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { BUILTIN_SCENE_MAP, type BuiltinSceneId } from "./catalog";
import { scenePhotoSource } from "./photos";

export function BuiltinSceneCanvas({
  sceneId,
  reducedMotion,
}: {
  sceneId: BuiltinSceneId;
  reducedMotion: boolean;
}) {
  const meta = BUILTIN_SCENE_MAP.get(sceneId);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const drift = useSharedValue(0);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);

  // Calm static glow on native mobile/tablet to avoid idle VSYNC/GPU burn; subtle drift stays on desktop/web while foregrounded.
  const shouldDrift = Platform.OS === "web" && !reducedMotion && foreground && meta?.kind !== "photo";

  useEffect(() => {
    if (!shouldDrift) {
      cancelAnimation(drift);
      drift.value = 0;
      return;
    }
    drift.value = withRepeat(
      withTiming(1, { duration: 16_000, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
    return () => {
      cancelAnimation(drift);
    };
  }, [drift, sceneId, shouldDrift]);

  const orbStyle = useAnimatedStyle(() => ({
    transform: shouldDrift
      ? [
          { translateX: (drift.value - 0.5) * 28 },
          { translateY: (0.5 - drift.value) * 20 },
          { scale: 1 + drift.value * 0.06 },
        ]
      : [],
  }));

  const photoSource = meta?.kind === "photo" ? (meta.photoSource ?? scenePhotoSource(meta.id)) : undefined;
  if (meta?.kind === "photo" && photoSource) {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: meta.previewColors[0] }]}>
        <Image source={photoSource} resizeMode="cover" style={StyleSheet.absoluteFill} />
      </View>
    );
  }

  const [base, glow] = meta?.previewColors ?? ["#12131c", "#24283b"];
  const hasAmbientLayer = sceneId === "aurora-drift" || sceneId === "rain-glass" || sceneId === "daybreak";

  // Lightweight pure View ambient glow layers instead of a full-window react-native-svg bitmap (~50 MB on Android).
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base, overflow: "hidden" }]}>
      <View
        style={{
          position: "absolute",
          top: "-22%",
          left: "-18%",
          width: "92%",
          height: "86%",
          borderRadius: 9999,
          backgroundColor: glow,
          opacity: 0.24,
        }}
      />
      <View
        style={{
          position: "absolute",
          top: "-8%",
          left: "-6%",
          width: "58%",
          height: "54%",
          borderRadius: 9999,
          backgroundColor: glow,
          opacity: 0.22,
        }}
      />
      <View
        style={{
          position: "absolute",
          bottom: "-24%",
          right: "-16%",
          width: "84%",
          height: "80%",
          borderRadius: 9999,
          backgroundColor: glow,
          opacity: 0.18,
        }}
      />
      {hasAmbientLayer ? (
        shouldDrift ? (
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
        ) : (
          <View
            style={{
              position: "absolute",
              top: "-10%",
              left: "-10%",
              right: "-10%",
              bottom: "-10%",
              backgroundColor: glow,
              opacity: 0.12,
            }}
          />
        )
      ) : null}
    </View>
  );
}
