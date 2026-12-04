// One floating tool window in the Focus Space. The title bar carries it, a double tap fills the room, and the corner
// resizes it. Position and size live in shared values while a hand is on it, so a drag never renders React; the window
// store is told once, when it lands. Windows stay solid on glass, like Workspace windows: a live blur redrawn on every
// frame of a drag costs more than it shows.
import { memo, useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { GestureDetector, MouseButton, usePanGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Corners, Icon, IconButton, Marker, Text, move, useInputFormat, useTheme, type IconName } from "@sylf/design-system";
import { TOOL_SIZES, displayRect, type ToolBounds, type ToolWindow, type ToolWindowRect } from "./windows";

const webOnly = (style: object) => (Platform.OS === "web" ? style : null);

export interface FocusToolWindowProps {
  window: ToolWindow;
  bounds: ToolBounds;
  focused: boolean;
  title: string;
  icon: IconName;
  testID?: string;
  /** A small status shown in the title bar, such as "Playing". */
  status?: ReactNode;
  onFocus: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onToggleMaximized: () => void;
  onMove: (x: number, y: number) => void;
  onResize: (width: number, height: number) => void;
  children: ReactNode;
}

export const FocusToolWindow = memo(function FocusToolWindow({
  window,
  bounds,
  focused,
  title,
  icon,
  testID,
  status,
  onFocus,
  onClose,
  onMinimize,
  onToggleMaximized,
  onMove,
  onResize,
  children,
}: FocusToolWindowProps) {
  const { color, motion, shape, space, surface } = useTheme();
  const format = useInputFormat();
  const rect = displayRect(window, bounds);
  const { maximized } = window;
  const min = TOOL_SIZES[window.id];

  const x = useSharedValue(rect.x);
  const y = useSharedValue(rect.y);
  const width = useSharedValue(rect.width);
  const height = useSharedValue(rect.height);
  const presence = useSharedValue(0);
  const lifted = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startW = useSharedValue(0);
  const startH = useSharedValue(0);
  const rest = useRef<ToolWindowRect>(rect);

  useEffect(() => {
    presence.value = move(1, motion, "lift");
  }, [motion, presence]);

  // The store is the truth at rest: anything it changes that a hand did not just do here glides there.
  useLayoutEffect(() => {
    const held = rest.current;
    if (held.x === rect.x && held.y === rect.y && held.width === rect.width && held.height === rect.height) return;
    rest.current = rect;
    x.value = move(rect.x, motion, "glide");
    y.value = move(rect.y, motion, "glide");
    width.value = move(rect.width, motion, "glide");
    height.value = move(rect.height, motion, "glide");
  }, [rect, motion, x, y, width, height]);

  // The gestures reach the latest handlers through a ref. Pressing a window behind brings it forward, which re-renders
  // it with new handlers; were they captured, the gestures would be rebuilt mid-drag and the drag would stop short.
  const handlers = useRef({ onFocus, onToggleMaximized, onMove, onResize });
  useLayoutEffect(() => {
    handlers.current = { onFocus, onToggleMaximized, onMove, onResize };
  });
  const bringForward = useCallback(() => handlers.current.onFocus(), []);
  const toggleMaximized = useCallback(() => handlers.current.onToggleMaximized(), []);
  const land = useCallback((nextX: number, nextY: number) => {
    rest.current = { ...rest.current, x: Math.round(nextX), y: Math.round(nextY) };
    handlers.current.onMove(nextX, nextY);
  }, []);
  const landSize = useCallback((nextW: number, nextH: number) => {
    rest.current = { ...rest.current, width: Math.round(nextW), height: Math.round(nextH) };
    handlers.current.onResize(nextW, nextH);
  }, []);

  const { left, top, right, bottom } = bounds;
  const drag = usePanGesture({
    enabled: !maximized,
    maxPointers: 1,
    minDistance: 3,
    mouseButton: MouseButton.LEFT,
    onBegin: () => {
      "worklet";
      scheduleOnRN(bringForward);
    },
    onActivate: () => {
      "worklet";
      startX.value = x.value;
      startY.value = y.value;
      lifted.value = move(1, motion);
    },
    onUpdate: (event) => {
      "worklet";
      x.value = Math.min(Math.max(startX.value + event.translationX, left), Math.max(left, right - width.value));
      y.value = Math.min(Math.max(startY.value + event.translationY, top), Math.max(top, bottom - height.value));
    },
    onDeactivate: (event) => {
      "worklet";
      lifted.value = move(0, motion);
      if (event.canceled) {
        x.value = move(startX.value, motion);
        y.value = move(startY.value, motion);
        return;
      }
      scheduleOnRN(land, x.value, y.value);
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: (event) => {
      "worklet";
      if (!event.canceled) scheduleOnRN(toggleMaximized);
    },
  });
  const bar = useSimultaneousGestures(drag, doubleTap);

  const minW = min.minWidth;
  const minH = min.minHeight;
  const resize = usePanGesture({
    enabled: !maximized,
    maxPointers: 1,
    minDistance: 1,
    mouseButton: MouseButton.LEFT,
    onBegin: () => {
      "worklet";
      scheduleOnRN(bringForward);
    },
    onActivate: () => {
      "worklet";
      startW.value = width.value;
      startH.value = height.value;
    },
    onUpdate: (event) => {
      "worklet";
      width.value = Math.min(Math.max(startW.value + event.translationX, Math.min(minW, right - left)), right - x.value);
      height.value = Math.min(Math.max(startH.value + event.translationY, Math.min(minH, bottom - top)), bottom - y.value);
    },
    onDeactivate: (event) => {
      "worklet";
      if (event.canceled) {
        width.value = move(startW.value, motion);
        height.value = move(startH.value, motion);
        return;
      }
      scheduleOnRN(landSize, width.value, height.value);
    },
  });

  const enter = 1 - (1 - motion.enterScale) * motion.amount;
  const lift = 0.01 * motion.amount;
  const frame = useAnimatedStyle(() => ({
    width: width.value,
    height: height.value,
    opacity: Math.min(1, presence.value * 1.6),
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { scale: (enter + (1 - enter) * presence.value) * (1 + lifted.value * lift) },
    ],
  }));

  const barHeight = format === "touch" ? 48 : 42;
  const handle = format === "touch" ? 28 : 16;

  return (
    <Animated.View
      testID={testID}
      role="dialog"
      aria-label={title}
      pointerEvents="box-none"
      onStartShouldSetResponderCapture={() => {
        onFocus();
        return false;
      }}
      style={[{ position: "absolute", left: 0, top: 0, zIndex: 10 + window.z }, frame]}
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          surface("float", "xl", { backdrop: "none" }),
          { overflow: "hidden", borderWidth: 1, borderColor: focused ? color.accent.line : color.lineStrong },
        ]}
      >
        <View style={{ height: barHeight, flexDirection: "row", alignItems: "center", paddingRight: space.xs, borderBottomWidth: 1, borderBottomColor: color.line }}>
          <GestureDetector gesture={bar} userSelect="none">
            <View
              testID={testID ? `${testID}-bar` : undefined}
              accessible
              role="button"
              aria-label={maximized ? `${title}. Double tap to restore its size.` : `${title}. Drag to move, double tap to fill the space.`}
              style={[
                { flex: 1, minWidth: 0, height: barHeight, flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.md },
                webOnly({ cursor: maximized ? "default" : "grab", touchAction: "none" }),
              ]}
            >
              {focused ? <Marker /> : null}
              <Icon name={icon} size={16} color={focused ? color.ink : color.inkSoft} active={focused} />
              <Text variant="label" tone={focused ? "ink" : "soft"} numberOfLines={1} style={{ flexShrink: 1 }}>
                {title}
              </Text>
              {status}
            </View>
          </GestureDetector>
          <IconButton icon="minus" size="small" bare label={`Minimize ${title}`} testID={testID ? `${testID}-minimize` : undefined} onPress={onMinimize} />
          <IconButton
            icon={maximized ? "collapse" : "expand"}
            size="small"
            bare
            label={maximized ? `Restore ${title}` : `Fill the space with ${title}`}
            testID={testID ? `${testID}-maximize` : undefined}
            onPress={onToggleMaximized}
          />
          <IconButton icon="close" size="small" bare label={`Close ${title}`} testID={testID ? `${testID}-close` : undefined} onPress={onClose} />
        </View>
        <View style={{ flex: 1, minHeight: 0, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md }}>{children}</View>
      </View>
      <Corners behind={color.ground} />
      {!maximized ? (
        <GestureDetector gesture={resize} userSelect="none">
          <View
            accessible={false}
            aria-hidden
            style={[
              { position: "absolute", right: 0, bottom: 0, width: handle, height: handle, alignItems: "flex-end", justifyContent: "flex-end", padding: 3, borderBottomRightRadius: shape.radius.xl },
              webOnly({ cursor: "nwse-resize", touchAction: "none" }),
            ]}
          >
            <Icon name="grip" size={10} color={color.inkFaint} />
          </View>
        </GestureDetector>
      ) : null}
    </Animated.View>
  );
});
