import { View, useWindowDimensions } from "react-native";
import { IconButton, Plane, Row, Sheet, Stack, Text, Tooltip, useDismiss, useTheme, type IconName } from "@sylf/design-system";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAudio } from "../../audio/engine";
import { useSessionState } from "../../context";
import type { FocusToolId } from "../preferences";
import { FocusAudioMixerTool } from "./FocusAudioMixerTool";
import { FocusCalculatorTool } from "./FocusCalculatorTool";
import { FocusChecklistTool } from "./FocusChecklistTool";
import { FocusQuestInfoTool } from "./FocusQuestInfoTool";
import { FocusScratchpadTool } from "./FocusScratchpadTool";
import { FocusSylvieTool } from "./FocusSylvieTool";

interface ToolSpec {
  id: FocusToolId;
  title: string;
  icon: IconName;
  testID: string;
}

const TOOLS: readonly ToolSpec[] = [
  { id: "audio", title: "Soundscape & mixer", icon: "audio", testID: "environment-sound" },
  { id: "checklist", title: "Objectives", icon: "checkList", testID: "environment-checklist" },
  { id: "scratchpad", title: "Scratchpad", icon: "notes", testID: "environment-scratchpad" },
  { id: "calculator", title: "Calculator", icon: "calculator", testID: "environment-calculator" },
  { id: "sylvie", title: "Ask Sylvie", icon: "sylvie", testID: "environment-sylvie" },
  { id: "quest", title: "Quest info", icon: "info", testID: "environment-quest" },
];

export function FocusToolsDock({
  activeTool,
  onSelectTool,
  visible,
  studioOpen,
}: {
  activeTool: FocusToolId | null;
  onSelectTool: (tool: FocusToolId | null) => void;
  visible: boolean;
  studioOpen: boolean;
}) {
  const { color, shape, space } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const audio = useAudio();
  const sessionState = useSessionState();

  const compact = width < 720;
  const desktopFloating = width >= 900;
  const activeSpec = TOOLS.find((t) => t.id === activeTool) ?? null;

  useDismiss(Boolean(activeTool && desktopFloating), () => onSelectTool(null));

  const soundActive = !audio.muted && (audio.status === "playing" || audio.layers.some((l) => l.status === "playing"));
  const objectives = sessionState.active ? sessionState.active.objectives ?? [] : sessionState.pendingObjectives ?? [];

  const isToolLit = (id: FocusToolId) => {
    if (activeTool === id) return true;
    if (id === "audio") return soundActive;
    if (id === "checklist") return objectives.length > 0 && objectives.some((o) => !o.done);
    return false;
  };

  const renderToolBody = () => {
    switch (activeTool) {
      case "audio":
        return <FocusAudioMixerTool />;
      case "checklist":
        return <FocusChecklistTool />;
      case "scratchpad":
        return <FocusScratchpadTool />;
      case "calculator":
        return <FocusCalculatorTool />;
      case "sylvie":
        return <FocusSylvieTool />;
      case "quest":
        return <FocusQuestInfoTool />;
      default:
        return null;
    }
  };

  // Shift left on wide viewports when Appearance Studio is open on the right so neither overlaps.
  const rightOffset = insets.right + space.lg + (studioOpen && width >= 900 ? 404 : 0);

  return (
    <>
      {visible ? (
        <View
          testID="focus-tools-dock"
          style={{
            position: "absolute",
            right: compact ? insets.right + space.md : rightOffset,
            bottom: compact ? insets.bottom + 76 : insets.bottom + space.lg,
            zIndex: 25,
          }}
        >
          <Plane
            level="float"
            radius="xl"
            style={{
              paddingHorizontal: space.xs + 2,
              paddingVertical: space.xs,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: color.lineStrong,
            }}
          >
            <Row gap="hair" align="center">
              {TOOLS.map((tool) => (
                <Tooltip key={tool.id} text={tool.title}>
                  {(tip) => (
                    <IconButton
                      icon={tool.icon}
                      size="small"
                      bare
                      active={isToolLit(tool.id)}
                      label={tool.title}
                      testID={tool.testID}
                      onHover={tip.onHover}
                      onFocusChange={tip.onFocusChange}
                      onLongPress={tip.onLongPress}
                      onPress={() => onSelectTool(activeTool === tool.id ? null : tool.id)}
                    />
                  )}
                </Tooltip>
              ))}
            </Row>
          </Plane>
        </View>
      ) : null}

      {!desktopFloating ? (
        <Sheet
          open={activeSpec !== null}
          onClose={() => onSelectTool(null)}
          title={activeSpec?.title ?? ""}
          transparentBackdrop
          width={440}
        >
          <View style={{ flex: 1, paddingHorizontal: space.lg, paddingBottom: space.lg, minHeight: Math.min(460, height * 0.6) }}>
            {renderToolBody()}
          </View>
        </Sheet>
      ) : activeSpec ? (
        <View
          testID="focus-tool-drawer"
          style={{
            position: "absolute",
            right: rightOffset,
            bottom: insets.bottom + space.lg + 54,
            width: 388,
            maxHeight: Math.max(320, height - insets.top - insets.bottom - 140),
            minHeight: 340,
            zIndex: 28,
          }}
        >
          <Plane
            level="float"
            radius="xl"
            style={{
              flex: 1,
              borderRadius: shape.radius.xl,
              borderWidth: 1,
              borderColor: color.lineStrong,
              padding: space.lg,
              gap: space.md,
              overflow: "hidden",
            }}
          >
            <Row justify="space-between" align="center">
              <Text variant="subheading" role="heading">
                {activeSpec.title}
              </Text>
              <IconButton icon="close" size="small" bare label={`Close ${activeSpec.title}`} onPress={() => onSelectTool(null)} />
            </Row>
            <Stack flex={1} style={{ minHeight: 0 }}>
              {renderToolBody()}
            </Stack>
          </Plane>
        </View>
      ) : null}
    </>
  );
}
