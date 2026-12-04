// The Focus Space's tool dock: a bar that floats wherever it is put. Its grip carries it (a double tap sends it home),
// its buttons open each tool as a window, a dot under a button marks a minimized window or a tool at work, and More
// opens the Tool Island: every tool with its state, screen dimming, window behavior and session switches in one place.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, ScrollView, View, type LayoutChangeEvent } from "react-native";
import { GestureDetector, MouseButton, usePanGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
  Badge,
  Button,
  Divider,
  Icon,
  IconButton,
  Keycap,
  Plane,
  Popover,
  Press,
  Row,
  Slider,
  Stack,
  Text,
  Tooltip,
  move,
  useInputFormat,
  useTheme,
  type ViewHandle,
} from "@sylf/design-system";
import { LabeledToggle } from "../LabeledToggle";
import { focusPreferencesStore, useFocusPreferences, type FocusToolId } from "../preferences";
import { FOCUS_TOOLS, useToolActivity, type ToolActions } from "./specs";
import { useToolWindows, type ToolBounds } from "./windows";

const webOnly = (style: object) => (Platform.OS === "web" ? style : null);
const isWeb = Platform.OS === "web";

/** The room the dock moves in, and the corner it sits in until it is moved. */
export interface DockArea extends ToolBounds {
  /** Distance from the right and bottom of the area to the dock's home corner. */
  homeInset: { right: number; bottom: number };
}

interface DockSize { width: number; height: number }

function homePosition(area: DockArea, size: DockSize) {
  return { x: area.right - area.homeInset.right - size.width, y: area.bottom - area.homeInset.bottom - size.height };
}

function positionOf(area: DockArea, size: DockSize, fx: number | null, fy: number | null) {
  const roomX = Math.max(0, area.right - area.left - size.width);
  const roomY = Math.max(0, area.bottom - area.top - size.height);
  if (fx === null || fy === null) {
    const home = homePosition(area, size);
    return { x: Math.min(Math.max(home.x, area.left), area.left + roomX), y: Math.min(Math.max(home.y, area.top), area.top + roomY) };
  }
  return { x: area.left + fx * roomX, y: area.top + fy * roomY };
}

function fractionsOf(area: DockArea, size: DockSize, x: number, y: number) {
  const roomX = area.right - area.left - size.width;
  const roomY = area.bottom - area.top - size.height;
  return { x: roomX > 0 ? (x - area.left) / roomX : 0, y: roomY > 0 ? (y - area.top) / roomY : 0 };
}

interface DockToolState {
  open: boolean;
  minimized: boolean;
  front: boolean;
  busy: boolean;
}

function DockDot({ tone }: { tone: "accent" | "soft" }) {
  const { color, marker } = useTheme();
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        bottom: 1,
        alignSelf: "center",
        width: 5,
        height: 5,
        borderRadius: marker.radius > 1 ? 3 : 0,
        backgroundColor: tone === "accent" ? color.accent.mote : color.inkSoft,
      }}
    />
  );
}

export function FocusToolsDock({
  visible,
  area,
  actions,
  quietMode,
  onQuietModeChange,
  onHideControls,
  capacity,
}: {
  visible: boolean;
  /** How many windows fit side by side here, with several at once on. */
  capacity: number;
  area: DockArea;
  actions: ToolActions;
  quietMode: boolean;
  onQuietModeChange: (quiet: boolean) => void;
  onHideControls: () => void;
}) {
  const { color, motion, space } = useTheme();
  const format = useInputFormat();
  const prefs = useFocusPreferences();
  const { toolbar, comfort } = prefs;
  const { windows, focused } = useToolWindows();
  const { soundPlaying, objectivesOpen } = useToolActivity();
  const vertical = toolbar.orientation === "vertical";

  const [size, setSize] = useState<DockSize | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreAnchor = useRef<ViewHandle>(null);

  const target = useMemo(() => (size ? positionOf(area, size, toolbar.x, toolbar.y) : null), [area, size, toolbar.x, toolbar.y]);
  const x = useSharedValue(target?.x ?? 0);
  const y = useSharedValue(target?.y ?? 0);
  const lifted = useSharedValue(0);
  const shown = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const placed = useRef(false);
  const held = useRef(false);

  useEffect(() => {
    if (!target || held.current) return;
    if (!placed.current) {
      // The first measured frame lands in place, then fades in: it never flies in from the corner of the screen.
      placed.current = true;
      x.value = target.x;
      y.value = target.y;
      shown.value = move(1, motion, "lift");
      return;
    }
    x.value = move(target.x, motion, "glide");
    y.value = move(target.y, motion, "glide");
  }, [target, motion, x, y, shown]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => (current && Math.abs(current.width - width) < 0.5 && Math.abs(current.height - height) < 0.5 ? current : { width, height }));
  };

  const land = useCallback(
    (nextX: number, nextY: number) => {
      held.current = false;
      if (!size) return;
      const fractions = fractionsOf(area, size, nextX, nextY);
      focusPreferencesStore.setToolbar({ x: fractions.x, y: fractions.y });
    },
    [area, size]
  );
  const pickUp = useCallback(() => {
    held.current = true;
    setMoreOpen(false);
  }, []);
  const sendHome = useCallback(() => focusPreferencesStore.setToolbar({ x: null, y: null }), []);

  const width = size?.width ?? 0;
  const height = size?.height ?? 0;
  const { left, top, right, bottom } = area;
  const drag = usePanGesture({
    maxPointers: 1,
    minDistance: 2,
    mouseButton: MouseButton.LEFT,
    onActivate: () => {
      "worklet";
      startX.value = x.value;
      startY.value = y.value;
      lifted.value = move(1, motion);
      scheduleOnRN(pickUp);
    },
    onUpdate: (event) => {
      "worklet";
      x.value = Math.min(Math.max(startX.value + event.translationX, left), Math.max(left, right - width));
      y.value = Math.min(Math.max(startY.value + event.translationY, top), Math.max(top, bottom - height));
    },
    onDeactivate: () => {
      "worklet";
      lifted.value = move(0, motion);
      scheduleOnRN(land, x.value, y.value);
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: (event) => {
      "worklet";
      if (!event.canceled) scheduleOnRN(sendHome);
    },
  });
  const grip = useSimultaneousGestures(drag, doubleTap);

  const nudge = (dx: number, dy: number) => {
    if (!size || !target) return;
    const fractions = fractionsOf(area, size, target.x + dx, target.y + dy);
    focusPreferencesStore.setToolbar({ x: Math.max(0, Math.min(1, fractions.x)), y: Math.max(0, Math.min(1, fractions.y)) });
  };
  const onGripKey = (event: { key: string; shiftKey: boolean; preventDefault(): void }) => {
    const step = event.shiftKey ? 64 : 16;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (delta) {
      event.preventDefault();
      nudge(delta[0]!, delta[1]!);
    } else if (event.key === "Home") {
      event.preventDefault();
      sendHome();
    }
  };

  const lift = 0.03 * motion.amount;
  const animated = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: x.value }, { translateY: y.value - lifted.value * 2 * motion.amount }, { scale: 1 + lifted.value * lift }],
  }));

  const toolState = (id: FocusToolId): DockToolState => {
    const window = windows.find((w) => w.id === id);
    return {
      open: Boolean(window && !window.minimized),
      minimized: Boolean(window?.minimized),
      front: focused === id,
      busy: (id === "audio" && soundPlaying) || (id === "checklist" && objectivesOpen),
    };
  };

  // Which way the More panel opens: away from the edge the dock is nearest.
  const moreSide = (() => {
    if (!target || !size) return "top" as const;
    if (vertical) return target.x + size.width / 2 > (area.left + area.right) / 2 ? ("left" as const) : ("right" as const);
    return target.y + size.height / 2 > (area.top + area.bottom) / 2 ? ("top" as const) : ("bottom" as const);
  })();

  const tip = vertical ? (moreSide === "left" ? "left" : "right") : moreSide === "bottom" ? "bottom" : "top";

  return (
    <>
      <Animated.View
        testID="focus-tools-dock"
        pointerEvents={visible ? "box-none" : "none"}
        onLayout={onLayout}
        style={[{ position: "absolute", left: 0, top: 0, zIndex: 34, display: visible ? "flex" : "none" }, animated]}
      >
        <Plane
          level="float"
          radius="xl"
          style={{
            borderRadius: 999,
            borderWidth: 1,
            borderColor: color.lineStrong,
            paddingHorizontal: vertical ? space.xs : space.xs + 2,
            paddingVertical: vertical ? space.xs + 2 : space.xs,
          }}
        >
          <View style={{ flexDirection: vertical ? "column" : "row", alignItems: "center", gap: space.hair }}>
            <GestureDetector gesture={grip} userSelect="none">
              <View
                testID="focus-dock-grip"
                accessible
                role="button"
                aria-label="Move the tool dock. Drag, or use the arrow keys. Double tap or Home puts it back."
                accessibilityActions={[
                  { name: "moveLeft", label: "Move left" },
                  { name: "moveRight", label: "Move right" },
                  { name: "moveUp", label: "Move up" },
                  { name: "moveDown", label: "Move down" },
                  { name: "home", label: "Put back in the corner" },
                ]}
                onAccessibilityAction={(event) => {
                  const name = event.nativeEvent.actionName;
                  if (name === "home") sendHome();
                  else nudge(name === "moveLeft" ? -48 : name === "moveRight" ? 48 : 0, name === "moveUp" ? -48 : name === "moveDown" ? 48 : 0);
                }}
                {...(isWeb ? ({ tabIndex: 0, onKeyDown: onGripKey } as object) : {})}
                style={[
                  {
                    width: vertical ? 32 : format === "touch" ? 26 : 20,
                    height: vertical ? (format === "touch" ? 26 : 20) : 32,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                  },
                  webOnly({ cursor: "grab", touchAction: "none", outlineStyle: "none" }),
                ]}
              >
                <View style={vertical ? { transform: [{ rotate: "90deg" }] } : null}>
                  <Icon name="grip" size={14} color={color.inkFaint} />
                </View>
              </View>
            </GestureDetector>

            {FOCUS_TOOLS.map((tool) => {
              const state = toolState(tool.id);
              const label = state.minimized ? `${tool.title}, minimized. Bring it back` : state.open ? `${tool.title}, open` : `Open ${tool.title}`;
              return (
                <Tooltip key={tool.id} text={state.minimized ? `${tool.title} · minimized` : tool.title} shortcut={isWeb ? `Alt+${tool.key}` : undefined} side={tip}>
                  {(tipHandlers) => (
                    <View>
                      <IconButton
                        icon={tool.icon}
                        size="small"
                        bare
                        active={state.open}
                        label={label}
                        testID={tool.testID}
                        onHover={tipHandlers.onHover}
                        onFocusChange={tipHandlers.onFocusChange}
                        onLongPress={tipHandlers.onLongPress}
                        onPress={() => actions.toggle(tool.id)}
                      />
                      {state.minimized ? <DockDot tone="accent" /> : state.busy && !state.open ? <DockDot tone="soft" /> : null}
                    </View>
                  )}
                </Tooltip>
              );
            })}

            <View style={vertical ? { height: 1, width: 20, marginVertical: space.xs, backgroundColor: color.line } : { width: 1, height: 20, marginHorizontal: space.xs, backgroundColor: color.line }} />

            <Tooltip text={comfort.dimScreen ? "Brighten screen" : "Dim screen"} shortcut={isWeb ? "Alt+D" : undefined} side={tip}>
              {(tipHandlers) => (
                <IconButton
                  icon={comfort.dimScreen ? "moon" : "sun"}
                  size="small"
                  bare
                  active={comfort.dimScreen}
                  label={comfort.dimScreen ? "Turn screen dimming off" : "Dim the screen"}
                  testID="environment-dim"
                  onHover={tipHandlers.onHover}
                  onFocusChange={tipHandlers.onFocusChange}
                  onLongPress={tipHandlers.onLongPress}
                  onPress={() => focusPreferencesStore.setComfort({ dimScreen: !comfort.dimScreen })}
                />
              )}
            </Tooltip>

            <Tooltip text="More tools & settings" side={tip}>
              {(tipHandlers) => (
                <View ref={moreAnchor as never} collapsable={false}>
                  <IconButton
                    icon="more"
                    size="small"
                    bare
                    active={moreOpen}
                    label="More tools and settings"
                    testID="environment-tools-more"
                    aria-expanded={moreOpen}
                    onHover={tipHandlers.onHover}
                    onFocusChange={tipHandlers.onFocusChange}
                    onLongPress={tipHandlers.onLongPress}
                    onPress={() => setMoreOpen((open) => !open)}
                  />
                </View>
              )}
            </Tooltip>
          </View>
        </Plane>
      </Animated.View>

      <Popover open={moreOpen && visible} anchor={moreAnchor} onClose={() => setMoreOpen(false)} side={moreSide} label="Focus tools" width={364}>
        <ToolIsland
          actions={actions}
          capacity={capacity}
          toolState={toolState}
          quietMode={quietMode}
          onQuietModeChange={onQuietModeChange}
          onHideControls={() => {
            setMoreOpen(false);
            onHideControls();
          }}
          onResetDock={sendHome}
        />
      </Popover>
    </>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <Text variant="label" tone="soft" role="heading" aria-level={3}>
      {children}
    </Text>
  );
}

function ToolIsland({
  actions,
  capacity,
  toolState,
  quietMode,
  onQuietModeChange,
  onHideControls,
  onResetDock,
}: {
  actions: ToolActions;
  capacity: number;
  toolState: (id: FocusToolId) => DockToolState;
  quietMode: boolean;
  onQuietModeChange: (quiet: boolean) => void;
  onHideControls: () => void;
  onResetDock: () => void;
}) {
  const { color, shape, space } = useTheme();
  const format = useInputFormat();
  const { toolbar, comfort, distraction, timer } = useFocusPreferences();
  const { windows } = useToolWindows();
  const open = windows.length;

  return (
    <ScrollView testID="focus-tool-island" keyboardShouldPersistTaps="handled" style={{ maxHeight: 620 }} contentContainerStyle={{ padding: space.lg, gap: space.lg }} showsVerticalScrollIndicator={false}>
      <Row justify="space-between" align="center">
        <Text variant="subheading" role="heading">
          Focus tools
        </Text>
        {open ? <Badge label={`${open} open`} tone="accent" /> : null}
      </Row>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
        {FOCUS_TOOLS.map((tool) => {
          const state = toolState(tool.id);
          const caption = state.minimized ? "Minimized" : state.open ? "Open" : tool.id === "audio" && state.busy ? "Playing" : tool.id === "checklist" && state.busy ? "To do" : isWeb && format === "pointer" ? `Alt ${tool.key}` : "Closed";
          const lit = state.open || state.minimized;
          return (
            <Press
              key={tool.id}
              label={state.open ? `Close ${tool.title}` : state.minimized ? `Bring back ${tool.title}` : `Open ${tool.title}. ${tool.detail}`}
              selected={lit}
              testID={`island-${tool.id}`}
              radius={shape.radius.md}
              style={{ width: "32%", flexGrow: 1 }}
              onPress={() => actions.toggle(tool.id)}
              bodyStyle={{
                alignItems: "center",
                gap: space.xs,
                paddingVertical: space.md,
                paddingHorizontal: space.xs,
                borderRadius: shape.radius.md,
                borderWidth: 1,
                borderColor: lit ? color.accent.line : color.line,
                backgroundColor: lit ? color.selected : color.raised,
              }}
            >
              <Icon name={tool.icon} size={20} color={lit ? color.ink : color.inkSoft} active={lit} />
              <Text variant="small" numberOfLines={1}>
                {tool.title}
              </Text>
              <Text variant="micro" tone={state.minimized || state.open ? "accent" : "soft"} numberOfLines={1}>
                {caption}
              </Text>
            </Press>
          );
        })}
      </View>

      <Divider />

      <Stack gap="md">
        <SectionLabel>Screen</SectionLabel>
        <LabeledToggle
          label="Dim screen"
          hint="Darkens the whole space, over any backdrop, in light or dark"
          value={comfort.dimScreen}
          testID="island-dim"
          onChange={(dimScreen) => focusPreferencesStore.setComfort({ dimScreen })}
        />
        {comfort.dimScreen ? (
          <Stack gap="xs">
            <Slider
              label="Dimness"
              min={0.15}
              max={0.85}
              step={0.05}
              value={comfort.dimLevel}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(dimLevel) => focusPreferencesStore.setComfort({ dimLevel })}
            />
            <Slider
              label="Warmth"
              min={0}
              max={1}
              step={0.05}
              value={comfort.warmth}
              format={(v) => (v === 0 ? "Neutral" : `${Math.round(v * 100)}%`)}
              onChange={(warmth) => focusPreferencesStore.setComfort({ warmth })}
            />
          </Stack>
        ) : null}
        <LabeledToggle
          label="Low power"
          hint="Only the clock moves: scenes and sound meters hold still"
          value={comfort.lowPower}
          testID="island-low-power"
          onChange={(lowPower) => focusPreferencesStore.setComfort({ lowPower })}
        />
      </Stack>

      <Divider />

      <Stack gap="md">
        <SectionLabel>Windows</SectionLabel>
        <LabeledToggle
          label="Several at once"
          hint={capacity > 1 ? `Up to ${capacity} tools side by side` : "Opening a tool closes the others"}
          value={toolbar.multiWindow}
          testID="island-multi-window"
          onChange={(multiWindow) => {
            focusPreferencesStore.setToolbar({ multiWindow });
            if (!multiWindow) actions.keepFront();
          }}
        />
        <LabeledToggle
          label="Upright dock"
          hint="Stand the dock on its end, for the side of the screen"
          value={toolbar.orientation === "vertical"}
          onChange={(upright) => focusPreferencesStore.setToolbar({ orientation: upright ? "vertical" : "horizontal" })}
        />
        <Row gap="xs" wrap>
          <Button title="Tidy" size="small" variant="ghost" icon="grid" disabled={open < 1} onPress={actions.tidy} testID="island-tidy" />
          <Button title="Close all" size="small" variant="ghost" icon="close" disabled={open < 1} onPress={actions.closeAll} testID="island-close-all" />
          <Button title="Reset dock" size="small" variant="ghost" icon="reset" disabled={toolbar.x === null} onPress={onResetDock} testID="island-reset-dock" />
        </Row>
      </Stack>

      <Divider />

      <Stack gap="md">
        <SectionLabel>Session</SectionLabel>
        <LabeledToggle
          label="Keep screen awake"
          hint="The display stays on while you study"
          value={distraction.keepAwake}
          onChange={(keepAwake) => focusPreferencesStore.setDistraction({ keepAwake })}
        />
        <LabeledToggle label="Quiet mode" hint="Hold back notices until you are done" value={quietMode} onChange={onQuietModeChange} />
        <LabeledToggle
          label="Hide controls when idle"
          hint={`After ${timer.zenDelaySec} seconds without a touch`}
          value={timer.zenAutoHide}
          onChange={(zenAutoHide) => focusPreferencesStore.setTimer({ zenAutoHide })}
        />
        <Button title="Hide controls now" size="small" variant="ghost" icon="eye" onPress={onHideControls} />
      </Stack>

      {isWeb && format === "pointer" ? (
        <>
          <Divider />
          <Stack gap="xs">
            <SectionLabel>Keys</SectionLabel>
            <Row justify="space-between">
              <Text variant="caption" tone="soft">Open or close a tool</Text>
              <Row gap="xs"><Keycap keys="Alt+1" /><Text variant="caption" tone="faint">to</Text><Keycap keys="6" /></Row>
            </Row>
            <Row justify="space-between">
              <Text variant="caption" tone="soft">Dim screen</Text>
              <Keycap keys="Alt+D" />
            </Row>
            <Row justify="space-between">
              <Text variant="caption" tone="soft">Close the front window</Text>
              <Keycap keys="Esc" />
            </Row>
          </Stack>
        </>
      ) : null}
    </ScrollView>
  );
}
