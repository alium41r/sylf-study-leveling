import { Image, StyleSheet, View } from "react-native";
import { useTheme } from "@sylf/design-system";
import type { ResolvedBackdropMedia } from "./useFocusBackground";
import { BuiltinSceneCanvas } from "./scenes/BuiltinScenes";
import { useFocusPreferences } from "./preferences";

export function BackdropCanvas({ media }: { media: ResolvedBackdropMedia }) {
  const { color, motion } = useTheme();
  const { backdrop, comfort } = useFocusPreferences();
  const dim = backdrop.dimAmount;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color.ground, overflow: "hidden" }]} testID="focus-backdrop-canvas">
      {media.kind === "scene" && media.sceneId ? (
        <BuiltinSceneCanvas sceneId={media.sceneId} reducedMotion={motion.reduced || comfort.lowPower} />
      ) : null}

      {media.kind === "image" && media.imageUri ? (
        <Image
          source={{ uri: media.imageUri }}
          resizeMode="cover"
          style={[
            StyleSheet.absoluteFill,
            { objectPosition: `${Math.round(media.focalX)}% ${Math.round(media.focalY)}%` } as object,
          ]}
        />
      ) : null}

      {media.kind !== "classic" ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: `rgba(8, 7, 16, ${Math.min(0.85, Math.max(0.05, backdrop.scrimOpacity)).toFixed(2)})`,
            },
          ]}
        />
      ) : null}

      {dim > 0 ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: `rgba(6, 5, 12, ${Math.min(0.8, dim).toFixed(2)})` },
          ]}
        />
      ) : null}
    </View>
  );
}
