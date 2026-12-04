// Eye comfort for the whole Focus Space. A dimmer laid over everything, the backdrop, the clock, the dock and the
// windows alike, so it works the same over a photo, a scene or the plain Aloft ground, in light mode and in dark. It
// darkens all of it evenly, so whatever contrast the theme set between ink and surface still holds underneath. It
// never takes a touch. Warmth adds an amber cast beneath the dimmer, like a screen's night shift.
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { fade, useTheme } from "@sylf/design-system";
import { useFocusPreferences } from "./preferences";

export function ScreenDimmer() {
  const { motion } = useTheme();
  const { comfort } = useFocusPreferences();
  const level = comfort.dimScreen ? comfort.dimLevel : 0;
  const warmth = comfort.dimScreen ? comfort.warmth : 0;
  const dim = useSharedValue(level);
  const warm = useSharedValue(warmth);

  useEffect(() => {
    dim.value = fade(level, motion, "base");
    warm.value = fade(warmth, motion, "base");
  }, [level, warmth, motion, dim, warm]);

  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  // The cast grows with the dimmer, so a little warmth on a light dim does not turn the page orange.
  const warmStyle = useAnimatedStyle(() => ({ opacity: warm.value * (0.1 + dim.value * 0.22) }));

  return (
    <>
      <Animated.View
        pointerEvents="none"
        aria-hidden
        testID="focus-screen-warmth"
        style={[StyleSheet.absoluteFill, { zIndex: 89, backgroundColor: "rgb(255, 138, 48)" }, warmStyle]}
      />
      <Animated.View
        pointerEvents="none"
        aria-hidden
        testID={comfort.dimScreen ? "focus-screen-dimmer" : undefined}
        style={[StyleSheet.absoluteFill, { zIndex: 90, backgroundColor: "rgb(4, 4, 8)" }, dimStyle]}
      />
    </>
  );
}
