// Where open tools are drawn: floating windows in a wide window, one sheet at a time in a narrow one. The window store
// is the same either way, so a tool opened on a tablet in portrait is still open, in its window, after rotating.
import { useEffect } from "react";
import { View, useWindowDimensions } from "react-native";
import { Sheet, Text, useDismiss, useTheme } from "@sylf/design-system";
import { FOCUS_TOOL_MAP, FocusToolBody, useToolActivity, type ToolActions } from "./specs";
import { FocusToolWindow } from "./FocusToolWindow";
import { focusToolWindows, useToolWindows, type ToolBounds } from "./windows";

function PlayingTag() {
  const { color, space, shape } = useTheme();
  return (
    <View style={{ paddingHorizontal: space.xs + 2, paddingVertical: 1, borderRadius: shape.radius.xs, backgroundColor: color.accent.wash }}>
      <Text variant="micro" tone="accent">Playing</Text>
    </View>
  );
}

export function FocusToolsLayer({ floating, bounds, actions }: { floating: boolean; bounds: ToolBounds; actions: ToolActions }) {
  const { space } = useTheme();
  const { height } = useWindowDimensions();
  const { windows, focused } = useToolWindows();
  const { soundPlaying } = useToolActivity();

  // A smaller room, from a resize or the studio panel opening, pulls the windows back inside it.
  useEffect(() => {
    focusToolWindows.clamp(bounds);
  }, [bounds]);

  // Escape closes the window in front, then the next.
  useDismiss(floating && focused !== null, () => {
    if (focused) actions.close(focused);
  });

  if (!floating) {
    const front = focused ? FOCUS_TOOL_MAP.get(focused) ?? null : null;
    return (
      <Sheet open={front !== null} onClose={() => (focused ? actions.close(focused) : undefined)} title={front?.title ?? ""} transparentBackdrop width={440}>
        <View testID="focus-tool-sheet" style={{ flex: 1, paddingHorizontal: space.lg, paddingBottom: space.lg, minHeight: Math.min(480, height * 0.62) }}>
          {front ? <FocusToolBody id={front.id} /> : null}
        </View>
      </Sheet>
    );
  }

  return (
    <View pointerEvents="box-none" testID="focus-tool-windows" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 28 }}>
      {windows.map((window) => {
        const spec = FOCUS_TOOL_MAP.get(window.id);
        if (!spec || window.minimized) return null;
        return (
          <FocusToolWindow
            key={window.id}
            window={window}
            bounds={bounds}
            focused={focused === window.id}
            title={spec.title}
            icon={spec.icon}
            testID={`focus-window-${window.id}`}
            status={window.id === "audio" && soundPlaying ? <PlayingTag /> : null}
            onFocus={() => actions.focus(window.id)}
            onClose={() => actions.close(window.id)}
            onMinimize={() => actions.minimize(window.id)}
            onToggleMaximized={() => actions.toggleMaximized(window.id)}
            onMove={(x, y) => actions.move(window.id, x, y)}
            onResize={(w, h) => actions.resize(window.id, w, h)}
          >
            <FocusToolBody id={window.id} />
          </FocusToolWindow>
        );
      })}
    </View>
  );
}
